use std::path::{Path, PathBuf};

use app::models::Product;
use app::seeders;
use laravel::testing::prelude::*;

fn public_path(root_relative_url: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("public")
        .join(root_relative_url.trim_start_matches('/'))
}

#[laravel::test]
async fn store_seeder_creates_the_catalogue_in_a_stable_order(app: Application) -> laravel::Result<()> {
    app.seed(seeders::store).await;

    app.assert_database_count("products", 6).await;

    let products = Product::query().order_by(Product::id).get().await?;
    let catalogue: Vec<(&str, &str, i64, u32)> = products
        .iter()
        .map(|product| {
            (
                product.name.as_str(),
                product.slug.as_str(),
                product.price_cents,
                product.stock,
            )
        })
        .collect();

    assert_eq!(
        catalogue,
        [
            ("Field Notes No. 1", "field-notes-no-1", 1800, 40),
            ("Enamel Camp Mug", "enamel-camp-mug", 2400, 18),
            ("Canvas Utility Tote", "canvas-utility-tote", 4800, 12),
            ("Brass Key Clip", "brass-key-clip", 1200, 60),
            ("Wool Blend Socks", "wool-blend-socks", 1600, 24),
            ("Desk Brush", "desk-brush", 2000, 0),
        ]
    );

    Ok(())
}

#[laravel::test]
async fn store_seeder_includes_a_sold_out_product_and_every_line_has_a_photo(app: Application) -> laravel::Result<()> {
    app.seed(seeders::store).await;

    let sold_out = Product::query()
        .filter(Product::slug.eq("desk-brush"))
        .first_or_fail()
        .await?;
    assert_eq!(sold_out.name, "Desk Brush");
    assert_eq!(sold_out.stock, 0);

    // Every seeded line now carries its product photograph; the no-image
    // fallback is exercised by the factory's `without_image` state instead.
    for product in Product::query().get().await? {
        assert!(product.image_url.is_some(), "{} has no photo", product.slug);
    }

    Ok(())
}

#[laravel::test]
async fn seeded_image_urls_are_local_files_that_exist(app: Application) -> laravel::Result<()> {
    app.seed(seeders::store).await;

    let products = Product::query().order_by(Product::id).get().await?;
    let mut with_images = 0;

    for product in &products {
        let Some(image_url) = &product.image_url else {
            continue;
        };

        assert!(
            image_url.starts_with("/images/products/"),
            "{} has a non-local image URL: {image_url}",
            product.slug
        );
        assert!(
            public_path(image_url).is_file(),
            "missing image file for {}: {image_url}",
            product.slug
        );
        with_images += 1;
    }

    assert_eq!(with_images, 6);
    Ok(())
}

#[laravel::test]
async fn store_seeder_is_idempotent_when_run_twice(app: Application) -> laravel::Result<()> {
    seeders::store().await?;
    seeders::store().await?;

    app.assert_database_count("products", 6).await;
    Ok(())
}

#[laravel::test]
async fn default_database_seeder_delegates_to_store_without_seeding_users(app: Application) -> laravel::Result<()> {
    seeders::database().await?;

    app.assert_database_count("products", 6).await;
    app.assert_database_empty("users").await;
    Ok(())
}
