use laravel::http::middleware::Throttle;
use laravel::prelude::*;

use crate::http::handlers::store::{cart, checkout, products};

pub fn routes(route: &mut Router) {
    route.get("/", products::index);
    route.get("/products/{product}", products::show);
    route.get("/cart", cart::show);
    route.post("/cart/items/{product}", cart::add);
    route.post("/cart/items/{product}/update", cart::update);
    route.post("/cart/items/{product}/restore", cart::restore);
    route.post("/cart/items/{product}/remove", cart::remove);
    // Checkout writes orders and consumes stock: bound it well below what a
    // human needs, in its own bucket so it never shares budget with the
    // read-heavy store routes.
    route.get("/checkout", checkout::create);
    route
        .post("/checkout", checkout::store)
        .middleware(Throttle::per_minute(10).bucket("checkout"));
    route.get("/orders/{order}", checkout::show);

    route.fallback(async || laravel::abort(404));
}
