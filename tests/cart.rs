use app::http::handlers::store::CartLine;
use app::models::Product;
use laravel::model::{create, update};
use laravel::testing::prelude::*;
use serde_json::json;

fn line(product_id: u64, quantity: u32) -> CartLine {
    CartLine { product_id, quantity }
}

/// Seeds a cart through the legacy session key. The database cart's
/// migration bridge imports these lines on the next request, which is also
/// how a real pre-database session gets upgraded.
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
    let origin = format!("/products/{}", product.slug);

    app.post(format!("/cart/items/{}", product.slug))
        .from(&origin)
        .await
        .assert_redirect_back();

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 1 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn adding_the_same_product_again_increments_its_quantity(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;

    app.post(format!("/cart/items/{}", product.slug))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .await
        .assert_redirect_back();

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 2 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn adding_a_product_flashes_a_confirmation_and_updates_the_shared_count(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 5).await?;
    let origin = format!("/products/{}", product.slug);

    app.post(format!("/cart/items/{}", product.slug))
        .from(&origin)
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Show")
        .equals("cart.count", 1)
        .flash("toast", "Enamel Camp Mug added to your cart.");

    Ok(())
}

#[laravel::test]
async fn adding_a_sold_out_product_is_blocked(app: Application) -> laravel::Result<()> {
    let product = create_product("Desk Brush", "desk-brush", 1800, 0).await?;
    let origin = format!("/products/{}", product.slug);

    let response = app
        .post(format!("/cart/items/{}", product.slug))
        .from(&origin)
        .follow_redirects()
        .await;

    response.assert_ok().assert_session_missing("cart");
    response
        .assert_inertia()
        .component("Store/Show")
        .equals("cart.count", 0)
        .flash("error", "Sold out — Desk Brush is not available right now.");

    app.assert_database_count("cart_items", 0).await;

    Ok(())
}

#[laravel::test]
async fn adding_at_the_stock_ceiling_is_blocked(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 2).await?;

    let response = app
        .post(format!("/cart/items/{}", product.slug))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .follow_redirects()
        .await;

    response
        .assert_ok()
        .assert_inertia()
        .component("Store/Cart")
        .flash("error", "You can pack up to 2 of Enamel Camp Mug.");

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 2 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn adding_at_the_hard_cap_of_99_is_blocked_even_with_deep_stock(app: Application) -> laravel::Result<()> {
    // 99 is the ceiling for every quantity path; deep stock must not lift it.
    let product = create_product("Warehouse Mug", "warehouse-mug", 2400, 200).await?;

    app.post(format!("/cart/items/{}", product.slug))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 99)]))
        .follow_redirects()
        .await
        .assert_ok()
        .assert_inertia()
        .flash("error", "You can pack up to 99 of Warehouse Mug.");

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 99 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn adding_a_missing_product_returns_404(app: Application) {
    app.post("/cart/items/no-such-slug").from("/").await.assert_not_found();
}

#[laravel::test]
async fn concurrent_adds_to_one_cart_are_not_lost(app: Application) -> laravel::Result<()> {
    // Regression for the session cart's lost-update race: two parallel adds
    // to the same session used to leave one unit behind, because the session
    // is saved per-response. The database cart serialises on its anchor row.
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    // Establish one session, then fire both adds through it.
    let opened = app.get("/").await;

    let first = app
        .post(format!("/cart/items/{}", product.slug))
        .from("/")
        .with_cookies_from(&opened);
    let second = app
        .post(format!("/cart/items/{}", product.slug))
        .from("/")
        .with_cookies_from(&opened);

    let (a, b) = tokio::join!(first, second);
    a.assert_redirect_back();
    b.assert_redirect_back();

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 2 }))
        .await;

    Ok(())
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
        .has_count("cart.items", 1)
        .equals("cart.items.0.product_id", product.id)
        .equals("cart.items.0.name", "Enamel Camp Mug")
        .equals("cart.items.0.slug", "enamel-camp-mug")
        .equals("cart.items.0.price_cents", 2400)
        .equals("cart.items.0.stock", 10)
        .equals("cart.items.0.quantity", 2)
        .equals("cart.items.0.line_total_cents", 4800)
        .equals("cart.subtotal", 4800)
        .equals("cart.count", 2);

    Ok(())
}

#[laravel::test]
async fn show_renders_an_empty_cart(app: Application) {
    app.get("/cart")
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Cart")
        .has_count("cart.items", 0)
        .equals("cart.subtotal", 0)
        .equals("cart.count", 0);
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
        .equals("cart.items.0.price_cents", 1500)
        .equals("cart.items.0.line_total_cents", 3000)
        .equals("cart.subtotal", 3000);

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
        .assert_inertia()
        .component("Store/Cart")
        .has_count("cart.items", 1)
        .equals("cart.items.0.product_id", kept.id)
        .equals("cart.subtotal", 2400)
        .equals("cart.count", 1);

    app.assert_database_has("cart_items", json!({ "product_id": kept.id, "quantity": 1 }))
        .await;
    app.assert_database_missing("cart_items", json!({ "product_id": deleted_id }))
        .await;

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
        .has_count("cart.items", 0)
        .equals("cart.subtotal", 0)
        .equals("cart.count", 0);

    app.assert_database_count("cart_items", 0).await;

    Ok(())
}

#[laravel::test]
async fn updating_a_line_sets_its_quantity(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    app.post(format!("/cart/items/{}/update", product.slug))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(json!({ "quantity": 4 }))
        .await
        .assert_redirect_back();

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 4 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn updating_a_line_accepts_the_stock_ceiling(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 3).await?;

    app.post(format!("/cart/items/{}/update", product.slug))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .form(json!({ "quantity": 3 }))
        .await
        .assert_redirect_back();

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 3 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn updating_rejects_quantities_outside_the_allowed_range(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    // Establish the cart in the database first: a request whose validation
    // fails never reaches the handler, so the cart must already exist.
    let opened = app
        .get("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .await;

    for quantity in [0, 100, -1] {
        app.post(format!("/cart/items/{}/update", product.slug))
            .from("/cart")
            .with_cookies_from(&opened)
            .form(json!({ "quantity": quantity }))
            .await
            .assert_redirect_back_with_errors(&["quantity"]);

        app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 2 }))
            .await;
    }

    Ok(())
}

#[laravel::test]
async fn updating_rejects_a_quantity_above_the_live_stock(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 3).await?;

    let opened = app
        .get("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .await;

    app.post(format!("/cart/items/{}/update", product.slug))
        .from("/cart")
        .with_cookies_from(&opened)
        .form(json!({ "quantity": 4 }))
        .await
        .assert_redirect_back_with_errors(&["quantity"]);

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 1 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn updating_rejects_a_quantity_that_is_not_a_number(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    let opened = app
        .get("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .await;

    app.post(format!("/cart/items/{}/update", product.slug))
        .from("/cart")
        .with_cookies_from(&opened)
        .form(json!({ "quantity": "abc" }))
        .await
        .assert_redirect_back_with_errors(&["quantity"]);

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 2 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn updating_a_line_that_is_not_in_the_cart_flashes_an_error(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    let response = app
        .post(format!("/cart/items/{}/update", product.slug))
        .from("/cart")
        .form(json!({ "quantity": 2 }))
        .follow_redirects()
        .await;

    response.assert_ok().assert_session_missing("cart");
    response
        .assert_inertia()
        .component("Store/Cart")
        .flash("error", "That item is no longer in your cart.");

    app.assert_database_count("cart_items", 0).await;

    Ok(())
}

#[laravel::test]
async fn updating_a_missing_product_returns_404(app: Application) {
    app.post("/cart/items/no-such-slug/update")
        .from("/cart")
        .form(json!({ "quantity": 1 }))
        .await
        .assert_not_found();
}

#[laravel::test]
async fn removing_a_line_keeps_the_other_lines(app: Application) -> laravel::Result<()> {
    let mug = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;
    let brush = create_product("Desk Brush", "desk-brush", 1800, 4).await?;

    app.post(format!("/cart/items/{}/remove", brush.slug))
        .from("/cart")
        .with_session(session_cart(&[line(mug.id, 1), line(brush.id, 2)]))
        .await
        .assert_redirect_back();

    app.assert_database_has("cart_items", json!({ "product_id": mug.id, "quantity": 1 }))
        .await;
    app.assert_database_missing("cart_items", json!({ "product_id": brush.id }))
        .await;

    Ok(())
}

#[laravel::test]
async fn removing_the_last_line_empties_the_cart(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    app.post(format!("/cart/items/{}/remove", product.slug))
        .from("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .await
        .assert_redirect_back()
        .assert_session_missing("cart");

    app.assert_database_count("cart_items", 0).await;

    Ok(())
}

#[laravel::test]
async fn removing_a_line_that_is_not_in_the_cart_is_harmless(app: Application) -> laravel::Result<()> {
    let mug = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;
    let brush = create_product("Desk Brush", "desk-brush", 1800, 4).await?;

    app.post(format!("/cart/items/{}/remove", brush.slug))
        .from("/cart")
        .with_session(session_cart(&[line(mug.id, 1)]))
        .await
        .assert_redirect_back();

    app.assert_database_has("cart_items", json!({ "product_id": mug.id, "quantity": 1 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn removing_a_missing_product_returns_404(app: Application) {
    app.post("/cart/items/no-such-slug/remove")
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
        .equals("cart.count", 5);

    Ok(())
}

#[laravel::test]
async fn restoring_a_removed_line_recreates_it_at_its_previous_quantity(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    // Establish the cart, remove the line, then undo via the restore command.
    let opened = app
        .get("/cart")
        .with_session(session_cart(&[line(product.id, 3)]))
        .await;

    app.post(format!("/cart/items/{}/remove", product.slug))
        .from("/cart")
        .with_cookies_from(&opened)
        .await
        .assert_redirect_back();

    app.assert_database_count("cart_items", 0).await;

    app.post(format!("/cart/items/{}/restore", product.slug))
        .from("/cart")
        .with_cookies_from(&opened)
        .form(json!({ "quantity": 3 }))
        .await
        .assert_redirect_back();

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 3 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn restoring_clamps_to_live_stock_when_it_dropped_after_the_removal(app: Application) -> laravel::Result<()> {
    let mut product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    let opened = app
        .get("/cart")
        .with_session(session_cart(&[line(product.id, 4)]))
        .await;

    app.post(format!("/cart/items/{}/remove", product.slug))
        .from("/cart")
        .with_cookies_from(&opened)
        .await
        .assert_redirect_back();

    // Stock dropped to 2 while the line was removed; the undo restores what
    // can actually be packed, never more.
    update!(product { stock: 2 }).await?;

    app.post(format!("/cart/items/{}/restore", product.slug))
        .from("/cart")
        .with_cookies_from(&opened)
        .form(json!({ "quantity": 4 }))
        .await
        .assert_redirect_back();

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 2 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn restoring_a_line_that_still_exists_sets_its_quantity(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    let opened = app
        .get("/cart")
        .with_session(session_cart(&[line(product.id, 1)]))
        .await;

    app.post(format!("/cart/items/{}/restore", product.slug))
        .from("/cart")
        .with_cookies_from(&opened)
        .form(json!({ "quantity": 5 }))
        .await
        .assert_redirect_back();

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 5 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn updating_clamps_a_decrease_that_sits_above_live_stock(app: Application) -> laravel::Result<()> {
    let mut product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;
    update!(product { stock: 3 }).await?;

    let opened = app
        .get("/cart")
        .with_session(session_cart(&[line(product.id, 10)]))
        .await;

    // Stock dropped under a filled line: asking for 9 (still above the cap)
    // is a decrease, so it must land on the cap — never bounce back rejected.
    app.post(format!("/cart/items/{}/update", product.slug))
        .from("/cart")
        .with_cookies_from(&opened)
        .form(json!({ "quantity": 9 }))
        .await
        .assert_redirect_back();

    app.get("/cart")
        .with_cookies_from(&opened)
        .await
        .assert_ok()
        .assert_inertia()
        .flash("toast", "Stock changed — set to the 3 we can pack.");

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 3 }))
        .await;

    Ok(())
}

#[laravel::test]
async fn restoring_an_existing_line_at_zero_stock_removes_it_with_a_sold_out_flash(
    app: Application,
) -> laravel::Result<()> {
    let mut product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 4).await?;
    update!(product { stock: 0 }).await?;

    let opened = app
        .get("/cart")
        .with_session(session_cart(&[line(product.id, 2)]))
        .await;

    // Undoing a removal of a good that sold out in between: the undo cannot
    // restore anything, so the stuck line is removed and the flash says why
    // — never a 500 from a zero-quantity write.
    app.post(format!("/cart/items/{}/restore", product.slug))
        .from("/cart")
        .with_cookies_from(&opened)
        .form(json!({ "quantity": 2 }))
        .await
        .assert_redirect_back();

    app.get("/cart")
        .with_cookies_from(&opened)
        .await
        .assert_ok()
        .assert_inertia()
        .flash("error", "Sold out — Enamel Camp Mug is not available right now.");

    app.assert_database_missing("cart_items", json!({ "product_id": product.id }))
        .await;

    Ok(())
}

#[laravel::test]
async fn a_legacy_cart_import_retry_is_idempotent(app: Application) -> laravel::Result<()> {
    let product = create_product("Enamel Camp Mug", "enamel-camp-mug", 2400, 10).await?;

    // A session still carrying the legacy cart visits twice: the first
    // request imports it, the second must not duplicate anything.
    let legacy = session_cart(&[line(product.id, 2)]);

    app.get("/cart").with_session(legacy.clone()).await.assert_ok();
    app.get("/cart").with_session(legacy).await.assert_ok();

    app.assert_database_has("cart_items", json!({ "product_id": product.id, "quantity": 2 }))
        .await;

    Ok(())
}
