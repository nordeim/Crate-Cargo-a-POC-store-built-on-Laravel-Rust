use app::http::handlers::store::CartLine;
use app::models::{Order, Product};
use laravel::model::{create, update};
use laravel::testing::prelude::*;
use serde_json::json;

fn line(product_id: u64, quantity: u32) -> CartLine {
    CartLine { product_id, quantity }
}

fn session_cart(lines: &[CartLine]) -> serde_json::Value {
    json!({ "cart": lines })
}

fn valid_form() -> serde_json::Value {
    json!({
        "customer_name": "Ada Lovelace",
        "customer_email": "ada@example.com",
    })
}

fn valid_form_with_key(key: &str) -> serde_json::Value {
    json!({
        "customer_name": "Ada Lovelace",
        "customer_email": "ada@example.com",
        "idempotency_key": key,
    })
}

async fn create_product(name: &str, slug: &str, price_cents: i64, stock: u32) -> laravel::Result<Product> {
    create!(Product {
        name,
        slug,
        description: "A considered everyday object.",
        price_cents,
        stock,
        image_url: None::<String>,
    })
    .await
}

#[laravel::test]
async fn checkout_with_an_empty_cart_redirects_to_checkout_with_an_error(app: Application) -> laravel::Result<()> {
    app.post("/checkout")
        .form(valid_form())
        .await
        .assert_redirect_to("/checkout");

    let response = app.post("/checkout").form(valid_form()).follow_redirects().await;

    response
        .assert_ok()
        .assert_inertia()
        .component("Store/Checkout")
        .has_count("cart.items", 0)
        .flash("error", "Your cart is empty.");

    app.assert_database_count("orders", 0).await;
    Ok(())
}

#[laravel::test]
async fn checkout_requires_a_customer_name_and_a_valid_email(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;

    // Establish the cart in the database first: requests whose validation
    // fails never reach the handler, so the cart must already exist.
    let opened = app
        .get("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .await;

    let cases = [
        (
            json!({ "customer_name": "", "customer_email": "ada@example.com" }),
            "customer_name",
        ),
        (
            json!({ "customer_name": "Ada Lovelace", "customer_email": "not-an-email" }),
            "customer_email",
        ),
    ];

    for (form, field) in cases {
        app.post("/checkout")
            .from("/cart")
            .with_cookies_from(&opened)
            .form(form)
            .await
            .assert_redirect_back_with_errors(&[field]);

        // The cart is untouched by a validation failure.
        app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 1 }))
            .await;
    }

    app.assert_database_count("orders", 0).await;
    Ok(())
}

#[laravel::test]
async fn checkout_rejects_over_length_customer_fields(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;
    let long_name = "a".repeat(256);
    let long_email = format!("{}@example.com", "a".repeat(250));

    let opened = app
        .get("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .await;

    let cases = [
        (
            json!({ "customer_name": long_name, "customer_email": "ada@example.com" }),
            "customer_name",
        ),
        (
            json!({ "customer_name": "Ada Lovelace", "customer_email": long_email }),
            "customer_email",
        ),
    ];

    for (form, field) in cases {
        app.post("/checkout")
            .from("/cart")
            .with_cookies_from(&opened)
            .form(form)
            .await
            .assert_redirect_back_with_errors(&[field]);

        app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 1 }))
            .await;
    }

    app.assert_database_count("orders", 0).await;
    app.assert_database_count("order_items", 0).await;
    Ok(())
}

#[laravel::test]
async fn checkout_creates_an_order_with_snapshot_items_and_clears_the_cart(app: Application) -> laravel::Result<()> {
    let mug = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;
    let brush = create_product("Desk Brush", "desk-brush", 1800, 4).await?;

    let response = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(mug.id, 2), line(brush.id, 1)]))
        .form(valid_form())
        .await;

    let order = Order::query().first().await?.expect("checkout creates an order");

    response
        .assert_redirect_to(format!("/orders/{}", order.id))
        .assert_session_missing("cart");

    app.assert_database_count("orders", 1).await;
    app.assert_database_count("order_items", 2).await;
    app.assert_database_has(
        "orders",
        json!({
            "id": order.id,
            "customer_name": "Ada Lovelace",
            "customer_email": "ada@example.com",
            "status": "pending",
            "total_cents": 6600,
            "idempotency_key": null,
        }),
    )
    .await;

    // Checkout consumes stock and clears the cart in the same transaction.
    app.assert_database_has("products", json!({ "id": mug.id, "stock": 8 }))
        .await;
    app.assert_database_has("products", json!({ "id": brush.id, "stock": 3 }))
        .await;
    app.assert_database_count("cart_items", 0).await;
    app.assert_database_has(
        "order_items",
        json!({
            "order_id": order.id,
            "product_id": mug.id,
            "product_name": "Enamel Camp Mug",
            "unit_price_cents": 2400,
            "quantity": 2,
            "line_total_cents": 4800,
        }),
    )
    .await;
    app.assert_database_has(
        "order_items",
        json!({
            "order_id": order.id,
            "product_id": brush.id,
            "product_name": "Desk Brush",
            "unit_price_cents": 1800,
            "quantity": 1,
            "line_total_cents": 1800,
        }),
    )
    .await;

    Ok(())
}

#[laravel::test]
async fn checkout_redirects_to_the_confirmation_page_with_a_flash_toast(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;

    let response = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(valid_form())
        .follow_redirects()
        .await;

    response
        .assert_ok()
        .assert_inertia()
        .component("Store/Order")
        .flash("toast", "Order placed. Thank you!");

    Ok(())
}

#[laravel::test]
async fn checkout_uses_live_prices_when_creating_the_order(app: Application) -> laravel::Result<()> {
    let mut product = create_product("Enamel Camp Mug", "enamel-camp-mug", 1000, 10).await?;
    update!(product { price_cents: 1500 }).await?;

    let response = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .form(valid_form())
        .await;

    let order = Order::query().first().await?.expect("checkout creates an order");
    response.assert_redirect_to(format!("/orders/{}", order.id));

    app.assert_database_has("orders", json!({ "id": order.id, "total_cents": 3000 }))
        .await;
    app.assert_database_has("products", json!({ "id": product.id, "stock": 8 }))
        .await;
    app.assert_database_has(
        "order_items",
        json!({
            "order_id": order.id,
            "product_id": product.id,
            "unit_price_cents": 1500,
            "quantity": 2,
            "line_total_cents": 3000,
        }),
    )
    .await;
    Ok(())
}

#[laravel::test]
async fn checkout_rejects_a_product_deleted_after_it_was_added(app: Application) -> laravel::Result<()> {
    let mug = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;
    let brush = create_product("Desk Brush", "desk-brush", 1800, 4).await?;
    let brush_id = brush.id;
    brush.delete().await?;
    let seeded = session_cart(&[line(mug.id, 1), line(brush_id, 2)]);

    let response = app
        .post("/checkout")
        .from("/cart")
        .with_session(seeded.clone())
        .form(valid_form())
        .await;

    response.assert_redirect_to("/checkout").assert_session_missing("cart");

    // The rejection keeps the cart exactly as it was, stale line included.
    app.assert_database_has("cart_items", json!({ "product_id": mug.id, "quantity": 1 }))
        .await;
    app.assert_database_has("cart_items", json!({ "product_id": brush_id, "quantity": 2 }))
        .await;

    let page = app
        .post("/checkout")
        .from("/cart")
        .with_session(seeded)
        .form(valid_form())
        .follow_redirects()
        .await;

    page.assert_ok()
        .assert_inertia()
        .component("Store/Checkout")
        .flash("error", "One of your items is no longer available.");

    app.assert_database_count("orders", 0).await;
    app.assert_database_count("order_items", 0).await;
    Ok(())
}

#[laravel::test]
async fn checkout_rejects_quantities_above_live_stock(app: Application) -> laravel::Result<()> {
    let mut product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;
    let seeded = session_cart(&[line(product.id, 3)]);
    update!(product { stock: 2 }).await?;

    let response = app
        .post("/checkout")
        .from("/cart")
        .with_session(seeded.clone())
        .form(valid_form())
        .await;

    response.assert_redirect_to("/checkout").assert_session_missing("cart");

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 3 }))
        .await;
    app.assert_database_has("products", json!({ "id": product.id, "stock": 2 }))
        .await;

    let page = app
        .post("/checkout")
        .from("/cart")
        .with_session(seeded)
        .form(valid_form())
        .follow_redirects()
        .await;

    page.assert_ok()
        .assert_inertia()
        .component("Store/Checkout")
        .equals("cart.items.0.quantity", 3)
        .flash("error", "Only 2 left in stock for Enamel Camp Mug.");

    app.assert_database_count("orders", 0).await;
    app.assert_database_count("order_items", 0).await;
    // A rejected checkout consumes no stock.
    app.assert_database_has("products", json!({ "id": product.id, "stock": 2 }))
        .await;
    Ok(())
}

#[laravel::test]
async fn checkout_rejects_a_zero_quantity_cart_line(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;

    // A legacy line with an impossible quantity cannot enter the database
    // cart (its CHECK constraint enforces 1..=99), so the checkout finds an
    // empty cart instead of an invalid one.
    app.post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 0)]))
        .form(valid_form())
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Checkout")
        .flash("error", "Your cart is empty.");

    app.assert_database_count("cart_items", 0).await;
    app.assert_database_count("orders", 0).await;
    app.assert_database_count("order_items", 0).await;
    Ok(())
}

#[laravel::test]
async fn checkout_creates_nothing_when_a_later_line_is_invalid(app: Application) -> laravel::Result<()> {
    let mug = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;
    let brush = create_product("Desk Brush", "desk-brush", 1800, 4).await?;
    let socks = create_product("Wool Blend Socks", "wool-blend-socks", 1400, 8).await?;

    let seeded = session_cart(&[line(mug.id, 1), line(brush.id, 5), line(socks.id, 2)]);

    let response = app
        .post("/checkout")
        .from("/cart")
        .with_session(seeded.clone())
        .form(valid_form())
        .await;

    response.assert_redirect_to("/checkout").assert_session_missing("cart");

    app.assert_database_has("cart_items", json!({ "product_id": mug.id, "quantity": 1 }))
        .await;
    app.assert_database_has("cart_items", json!({ "product_id": brush.id, "quantity": 5 }))
        .await;
    app.assert_database_has("cart_items", json!({ "product_id": socks.id, "quantity": 2 }))
        .await;

    let page = app
        .post("/checkout")
        .from("/cart")
        .with_session(seeded)
        .form(valid_form())
        .follow_redirects()
        .await;

    page.assert_ok()
        .assert_inertia()
        .component("Store/Checkout")
        .flash("error", "Only 4 left in stock for Desk Brush.");

    app.assert_database_count("orders", 0).await;
    app.assert_database_count("order_items", 0).await;

    Ok(())
}

#[laravel::test]
async fn a_second_checkout_after_success_reports_an_empty_cart(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;

    let first = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .form(valid_form())
        .await;

    first.assert_redirect();

    let second = app
        .post("/checkout")
        .from("/cart")
        .with_cookies_from(&first)
        .form(valid_form())
        .await;

    second.assert_redirect_to("/checkout").assert_session_missing("cart");

    app.assert_database_count("orders", 1).await;
    app.assert_database_count("order_items", 1).await;
    Ok(())
}

#[laravel::test]
async fn order_confirmation_renders_the_order_and_items_and_persists_on_reload(
    app: Application,
) -> laravel::Result<()> {
    let mug = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;
    let brush = create_product("Desk Brush", "desk-brush", 1800, 4).await?;

    let placed = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(mug.id, 2), line(brush.id, 1)]))
        .form(valid_form())
        .await;
    placed.assert_redirect();

    let order = Order::query().first().await?.expect("checkout creates an order");
    let path = format!("/orders/{}", order.id);

    // The receipt is session-scoped, so the follow-up GET must carry the
    // session cookie the checkout response set.
    for _ in 0..2 {
        app.get(path.as_str())
            .with_cookies_from(&placed)
            .await
            .assert_ok()
            .assert_inertia()
            .component("Store/Order")
            .has("order")
            .equals("order.id", order.id)
            .equals("order.customer_name", "Ada Lovelace")
            .equals("order.customer_email", "ada@example.com")
            .equals("order.status", "pending")
            .equals("order.total_cents", 6600)
            .has_count("items", 2)
            .equals("items.0.product_name", "Enamel Camp Mug")
            .equals("items.0.unit_price_cents", 2400)
            .equals("items.0.quantity", 2)
            .equals("items.0.line_total_cents", 4800)
            .equals("items.1.product_name", "Desk Brush")
            .equals("items.1.unit_price_cents", 1800)
            .equals("items.1.quantity", 1)
            .equals("items.1.line_total_cents", 1800);
    }

    Ok(())
}

#[laravel::test]
async fn order_confirmation_keeps_the_item_snapshot_after_the_product_is_deleted(
    app: Application,
) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    let placed = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .form(valid_form())
        .await;
    placed.assert_redirect();

    let order = Order::query().first().await?.expect("checkout creates an order");
    product.delete().await?;

    app.get(format!("/orders/{}", order.id))
        .with_cookies_from(&placed)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Order")
        .has_count("items", 1)
        .equals("items.0.product_name", "Enamel Camp Mug")
        .equals("items.0.unit_price_cents", 2400)
        .equals("items.0.quantity", 2)
        .equals("items.0.line_total_cents", 4800)
        .equals("order.total_cents", 4800);

    app.assert_database_has(
        "order_items",
        json!({
            "order_id": order.id,
            "product_id": null,
            "product_name": "Enamel Camp Mug",
            "unit_price_cents": 2400,
            "quantity": 2,
            "line_total_cents": 4800,
        }),
    )
    .await;

    Ok(())
}

#[laravel::test]
async fn order_confirmation_returns_404_for_a_missing_order(app: Application) {
    app.get("/orders/999999999").await.assert_not_found();
}

#[laravel::test]
async fn order_confirmation_is_private_to_the_session_that_placed_it(app: Application) -> laravel::Result<()> {
    // An order exists in the database...
    let order = create!(Order {
        customer_name: "Ada Lovelace",
        customer_email: "ada@example.com",
        total_cents: 2400,
    })
    .await?;

    // ...but a session that never placed it must not read the receipt.
    app.get(format!("/orders/{}", order.id)).await.assert_not_found();

    Ok(())
}

#[laravel::test]
async fn a_session_cannot_read_another_sessions_order(app: Application) -> laravel::Result<()> {
    let mug = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    // Session places an order and keeps its receipt link.
    app.post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(mug.id, 1)]))
        .form(valid_form())
        .await
        .assert_redirect();

    let placed = Order::query().first().await?.expect("checkout creates an order");

    // A different session with no placed-order marker gets a 404.
    app.get(format!("/orders/{}", placed.id))
        .with_session(json!({}))
        .await
        .assert_not_found();

    // A session holding a *different* placed-order id also gets a 404.
    app.get(format!("/orders/{}", placed.id))
        .with_session(json!({ "placed_order_id": placed.id + 1 }))
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn a_repeated_checkout_with_the_same_idempotency_key_returns_the_original_order(
    app: Application,
) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    let first = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(valid_form_with_key("attempt-123"))
        .await;

    let order = Order::query().first().await?.expect("first checkout places an order");
    first.assert_redirect_to(format!("/orders/{}", order.id));

    let stored = Order::query().first().await?.expect("order row");
    let stored_key = stored.idempotency_key.expect("scoped key");
    assert!(
        stored_key.ends_with(":attempt-123"),
        "key is cart-scoped, got {stored_key}"
    );

    // The retry — a double-click or a lost response — cannot place a second
    // order: the unique key routes it back to the first.
    let second = app
        .post("/checkout")
        .from("/cart")
        .with_cookies_from(&first)
        .form(valid_form_with_key("attempt-123"))
        .await;

    second.assert_redirect_to(format!("/orders/{}", order.id));

    app.assert_database_count("orders", 1).await;
    app.assert_database_count("order_items", 1).await;
    app.assert_database_has("products", json!({ "id": product.id, "stock": 9 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn two_sessions_cannot_both_buy_the_last_unit(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 1).await?;

    // A TRUE race, not a replay of the winner's aftermath (audit F-15): two
    // independent sessions fire at the same instant on the last unit. The
    // conditional decrement guarantees exactly one buys and the other is
    // honestly refused — never a 500, never a second order.
    let a = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(valid_form_with_key("session-a"));
    let b = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(valid_form_with_key("session-b"));

    let (a, b) = tokio::join!(a, b);

    let mut winners = 0;
    let mut losers = 0;

    for (response, who) in [(a, "session-a"), (b, "session-b")] {
        let location = response.header("location").unwrap_or_default().to_owned();
        assert!(
            !location.is_empty(),
            "{who} got no redirect (status {})",
            response.status()
        );

        if location.contains("/orders/") {
            winners += 1;
        } else if location.contains("/checkout") {
            losers += 1;
        } else {
            panic!("{who} redirected somewhere unexpected: {location}");
        }
    }

    assert_eq!(winners, 1, "exactly one session buys the last unit");
    assert_eq!(losers, 1, "the other is refused, not errored");

    app.assert_database_count("orders", 1).await;
    app.assert_database_count("order_items", 1).await;
    app.assert_database_has("products", json!({ "id": product.id, "stock": 0 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn a_name_with_control_characters_is_rejected_without_a_server_error(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;

    // PostgreSQL rejects NUL bytes at insert; validation must catch them
    // first so the request can never become a 500.
    app.post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(json!({
            "customer_name": "Ada\u{0000}Lovelace",
            "customer_email": "ada@example.com",
        }))
        .await
        .assert_redirect_back_with_errors(&["customer_name"]);

    app.assert_database_count("orders", 0).await;
    app.assert_database_count("order_items", 0).await;

    Ok(())
}

#[laravel::test]
async fn a_replayed_key_from_another_session_places_a_new_order_not_theirs(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    // Session A checks out with a key.
    app.post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(valid_form_with_key("leaked"))
        .await
        .assert_redirect();

    let first = Order::query().first().await?.expect("first order");

    // Session B replays the same raw key with its own cart and details.
    let replay = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(json!({
            "customer_name": "Eve",
            "customer_email": "eve@example.com",
            "idempotency_key": "leaked",
        }))
        .await;

    let location = replay.header("location").expect("redirect").to_owned();
    assert!(
        !location.contains(&format!("/orders/{}", first.id)),
        "replay was routed to the first session's receipt: {location}"
    );

    // B placed their OWN order — the key alone is not a capability.
    app.assert_database_count("orders", 2).await;
    let second = Order::query()
        .order_by(Order::id.desc())
        .first()
        .await?
        .expect("own order");
    assert_ne!(first.id, second.id);
    assert_eq!(second.customer_email, "eve@example.com");

    // And B's session can read only their own receipt.
    let receipt = app
        .get(format!("/orders/{}", first.id))
        .with_cookies_from(&replay)
        .await;
    receipt.assert_not_found();

    Ok(())
}

#[laravel::test]
async fn concurrent_same_cart_retries_place_exactly_one_order(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    // One warm session, one cart, then two checkouts fired at the same time
    // with the same key — a double-click that races to the server.
    let opened = app
        .get("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .await;

    let first = app
        .post("/checkout")
        .from("/cart")
        .with_cookies_from(&opened)
        .form(valid_form_with_key("raced"));
    let second = app
        .post("/checkout")
        .from("/cart")
        .with_cookies_from(&opened)
        .form(valid_form_with_key("raced"));

    let (a, b) = tokio::join!(first, second);

    let orders = Order::query().get().await?;
    assert_eq!(orders.len(), 1, "both attempts must map to one order");

    // Whichever attempt won, the loser is an idempotent retry: a redirect to
    // the same receipt, never a second order and never a server error.
    let order_id = orders[0].id;
    let a_loc = a.header("location").expect("redirect").to_owned();
    let b_loc = b.header("location").expect("redirect").to_owned();
    assert!(a_loc.contains(&format!("/orders/{order_id}")), "attempt A -> {a_loc}");
    assert!(b_loc.contains(&format!("/orders/{order_id}")), "attempt B -> {b_loc}");

    app.assert_database_has("products", json!({ "id": product.id, "stock": 9 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn a_guest_who_buys_twice_can_still_open_the_first_receipt(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    let first = app
        .post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(valid_form_with_key("one"))
        .await;
    let first_order = Order::query().first().await?.expect("first order");

    // The first checkout cleared the cart — re-add and buy again.
    app.post(format!("/cart/items/{}", product.slug))
        .from("/cart")
        .with_cookies_from(&first)
        .await
        .assert_redirect();

    let second = app
        .post("/checkout")
        .from("/cart")
        .with_cookies_from(&first)
        .form(valid_form_with_key("two"))
        .await;
    let second_order = Order::query()
        .order_by(Order::id.desc())
        .first()
        .await?
        .expect("second order");
    assert_ne!(first_order.id, second_order.id);

    // The FIRST receipt stays reachable in the same session.
    app.get(format!("/orders/{}", first_order.id))
        .with_cookies_from(&second)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Order");

    Ok(())
}
