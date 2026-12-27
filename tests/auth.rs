use app::http::handlers::store::CartLine;
use app::models::{Order, Product, User};
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::json;

fn line(product_id: u64, quantity: u32) -> CartLine {
    CartLine { product_id, quantity }
}

fn session_cart(lines: &[CartLine]) -> serde_json::Value {
    json!({ "cart": lines })
}

fn register_form(name: &str, email: &str) -> serde_json::Value {
    json!({
        "name": name,
        "email": email,
        "password": "correct-horse-battery",
        "password_confirmation": "correct-horse-battery",
    })
}

fn login_form(email: &str, password: &str) -> serde_json::Value {
    json!({ "email": email, "password": password })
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
async fn registration_creates_a_user_and_signs_them_in(app: Application) -> laravel::Result<()> {
    let registered = app
        .post("/register")
        .from("/register")
        .form(register_form("Ada Lovelace", "ada@example.com"))
        .await;
    registered.assert_redirect_to("/");

    app.get("/")
        .with_cookies_from(&registered)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("user.email", "ada@example.com")
        .equals("user.name", "Ada Lovelace");

    app.assert_database_has("users", json!({ "email": "ada@example.com" }))
        .await;

    Ok(())
}

#[laravel::test]
async fn registration_rejects_a_duplicate_email_in_any_case(app: Application) -> laravel::Result<()> {
    app.post("/register")
        .from("/register")
        .form(register_form("Ada Lovelace", "ada@example.com"))
        .await
        .assert_redirect_to("/");

    // The lowercase transform normalizes before the unique rule, so casing
    // cannot sneak a duplicate past the check.
    app.post("/register")
        .from("/register")
        .form(register_form("Impostor", "ADA@example.com"))
        .await
        .assert_redirect_back_with_errors(&["email"]);

    app.assert_database_count("users", 1).await;

    Ok(())
}

#[laravel::test]
async fn login_with_the_right_password_signs_the_user_in(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    let signed_in = app
        .post("/login")
        .from("/login")
        .form(login_form(&user.email, "password"))
        .await;
    signed_in.assert_redirect_to("/");

    app.get("/")
        .with_cookies_from(&signed_in)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("user.email", user.email);

    Ok(())
}

#[laravel::test]
async fn login_with_a_wrong_password_flashes_a_field_error(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/login")
        .from("/login")
        .form(login_form(&user.email, "wrong-password"))
        .await
        .assert_redirect_back_with_errors(&["email"]);

    app.get("/")
        .await
        .assert_ok()
        .assert_inertia()
        .equals("user", serde_json::Value::Null);

    Ok(())
}

#[laravel::test]
async fn repeated_failed_logins_are_throttled(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    for _ in 0..5 {
        app.post("/login")
            .from("/login")
            .form(login_form(&user.email, "wrong-password"))
            .await
            .assert_redirect_back_with_errors(&["email"]);
    }

    // The sixth attempt inside the window is rate-limited: the error on the
    // email field says to wait rather than re-checking credentials.
    app.post("/login")
        .from("/login")
        .form(login_form(&user.email, "wrong-password"))
        .await
        .assert_invalid_messages(&[("email", "seconds")]);

    Ok(())
}

#[laravel::test]
async fn logging_out_clears_the_signed_in_user(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    let signed_in = app
        .post("/login")
        .from("/login")
        .form(login_form(&user.email, "password"))
        .await;
    signed_in.assert_redirect_to("/");

    let logged_out = app.post("/logout").with_cookies_from(&signed_in).await;
    logged_out.assert_redirect_to("/");

    app.get("/")
        .with_cookies_from(&logged_out)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("user", serde_json::Value::Null);

    Ok(())
}

#[laravel::test]
async fn a_guest_cart_follows_the_user_through_login(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    // Fill the guest cart and let it land in the database.
    let warm = app
        .get("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .await;

    // Signing in regenerates the session ID; the cart must follow.
    let signed_in = app
        .post("/login")
        .from("/login")
        .with_cookies_from(&warm)
        .form(login_form(&user.email, "password"))
        .await;
    signed_in.assert_redirect_to("/");

    app.get("/cart")
        .with_cookies_from(&signed_in)
        .await
        .assert_ok()
        .assert_inertia()
        .has_count("cart.items", 1)
        .equals("cart.items.0.quantity", 2)
        .equals("cart.items.0.product_id", product.id);

    Ok(())
}

#[laravel::test]
async fn checkout_stamps_the_order_with_the_signed_in_user(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    let placed = app
        .post("/checkout")
        .from("/checkout")
        .acting_as(&user)
        .with_session(json!({
            "cart": [{ "product_id": product.id, "quantity": 1 }],
            "customer_name": "Ada Lovelace",
        }))
        .form(json!({
            "customer_name": "Ada Lovelace",
            "customer_email": "ada@example.com",
        }))
        .await;
    placed.assert_redirect();

    let order = Order::query().first().await?.expect("checkout places an order");
    assert_eq!(order.user_id, Some(user.id));

    Ok(())
}

#[laravel::test]
async fn order_history_requires_signing_in(app: Application) {
    app.get("/orders").await.assert_redirect_to("/login");
}

#[laravel::test]
async fn order_history_lists_only_the_users_own_orders(app: Application) -> laravel::Result<()> {
    let ada = User::factory().create().await?;
    let brin = User::factory().create().await?;
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    for (user, name, email) in [
        (&ada, "Ada Lovelace", "ada@example.com"),
        (&brin, "Brin Smith", "brin@example.com"),
    ] {
        app.post("/checkout")
            .from("/checkout")
            .acting_as(user)
            .with_session(json!({
                "cart": [{ "product_id": product.id, "quantity": 1 }],
            }))
            .form(json!({
                "customer_name": name,
                "customer_email": email,
            }))
            .await
            .assert_redirect();
    }

    app.get("/orders")
        .acting_as(&ada)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Orders")
        .has_count("orders", 1)
        .equals("orders.0.total_cents", 2400)
        .equals("orders.0.units", 1);

    app.get("/orders")
        .acting_as(&brin)
        .await
        .assert_ok()
        .assert_inertia()
        .has_count("orders", 1)
        .equals("orders.0.total_cents", 2400);

    // Ada's row belongs to Ada alone.
    let adas = Order::query().filter(Order::user_id.eq(ada.id)).get().await?;
    let brins = Order::query().filter(Order::user_id.eq(brin.id)).get().await?;
    assert_eq!(adas.len(), 1);
    assert_eq!(brins.len(), 1);
    assert_ne!(adas[0].id, brins[0].id);

    Ok(())
}

#[laravel::test]
async fn an_owner_reads_their_receipt_from_a_fresh_session(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let order = create!(Order {
        user_id: Some(user.id),
        customer_name: "Ada Lovelace",
        customer_email: "ada@example.com",
        total_cents: 2400,
    })
    .await?;

    // No session marker — ownership alone must open the receipt.
    app.get(format!("/orders/{}", order.id))
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Order");

    Ok(())
}

#[laravel::test]
async fn a_signed_in_stranger_still_cannot_read_someone_elses_receipt(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let stranger = User::factory().create().await?;
    let order = create!(Order {
        user_id: Some(owner.id),
        customer_name: "Ada Lovelace",
        customer_email: "ada@example.com",
        total_cents: 2400,
    })
    .await?;

    app.get(format!("/orders/{}", order.id))
        .acting_as(&stranger)
        .await
        .assert_not_found();

    Ok(())
}
