use app::models::{Order, OrderItem, Product};
use laravel::model::create;
use laravel::testing::prelude::*;

#[laravel::test]
async fn product_factory_creates_a_row_with_valid_defaults(app: Application) -> laravel::Result<()> {
    let product = Product::factory().create().await?;

    assert!(product.id > 0);
    assert!(!product.name.is_empty());
    assert!(!product.slug.is_empty());
    assert!(!product.description.is_empty());
    assert!((800..=9000).contains(&product.price_cents));
    assert!(product.stock > 0);
    assert!(
        product
            .image_url
            .as_deref()
            .is_some_and(|url| url.starts_with("/images/products/"))
    );

    app.assert_database_has(
        "products",
        json!({
            "id": product.id,
            "slug": product.slug,
            "price_cents": product.price_cents,
            "stock": product.stock,
        }),
    )
    .await;

    Ok(())
}

#[laravel::test]
async fn product_factory_creates_multiple_distinct_rows(app: Application) -> laravel::Result<()> {
    let products = Product::factory().count(3).create().await?;

    assert_eq!(products.len(), 3);
    let mut slugs: Vec<&str> = products.iter().map(|product| product.slug.as_str()).collect();
    slugs.sort_unstable();
    slugs.dedup();
    assert_eq!(slugs.len(), 3);

    app.assert_database_count("products", 3).await;
    Ok(())
}

#[laravel::test]
async fn product_factory_out_of_stock_state_sets_stock_to_zero(app: Application) -> laravel::Result<()> {
    let product = Product::factory().out_of_stock().create().await?;

    assert_eq!(product.stock, 0);
    app.assert_database_has("products", json!({ "id": product.id, "stock": 0 }))
        .await;
    Ok(())
}

#[laravel::test]
async fn product_factory_without_image_state_clears_image_url(app: Application) -> laravel::Result<()> {
    let product = Product::factory().without_image().create().await?;

    assert_eq!(product.image_url, None);
    app.assert_database_has("products", json!({ "id": product.id, "image_url": null }))
        .await;
    Ok(())
}

#[laravel::test]
async fn product_columns_round_trip_bigint_cents_and_unsigned_stock(app: Application) -> laravel::Result<()> {
    let product = create!(Product {
        name: "Sample Product",
        slug: "sample-product",
        description: "A sample product.",
        price_cents: 5_000_000_000_i64,
        stock: 40,
        image_url: None::<String>,
    })
    .await?;

    assert_eq!(product.price_cents, 5_000_000_000);
    assert_eq!(product.stock, 40);

    app.assert_database_has(
        "products",
        json!({ "id": product.id, "price_cents": 5_000_000_000_i64, "stock": 40 }),
    )
    .await;
    Ok(())
}

#[laravel::test]
async fn order_defaults_status_to_pending(app: Application) -> laravel::Result<()> {
    let order = create!(Order {
        customer_name: "Ada Lovelace",
        customer_email: "ada@example.com",
        total_cents: 4200,
    })
    .await?;

    assert_eq!(order.status, "pending");
    app.assert_database_has(
        "orders",
        json!({ "id": order.id, "status": "pending", "total_cents": 4200 }),
    )
    .await;
    Ok(())
}

#[laravel::test]
async fn deleting_a_product_keeps_the_order_item_snapshot(app: Application) -> laravel::Result<()> {
    let product = Product::factory().create().await?;
    let product_name = product.name.clone();
    let price_cents = product.price_cents;

    let order = create!(Order {
        customer_name: "Ada Lovelace",
        customer_email: "ada@example.com",
        total_cents: price_cents,
    })
    .await?;
    let item = create!(OrderItem {
        order_id: order.id,
        product_id: Some(product.id),
        product_name: &product_name,
        unit_price_cents: price_cents,
        quantity: 1,
        line_total_cents: price_cents,
    })
    .await?;

    product.delete().await?;

    let item = OrderItem::find(item.id)
        .await?
        .expect("order item survives product deletion");
    assert_eq!(item.product_id, None);
    assert_eq!(item.product_name, product_name);
    assert_eq!(item.unit_price_cents, price_cents);

    app.assert_database_has(
        "order_items",
        json!({
            "id": item.id,
            "order_id": order.id,
            "product_id": null,
            "product_name": product_name,
        }),
    )
    .await;
    Ok(())
}

#[laravel::test]
async fn deleting_an_order_cascades_to_its_order_items(app: Application) -> laravel::Result<()> {
    let order = create!(Order {
        customer_name: "Ada Lovelace",
        customer_email: "ada@example.com",
        total_cents: 1800,
    })
    .await?;
    create!(OrderItem {
        order_id: order.id,
        product_id: None::<u64>,
        product_name: "Field Notes No. 1",
        unit_price_cents: 1800,
        quantity: 1,
        line_total_cents: 1800,
    })
    .await?;

    order.delete().await?;

    app.assert_database_empty("order_items").await;
    Ok(())
}

#[laravel::test]
async fn database_rejects_values_that_violate_domain_constraints(app: Application) -> laravel::Result<()> {
    // The CHECK constraints back the typed models for every other writer:
    // negative money, negative stock and non-positive quantities cannot be
    // persisted even by direct inserts.
    let negative_total = create!(Order {
        customer_name: "Ada Lovelace",
        customer_email: "ada@example.com",
        total_cents: -1,
    })
    .await;
    assert!(negative_total.is_err());

    let negative_price = create!(Product {
        name: "Impossible Mug",
        slug: "impossible-mug",
        description: "A price below zero cannot exist.",
        price_cents: -100,
        stock: 5,
        image_url: None::<String>,
    })
    .await;
    assert!(negative_price.is_err());

    let order = create!(Order {
        customer_name: "Ada Lovelace",
        customer_email: "ada@example.com",
        total_cents: 100,
    })
    .await?;

    let zero_quantity = create!(OrderItem {
        order_id: order.id,
        product_id: None,
        product_name: "Enamel Camp Mug",
        unit_price_cents: 100,
        quantity: 0,
        line_total_cents: 0,
    })
    .await;
    assert!(zero_quantity.is_err());

    // The valid order from above is the only one that persisted.
    app.assert_database_count("orders", 1).await;

    Ok(())
}

#[laravel::test]
async fn pruning_removes_only_carts_idle_past_the_retention(app: Application) -> laravel::Result<()> {
    use app::http::handlers::store::cart;
    use app::models::Cart;
    use laravel::time::{Dates, ToSpan};

    // A cart that has been idle for far too long.
    let stale = create!(Cart {
        session_id: "stale-session",
        last_activity_at: laravel::now().timestamp(),
    })
    .await?;

    // Age it past the retention window, then create the fresh one whose
    // activity stamp is recent.
    app.travel(60_i64.days());

    let fresh = create!(Cart {
        session_id: "fresh-session",
        last_activity_at: laravel::now().timestamp(),
    })
    .await?;

    let cutoff = laravel::now().minus(30_i64.days()).timestamp();
    let removed = cart::prune_stale(cutoff, 500).await?;

    assert_eq!(removed, 1, "only the idle cart is pruned");
    assert!(Cart::find(fresh.id).await?.is_some(), "the fresh cart survives");
    assert!(Cart::find(stale.id).await?.is_none(), "the idle cart is gone");

    Ok(())
}

#[laravel::test]
async fn pruning_is_bounded_by_the_batch_limit(app: Application) -> laravel::Result<()> {
    use app::http::handlers::store::cart;
    use app::models::Cart;
    use laravel::time::{Dates, ToSpan};

    let mut stale_ids = Vec::new();
    for i in 0..5 {
        let cart = create!(Cart {
            session_id: format!("stale-{i}"),
            last_activity_at: laravel::now().timestamp(),
        })
        .await?;
        stale_ids.push(cart.id);
    }

    app.travel(60_i64.days());

    let cutoff = laravel::now().minus(30_i64.days()).timestamp();
    let removed = cart::prune_stale(cutoff, 2).await?;

    assert_eq!(removed, 2, "the sweep removes at most `limit` carts");
    assert_eq!(
        Cart::query().filter(Cart::session_id.like("stale-%")).count().await?,
        3,
        "the rest wait for the next run"
    );

    Ok(())
}
