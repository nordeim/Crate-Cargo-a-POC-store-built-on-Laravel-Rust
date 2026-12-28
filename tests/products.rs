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

#[laravel::test]
async fn a_deep_linked_filter_state_arrives_as_the_page_props(app: Application) -> laravel::Result<()> {
    create_products_for_filtering().await?;

    // The server parses the query string into the filters prop, so SSR
    // renders the filtered view instead of flashing the full catalog until
    // JavaScript catches up (audit F-13).
    app.get("/?q=mug&sort=low&stock=1")
        .await
        .assert_ok()
        .assert_inertia()
        .satisfies("filters", |filters: Value| {
            filters["query"] == "mug" && filters["sort"] == "low" && filters["inStock"] == true
        });

    // Lenient by design: an unknown sort falls back, and missing params
    // default — a bookmark must never 400.
    app.get("/?sort=bogus")
        .await
        .assert_ok()
        .assert_inertia()
        .satisfies("filters", |filters: Value| {
            filters["sort"] == "featured" && filters["query"] == "" && filters["inStock"] == false
        });

    Ok(())
}

async fn create_products_for_filtering() -> laravel::Result<()> {
    for (name, slug, stock) in [
        ("Enamel Camp Mug", "enamel-camp-mug", 17),
        ("Field Notes No. 1", "field-notes-no-1", 0),
    ] {
        create!(Product {
            name,
            slug,
            description: "d",
            price_cents: 900,
            stock,
            image_url: None::<String>,
        })
        .await?;
    }

    Ok(())
}

#[laravel::test]
async fn the_sitemap_lists_the_catalog_and_every_product(app: Application) -> laravel::Result<()> {
    create!(Product {
        name: "Enamel Camp Mug",
        slug: "enamel-camp-mug",
        description: "d",
        price_cents: 2400,
        stock: 5,
        image_url: None::<String>,
    })
    .await?;

    let response = app.get("/sitemap.xml").await;

    response.assert_ok();

    let content_type = response.header("content-type").unwrap_or_default().to_owned();
    let body = response.text();

    assert!(
        content_type.contains("application/xml"),
        "sitemap content-type: {content_type}"
    );

    assert!(
        body.contains("<urlset"),
        "not a sitemap: starts with {}",
        &body[..body.len().min(40)]
    );
    assert!(body.contains("/products/enamel-camp-mug"), "product URLs are missing");

    Ok(())
}

#[laravel::test]
async fn every_response_carries_the_security_headers(app: Application) -> laravel::Result<()> {
    let response = app.get("/").await;
    response.assert_ok();

    for (name, expected) in [
        ("content-security-policy", "default-src 'self'"),
        ("strict-transport-security", "max-age=31536000"),
        ("referrer-policy", "strict-origin-when-cross-origin"),
    ] {
        let value = response.header(name).unwrap_or_default().to_owned();

        assert!(value.contains(expected), "missing or wrong {name}: {value}");
    }

    Ok(())
}

#[laravel::test]
async fn meta_descriptions_never_cut_a_word_in_half(app: Application) -> laravel::Result<()> {
    // A description whose 155-byte boundary lands mid-word: the truncation
    // must back off to the last full word (audit F-20).
    let long = format!(
        "{}{}",
        "packs small and lasts a long time in daily use at the dock and on the trail ".repeat(4),
        "durability."
    );

    create!(Product {
        name: "Field Notes No. 1",
        slug: "field-notes-no-1",
        description: long.clone(),
        price_cents: 400,
        stock: 9,
        image_url: None::<String>,
    })
    .await?;

    let body = app.get("/products/field-notes-no-1").await.text();
    let description_start = body
        .find("name=\"description\" content=\"")
        .expect("description meta tag")
        + "name=\"description\" content=\"".len();
    let content = &body[description_start..];
    let end = content.find('"').expect("closing quote");
    let description = content[..end].to_owned();

    assert!(description.ends_with('…'), "truncated: {description}");
    assert!(
        !description
            .trim_end_matches('…')
            .ends_with(['a', 'e', 'i', 'o', 'u', 't', 'n', 's', 'r'])
            || !long.contains(description.trim_end_matches('…')),
        "description must end at a word boundary: {description}"
    );

    Ok(())
}
