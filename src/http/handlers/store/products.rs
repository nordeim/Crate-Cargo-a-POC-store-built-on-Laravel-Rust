use laravel::head::schema::{Availability, Offer, Product as ProductSchema};
use laravel::head::{self, Head};
use laravel::inertia::{self, Page, props};

use crate::models::Product;

pub async fn index() -> laravel::Result<Page> {
    let products = Product::query().order_by(Product::id).get().await?;

    // The catalog's search engine entry: what the store is, not just that
    // it exists.
    head::merge(Head::new().title("The goods").description(
        "Field notes, enamel mugs, canvas totes and other everyday goods — \
         priced plainly, packed to last.",
    ));

    Ok(inertia::render("Store/Index", props! { products }))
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
/// cut on a word boundary so the snippet never ends mid-word.
fn truncate_description(description: &str) -> String {
    const MAX: usize = 155;

    if description.len() <= MAX {
        return description.to_owned();
    }

    let cut = description
        .char_indices()
        .take_while(|(index, _)| *index <= MAX)
        .last()
        .map(|(index, _)| index)
        .unwrap_or(MAX);

    let mut end = description[..cut].trim_end().to_owned();

    if !end.ends_with('.') {
        end.push('…');
    }

    end
}
