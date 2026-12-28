use laravel::http::{Next, Request, Response, middleware};

/// The security headers the framework does not set itself. Laravel ships
/// X-Frame-Options and X-Content-Type-Options; these three complete the
/// baseline every public site should send (audit L3):
///
/// - Content-Security-Policy — only this origin may script, style, connect,
///   frame or submit to. `style-src` includes 'unsafe-inline' because the
///   product tiles carry per-product colour fields rendered as inline style
///   attributes by SSR; everything else is served from /build.
///   Inertia's `data-page` payload is a JSON data block, not executed, so
///   it is unaffected by script-src.
/// - Strict-Transport-Security — HTTPS for this origin and its subdomains
///   for a year, once a browser has seen the header.
/// - Referrer-Policy — cross-origin links learn only that the visitor came
///   from this site, not which page or query.
///
/// Runs on the global stack, so error pages and static files carry the
/// headers too.
#[middleware]
pub async fn add_security_headers(request: Request, next: Next) -> Response {
    let response = next.run(request).await;

    response
        .with_header(
            "content-security-policy",
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; \
             img-src 'self' data:; font-src 'self'; connect-src 'self'; \
             frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'",
        )
        .with_header("strict-transport-security", "max-age=31536000; includeSubDomains")
        .with_header("referrer-policy", "strict-origin-when-cross-origin")
}
