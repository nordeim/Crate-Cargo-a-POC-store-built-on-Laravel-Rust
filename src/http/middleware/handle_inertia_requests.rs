use laravel::inertia::{self, Props, props};
use laravel::prelude::*;

use crate::http::handlers::store::cart;

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let session = request.session()?.clone();

        Ok(props! {
            name => laravel::config().app.name.clone(),
            // The whole resolved cart (count, subtotal, lines) in one read-only
            // prop: the header badge, the drawer and the checkout summary all
            // read this shape, and no `carts` row is created for visitors who
            // have never added anything.
            cart => inertia::lazy(async move || cart::shared_cart(&session).await),
        })
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }
}
