# Laravel Rust API notes (verified against `laravel-rust 0.4.0`)

These notes record the framework facts this project relies on. They were verified against the
**installed** `laravel-rust 0.4.0` crate docs and source, not from memory or from Laravel PHP/Axum habits.
Update this file whenever an open item is confirmed by a test or an upgrade changes an API.

**Tested against:** `laravel-rust 0.4.0` (`laravel-rust = "0.4"` in `Cargo.toml`), Rust `1.99.1`,
Laravel CLI `0.5.5`, PostgreSQL `17.12`.

Rule: **installed docs win for framework behaviour; `AGENTS.md` wins for Crate & Cargo domain rules.**
If the two genuinely conflict, record the conflict instead of silently picking a side.

## 1. Where the installed docs and source live

With the project toolchain exported (see §3):

```bash
node .agents/skills/writing-laravel-rust-apps/scripts/docs-path.mjs
# -> <repo>/.toolchain/cargo/registry/src/index.crates.io-1949cf8c6b5b557f/laravel-rust-0.4.0/docs
```

Crate sources sit beside `docs/` under the same `laravel-rust-0.4.0/` directory. The online equivalent is
`https://laravel.com/rust/docs/0.x/<page>.md`.

Relevant pages used so far: `models.md`, `factories.md`, `migrations.md`, `schema.md`, `queries.md`,
`seeding.md`, `handlers.md`, `validation.md`, `requests.md`, `responses.md`, `routing.md`, `session.md`,
`inertia.md`, `testing.md`, `configuration.md`, `console.md`.

## 2. Verified framework facts

| Area | Verified fact | Impact |
|---|---|---|
| **IDs** | Scaffold `User` uses `pub id: u64`; `create!`/model macro return `u64`; `Decode for u64` exists; `table.id()` is an auto-increment big-integer PK. The docs table lists `i64` or smaller integers, but `u64` is what the scaffold uses and is supported. | All model `id`, `product_id`, `order_id` fields are `u64`. Never hardcode IDs in tests. |
| **Column types** | `table.id()` → big auto-increment PK; `table.integer(name)` → 32-bit; `table.big_integer(name)` → 64-bit; `table.timestamps()`, `table.foreign_id(name)`, `.constrained()`, `.cascade_on_delete()`, `.null_on_delete()`, `.index([..])`, `.unique()`, `.nullable()`, `.default(...)` all exist. | `price_cents`, `total_cents`, `unit_price_cents`, `line_total_cents` are **`big_integer` + `i64`**; `stock`/`quantity` are `integer` + `u32` (decode to verify at compile time; fallback `i32`). |
| **Migrations** | `migrations!` scans top-level `database/migrations/*.rs` at compile time; each file has `pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()>`; migrations run in name (timestamp) order; `laravel make:migration create_products_table` scaffolds files; forward-only. | Generate product/order/order-item migrations with the CLI; never edit the four default migrations. |
| **Models** | `#[model]` derives `Serialize` (all columns unless `#[serde(skip)]`); table name is plural snake_case; `Timestamp` maps `timestamps()`; `#[default]` on a field lets `create!` omit a DB-defaulted column. | `Product`/`Order`/`OrderItem` serialize directly into Inertia props (no sensitive columns). |
| **Factories** | Live **beside the model** in `src/models/<model>.rs`: `#[factory(Product)] pub struct ProductFactory;` with `fn definition(fake: &mut Faker) -> impl IntoCreate<Product>` using `create!`, and `pub fn state(self, ..) -> Self` methods (`self.state(|row, _| row.field(...))`). Re-export factories from `src/models/mod.rs`. | No `database/factories/` directory. `Product::factory().count(3).create().await?`. |
| **Handlers / extractors** | `Session` implements `FromRequestParts`; route-bound `#[model]` params resolve from the matching snake_case route parameter (404 if missing); **`Valid<T>` consumes the body and must be last** (destructure `Valid(form): Valid<Input>`); `ValidRequest<T>` exists when the raw `Request` is also needed. | `async fn update(product: Product, session: Session, Valid(input): Valid<UpdateCartItem>)`; `checkout::store(session: Session, Valid(input): Valid<CheckoutInput>)`. |
| **Validation** | `#[validate(anyone)]` (or `authenticated`/`authorize`) is required on every `#[laravel::input]`. Rules are typed: `required`, `email`, `max_length(255)`, `min_value(1)`, `max_value(99)`; bounds accept any integer via `Number`. Request-aware rules: `#[validate(anyone, rules = Self::rules)]` + `async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules>` with `rules.field("quantity", [Rule::max_value(product.stock)])`; `request.model::<Product>("product").await?` (the docs' stock-ceiling example uses `quantity: u32` and `Rule::max_value(product.stock)`). Post-validation checks use `invalid!(field => "message")` (web: redirect back + errors + old input; JSON: 422). | Stock ceiling on cart update is handled by request-aware rules (no manual ceiling branch needed). `invalid!` is available if a dynamic error is needed. |
| **Validation failure semantics** | **D1 resolved:** web/form/Inertia requests redirect **back** with errors + old input (302), not 422; JSON/API clients get 422. Tests: `.assert_redirect_back_with_errors(&["quantity"])` (set `.from(...)` where needed), `.assert_invalid(&["field"])` for JSON / `assert_invalid_messages`. | README's "returns a 422" wording must change to "redirects back with a field error". |
| **Redirects & routing** | `redirect!(handler, &model)` / `redirect!(handler)` / `route!(...)` are compiler-checked by handler fn (in the prelude). `Redirect::back()`, `Redirect::to("/path")`, `.with("key", val)` (session flash, not Inertia flash); `route.fallback(async \|\| laravel::abort(404))` is already in the scaffold. | Use `Ok(redirect!(checkout::show, &order))`, **not** `Redirect::to(format!("/orders/{}", id).as_str())`. |
| **Inertia flash** | `inertia::flash("toast", "message")?; Ok(Redirect::back())` (free fn, works with any redirect), or `inertia::render(...).flash("toast", ...)`; or with the `Inertia` extractor: `inertia.flash("toast", "...").back()` (returns `HttpResponse`). In React, `usePage().flash` values are `unknown` — narrow with `typeof x === "string"` before rendering. Flash is delivered in the page's `flash` field, not props. | Use key `"toast"` for success and `"error"` for error messages; narrow both client-side. |
| **Shared props** | `HandleInertiaRequests::share(&self, request: &Request) -> laravel::Result<Props>`; `request.session()?` returns the request's `Session` handle and `Session` is `Clone` (clones share state), so data that may change in the handler is wrapped in `inertia::lazy(async move || ...)` over a cloned `Session`. | Phase 3 shares `name` and lazy `cartCount` (sum of `CartLine.quantity`); the unused scaffold `status` share is gone. |
| **Transactions** | `db::transaction(async \|tx\| { ... Ok(value) }).await?` — commits on `Ok`, rolls back on `Err`, returns the closure's value; queries on the connection (including model queries and `create!`) join the active transaction; `create!` inside a transaction uses a savepoint; nested `db::transaction` is a savepoint; `task::spawn` queries fail inside a transaction. | Checkout resolves all cart lines and writes `Order` + `OrderItem`s in one `db::transaction`; business rejection returns `Ok(Outcome::Rejected)` **before** any write; real DB errors propagate via `?` and roll back. |
| **Seeders** | `#[seeder]` fn name is the CLI name (e.g. `#[seeder(store, without_events)] pub async fn store()`); discovered automatically once the module is declared in `database/seeders/mod.rs` and the fn re-exported; `#[seeder(default)]` is used by bare `laravel db:seed`; each seeder runs once per `db:seed` run; **not** automatically idempotent across runs (docs show `upsert` by unique key). | Register `mod store; pub use store::store;`. Keep `store` idempotent by returning early if products exist (AGENTS §10). Make the `default` seeder delegate to `store` (drop the example `User` creation; no auth in this POC). |
| **Testing harness** | `src/testing.rs`: `for_testing(CARGO_MANIFEST_DIR).with_envs([... CACHE_STORE=memory, QUEUE_CONNECTION=sync, SESSION_DRIVER=memory, INERTIA_SSR=false ...]).refresh_database()`; reads `.env.testing` or `.env` and environment variables override (confirmed with `DATABASE_URL`). Helpers include `assert_ok`, `assert_redirect`, `assert_redirect_to`, `assert_redirect_to_route`, `assert_redirect_back`, `assert_redirect_back_with_errors`, `assert_invalid`, `assert_valid`, `assert_inertia().component(..).has(..).equals(..).missing(..).has_count(..).flash(path, expected)`, `assert_head()`, `assert_see`/`assert_dont_see`, `assert_database_has/missing/count/empty`, `with_session(json!({...}))`, `assert_session_has/present/missing/where`, `assert_session_has_input`. | Use `#[laravel::test]` + `laravel::testing::prelude::*`; keep `refresh_database()`; seed the cart via `with_session`; assert DB + session + Inertia page. Inertia flash values are asserted with `.follow_redirects().await.assert_ok().assert_inertia().flash("error", "...")` (confirmed Phase 3). |
| **Scaffold tests/routes** | Tests are `tests/<resource>.rs`; `tests/welcome.rs` asserted `GET /` ok; `tests/api.rs` asserted `/api/version`. Scaffold shipped `example_middleware`. | Phase 2 removed the example welcome handler/page/artwork/test, `routes/api.rs` + `tests/api.rs`, `example_middleware`, and `routes::api::routes`. Phase 3 added the four cart routes (`GET /cart` → `cart::show`, `POST /cart/items/{product}` → `cart::add`, `POST /cart/items/{product}/update` → `cart::update`, `POST /cart/items/{product}/remove` → `cart::remove`). `laravel route:list` shows those plus `/`, `/products/{product}`, `/broadcasting/auth`, `/_workflow/resume`, `/{fallback}`. `/api/version` falls through to the framework's JSON 404; unknown web paths hit the `route.fallback(404)`. Checkout routes are registered in Phase 4 with their handlers instead of as dead stubs. |
| **Frontend stack** | React 19, Inertia React 3.11, Tailwind CSS 4.3 via `@tailwindcss/vite`, Vite Plus (`vp`, `vp check` = fmt + type-aware lint/typecheck), TypeScript strict with `@/*` → `resources/js/*`, `createInertiaApp({ serverHead: true, progress })`. Pages are resolved from `resources/js/pages/<Component>.tsx`. `app.html` currently loads Instrument fonts from `fonts.bunny.net`. | Tokens live in `resources/css/app.css` via `@theme`; **no `tailwind.config.js`**. Remove external font links; self-host fonts under `public/fonts/` (offline-safe). |
| **Error page** | `HandleInertiaRequests::error_page() -> Some("Error")`; `resources/js/pages/Error.tsx` receives `{ error: { status, message } }`. | 404s render through `Error.tsx`; restyle in Phase 5. |

### 2.1 `vp check` scoping in this repo

The repo tracks a large unrelated `skills/` corpus and unrelated files under `docs/` (pre-existing), plus
untracked `.agent/` and `.agents/` symlinks into `skills/` and the gitignored `.toolchain/`. Vite Plus scans
the working directory by default, and `npm run check:fix` traverses those paths and rewrites files inside
`skills/`. `vite.config.ts` therefore sets `lint.ignorePatterns` and `fmt.ignorePatterns` to:

```ts
['skills/**', 'docs/**', '.agent/**', '.agents/**', '.toolchain/**']
```

Keep those ignores. Do not run `npm run check:fix` without confirming the ignore list first;
`npm run check` (check-only, no fix) is the safe verification command.

## 3. Environment recipe (this machine)

This machine has no usable system Rust (1.84) and no global Laravel CLI, so the rootless toolchain lives
under `.toolchain/` (gitignored). Export this for every repo command:

```bash
export RUSTUP_HOME="$PWD/.toolchain/rustup"
export CARGO_HOME="$PWD/.toolchain/cargo"
export PATH="$PWD/.toolchain/cargo/bin:$PWD/.toolchain/laravel:$PATH"
export DATABASE_URL="postgres://postgres@127.0.0.1:5433/laravel"   # tests only override; local .env uses 5433
```

PostgreSQL 17.12 cluster (already initialized at `.toolchain/pgdata`, port 5433, trust auth):

```bash
# status
/usr/lib/postgresql/17/bin/pg_ctl -D "$PWD/.toolchain/pgdata" status
# start if stopped
/usr/lib/postgresql/17/bin/pg_ctl -D "$PWD/.toolchain/pgdata" -l "$PWD/.toolchain/pg.log" \
  -o "-p 5433 -k $PWD/.toolchain/pgsock" start
# connect
psql -h 127.0.0.1 -p 5433 -U postgres -d laravel
```

Local `.env` is created from the repo `.env.example` (portless default `DATABASE_URL` stays in `.env.example`
for normal setups) with `laravel key:generate` and a 5433 `DATABASE_URL`. `.env` is gitignored.

Notes:
- `laravel key:generate` (and likely other `laravel <command>` invocations) triggers `cargo build`; expect a
  cold build of roughly 2–3 minutes. Later CLI calls are fast once `target/` is warm.
- The test harness reads `.env.testing` or `.env`, and process environment variables override both.
- `npm` is the package manager (matches `.npmrc`, `package-lock.json`, and the scaffold scripts). Use `npm ci`
  for a clean install; never copy `node_modules/` from another directory.

### 3.1 Phase 0 baseline verification

Commands run from the repo root with the toolchain exported (results recorded after the Phase 0 import):

| Command | Result |
|---|---|
| `cargo test` | pass — 2 integration tests (`tests/api.rs`: `the_api_reports_laravels_version`, `tests/welcome.rs`: `the_welcome_page_renders`) |
| `cargo fmt --check` | pass (no diff) |
| `cargo clippy --all-targets -- -D warnings` | pass (cold check ~2m14s; no warnings) |
| `npm run types:check` | pass |
| `npm run check` | pass (13 files formatted; 5 files linted/typechecked; `skills/`/`docs/` ignored) |
| `npm run build` | pass (Vite Plus production build) |
| `laravel migrate` | pass — 4 default migrations ran on the fresh `laravel` DB: `0001_01_01_000000_create_users_table`, `0001_01_01_000001_create_sessions_table`, `0001_01_01_000002_create_cache_table`, `0001_01_01_000003_create_jobs_table` |
| `laravel route:list` | pass — scaffold routes: `GET\|HEAD /` (`welcome::show`), `GET\|HEAD /api/version`, `POST /broadcasting/auth`, `GET\|POST\|HEAD /_workflow/resume`, `GET\|HEAD /api/{fallback}`, `GET\|HEAD /{fallback}` |

### 3.2 Phase 1 verification

Phase 1 adds the `products`, `orders`, and `order_items` migrations, the matching models and factories, the
idempotent `store` seeder, and five local WebP product plates under `public/images/products/`.

| Command | Result |
|---|---|
| `cargo test` | pass — 15 tests: 8 in `tests/models.rs`, 5 in `tests/seeders.rs`, plus the 2 baseline tests |
| `cargo fmt --check` | pass |
| `cargo clippy --all-targets -- -D warnings` | pass |
| `laravel migrate` | pass — `create_products_table`, `create_orders_table`, `create_order_items_table` ran on the local PG 17 DB |
| `laravel db:seed store` (twice) | pass — 6 products after both runs; second run reported ~2 ms and changed nothing |
| `create!([Product { .. }, ..])` | works for an array of new models in the seeder (all 6 rows inserted); `create!` fills `id` and timestamps |
| `Product::query().order_by(Product::id).get()` | returns `Vec<Product>` ordered ascending by `id` |
| `Product::query().filter(Product::slug.eq("desk-brush")).first_or_fail()` | returns a single `Product` or fails |
| `Product::query().exists()` | returns `bool`; used by the seeder's idempotent early return |
| `fake.unique().slug()` / `fake.unique().name()` | compile and produce distinct values across `count(3)` and repeated factory calls inside one test run |
| `fake.number(800_i64..=9000_i64)` / `fake.number(1_u32..=50_u32)` | compile and fill `i64` cents / `u32` stock |
| `ProductFactory::out_of_stock()` / `without_image()` | `self.state(\|row, _\| row.field(...))` compiles as `src/models/product.rs` states; works before `.create()` and `.count(n)` |

### 3.3 Phase 2 verification

Phase 2 replaces the scaffold welcome page with the catalog (`Store/Index`) and product detail (`Store/Show`)
Inertia pages, removes the scaffold welcome/API examples, and adds the shared layout, money formatter, and
store types on the frontend.

| Command | Result |
|---|---|
| `cargo test` | pass — 19 tests: 8 `tests/models.rs`, 6 `tests/products.rs`, 5 `tests/seeders.rs` |
| `cargo fmt --check` | pass |
| `cargo clippy --all-targets -- -D warnings` | pass |
| `npm run types:check` | pass |
| `npm run check` | pass (17 files formatted; 9 files linted/typechecked) |
| `npm run build` | pass (Vite Plus production build; `Store/Index` and `Store/Show` page chunks emitted) |
| `laravel route:list` | pass — 5 routes (see §2 "Scaffold tests/routes") |
| `GET /` Inertia page | `assert_inertia().component("Store/Index")`; `products` is an array ordered by ascending `id` (verified with names that sort opposite to creation order), and an empty catalog renders with `products: []` |
| `GET /products/{product}` | `assert_inertia().component("Store/Show")` with `product.*` props; missing id returns 404 via route-model binding |
| `.has_count("products", n)` / `.satisfies(path, \|v: T\| ..)` / `.equals(path, val)` / `.missing(path)` | All compile and work on `AssertablePage` |
| `POST` providers / `Form` component | `@inertiajs/react` `Form` accepts `action`, `method`, `disableWhileProcessing`, and a render-prop `({ processing })`; it compiles under strict `tsc` and `vp check` |
| `usePage<T>()` flash | `flash` is typed as `Record<string, unknown>`; `typeof flash.toast === "string"` narrows safely |

### 3.4 Phase 3 verification

Phase 3 adds the session cart (`Vec<CartLine>` under `"cart"`), live product resolution in `cart::show`,
stock-aware add/update/remove handlers, the lazy shared `cartCount` (sum of quantities), and the `Store/Cart`
page with per-line quantity/remove forms and the checkout form.

| Command | Result |
|---|---|
| `cargo test` | pass — 42 tests: 23 `tests/cart.rs`, 8 `tests/models.rs`, 6 `tests/products.rs`, 5 `tests/seeders.rs` |
| `cargo fmt --check` | pass |
| `cargo clippy --all-targets -- -D warnings` | pass |
| `npm run types:check` | pass |
| `npm run check` | pass (18 files formatted; 10 files linted/typechecked) |
| `npm run build` | pass (Vite Plus production build; `Store/Cart` page chunk emitted) |
| `#[validate(anyone, rules = Self::rules)]` + inherent `impl UpdateCartItem { async fn rules(&self, request: &Request, rules: Rules) }` | compiles; `request.model::<Product>("product").await?` resolves the bound product for `Rule::max_value(product.stock)`; `Valid` is the last handler argument |
| `laravel route:list` | pass — `/`, `/products/{product}`, `/cart`, `/cart/items/{product}`, `/cart/items/{product}/update`, `/cart/items/{product}/remove`, `/broadcasting/auth`, `/_workflow/resume`, `/{fallback}` |
| `POST /cart/items/{product}` | redirects back with `.from(...)`; adds/increments line; sold-out and ceiling flashes `"error"` and leave the cart unchanged; missing product 404 |
| `GET /cart` | renders `Store/Cart` with live `cart` rows + `subtotal`; drops lines for deleted products and updates/forgets the session cart; reflects price changes made after adding; `.equals("cartCount", n)` reads the lazy shared prop |
| `POST /cart/items/{product}/update` | valid update persists; `0`, `100`, `-1`, `"abc"`, and above-stock all redirect back with a `quantity` error and leave the cart unchanged; absent line flashes error and redirects back; missing product 404 |
| `POST /cart/items/{product}/remove` | removes the line, forgets `"cart"` when empty, absent line is a harmless redirect back, missing product 404 |
| Flash assertion | `.from(...).follow_redirects().await.assert_ok().assert_inertia().component("Store/...").flash("toast"|"error", "message")` works for `inertia::flash` on redirects |
| Session assertions | `.with_session(json!({ "cart": [...] }))` round-trips `Vec<CartLine>`; `.assert_session_where("cart", \|lines: Vec<CartLine>\| ...)` and `.assert_session_missing("cart")` compile and work |
| Frontend controlled quantity inputs | Per-line `<Form>` renders quantity from local state resynced on `item.quantity` changes; one page-level `errors.quantity` summary read via `usePage<CartPageProps>()` with `aria-invalid`/`aria-describedby` on every quantity input |

### 3.5 Phase 4 verification

Phase 4 adds the transactional checkout (`POST /checkout`), the order confirmation page (`GET /orders/{order}` →
`Store/Order`), and closes open items 4 and 7. The session cart key is now `pub(crate) cart::CART_KEY`, shared by
the cart and checkout handlers.

| Command | Result |
|---|---|
| `cargo test` | pass — 56 tests: 23 `tests/cart.rs`, 14 `tests/checkout.rs`, 8 `tests/models.rs`, 6 `tests/products.rs`, 5 `tests/seeders.rs` |
| `cargo fmt --check` | pass |
| `cargo clippy --all-targets -- -D warnings` | pass |
| `npm run types:check` | pass |
| `npm run check` | pass (19 files formatted; 11 files linted/typechecked) |
| `npm run build` | pass (Vite Plus production build; `Store/Order` page emitted) |
| `laravel route:list` | pass — 8 store routes: `/`, `/products/{product}`, `/cart`, `POST /cart/items/{product}`, `POST /cart/items/{product}/update`, `POST /cart/items/{product}/remove`, `POST /checkout`, `GET /orders/{order}` |
| `db::transaction(async \|_tx\| -> laravel::Result<CheckoutOutcome>)` | compiles and returns the enum value (`Placed(Order)` / `Rejected(String)`); all lines are validated live (missing product, zero quantity, above stock) before any write; `create!(Order)` / `create!(OrderItem)` join the transaction via savepoints; the rejection path returns `Ok(CheckoutOutcome::Rejected(..))` and writes nothing (`checkout_creates_nothing_when_a_later_line_is_invalid` proves zero orders/items); DB errors propagate via `?` and roll back |
| `redirect!(self::show, &order)` | compiles against the route-model-bound `GET /orders/{order}`; `checkout_redirects_to_the_confirmation_page_with_a_flash_toast` asserts the redirect, the cleared session cart, and the `toast` flash on the followed page |
| `POST /checkout` (invalid input) | empty cart → `Redirect::to("/cart")` + `error` flash + 0 orders; blank name, invalid email, and over-length fields redirect back with the field error, 0 orders, cart unchanged |
| `POST /checkout` (happy path) | order row has customer fields, live `total_cents`, and `status = "pending"` (omitted in `create!`, filled by `#[default]`); items are snapshots (`product_id = Some(id)`, `unit_price_cents`, `line_total_cents`); a price change between add and checkout is honoured (`checkout_uses_live_prices_when_creating_the_order`) |
| Rejections keep state | deleted product or over-stock line → `error` flash + redirect `/cart`, cart intact, no order; a second submit after success reports the empty cart; stock is **not** decremented (advisory, per plan) |
| `GET /orders/{order}` | renders `Store/Order` with `order` + `items` ordered by ascending `id`; persists on reload; deleting the product keeps the snapshot (`product_id` nulled, name/price still shown); missing order → 404 |

## 4. Open items to confirm while building Phases 1–4

Each item from the execution plan §2 is proven by a passing test or command and then recorded in §2 above.

1. **Phase 1 / 2 — query ordering and existence checks.** **Confirmed (Phase 1 & 2).** `Product::query().order_by(Product::id).get()`, `.exists()`, `.filter(Product::slug.eq(..)).first_or_fail()`, and `.count()` all compile and work (see §3.2). Phase 2 confirmed the ordered `Vec<Product>` serializes into `props! { products }` in that order, and that a `#[model]` route parameter (`show(product: Product)`) resolves or 404s before the handler runs (see §3.3). `OrderItem::query()` uses the same generated builder.
2. **Phase 1 — integer decode and defaults.** **Confirmed (Phase 1).** `table.integer("stock")` / `table.integer("quantity")` round-trip `u32` (tests set `stock = 40` and read it back; the `stock = 0` seeded row reads back as `0`). `table.big_integer("price_cents")` round-trips `i64` (`5_000_000_000`). `#[default] status: String` on `Order` does return `"pending"` after `create!(Order { .. })` when `status` is omitted, and the `orders.status` column has `DEFAULT 'pending'`.
3. **Phase 3 — request-aware validation.** **Confirmed (Phase 3).** `#[validate(anyone, rules = Self::rules)]` with an inherent `impl UpdateCartItem { async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> }` compiles; `request.model::<Product>("product").await?` resolves the bound product and `rules.field("quantity", [Rule::max_value(product.stock)])` enforces the stock ceiling. `0`, `100`, `-1`, `"abc"`, and above-stock submissions all redirect back with a `quantity` error and leave the session cart unchanged (tests in `tests/cart.rs`; see §3.4).
4. **Phase 4 — transactions.** **Confirmed (Phase 4).** `db::transaction(async |_tx| -> laravel::Result<CheckoutOutcome>)` composes with `create!(Order)` / `create!(OrderItem)` (savepoints inside the transaction), returns the enum value, and the rejection path (`Ok(CheckoutOutcome::Rejected(..))`) writes nothing — `checkout_creates_nothing_when_a_later_line_is_invalid` proves zero orders/items; see §3.5.
5. **Phase 3 — session cart round-trip.** **Confirmed (Phase 3).** `with_session(json!({ "cart": [{"product_id": id, "quantity": n}] }))` decodes into `Vec<CartLine>` in handlers and tests; `assert_session_where("cart", |lines: Vec<CartLine>| ...)` and `assert_session_missing("cart")` compile and pass. `Session::get::<Vec<CartLine>>("cart").unwrap_or_default()`, `Session::put("cart", &lines)`, and `Session::forget("cart")` (when the cart empties) round-trip correctly; a `Session` clone in the shared lazy prop sees handler mutations.
6. **Phase 3 — Inertia flash assertions.** **Confirmed (Phase 3).** `AssertablePage` exposes `.flash(path, expected)`. Chain `.from(path)` → `.follow_redirects()` → `.await` → `.assert_ok().assert_inertia().component("Store/...").flash("toast" | "error", "message")` to follow the redirect and inspect the rendered page's `flash` field; used for add/sold-out/ceiling/absent-line flashes in `tests/cart.rs`.
7. **Phase 4 — redirect helper and error flash.** **Confirmed (Phase 4).** `inertia::flash("error", "...")?` + `Ok(Redirect::back())` (Phase 3) and `inertia::flash("error", msg)?` + `Ok(Redirect::to("/cart"))` for checkout rejections both work and are flash-asserted. `redirect!(self::show, &order)` compiles against the route-model-bound `GET /orders/{order}` and is asserted in `tests/checkout.rs`; see §3.5.
8. **Phase 4 — snapshot survives product deletion.** **Confirmed (Phase 1).** Deleting a `Product` with an existing `order_items.product_id` nulls the FK (`null_on_delete`) and leaves `product_id = None` with the snapshot fields intact. Deleting an `Order` cascades to its `order_items` (`cascade_on_delete`). Tested in `tests/models.rs`; the order page rendering was confirmed in Phase 4 (`order_confirmation_keeps_the_item_snapshot_after_the_product_is_deleted`; see §3.5).
9. **Phase 0 — CLI commands in the repo env.** **Confirmed (Phase 0/1).** `laravel key:generate` (Phase 0), `laravel migrate`, `laravel route:list`, and `laravel db:seed store` (Phase 1) all run against the local PG on 5433 in this repo. `laravel db:seed store` registers the seeder from its function name and runs the module's `store` fn; the second run is a no-op because the seeder returns early.
