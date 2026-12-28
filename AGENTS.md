# AGENTS.md — Crate & Cargo

This file tells AI coding agents how to work on **Crate & Cargo**, a store POC built on **Laravel Rust 0.4.0** with an Inertia + React 19 + TypeScript + Tailwind v4 frontend. It contains **application-specific rules** only; framework-wide conventions live in `skills/`.

**Tested against:** Laravel Rust `0.4.0` (Rust 1.99, `laravel-rust = "0.4"`). Beta — read installed docs before guessing APIs.

---

## Rootless toolchain (required for every command)

System Rust 1.84 is too old. Use the project-local toolchain:

```bash
export RUSTUP_HOME="$PWD/.toolchain/rustup"
export CARGO_HOME="$PWD/.toolchain/cargo"
export PATH="$PWD/.toolchain/cargo/bin:$PWD/.toolchain/laravel:$PATH"
export DATABASE_URL="postgres://postgres@127.0.0.1:5433/laravel"
```

Project-local PostgreSQL 17 runs on port `5433` (trust auth). Port `5432` requires an unknown password — do not use it.

Never stage: `.toolchain/`, `.agent/`, `.agents/`, `.env`, `target/`, `node_modules/`, `public/build/`. Commit prefixes: `feat:`/`test:`/`chore:`/`docs:`.

---

## Commands (run from repo root)

| Purpose | Command |
|---|---|
| Backend tests | `cargo test --tests` (67/67 on `main`) |
| Single test module | `cargo test cart` / `cargo test checkout` |
| Format | `cargo fmt --check` |
| Lint | `cargo clippy --all-targets -- -D warnings` |
| TypeScript check | `npm run types:check` |
| Lint + format + typecheck | `npm run check` |
| Build frontend | `npm run build` |
| Migrations | `laravel migrate` |
| Seed catalog | `laravel db:seed store` |
| List routes | `laravel route:list` |

**npm** (not pnpm) — matches `package-lock.json`.

`laravel dev` starts Rust server + queue worker + Vite Plus; file edits hot-reload via Vite.

#### Startup sequence (services must start in order)

Each service depends on the previous one:

| Order | Service | Port | Command |
|---|---|---|---|
| 1 | PostgreSQL 17 | `127.0.0.1:5433` | `pg_ctl -D .toolchain/pgdata -o "-p 5433 -k $PWD/.toolchain/pgsock" -l .toolchain/pg.log start` |
| 2 | Rust backend | `http://127.0.0.1:8008` | `target/release/crate-and-cargo` (with toolchain env + `DATABASE_URL`) |

**Recommended:** use `./start_application_services.sh` — it kills existing services,
starts both in order with `setsid`, and health-checks each before proceeding.
Logs go to `.toolchain/{pg,backend}.log`.

**Note:** Run `npm run build` before starting services (and after any frontend
change) so the backend can serve built frontend assets from `public/build/`.
No separate Vite dev server is needed.

---

## Container recovery & post-restart sanity

The app runs in `crate-cargo-app-ssh` (image `nordeim/laravel-rust-vite-demo-app:ssh`; SSH port 2222, app port 8008, external URL `https://crate-cargo.jesspete.shop` via Cloudflare tunnel).

- **Recreating the container reverts `/app` to the image snapshot** — sources, builds, and `.toolchain/pgdata` (orders/sessions created after the image build are lost; products re-seed from the image). After any recreate: re-sync, rebuild, restart, then sanity-check.
- **Sync via `tar` over SSH** (rsync is not in the image): from the repo root run
  `tar czf - resources src vite.config.ts package.json public/fonts docs AGENTS.md README.md | ssh -i ~/.ssh/id_ed25519_laravel_container -p 2222 pete@localhost 'tar xzf - -C /app/crate-Cargo-a-POC-store-built-on-Laravel-Rust'`.
- **`src/app.rs` must keep `trust_proxies(["*"])`.** Without it the backend ignores cloudflared's `X-Forwarded-Proto`/`X-Forwarded-Host`, `Redirect::back()` resolves to `http://localhost`, and browsers block it as mixed content — every cart/checkout POST through the tunnel fails client-side with "Network error".
- **The backend caches the Vite manifest in memory** — after `npm run build`, restart services (`./start_application_services.sh`) or the old assets keep being served.

**Post-restart sanity order:** backend `200` → served asset hash equals `public/build/assets/` on disk → SSR server up (`curl -sf http://127.0.0.1:13714/404`) and `/` contains `data-server-rendered` → external URL `200` → tunnel CSRF POST returns `302` with `Location: https://crate-cargo.jesspete.shop/...` → browser smoke (add-to-cart shows toast + badge pop; no console/page errors). The SSR server starts BEFORE the backend (the backend probes it once at startup). Full runbook with commands: README → "Container recovery and post-restart sanity checks".

---

## Verification gates (every change)

- [ ] `cargo test --tests` passes
- [ ] `cargo fmt --check` clean
- [ ] `cargo clippy --all-targets -- -D warnings` no new warnings
- [ ] `npm run types:check` and `npm run check` pass when frontend changes
- [ ] New behaviour has a regression test that fails without it
- [ ] `AGENTS.md`/`README.md` updated if a convention, command, or limitation changed

---

## Laravel Rust API rules (verified against 0.4.0 docs/source)

- `Valid<T>` **must be the last handler argument**; `Session` is `FromRequestParts` and can precede it: `async fn add(session: Session, Valid(form): Valid<AddToCart>)`.
- Every `#[laravel::input]` needs `#[validate(anyone)]` (or `authenticated`/`authorize`) — omitting it fails to compile.
- `redirect!(handler, &model)` / `route!(handler, args)` are compiler-checked against handler functions. Do **not** use `Redirect::to(format!(...))`.
- Web/Inertia validation failures redirect **back** (302) with errors + old input — **not** 422 (422 is JSON-only). Use `assert_redirect_back_with_errors(&["field"])`.
- `db::transaction(async |tx| { ... Ok(value) }).await?` — commits on `Ok`, rolls back on `Err`; queries and `create!` join the active transaction (savepoint).
- `create!(Model { .. })` / `create!([ .. ])` wrap inserts in a transaction; inside `db::transaction` they run in a savepoint and compose.
- Factories live **beside models** (`#[factory(Product)]` in `src/models/product.rs`), re-exported from `src/models/mod.rs`. No `database/factories/` directory.
- IDs are `u64`; money is `big_integer` + `i64`; stock/quantity is `integer` + `u32`. Never `f64` for money.
- `#[default]` on a field lets `create!` omit a DB-defaulted column (e.g. `Order.status` defaults to `"pending"`).
- Route-model binding resolves by the model's **route key** — `#[model(route_key = "slug")]` on `Product` makes every `{product}` URL slug-based, including the cart mutation endpoints. Callers must pass slugs; tests construct URLs and Referers with `product.slug`.
- SEO pages set server-side head metadata with `head::merge(Head::new().title(..).description(..)...)` + `schema` for JSON-LD; the server owns titles on **every** page (no client `<Head>` anywhere), and private pages (login, register, cart, checkout, receipt, orders) also set `noindex, follow`.
- Proxy trust reads `TRUSTED_PROXIES` (comma-separated IPs/CIDRs); the default trusts nobody — a deployment behind a proxy (Docker NAT, cloudflared, a load balancer) must list it. Host checking (`trust_hosts`) is wired to APP_URL + loopback names and engages in production only.
- Every response carries CSP/HSTS/Referrer-Policy from the custom global middleware (`src/http/middleware/security_headers.rs`); `style-src` keeps `'unsafe-inline'` because SSR renders per-product colour fields as style attributes.
- Filtering uses typed columns (`Product::query().filter(Product::stock.eq(..))`), not string column names. Batch reads with `.is_in(vec_of_u64)` — typed columns want values of the column's own type (`u64` for ids), not `i64`.
- Serialise mutations: `Model::query().filter(...).lock_for_update()` inside `db::transaction` takes row locks; `.decrement(col, n)` returns affected rows (a conditional `.filter(stock.ge(qty)).decrement(...)` returning 0 means contention — handle it).
- `db::is_unique_violation(&error)` detects unique-index collisions (idempotency retries, create-or-fetch races). Treat a violation as "someone else created it" and re-query.
- `Throttle::per_minute(n).bucket("name")` on a route; buckets isolate counters. With `trust_proxies`, guests are keyed by the forwarded client IP.
- CHECK constraints in migrations: `table.check("name", col("x").ge(0))` — the database enforces invariants the typed models only guard on application paths.
- Seeder: `#[seeder(store, without_events)] pub async fn store()`; register with `mod store; pub use store::store;`; idempotent early return if products exist.
- Migrations are forward-only, compiled into the binary via `build.rs`; never edit a ran migration — add a new one.
- `inertia::flash("toast", "...")?` before a redirect; `usePage().flash` is `unknown` — narrow with `typeof === "string"`.

---

## Frontend (React 19 + TypeScript + Tailwind v4 + Inertia)

- **Persistent layout**: every page assigns `Page.layout = (page) => <StoreLayout>{page}</StoreLayout>` so the shell (header, crate drawer, toast host) stays mounted across navigation — feedback and undo must survive page changes.
- **SSR is on** (`INERTIA_SSR=true`): components must be Node-safe — never touch `window`/`document` during render; read the URL after mount (see `Index.tsx`); `crypto.randomUUID()` is fine. The SSR bundle (`npm run build:ssr` → `bootstrap/ssr/app.js`) runs beside the backend; the backend falls back to client rendering if it dies. After a **backend** restart, the SSR server must already be up (the backend probes once at startup).
- **Cart endpoints are slug-based** (`/cart/items/{slug}/…`): frontend mutations use `item.slug`/`product.slug`, never ids.
- **The catalog SSRs its deep links**: the server parses `?q=&sort=&stock=` into a typed lenient query struct and passes `filters` as the page prop — the initial state comes from that prop, never from a mount-time URL read (that was the pre-hydration flash the audit flagged). Client refinement stays instant over the full `products` prop.
- **The crate drawer mounts on every page** and carries its own `role=alert` region fed from the flash prop — errors raised from the drawer must be readable inside the modal (the layout toasts sit under the backdrop).
- Use Inertia's `<Link>` for internal navigation, never raw `<a href>`.
- Use `<Form>`/`useForm` for submissions (`router.post` is fine for imperative mutations inside components, e.g. steppers).
- Type every page's props explicitly to match Rust `props! { ... }`; shared types in `resources/js/types/store.ts`. The whole resolved cart arrives as the shared `cart` prop (`{ count, subtotal, items }`) — read it, never refetch it.
- Tailwind v4: configure tokens in `resources/css/app.css` via `@import "tailwindcss";` + `@theme`. **Do not create `tailwind.config.js`**.
- Money formatting client-only via `resources/js/lib/money.ts` (`formatMoney`/`money`).
- Fonts self-hosted under `public/fonts/` (`Big Shoulders Variable` display + `Instrument Sans Variable` body, SIL OFL) — no external font requests; `resources/views/app.html` has no `fonts.bunny.net` links.
- **Design direction "the loading dock, squared"**: navy/bone/sun tokens, per-product colour fields from `lib/catalog-craft.ts` (illustrative content — replace with server props when the catalog gains real material/dimension columns), flat surfaces (no shadows, no radii), motion limited to entrances under `motion-safe:`.
- **Honest copy**: states must match the domain — "Order received", not "Packed"; stock/sold-out language only; no shipping or fulfilment promises.
- Tailwind v4 traps: avoid `space-y-*` + child `mt-*`; no `shadow-sm`; `hover:` only under `(hover:hover)` — use the `hovers:` / `group-hovers:` custom variants defined in `resources/css/app.css`; standalone transform properties, not `transform`; full color values (bare HSL resolves transparent); gradients interpolate in oklab.
- **Toasts** (`ToastStack`) are keyed by visit identity — identical messages always re-announce; successes carry a View-crate action, errors persist until dismissed. **Undo** is inline: the drawer/cart removals show an Undo banner that receives focus (no global success listeners, no `sessionStorage`).
- **Steppers** (`LineStepper`): `aria-disabled` (never `disabled`) so focus never drops at the cap; one `apply` path cancels pending debounces so a typed edit submits once; per-line errors beside the input only.
- Cart mutations pass `preserveScroll` + `preserveState` — the page never jumps on add/update.

---

## Testing conventions (`#[laravel::test]`)

- Feature tests in `tests/`, organised by resource: `tests/cart.rs`, `tests/checkout.rs`, `tests/models.rs`, `tests/products.rs`, `tests/seeders.rs`.
- `refresh_database()` enabled in `src/testing.rs` — every test runs in a rolled-back transaction on an isolated copy. No manual table cleanup; schema belongs in migrations.
- Create records inline with factories (`Product::factory().count(3).create().await?`); never hardcode auto-increment IDs.
- **Seeding a cart in tests** uses the legacy session key, which the migration bridge imports into the database cart on the next request: seed with `with_session(json!({ "cart": [...] }))`, then make a warm-up request (e.g. `app.get("/cart")`) and carry `with_cookies_from(&response)` on subsequent posts — validation-failing requests never reach the handler, so the cart must exist first. Assert cart state on the **database** (`app.assert_database_has("cart_items", ...)`), not the session.
- Receipt pages are session-scoped: after a `post("/checkout")` that places an order, follow-up `get("/orders/{id}")` needs `with_cookies_from(&checkout_response)`.
- `refresh_database` rolls tests back on the live database's isolated copies, and PostgreSQL sequences do not roll back: every test run leaves gaps in the live `orders_id_seq`. Gaps are expected and harmless — never "fix" them, and never assert on order-id sequences being dense.
- Inertia **error pages** receive `props.error = { status, message }` — not a `status` prop. They render outside the persistent layout and must bring their own chrome.
- Fake subsystems with a named binding: `let queue = queue::fake();` (not `let _ =`).
- Tests assert behaviour (response, redirect, DB state, Inertia page/props), not framework internals.
- **Audit regressions live in `tests/audit_repro.rs`**: every test asserts correct behaviour; run the file alone to confirm the audit findings stay fixed. Each phase's permanent tests graduate into the per-feature suites.
- **Reset demo stock before a container e2e run**: `./docker/e2e-reset-db.sh` tops the catalog back to seeder values (each journey consumes real stock; CI is unaffected — it runs on a fresh DB).
- **Browser regressions live in `e2e/` (Playwright)**: run against the container with `PLAYWRIGHT_BASE_URL=http://127.0.0.1:8008 npx playwright test`. CI runs the suite against a fresh DB + release binary. `e2e/ssr.spec.ts` asserts raw HTML with JavaScript disabled — if it fails, SSR fell back to client rendering. Toast lookups use `#toasts` (Playwright's ARIA engine doesn't map our aria-live div to role=status); axe scans wait 1.5s for the staggered entry animations (partial-opacity frames read as failing contrast).

---

## Domain rules

- Money: integer cents everywhere; client formatting only.
- **Stock is consumed at checkout**: conditional `UPDATE ... WHERE stock >= qty` decrements inside the order's transaction, in stable product order; a shortage refunds what the attempt took and rejects with the live stock. Two buyers cannot both take the last unit.
- **The cart is database-backed** (`carts` keyed by `session_id`, lines in `cart_items` with a unique `(cart_id, product_id)` and a `1..=99` CHECK). The `carts` row is the lock anchor: every mutation (`add`/`update`/`remove`/`checkout`) takes `lock_for_update` inside a transaction, so concurrent requests for one session serialise. A legacy session-stored cart (key `"cart"`) is imported into the database cart on its next request.
- One ceiling everywhere: `cart::max_quantity(stock) = min(stock, 99)` for add, update and checkout.
- **A line above live stock can always be brought down**: `update` distinguishes decreases from increases in the handler (validation cannot see the current quantity). A decrease that still asks for more than the cap is clamped to the cap and flashes what happened; an increase past the cap is refused via `invalid!` with the honest number. `restore` at zero stock removes the line and flashes sold out — quantity 0 is never written (the CHECK forbids it).
- **Cart lifecycle**: `carts.last_activity_at` is touched by every mutation (in `lock_cart`, the one place they all pass) and `carts.user_id` is claimed at sign-in. `cart:prune` deletes carts idle past the retention (default 30 days) in bounded batches; scheduled daily, run on container boot, runnable by hand. Merge-on-login is deliberately out of scope.
- **Checkout is idempotent, scoped to the cart**: the stored key is `"{cart_id}:{client key}"` on both lookup and insert, and `Order.idempotency_key` is `#[serde(skip)]` — the key never serializes to clients and never leaks another session's receipt. The checkout page receives a **server-issued** key (`str::uuid()` in `checkout::create`); the client must not call `crypto.randomUUID()` (secure-context-only, blanks the page on plain HTTP). `POST /checkout` is throttled to 10/minute in its own bucket.
- **Order receipts are session-or-owner scoped**: the session keeps a bounded set (`placed_order_ids`, last 10) of the orders it placed, so a guest who buys twice keeps both receipts; the legacy `placed_order_id` scalar is still read. A stranger guessing a sequential id gets 404.
- Order items are a snapshot (`product_name`, `unit_price_cents`); do not join back to `products`.
- Order status starts `"pending"`; no payment provider, no status transition.
- Copy must tell the truth: the confirmation says "Order received" — never "Packed" or shipping promises the domain cannot honour.
- Seeder is idempotent — `laravel db:seed store` returns early if products exist.

---

## Known limitations (intentional — do not silently fix)

No authentication (the session is the only ownership check), no payments, no stock *reservation* (immediate decrement instead), no admin CRUD, no order history or email receipts. Beta API surface may drift before 1.0. Forward-only migrations — no down path. The old "stock is advisory" and "checkout is not idempotent" limitations were resolved in the robustness rework — do not reintroduce them.

---

## Where to look

- Product scope, setup, routes, limitations: `README.md`
- Agent instructions: this file (`AGENTS.md`)
- Verified framework API facts: `docs/laravel-rust-api-notes.md`
- Framework skills: `skills/<name>/` (`writing-laravel-rust-apps`, `database-and-models`, `validation-and-input`, `testing-laravel-rust-apps`, `inertia-frontend`, `upgrading-laravel-rust`)
- Framework docs: `.toolchain/cargo/registry/.../laravel-rust-0.4.0/docs/` or `https://laravel.com/rust/docs/0.x/<page>.md`
- `plan.md` is a superseded draft — do not implement from it; use `execution-plan.md`.
