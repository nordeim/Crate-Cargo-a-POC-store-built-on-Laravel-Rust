use laravel::prelude::*;

use crate::http::handlers::store::products;

pub fn routes(route: &mut Router) {
    route.get("/", products::index);
    route.get("/products/{product}", products::show);

    route.fallback(async || laravel::abort(404));
}
