use laravel::inertia::{self, Props, props};
use laravel::prelude::*;
use serde::Serialize;

use crate::http::handlers::store::cart;

/// The whole cart shared with every Inertia page: the header badge, the cart
/// drawer and the checkout summary all read this one shape.
#[derive(Serialize)]
struct SharedCart {
    count: u32,
    subtotal: i64,
    items: Vec<cart::CartEntry>,
}

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let session = request.session()?.clone();
        let drawer_session = session.clone();

        Ok(props! {
            name => laravel::config().app.name.clone(),
            // Transitional: the current header badge still reads `cartCount`.
            // The redesigned header reads `cart.count`; remove this once the
            // drawer redesign lands.
            cartCount => inertia::lazy(async move || -> laravel::Result<u32> {
                let session = session;
                let cart = cart::current_cart(&session).await?;

                cart::unit_count(cart.id).await
            }),
            cart => inertia::lazy(async move || -> laravel::Result<SharedCart> {
                let session = drawer_session;
                let cart = cart::current_cart(&session).await?;
                let resolved = cart::resolve(cart.id).await?;

                Ok(SharedCart {
                    count: resolved.items.iter().map(|item| item.quantity).sum(),
                    subtotal: resolved.subtotal,
                    items: resolved.items,
                })
            }),
        })
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }
}
