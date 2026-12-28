use laravel::foundation::ApplicationBuilder;
use laravel::head::{Head, OgType, Robots, TwitterCard};
use laravel::{Application, inertia, model};

use crate::http::middleware::{HandleInertiaRequests, add_security_headers};
use crate::models::User;
use crate::routes;

laravel::db::migrations!(fn migrations = "database/migrations");

/// The host portion of a URL, port stripped: `https://shop.example:8443/x`
/// becomes `shop.example` — the shape `trust_hosts` compares against the
/// request's host header.
fn url_host(url: &str) -> String {
    let authority = url.split_once("://").map_or(url, |(_, rest)| rest);
    let authority = authority.split(['/', '?', '#']).next().unwrap_or_default();

    authority.split(':').next().unwrap_or_default().to_owned()
}

pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_migrations(migrations())
        .with_schema(laravel::db::schema!("database/schema"))
        .with_auth(|auth, _| {
            auth.session::<model::Users<User>>();
        })
        .with_head(|head, config| {
            head.defaults(
                Head::new()
                    .description(
                        "Six everyday goods in small runs, packed to last. A demo store built on Laravel for Rust.",
                    )
                    .canonical()
                    .og_type(OgType::Website)
                    .og_site_name(&config.app.name)
                    .twitter_card(TwitterCard::SummaryLargeImage),
            );

            // Error pages shouldn't be indexed; give 404 an honest description.
            head.errors(Head::new().robots([Robots::NoIndex, Robots::Follow]));
            head.error(
                404,
                Head::new().description("This page does not exist — the crate may have been misdelivered."),
            );
        })
        .with_routing(|routing, _| {
            routing
                .web(routes::web::routes)
                .channels(routes::channels::routes)
                .health("/up");
        })
        .with_middleware(|middleware, config| {
            // Only proxies named in TRUSTED_PROXIES (comma-separated IPs or
            // CIDR ranges) speak for the client: their X-Forwarded-* headers
            // set the client IP, scheme and host used by redirects, canonical
            // URLs and throttles. The default trusts NOBODY — an unset
            // variable means direct connections, whose headers are their
            // own. Deployments behind a proxy (the Docker NAT that carries
            // cloudflared's traffic, a load balancer, a local dev proxy) list
            // its address; "*" is available but must be a deliberate choice.
            let proxies: Vec<String> = std::env::var("TRUSTED_PROXIES")
                .unwrap_or_default()
                .split(',')
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_owned)
                .collect();

            middleware
                .trust_proxies(proxies)
                // The hosts this app answers for: the public URL plus the
                // loopback names, so production rejects forged Host headers
                // while host-side health checks and e2e runs keep working.
                // (The framework skips the check in local/testing.)
                .trust_hosts([
                    url_host(&config.app.url),
                    "127.0.0.1".to_owned(),
                    "localhost".to_owned(),
                    "[::1]".to_owned(),
                ])
                // CSP, HSTS and Referrer-Policy on every response — pages,
                // errors and static files alike (audit L3).
                .append(add_security_headers)
                .web(|web| {
                    web.append(inertia::middleware(HandleInertiaRequests));
                });
        })
}

pub fn create() -> Application {
    configure().create()
}
