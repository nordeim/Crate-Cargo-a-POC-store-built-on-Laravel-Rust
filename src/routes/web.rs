use laravel::prelude::*;

use crate::http::handlers::store::{cart, checkout, products};

pub fn routes(route: &mut Router) {
    route.get("/", products::index);
    route.get("/products/{product}", products::show);
    route.get("/cart", cart::show);
    route.post("/cart/items/{product}", cart::add);
    route.post("/cart/items/{product}/update", cart::update);
    route.post("/cart/items/{product}/remove", cart::remove);
    route.post("/checkout", checkout::store);
    route.get("/orders/{order}", checkout::show);

    route.fallback(async || laravel::abort(404));
}
