use laravel::inertia::{self, Props, props};
use laravel::prelude::*;

use crate::http::handlers::store::CartLine;

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let session = request.session()?.clone();

        Ok(props! {
            name => laravel::config().app.name.clone(),
            cartCount => inertia::lazy(async move || {
                session
                    .get::<Vec<CartLine>>("cart")
                    .unwrap_or_default()
                    .iter()
                    .map(|line| line.quantity)
                    .sum::<u32>()
            }),
        })
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }
}
