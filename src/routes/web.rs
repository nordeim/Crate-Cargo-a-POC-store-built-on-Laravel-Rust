use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::http::middleware::Throttle;
use laravel::prelude::*;

use crate::http::handlers::auth;
use crate::http::handlers::store::{cart, checkout, products};

pub fn routes(route: &mut Router) {
    route.get("/", products::index);
    route.get("/products/{product}", products::show);
    route.get("/sitemap.xml", products::sitemap);
    route.get("/cart", cart::show);
    route.post("/cart/items/{product}", cart::add);
    route.post("/cart/items/{product}/update", cart::update);
    route.post("/cart/items/{product}/restore", cart::restore);
    route.post("/cart/items/{product}/remove", cart::remove);
    route.get("/checkout", checkout::create);
    route
        .post("/checkout", checkout::store)
        .middleware(Throttle::per_minute(10).bucket("checkout"));
    route.get("/orders/{order}", checkout::show);

    // Guest-only pages: signed-in visitors are sent to "/" instead.
    // Registration is throttled like login: account creation hashes a
    // password on every attempt, so it must not be free.
    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/login", auth::show_login);
        route.post("/login", auth::login);
        route.get("/register", auth::show_register);
        route
            .post("/register", auth::register)
            .middleware(Throttle::per_minute(5).bucket("register"));
    });

    route.post("/logout", auth::logout);

    // Account pages: guests are redirected to the marked login page.
    route.middleware(Authenticate).group(|route| {
        route.get("/orders", checkout::index);
    });

    route.fallback(async || laravel::abort(404));
}
