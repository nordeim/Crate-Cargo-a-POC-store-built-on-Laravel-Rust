use laravel::head::schema::{Availability, Offer, Product as ProductSchema};
use laravel::prelude::*;
use serde::{Deserialize, Serialize};
use laravel::head::{self, Head};
use laravel::http::Query;
use laravel::inertia::{self, Page, props};
use laravel::view::{View, data, view};
use laravel::config;

use crate::models::Product;

/// The catalog URL's filter state, parsed from the query string. Lenient by
/// design (bookmarked filters must never 400): unknown or missing values
/// fall back to the defaults, and the page renders the filtered view in
/// SSR — a deep link like /?q=mug no longer flashes the full catalog before
/// JavaScript applies the filters after hydration (audit F-13).
#[laravel::query]
#[derive(Serialize)]
pub struct CatalogQuery {
    #[default]
    q: String,
    #[default]
    sort: CatalogSort,
    // The client writes `stock=1` (filtersToUrl); booleans decode leniently
    // and fall back to false on anything else.
    #[default]
    stock: bool,
}

#[derive(Clone, Default, Deserialize, Serialize, Enum)]
#[serde(rename_all = "snake_case")]
enum CatalogSort {
    #[default]
    Featured,
    Low,
    High,
}

impl CatalogSort {
    fn as_str(&self) -> &'static str {
        match self {
            CatalogSort::Featured => "featured",
            CatalogSort::Low => "low",
            CatalogSort::High => "high",
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CatalogFilters {
    query: String,
    sort: &'static str,
    in_stock: bool,
}

pub async fn index(Query(query): Query<CatalogQuery>) -> laravel::Result<Page> {
    let products = Product::query().order_by(Product::id).get().await?;

    let filters = CatalogFilters {
        query: query.q.clone(),
        sort: query.sort.as_str(),
        in_stock: query.stock,
    };

    // The catalog's search engine entry: what the store is, not just that
    // it exists. The hero photograph doubles as the social preview.
    head::merge(
        Head::new()
            .title("The goods")
            .description(
                "Field notes, enamel mugs, canvas totes and other everyday goods — \
                 priced plainly, packed to last.",
            )
            .og_image(laravel::head::OgImage::new("/images/hero.webp").alt("A pine crate packed with the store's six goods")),
    );

    Ok(inertia::render(
        "Store/Index",
        props! { products, filters },
    ))
}

pub async fn show(product: Product) -> Page {
    // Rich-result metadata for the product: Open Graph for link previews
    // and JSON-LD so price and availability can appear in search listings.
    // The offer price is a display conversion of integer cents (SEO only —
    // money arithmetic stays in cents everywhere else). `as` is a lossless
    // i64→f64 widening.
    let price = product.price_cents as f64 / 100.0;

    head::merge(
        Head::new()
            .title(&product.name)
            .description(truncate_description(&product.description))
            .og_image(og_image(&product))
            .schema(
                ProductSchema::new()
                    .name(&product.name)
                    .description(truncate_description(&product.description))
                    .offers(
                        Offer::new()
                            .price(price)
                            .currency("USD")
                            .availability(if product.stock == 0 {
                                Availability::OutOfStock
                            } else {
                                Availability::InStock
                            }),
                    ),
            ),
    );

    inertia::render("Store/Show", props! { product })
}

/// The product photograph as a social preview, with a neutral fallback.
fn og_image(product: &Product) -> laravel::head::OgImage {
    let path = product
        .image_url
        .clone()
        .unwrap_or_else(|| "/images/hero.webp".to_owned());

    laravel::head::OgImage::new(path).alt(&product.name)
}

/// Meta descriptions get truncated by crawlers around 155–160 characters;
/// back off to the last full word so the snippet never ends mid-word (the
/// comment always claimed this — now the code does it too, audit F-20).
fn truncate_description(description: &str) -> String {
    const MAX: usize = 155;

    if description.len() <= MAX {
        return description.to_owned();
    }

    // Cut at a character boundary within the budget...
    let mut end = description
        .char_indices()
        .take_while(|(index, _)| *index <= MAX)
        .last()
        .map(|(index, _)| description[..index].to_owned())
        .unwrap_or_default();

    // ...then back off to the last whitespace so no word is cut in half.
    if let Some(space) = end.rfind(char::is_whitespace) {
        end.truncate(space);
    }

    let mut end = end.trim_end().to_owned();

    if !end.ends_with('.') {
        end.push('…');
    }

    end
}

/// The sitemap: the catalog and every product. Crawlers read this on a
/// plain GET — no session, no Inertia, just honest XML (audit L4: /sitemap.xml
/// used to 404).
pub async fn sitemap() -> laravel::Result<View> {
    let products = Product::query().order_by(Product::id).get().await?;

    let base = config().app.url.trim_end_matches('/').to_owned();

    Ok(view("sitemap", data! { base, products })
        .with_header("content-type", "application/xml; charset=utf-8"))
}
