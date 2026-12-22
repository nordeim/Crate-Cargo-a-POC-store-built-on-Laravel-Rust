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

fn cart_is(expected: Vec<CartLine>) -> impl FnOnce(Vec<CartLine>) -> bool {
    move |cart| cart == expected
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
async fn checkout_with_an_empty_cart_redirects_to_cart_with_an_error(app: Application) -> laravel::Result<()> {
    app.post("/checkout")
        .form(valid_form())
        .await
        .assert_redirect_to("/cart");

    let response = app.post("/checkout").form(valid_form()).follow_redirects().await;

    response
        .assert_ok()
        .assert_inertia()
        .component("Store/Cart")
        .has_count("cart", 0)
        .flash("error", "Your cart is empty.");

    app.assert_database_count("orders", 0).await;
    Ok(())
}

#[laravel::test]
async fn checkout_requires_a_customer_name_and_a_valid_email(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;
    let seeded = session_cart(&[line(product.id, 1)]);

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
            .with_session(seeded.clone())
            .form(form)
            .await
            .assert_redirect_back_with_errors(&[field])
            .assert_session_where("cart", cart_is(vec![line(product.id, 1)]));
    }

    app.assert_database_count("orders", 0).await;
    Ok(())
}

#[laravel::test]
async fn checkout_rejects_over_length_customer_fields(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;
    let seeded = session_cart(&[line(product.id, 1)]);
    let long_name = "a".repeat(256);
    let long_email = format!("{}@example.com", "a".repeat(250));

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
            .with_session(seeded.clone())
            .form(form)
            .await
            .assert_redirect_back_with_errors(&[field])
            .assert_session_where("cart", cart_is(vec![line(product.id, 1)]));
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
        }),
    )
    .await;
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

    response
        .assert_redirect_to("/cart")
        .assert_session_where("cart", cart_is(vec![line(mug.id, 1), line(brush_id, 2)]));

    let page = app
        .post("/checkout")
        .from("/cart")
        .with_session(seeded)
        .form(valid_form())
        .follow_redirects()
        .await;

    page.assert_ok()
        .assert_inertia()
        .component("Store/Cart")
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

    response
        .assert_redirect_to("/cart")
        .assert_session_where("cart", cart_is(vec![line(product.id, 3)]));

    let page = app
        .post("/checkout")
        .from("/cart")
        .with_session(seeded)
        .form(valid_form())
        .follow_redirects()
        .await;

    page.assert_ok()
        .assert_inertia()
        .component("Store/Cart")
        .equals("cart.0.quantity", 3)
        .flash("error", "Only 2 left in stock for Enamel Camp Mug.");

    app.assert_database_count("orders", 0).await;
    app.assert_database_count("order_items", 0).await;
    Ok(())
}

#[laravel::test]
async fn checkout_rejects_a_zero_quantity_cart_line(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;

    app.post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 0)]))
        .form(valid_form())
        .await
        .assert_redirect_to("/cart")
        .assert_session_where("cart", cart_is(vec![line(product.id, 0)]));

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

    response.assert_redirect_to("/cart").assert_session_where(
        "cart",
        cart_is(vec![line(mug.id, 1), line(brush.id, 5), line(socks.id, 2)]),
    );

    let page = app
        .post("/checkout")
        .from("/cart")
        .with_session(seeded)
        .form(valid_form())
        .follow_redirects()
        .await;

    page.assert_ok()
        .assert_inertia()
        .component("Store/Cart")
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

    second.assert_redirect_to("/cart").assert_session_missing("cart");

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

    app.post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(mug.id, 2), line(brush.id, 1)]))
        .form(valid_form())
        .await
        .assert_redirect();

    let order = Order::query().first().await?.expect("checkout creates an order");
    let path = format!("/orders/{}", order.id);

    for _ in 0..2 {
        app.get(path.as_str())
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

    app.post("/checkout")
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .form(valid_form())
        .await
        .assert_redirect();

    let order = Order::query().first().await?.expect("checkout creates an order");
    product.delete().await?;

    app.get(format!("/orders/{}", order.id))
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
