use app::http::handlers::store::CartLine;
use app::models::Product;
use laravel::model::{create, update};
use laravel::testing::prelude::*;
use serde_json::json;

fn line(product_id: u64, quantity: u32) -> CartLine {
    CartLine { product_id, quantity }
}

fn cart_is(expected: Vec<CartLine>) -> impl FnOnce(Vec<CartLine>) -> bool {
    move |cart| cart == expected
}

fn session_cart(lines: &[CartLine]) -> serde_json::Value {
    json!({ "cart": lines })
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
async fn adding_a_product_creates_a_cart_line(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;
    let origin = format!("/products/{}", product.id);

    app.post(format!("/cart/items/{}", product.id))
        .from(&origin)
        .await
        .assert_redirect_back()
        .assert_session_where("cart", cart_is(vec![line(product.id, 1)]));

    Ok(())
}

#[laravel::test]
async fn adding_the_same_product_again_increments_its_quantity(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;

    app.post(format!("/cart/items/{}", product.id))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .await
        .assert_redirect_back()
        .assert_session_where("cart", cart_is(vec![line(product.id, 2)]));

    Ok(())
}

#[laravel::test]
async fn adding_a_product_flashes_a_confirmation_and_updates_the_shared_count(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;
    let origin = format!("/products/{}", product.id);

    app.post(format!("/cart/items/{}", product.id))
        .from(&origin)
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Show")
        .equals("cartCount", 1)
        .flash("toast", "Enamel Camp Mug added to your cart.");

    Ok(())
}

#[laravel::test]
async fn adding_a_sold_out_product_is_blocked(app: Application) -> laravel::Result<()> {
    let product = create_product("Desk Brush", "desk-brush", 1800, 0).await?;
    let origin = format!("/products/{}", product.id);

    let response = app
        .post(format!("/cart/items/{}", product.id))
        .from(&origin)
        .follow_redirects()
        .await;

    response.assert_ok().assert_session_missing("cart");
    response
        .assert_inertia()
        .component("Store/Show")
        .equals("cartCount", 0)
        .flash("error", "Sold out — Desk Brush is not available right now.");

    Ok(())
}

#[laravel::test]
async fn adding_at_the_stock_ceiling_is_blocked(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 2).await?;

    let response = app
        .post(format!("/cart/items/{}", product.id))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .follow_redirects()
        .await;

    response
        .assert_ok()
        .assert_session_where("cart", cart_is(vec![line(product.id, 2)]));
    response
        .assert_inertia()
        .component("Store/Cart")
        .flash("error", "Only 2 left in stock for Enamel Camp Mug.");

    Ok(())
}

#[laravel::test]
async fn adding_a_missing_product_returns_404(app: Application) {
    app.post("/cart/items/999999999").from("/").await.assert_not_found();
}

#[laravel::test]
async fn show_renders_live_cart_lines_and_subtotal(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    app.get("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Cart")
        .has_count("cart", 1)
        .equals("cart.0.product_id", product.id)
        .equals("cart.0.name", "Enamel Camp Mug")
        .equals("cart.0.slug", "enamel-camp-mug")
        .equals("cart.0.price_cents", 2400)
        .equals("cart.0.stock", 10)
        .equals("cart.0.quantity", 2)
        .equals("cart.0.line_total_cents", 4800)
        .equals("subtotal", 4800)
        .equals("cartCount", 2);

    Ok(())
}

#[laravel::test]
async fn show_renders_an_empty_cart(app: Application) {
    app.get("/cart")
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Cart")
        .has_count("cart", 0)
        .equals("subtotal", 0)
        .equals("cartCount", 0);
}

#[laravel::test]
async fn show_reflects_a_price_change_made_after_the_line_was_added(app: Application) -> laravel::Result<()> {
    let mut product = create_product("Enamel Camp Mug", "enamel-camp-mug", 1000, 10).await?;
    update!(product { price_cents: 1500 }).await?;

    app.get("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .await
        .assert_ok()
        .assert_inertia()
        .equals("cart.0.price_cents", 1500)
        .equals("cart.0.line_total_cents", 3000)
        .equals("subtotal", 3000);

    Ok(())
}

#[laravel::test]
async fn show_drops_a_line_whose_product_was_deleted(app: Application) -> laravel::Result<()> {
    let kept = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;
    let deleted = create_product("Desk Brush", "desk-brush", 1800, 4).await?;
    let deleted_id = deleted.id;
    deleted.delete().await?;

    let response = app
        .get("/cart")
        .with_session(session_cart(&[line(kept.id, 1), line(deleted_id, 3)]))
        .await;

    response
        .assert_ok()
        .assert_session_where("cart", cart_is(vec![line(kept.id, 1)]));
    response
        .assert_inertia()
        .component("Store/Cart")
        .has_count("cart", 1)
        .equals("cart.0.product_id", kept.id)
        .equals("subtotal", 2400)
        .equals("cartCount", 1);

    Ok(())
}

#[laravel::test]
async fn show_clears_the_cart_when_every_product_was_deleted(app: Application) -> laravel::Result<()> {
    let deleted = create_product("Desk Brush", "desk-brush", 1800, 4).await?;
    let deleted_id = deleted.id;
    deleted.delete().await?;

    app.get("/cart")
        .with_session(session_cart(&[line(deleted_id, 2)]))
        .await
        .assert_ok()
        .assert_session_missing("cart")
        .assert_inertia()
        .component("Store/Cart")
        .has_count("cart", 0)
        .equals("subtotal", 0)
        .equals("cartCount", 0);

    Ok(())
}

#[laravel::test]
async fn updating_a_line_sets_its_quantity(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    app.post(format!("/cart/items/{}/update", product.id))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(json!({ "quantity": 4 }))
        .await
        .assert_redirect_back()
        .assert_session_where("cart", cart_is(vec![line(product.id, 4)]));

    Ok(())
}

#[laravel::test]
async fn updating_a_line_accepts_the_stock_ceiling(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 3).await?;

    app.post(format!("/cart/items/{}/update", product.id))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(json!({ "quantity": 3 }))
        .await
        .assert_redirect_back()
        .assert_session_where("cart", cart_is(vec![line(product.id, 3)]));

    Ok(())
}

#[laravel::test]
async fn updating_rejects_quantities_outside_the_allowed_range(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    for quantity in [0, 100, -1] {
        app.post(format!("/cart/items/{}/update", product.id))
            .from("/cart")
            .with_session(session_cart(&[line(product.id, 2)]))
            .form(json!({ "quantity": quantity }))
            .await
            .assert_redirect_back_with_errors(&["quantity"])
            .assert_session_where("cart", cart_is(vec![line(product.id, 2)]));
    }

    Ok(())
}

#[laravel::test]
async fn updating_rejects_a_quantity_above_the_live_stock(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 3).await?;

    app.post(format!("/cart/items/{}/update", product.id))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(json!({ "quantity": 4 }))
        .await
        .assert_redirect_back_with_errors(&["quantity"])
        .assert_session_where("cart", cart_is(vec![line(product.id, 1)]));

    Ok(())
}

#[laravel::test]
async fn updating_rejects_a_quantity_that_is_not_a_number(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    app.post(format!("/cart/items/{}/update", product.id))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .form(json!({ "quantity": "abc" }))
        .await
        .assert_redirect_back_with_errors(&["quantity"])
        .assert_session_where("cart", cart_is(vec![line(product.id, 2)]));

    Ok(())
}

#[laravel::test]
async fn updating_a_line_that_is_not_in_the_cart_flashes_an_error(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    let response = app
        .post(format!("/cart/items/{}/update", product.id))
        .from("/cart")
        .form(json!({ "quantity": 2 }))
        .follow_redirects()
        .await;

    response.assert_ok().assert_session_missing("cart");
    response
        .assert_inertia()
        .component("Store/Cart")
        .flash("error", "That item is no longer in your cart.");

    Ok(())
}

#[laravel::test]
async fn updating_a_missing_product_returns_404(app: Application) {
    app.post("/cart/items/999999999/update")
        .from("/cart")
        .form(json!({ "quantity": 1 }))
        .await
        .assert_not_found();
}

#[laravel::test]
async fn removing_a_line_keeps_the_other_lines(app: Application) -> laravel::Result<()> {
    let mug = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;
    let brush = create_product("Desk Brush", "desk-brush", 1800, 4).await?;

    app.post(format!("/cart/items/{}/remove", brush.id))
        .from("/cart")
        .with_session(session_cart(&[line(mug.id, 1), line(brush.id, 2)]))
        .await
        .assert_redirect_back()
        .assert_session_where("cart", cart_is(vec![line(mug.id, 1)]));

    Ok(())
}

#[laravel::test]
async fn removing_the_last_line_clears_the_session_cart(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    app.post(format!("/cart/items/{}/remove", product.id))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .await
        .assert_redirect_back()
        .assert_session_missing("cart");

    Ok(())
}

#[laravel::test]
async fn removing_a_line_that_is_not_in_the_cart_is_harmless(app: Application) -> laravel::Result<()> {
    let mug = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;
    let brush = create_product("Desk Brush", "desk-brush", 1800, 4).await?;

    app.post(format!("/cart/items/{}/remove", brush.id))
        .from("/cart")
        .with_session(session_cart(&[line(mug.id, 1)]))
        .await
        .assert_redirect_back()
        .assert_session_where("cart", cart_is(vec![line(mug.id, 1)]));

    Ok(())
}

#[laravel::test]
async fn removing_a_missing_product_returns_404(app: Application) {
    app.post("/cart/items/999999999/remove")
        .from("/cart")
        .await
        .assert_not_found();
}

#[laravel::test]
async fn the_shared_cart_count_sums_every_line_on_a_catalog_page(app: Application) -> laravel::Result<()> {
    let mug = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;
    let brush = create_product("Desk Brush", "desk-brush", 1800, 4).await?;

    app.get("/")
        .with_session(session_cart(&[line(mug.id, 2), line(brush.id, 3)]))
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Index")
        .equals("cartCount", 5);

    Ok(())
}
