use laravel::inertia::{self, Page, props};

use crate::models::Product;

pub async fn index() -> laravel::Result<Page> {
    let products = Product::query().order_by(Product::id).get().await?;

    Ok(inertia::render("Store/Index", props! { products }))
}

pub async fn show(product: Product) -> Page {
    inertia::render("Store/Show", props! { product })
}
