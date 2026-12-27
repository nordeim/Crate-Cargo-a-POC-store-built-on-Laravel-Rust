use laravel::inertia::{self, Config, Props, props};
use laravel::prelude::*;

use crate::http::handlers::store::cart;
use crate::models::User;

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let session = request.session()?.clone();
        // `User` skips password + remember-token at the model, so sharing the
        // whole user cannot leak credentials.
        let user: Option<User> = request.user().await?;

        Ok(props! {
            name => laravel::config().app.name.clone(),
            user => user,
            // The whole resolved cart (count, subtotal, lines) in one read-only
            // prop: the header badge, the drawer and the checkout summary all
            // read this shape, and no `carts` row is created for visitors who
            // have never added anything.
            cart => inertia::lazy(async move || cart::shared_cart(&session).await),
        })
    }

    fn configure(&self, config: Config) -> Config {
        // Encrypt the client-side history so the back button cannot restore
        // signed-in pages after logout (paired with `clear_history` there).
        config.encrypt_history(true)
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }
}
