//! Regression tests from the independent audits (reports 1 and 2). Each test
//! asserts the CORRECT behaviour, so today each one reproduces its finding.
//! As fixes land, these graduate into the per-feature suites; this file is
//! the audit's executable evidence in the meantime.
use app::http::handlers::store::CartLine;
use app::models::{Order, Product};
use laravel::model::{create, update};
use laravel::testing::prelude::*;
use serde_json::json;

fn cart_line(product_id: u64, quantity: u32) -> CartLine {
    CartLine { product_id, quantity }
}

fn session_cart(lines: &[CartLine]) -> serde_json::Value {
    json!({ "cart": lines.iter().map(|line| json!({ "product_id": line.product_id, "quantity": line.quantity })).collect::<Vec<_>>() })
}

async fn product(stock: u32) -> laravel::Result<Product> {
    create!(Product {
        name: "Mug",
        slug: "mug",
        description: "d",
        price_cents: 2400,
        stock,
        image_url: None::<String>,
    })
    .await
}

/// M1 / F-07: undoing a removal of a product whose stock hit zero must not
/// write quantity 0 into an existing line (CHECK violation → 500).
#[laravel::test]
async fn r1_restore_sold_out_existing_line_is_not_a_500(app: Application) -> laravel::Result<()> {
    let p = product(0).await?;

    // Seed the database cart through the legacy import path, warm it up, then
    // restore an existing line at zero stock.
    let seeded = app.get("/cart").with_session(session_cart(&[cart_line(p.id, 2)])).await;

    app.post("/cart/items/mug/restore")
        .from("/cart")
        .with_cookies_from(&seeded)
        .form(json!({ "quantity": 2 }))
        .await
        .assert_redirect();

    Ok(())
}

/// H2 / F-01: a session that replays another session's idempotency key must
/// never be handed that session's order — no receipt access, no marker grant.
#[laravel::test]
async fn r2_idempotency_key_does_not_cross_sessions(app: Application) -> laravel::Result<()> {
    let p = product(10).await?;
    let form = json!({"customer_name":"Ada","customer_email":"ada@example.com","idempotency_key":"shared"});

    app.post("/checkout")
        .with_session(session_cart(&[cart_line(p.id, 1)]))
        .form(form.clone())
        .await
        .assert_redirect();

    let order = Order::query().first().await?.expect("order");

    // A second session replays the same key with its own cart.
    let other = app
        .post("/checkout")
        .with_session(session_cart(&[cart_line(p.id, 1)]))
        .form(json!({"customer_name":"Eve","customer_email":"eve@example.com","idempotency_key":"shared"}))
        .await;

    // Either this session placed its own order or it was rejected — but it
    // must never be redirected into the first session's receipt.
    let location = other.header("location").unwrap_or_default().to_owned();
    assert!(
        !location.contains(&format!("/orders/{}", order.id)),
        "second session was redirected to the first session's receipt: {location}"
    );

    // And the second session cannot read the first session's receipt.
    let receipt = app.get(format!("/orders/{}", order.id)).with_cookies_from(&other).await;
    assert!(
        !receipt.text().contains("ada@example.com"),
        "second session's props leak the first session's email"
    );
    receipt.assert_not_found();

    Ok(())
}

/// H1: a cart line above the live stock can always be brought down — a
/// decrease must never be refused because the target is still above stock.
/// The fix clamps the decrease to the cap (the audit's prose fix; its literal
/// test asserted the raw value pass through, which would leave the line
/// above stock and checkout still blocked — one press must always progress).
#[laravel::test]
async fn r3_quantity_can_be_lowered_after_stock_drops(app: Application) -> laravel::Result<()> {
    let mut p = product(10).await?;
    update!(p { stock: 3 }).await?;

    let seeded = app
        .get("/cart")
        .with_session(session_cart(&[cart_line(p.id, 10)]))
        .await;
    app.assert_database_has("cart_items", json!({"product_id": p.id, "quantity": 10}))
        .await;

    app.post("/cart/items/mug/update")
        .from("/cart")
        .with_cookies_from(&seeded)
        .form(json!({"quantity": 9}))
        .await
        .assert_redirect();

    // Clamped to the cap: 10 → 3 in one press, checkout unblocked.
    app.assert_database_has("cart_items", json!({"product_id": p.id, "quantity": 3}))
        .await;

    Ok(())
}

/// M2 / F-09: registration must reject control characters in the name with a
/// field error, the same defence checkout already has — never a 500.
#[laravel::test]
async fn r4_register_rejects_control_characters_in_name(app: Application) -> laravel::Result<()> {
    let res = app
        .post("/register")
        .from("/register")
        .form(json!({"name":"a\u{0000}b","email":"n@example.com","password":"correct-horse-battery","password_confirmation":"correct-horse-battery"}))
        .await;

    res.assert_redirect_back_with_errors(&["name"]);

    Ok(())
}

/// H3 / R5: a client-supplied forwarded host must not become the canonical or
/// Open Graph URL. (Becomes enforceable once proxy trust is restricted; in the
/// test environment no proxy is trusted, so forwarded headers are ignored.)
#[laravel::test]
async fn r5_forwarded_host_from_an_untrusted_client_is_ignored(app: Application) -> laravel::Result<()> {
    product(3).await?;

    let res = app
        .get("/products/mug")
        .header("X-Forwarded-Host", "evil.example")
        .header("X-Forwarded-Proto", "https")
        .await;

    let body = res.text();
    assert!(
        !body.contains("evil.example"),
        "canonical/OG URLs follow a client-supplied host"
    );

    Ok(())
}

/// M3 / F-10: registration must be throttled like login and checkout.
#[laravel::test]
async fn r6_registration_is_rate_limited(app: Application) -> laravel::Result<()> {
    let mut limited = false;

    for i in 0..30 {
        let res = app
            .post("/register")
            .from("/register")
            .form(json!({"name":"A","email":format!("u{i}@example.com"),"password":"correct-horse-battery","password_confirmation":"correct-horse-battery"}))
            .await;

        limited |= res.header("retry-after").is_some();
    }

    assert!(limited, "30 accounts created with no throttle");

    Ok(())
}

/// L2: a guest who was bounced off a protected page lands back on it after
/// signing in, not on the catalog.
#[laravel::test]
async fn r7_login_returns_to_the_intended_page(app: Application) -> laravel::Result<()> {
    app.post("/register")
        .form(json!({"name":"A","email":"a@example.com","password":"correct-horse-battery","password_confirmation":"correct-horse-battery"}))
        .await;

    let guest = app.get("/orders").with_session(json!({})).await;
    let login = app
        .post("/login")
        .with_cookies_from(&guest)
        .form(json!({"email":"a@example.com","password":"correct-horse-battery"}))
        .await;

    login.assert_redirect_to("/orders");

    Ok(())
}

/// F-08: a guest who places a second order can still open the receipt of the
/// first — losing access to your own confirmation because you bought twice is
/// not acceptable.
#[laravel::test]
async fn r8_guests_keep_access_to_their_previous_receipts(app: Application) -> laravel::Result<()> {
    let p = product(10).await?;

    let first = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[cart_line(p.id, 1)]))
        .form(json!({"customer_name":"Ada","customer_email":"ada@example.com","idempotency_key":"one"}))
        .await;
    let first_order = Order::query().first().await?.expect("first order");

    // The first checkout cleared this session's cart — re-add an item so a
    // genuine second purchase happens, then place it with a fresh key.
    app.post("/cart/items/mug")
        .from("/cart")
        .with_cookies_from(&first)
        .await
        .assert_redirect();

    let second = app
        .post("/checkout")
        .from("/cart")
        .with_cookies_from(&first)
        .form(json!({"customer_name":"Ada","customer_email":"ada@example.com","idempotency_key":"two"}))
        .await;
    let second_order = Order::query()
        .order_by(Order::id.desc())
        .first()
        .await?
        .expect("second order");
    assert_ne!(first_order.id, second_order.id);
    assert!(
        second.header("location").is_some(),
        "second purchase redirected to a receipt"
    );

    let receipt = app
        .get(format!("/orders/{}", first_order.id))
        .with_cookies_from(&second)
        .await;
    receipt.assert_ok().assert_inertia().component("Store/Order");

    Ok(())
}

/// F-01b: the receipt page must not serialize the idempotency key to the
/// client — it is a server-side retry token, not a capability to hand out.
#[laravel::test]
async fn r9_receipt_props_do_not_leak_the_idempotency_key(app: Application) -> laravel::Result<()> {
    let p = product(10).await?;

    let placed = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[cart_line(p.id, 1)]))
        .form(json!({"customer_name":"Ada","customer_email":"ada@example.com","idempotency_key":"secret-key"}))
        .await;

    let receipt = app
        .get(placed.header("location").expect("receipt url").trim_start_matches('/'))
        .with_cookies_from(&placed)
        .await;
    let body = receipt.text();

    assert!(
        !body.contains("secret-key"),
        "the idempotency key is serialized to the receipt"
    );

    Ok(())
}
