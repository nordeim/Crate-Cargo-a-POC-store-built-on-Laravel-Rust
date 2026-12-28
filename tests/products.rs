use app::models::Product;
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::Value;

fn ids_in_order(products: &[Value]) -> Vec<u64> {
    products
        .iter()
        .filter_map(|product| product.get("id").and_then(Value::as_u64))
        .collect()
}

#[laravel::test]
async fn catalog_lists_products_in_ascending_id_order(app: Application) -> laravel::Result<()> {
    let first = create!(Product {
        name: "Zebra Lantern",
        slug: "zebra-lantern",
        description: "Created first, sorts last by name.",
        price_cents: 1900,
        stock: 4,
        image_url: None::<String>,
    })
    .await?;
    let second = create!(Product {
        name: "Apple Corer",
        slug: "apple-corer",
        description: "Created second, sorts first by name.",
        price_cents: 900,
        stock: 7,
        image_url: None::<String>,
    })
    .await?;
    let third = create!(Product {
        name: "Mango Slicer",
        slug: "mango-slicer",
        description: "Created third.",
        price_cents: 1400,
        stock: 2,
        image_url: None::<String>,
    })
    .await?;

    app.get("/")
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Index")
        .has_count("products", 3)
        .satisfies("products", |products: Vec<Value>| {
            ids_in_order(&products) == [first.id, second.id, third.id]
        });

    Ok(())
}

#[laravel::test]
async fn empty_catalog_renders_with_an_empty_products_prop(app: Application) {
    app.get("/")
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Index")
        .has_count("products", 0);
}

#[laravel::test]
async fn show_renders_the_product_props(app: Application) -> laravel::Result<()> {
    let product = create!(Product {
        name: "Enamel Camp Mug",
        slug: "enamel-camp-mug",
        description: "A twelve-ounce enamel mug with a rolled rim.",
        price_cents: 2400,
        stock: 18,
        image_url: "/images/products/enamel-camp-mug.webp",
    })
    .await?;

    app.get(format!("/products/{}", product.slug))
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Show")
        .equals("product.id", product.id)
        .equals("product.name", "Enamel Camp Mug")
        .equals("product.slug", "enamel-camp-mug")
        .equals("product.description", "A twelve-ounce enamel mug with a rolled rim.")
        .equals("product.price_cents", 2400)
        .equals("product.stock", 18)
        .equals("product.image_url", "/images/products/enamel-camp-mug.webp")
        .missing("products");

    Ok(())
}

#[laravel::test]
async fn show_returns_404_for_a_missing_product(app: Application) {
    app.get("/products/no-such-slug").await.assert_not_found();
}

#[laravel::test]
async fn catalog_includes_a_sold_out_product_and_a_product_without_an_image(app: Application) -> laravel::Result<()> {
    let sold_out = Product::factory().out_of_stock().create().await?;
    let no_image = Product::factory().without_image().create().await?;

    app.get("/")
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Index")
        .has_count("products", 2)
        .satisfies("products", |products: Vec<Value>| {
            let sold_out_prop = products
                .iter()
                .find(|product| product["id"] == sold_out.id)
                .expect("sold out product is present");
            let no_image_prop = products
                .iter()
                .find(|product| product["id"] == no_image.id)
                .expect("product without an image is present");

            sold_out_prop["stock"] == 0
                && sold_out_prop["image_url"].is_string()
                && no_image_prop["image_url"].is_null()
                && no_image_prop["stock"].as_u64().is_some_and(|stock| stock > 0)
        });

    Ok(())
}

#[laravel::test]
async fn removed_scaffold_and_unknown_web_routes_return_404(app: Application) {
    app.get("/api/version").await.assert_not_found();
    app.get("/no-such-page").await.assert_not_found();
}
