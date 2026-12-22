# Crate & Cargo — Enhanced Codebase Execution Plan (v2)

> **Status: proposal awaiting approval.** Nothing in this plan has been implemented in the repository.
> v2 supersedes v1 and is written **after** generating a real scaffold, compiling it, and running the
> baseline checks against the bundled `laravel-rust 0.4.0` docs and source.
>
> Companion documents: `README.md` (product contract), `plan.md` (original draft POC overlay),
> `tech-stack-info.md` (feasibility research), `AGENTS.md` (working agreement).

---

## 0. Review summary

### 0.1 Verified baseline (2026-12-22)

The repository is still **documentation-only**: no `Cargo.toml`, `src/`, `database/`,
`resources/`, `tests/`, `vite.config.ts`, `tsconfig.json`, `.env`, `.github/`, or `node_modules/`.
The only addition on disk is `.toolchain/` (rootless tools, to be gitignored; see Appendix A).

**Environment now provisioned (rootless, project-local):**

| Tool | Location / value |
|---|---|
| Rust | `1.99.1` (rustup toolchain `1.99`, with `clippy` + `rustfmt`), `RUSTUP_HOME=.toolchain/rustup`, `CARGO_HOME=.toolchain/cargo` |
| Laravel CLI | `0.5.5` at `.toolchain/laravel/laravel` |
| PostgreSQL | `17.12`, cluster `.toolchain/pgdata`, socket `.toolchain/pgsock`, listening on `127.0.0.1:5433` (trust auth), database `laravel` |
| Registry/docs | `.toolchain/cargo/registry/src/index.crates.io-1949cf8c6b5b557f/laravel-rust-0.4.0/{docs,src}` |
| Temp scaffold | `/tmp/opencode/scaffold/crate-and-cargo` (generated with `laravel new crate-and-cargo --rust`) |

System Rust is 1.84.0 (too old for `rust-version = "1.99"`), system PostgreSQL on 5432 requires an
unknown password, and there is no system `cargo`/`laravel` on `PATH`; every command must use the env
exports in Appendix A. The temp scaffold is **not** repo code.

**Scaffold generated and verified green** (`/tmp/opencode/scaffold/crate-and-cargo`):

| Check | Command | Result |
|---|---|---|
| Backend tests | `DATABASE_URL=postgres://postgres@127.0.0.1:5433/laravel cargo test` | 2/2 pass (`tests/api.rs`, `tests/welcome.rs`); env override of `.env` confirmed |
| Format | `cargo fmt --check` | clean |
| Lint | `cargo clippy --all-targets -- -D warnings` | clean (~2m24s cold; lint/fmt separately from test build) |
| Types | `npm run types:check` | pass |
| Frontend check | `npm run check` | 14 files formatted, 6 files lint/type clean |
| Build | `npm run build` | pass (790 ms; 569 modules) |

Scaffold contents inherited in Phase 0: `Cargo.toml` (edition 2024, `rust-version = "1.99"`,
`laravel-rust = "0.4"` resolving to `0.4.0` with `database-postgres`, `redis`, `sqs`; `mimalloc`),
`Cargo.lock`, `build.rs`, `rustfmt.toml`, `.cargo/config.toml` (includes optional
`config.local.toml`), `.editorconfig`, `.gitattributes`, `.npmrc`, `.github/workflows/ci.yml` +
`.github/dependabot.yml`, `src/` (`app.rs`, `lib.rs`, `main.rs`, `testing.rs`, `config/`, `console/`,
`events/`, `http/handlers`, `http/middleware`, `listeners/`, `models/user.rs` + factory,
`routes/{web,api,channels}.rs`), `database/` (four default migrations, `schema/.gitkeep`,
`seeders/mod.rs`), `resources/` (`js/app.tsx`, `js/pages/{Welcome,Error}.tsx`,
`js/welcome/artwork.tsx`, `css/app.css`, `views/app.html`), `public/{favicon.ico,robots.txt}`,
`storage/` nested `.gitignore`s, `tests/{welcome,api}.rs`, `vite.config.ts`, `tsconfig.json`,
`package.json` + `package-lock.json`, `CLAUDE.md` (`@AGENTS.md`), `LICENSE.md`, `AGENTS.md`,
`.agents/skills/` (8 framework skills), `.env.example`, `.env` (generated, ignored).

### 0.2 Verified framework facts (from bundled `laravel-rust 0.4.0` docs + source)

These replace guesses in v1 / `plan.md`. Source of truth: the installed Markdown docs and crate
source under `.toolchain/cargo/registry/...`; online equivalent `https://laravel.com/rust/docs/0.x/<page>.md`.

| Area | Verified fact | Impact |
|---|---|---|
| **IDs** | Scaffold `User` uses `pub id: u64`; `create!`/model macro return `u64`; `Decode for u64` exists; `table.id()` = auto-increment big-integer PK. Docs table says `i64` or smaller integers, but `u64` is what the scaffold uses and is supported. | All model `id`, `product_id`, `order_id` are `u64`. Never hardcode IDs in tests. |
| **Column types** | `table.id()` → big auto-increment PK; `table.integer(name)` → 32-bit; `table.big_integer(name)` → 64-bit; `table.timestamps()`, `table.foreign_id(name)`, `.constrained()`, `.cascade_on_delete()`, `.null_on_delete()`, `.index([..])`, `.unique()`, `.nullable()`, `.default(...)` all exist. | `price_cents`, `total_cents`, `unit_price_cents`, `line_total_cents` are **`big_integer` + `i64`**; `stock`/`quantity` are `integer` + `u32` (verify decode at compile time; fallback `i32`). |
| **Migrations** | `migrations!` scans top-level `database/migrations/*.rs` at compile time; each file has `pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()>`; runs in name (timestamp) order; `laravel make:migration create_products_table` scaffolds files; forward-only. | Generate product/order/order-item migrations with the CLI; never edit the four default migrations. |
| **Models** | `#[model]` derives `Serialize` (all columns unless `#[serde(skip)]`); table = plural snake_case; `Timestamp` maps `timestamps()`; `#[default]` on a field lets `create!` omit a DB-defaulted column. | Product/Order/OrderItem serialize directly into Inertia props (no sensitive columns). |
| **Factories** | Live **beside the model** in `src/models/<model>.rs`: `#[factory(Product)] pub struct ProductFactory;` with `fn definition(fake: &mut Faker) -> impl IntoCreate<Product>` using `create!`, and `pub fn state(self, ..) -> Self` methods (`self.state(|row, _| row.field(...))`). Re-export factories from `src/models/mod.rs`. | No `database/factories/` directory. `Product::factory().count(3).create().await?`. |
| **Handlers / extractors** | `Session` implements `FromRequestParts`; route-bound `#[model]` params resolve from matching snake_case route params (404 if missing); **`Valid<T>` consumes the body and must be last** (destructure `Valid(form): Valid<Input>`); `ValidRequest<T>` exists if the raw `Request` is also needed. | `async fn update(product: Product, session: Session, Valid(input): Valid<UpdateCartItem>)`; `checkout::store(session: Session, Valid(input): Valid<CheckoutInput>)`. |
| **Validation** | `#[validate(anyone)]` (or `authenticated`/`authorize`) is required on every `#[laravel::input]`. Rules are typed: `required`, `email`, `max_length(255)`, `min_value(1)`, `max_value(99)`; bounds accept any integer via `Number`. Request-aware rules: `#[validate(anyone, rules = Self::rules)]` + `async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules>` with `rules.field("quantity", [Rule::max_value(product.stock)])`; `request.model::<Product>("product").await?` (docs' stock-ceiling example uses `quantity: u32` and `Rule::max_value(product.stock)`). Post-validation checks use `invalid!(field => "message")` (redirect back + errors + old input for web; 422 for JSON). | Stock ceiling on cart update is handled by request-aware rules (no manual ceiling branch needed). `invalid!` available if a dynamic error is needed. |
| **Validation failure semantics** | **D1 resolved:** web/form/inertia requests redirect **back** with errors + old input (302), not 422; JSON/API clients get 422. Tests: `.assert_redirect_back_with_errors(&["quantity"])` (set `.from(...)` where needed), `.assert_invalid(&["field"])` for JSON/`assert_invalid_messages`. | README's "returns a 422" wording must change to "redirects back with a field error". |
| **Redirects & routing** | `redirect!(handler, &model)` / `redirect!(handler)` / `route!(...)` are compiler-checked by handler fn (in prelude). `Redirect::back()`, `Redirect::to("/path")`, `.with("key", val)` (session flash, not Inertia flash); `route.fallback(async || laravel::abort(404))` already in scaffold. | Use `Ok(redirect!(checkout::show, &order))`; **not** `Redirect::to(format!("/orders/{}", id).as_str())`. |
| **Inertia flash** | `inertia::flash("toast", "message")?; Ok(Redirect::back())` (free fn, works with any redirect), or `inertia::render(...).flash("toast", ...)`; or with `Inertia` extractor: `inertia.flash("toast", "...").back()` (returns `HttpResponse`). In React: `usePage().flash` values are `unknown` — narrow with `typeof x === "string"` before rendering. Flash is delivered in the page's `flash` field, not props. | Use key `"toast"` for success and `"error"` for error messages; narrow both client-side. |
| **Shared props** | `HandleInertiaRequests::share(&self, request: &Request) -> laravel::Result<Props>`; for data that may change in the handler (cart count), clone `Session` and wrap in `inertia::lazy(async move || ...)`. | Add lazy `cartCount` to shared props in Phase 3; keep/trim scaffold's `name`/`status`. |
| **Transactions** | `db::transaction(async |tx| { ... Ok(value) }).await?` — commits on `Ok`, rolls back on `Err`, returns the closure's value; queries on the connection (including model queries and `create!`) join the active transaction; `create!` inside a transaction uses a savepoint; nested `db::transaction` = savepoint; `task::spawn` queries fail inside a transaction. | Checkout resolves all cart lines and writes `Order` + `OrderItem`s in one `db::transaction`; business rejection returns `Ok(Outcome::Rejected)` **before** any write; real DB errors propagate via `?` and roll back. |
| **Seeders** | `#[seeder]` fn name = CLI name (e.g. `#[seeder(store, without_events)] pub async fn store()`); discovered automatically once the module is declared in `database/seeders/mod.rs` and the fn re-exported; `#[seeder(default)]` is used by bare `laravel db:seed`; each seeder runs once per `db:seed` run; **not** automatically idempotent across runs (docs show `upsert` by unique key). | Register `mod store; pub use store::store;`. Keep `store` idempotent by returning early if products exist (AGENTS §10). Make the `default` seeder delegate to `store` (drop the example `User` creation; no auth in this POC). |
| **Testing harness** | `src/testing.rs`: `for_testing(CARGO_MANIFEST_DIR).with_envs([... CACHE_STORE=memory, QUEUE_CONNECTION=sync, SESSION_DRIVER=memory, INERTIA_SSR=false ...]).refresh_database()`; reads `.env.testing` or `.env` and env vars override (confirmed with `DATABASE_URL`). Helpers include `assert_ok`, `assert_redirect`, `assert_redirect_to`, `assert_redirect_to_route`, `assert_redirect_back`, `assert_redirect_back_with_errors`, `assert_invalid`, `assert_valid`, `assert_inertia().component(..).has(..).equals(..).missing(..)`, `assert_head()`, `assert_see`/`assert_dont_see`, `assert_database_has/missing/count/empty`, `with_session(json!({...}))`, `assert_session_has/present/missing/where`, `assert_session_has_input`. | Use `#[laravel::test]` + `laravel::testing::prelude::*`; keep `refresh_database()`; seed cart via `with_session`; assert DB + session + Inertia page. How Inertia *flash* is asserted is a Phase 0 note (if no direct helper, assert redirect + session/DB and cover the rendered message in a client/page test). |
| **Scaffold tests/routes** | Tests are `tests/<resource>.rs`; `tests/welcome.rs` asserts `GET /` ok; `tests/api.rs` asserts `/api/version`. Scaffold ships `example_middleware`. | Phase 2 removes the example welcome handler/page/artwork/test, `routes/api.rs` + `tests/api.rs`, and `example_middleware`, leaving the 8 README web routes + health `/up`. |
| **Frontend stack** | React 19, Inertia React 3.11, Tailwind CSS 4.3 via `@tailwindcss/vite`, Vite Plus (`vp`, `vp check` = fmt + type-aware lint/typecheck), TS strict with `@/*` → `resources/js/*`, `createInertiaApp({ serverHead: true, progress })`. Pages are resolved from `resources/js/pages/<Component>.tsx`. `app.html` currently loads Instrument fonts from `fonts.bunny.net`. | Tokens live in `resources/css/app.css` via `@theme`; **no `tailwind.config.js`**. Remove external font links; self-host fonts under `public/fonts/` (offline-safe). |
| **Error page** | `HandleInertiaRequests::error_page() -> Some("Error")`; `resources/js/pages/Error.tsx` receives `{ error: { status, message } }`. | 404s render through `Error.tsx`; restyle in Phase 5. |

### 0.3 Document inconsistencies to resolve

| # | Where | Inconsistency | Resolution |
|---|---|---|---|
| D1 | `README.md` checklist; `plan.md` §3 | "quantity `0` or `100` returns a **422**" vs Inertia web form behaviour. | Verified: redirects **back** with errors + old input (302); 422 only for JSON. Reword README; test `assert_redirect_back_with_errors(&["quantity"])`. |
| D2 | `README.md` seeder vs checklist | Six seeded products all have stock > 0, yet checklist requires `stock = 0` showing "Sold out". | Make **Desk Brush** `stock = 0`; document in README. |
| D3 | `README.md` Requirements vs machine | Requires Rust 1.99+; system has 1.84, no CLI, no DB. | Rootless toolchain under `.toolchain/` (gitignored); README documents exact env exports + local PG 17 setup; CI installs its own. |
| D4 | `AGENTS.md` pnpm preference vs repo | Repo ships `package.json` with npm scripts, `.gitignore` says `package-lock.json` is tracked, scaffold writes `package-lock.json`. | Use **npm**; record the exception in AGENTS ("npm to match the scaffold and committed lockfile"). |
| D5 | `README.md` "before first commit" | Clone URL placeholder `<your-org>`, MIT badge without `LICENSE`, framework version unpinned, no screenshot, route table says "All routes are web routes" (scaffold has `/api/version` + `/up`). | Phase 0 adds MIT `LICENSE.md`; Phase 7 updates README (version `0.4.0`, Rust 1.99, route table = 8 store routes + `/up` health, screenshot, real URL or explicit placeholder). |
| D6 | `AGENTS.md` header / `.gitignore` | Mentions `CLAUDE.md` importing `@AGENTS.md`; file absent. | Add `CLAUDE.md` containing `@AGENTS.md` (matches scaffold). |
| D7 | `AGENTS.md` file map vs scaffold | Lists old layout (`src/routes/web.rs` ok; no mention of `src/http/middleware/`, `src/testing.rs`, `src/config/`, `src/console/`, `database/schema`, `.github/`); says factories in `database/factories` while real convention is beside the model; says `i64` ids. | Phase 0 splices scaffold conventions into AGENTS; Phase 7 reconciles map, `u64` ids, factory location, seeder registration. |
| D8 | Repo `.agents` vs scaffold `.agents/skills` | Repo `.agents/` is an untracked symlink `skills -> ../skills/` pointing at the tracked global `skills/` corpus; scaffold ships 8 framework skills under `.agents/skills/`. | Copy the 8 framework skill folders into tracked `skills/<name>/` so `.agents/skills/<name>/SKILL.md` pointers in `AGENTS.md` resolve; do not replace the symlink or others. |
| D9 | `README.md` Limitations vs seeder | "Products are managed by editing the seeder and re-running it" conflicts with early-return idempotency. | Seed once on a fresh DB; to change the catalog in dev, edit the seeder and reseed a fresh DB. Reword limitation in Phase 7. |

### 0.4 Draft plan (`plan.md`) findings — verified fixes

Severity: **H** = violates `AGENTS.md` or breaks a stated behaviour; **M** = correctness/robustness risk; **L** = polish.

| # | Sev | Finding | Verified fix |
|---|---|---|---|
| C1 | H | `checkout::store(Valid(input), session)` puts `Valid<T>` first. | `checkout::store(session: Session, Valid(input): Valid<CheckoutInput>)` (`Valid` last; `Session` is a parts extractor). |
| C2 | H | Checkout writes `Order` then loops `create!(OrderItem)` with no transaction; totals come only from session snapshots; no re-check of products/stock/price. | One `db::transaction`; resolve all lines live; reject missing/over-stock lines before any write; totals from live prices; `create!` joins the transaction; clear session only after commit. |
| C3 | H | `cart::update` only validates `1..=99`; no stock ceiling; silent no-op when product not in cart. | Request-aware validation: `#[validate(anyone, rules = Self::rules)]` + `Rule::max_value(product.stock)` (`request.model("product")`); missing line → `inertia::flash("error", ...)` + `Redirect::back()`. |
| C4 | H | No tests, no factories. | Phases 1–6 add factories beside models + `tests/{products,cart,checkout,seeders}.rs` per §4. |
| C5 | H | Overlay assumed APIs from memory; no scaffold/docs in repo. | Phase 0 imports the verified scaffold and records API notes in `docs/laravel-rust-api-notes.md`; never guess beta APIs. |
| C6 | H | Environment cannot compile (Rust 1.84, no CLI, no DB). | Resolved: rootless `.toolchain` (Rust 1.99.1, Laravel CLI 0.5.5, PG 17.12 on 5433); scaffold baseline green. |
| C7 | M | `table.integer(...)` used for money; models use `i64`; IDs typed `i64`. | Money: `table.big_integer(...)` + `i64`. IDs: `u64` (matches scaffold `User`; `create!` returns `u64`). `stock`/`quantity`: `table.integer(...)` + `u32` (compile-checked; `i32` fallback). |
| C8 | M | No ordering on catalog or order items. | Explicit ordering via verified query-builder API (ascending `id`; confirm exact method in Phase 0 notes); tests assert order. |
| C9 | M | `order_items.order_id` FK has no index. | Add `table.index(["order_id"])` in the order_items migration. |
| C10 | M | Cart lines snapshot name/price/image; pages/checkout trust them. | Session stores only `CartLine { product_id: u64, quantity: u32 }`; `cart::show` and checkout resolve live `Product` rows; `order_items` remains the snapshot. |
| C11 | M | Seeder hotlinks six Unsplash images; no sold-out item. | Local images in `public/images/products/` referenced as `/images/products/<slug>.webp` (five products; Wool Blend Socks intentionally has `image_url = None`); Desk Brush `stock = 0`. |
| C12 | M | `/orders/{id}` sequential/guessable (known limitation). | Documented; opaque `public_id` considered only in optional Phase 8. |
| C13 | M | `StoreLayout` casts `page.flash as Flash`; no shared types; `Product` duplicated. | Shared `resources/js/types/store.ts`; narrow `usePage().flash` values with `typeof`; shared props typed; no `as any`. |
| C14 | M | Checkout not idempotent on double submit before first response. | Document as limitation (AGENTS §10 says do not add retry logic without a plan); empty-cart guard covers post-success resubmit; test it. |
| C15 | L | `Redirect::to(format!("/orders/{}", id).as_str())` temporary borrow. | `Ok(redirect!(checkout::show, &order))` (compiler-checked route helper). |
| C16 | L | Missing empty states, `NaN` quantity input, un-synced `QuantityForm`, missing button pending labels. | Phase 5 frontend pass; controlled inputs, min/max, pending/disabled labels, empty states on Index/Cart. |
| C17 | L | Generic stone/white card UI; no skip link/`aria-invalid`/`aria-describedby`/dismissible toast. | Phase 5 bespoke design direction + a11y pass. |
| C18 | L | `Order.tsx` declares email/status but never renders them. | Phase 4/5 renders customer name/email, status, snapshot items; trims unused fields. |
| C19 | L | No `laravel::head`/SSR; no CI. | Scaffold CI adopted and adapted (Phase 6); SSR/`head` only in optional Phase 8. |
| C20 | L | No `src/testing.rs` reference / `refresh_database()`. | Scaffold ships `src/testing.rs` with `refresh_database()`; keep it untouched. |
| C21 | M | Draft uses `inertia::flash` but never reads it in a typed layout; scaffold shares `status` via session. | Share `name` + lazy `cartCount`; client reads `usePage().flash.toast` / `.error` with `typeof` checks; drop unused `status` share. |
| C22 | M | Draft uses `Redirect::back()`/`Redirect::to` strings only; no route helpers. | Cart mutations flash via `inertia::flash` + `Redirect::back()`; checkout success uses `redirect!(checkout::show, &order)`; empty-cart redirect uses `Redirect::to("/cart")`. |
| C23 | M | Draft `#[seeder] pub async fn store()` is not registered; default seeder creates a `User` (duplicate email on rerun). | `database/seeders/store.rs` with `#[seeder(store, without_events)]`; `mod store; pub use store::store;` in mod.rs; `database` default seeder delegates to `store().await`; early return when products exist. |
| C24 | M | No shared cart count in scaffold `HandleInertiaRequests`. | Add `cartCount => inertia::lazy(...)` using a cloned `Session` (docs' pattern). |
| C25 | L | Scaffold `app.html` loads fonts from `fonts.bunny.net` (external request; offline/CI risk). | Remove bunny.net links; self-host display/body fonts in `public/fonts/` with fallback stacks (Phase 5). |
| C26 | M | Draft `order_items.product_id` is NOT NULL with restrict-by-default FK, contradicting "product may be deleted; order items are a snapshot". | `product_id: Option<u64>` in the model; `table.foreign_id("product_id").nullable().constrained().null_on_delete()`; checkout stores `Some(product.id)`; deleting a product keeps the confirmation page intact (tested). |

### 0.5 What the draft plan gets right (keep)

- Inertia-only pages, small handler surface mapped 1:1 to the 8 README routes; no API layer for pages.
- Integer-cents money, snapshot order items, idempotent seeder, forward-only migrations.
- `#[validate(anyone)]` on every input; `Valid<T>` last (except C1, fixed).
- Cart guards on `add` (sold out, ceiling) and empty-cart checkout guard; flash toasts.

### 0.6 Critique of v1 (what changed after verification)

| v1 said | Verified reality | v2 change |
|---|---|---|
| "No cargo/rustc/CLI/DB; Phase 0 installs them globally." | Rootless toolchain already installed under `.toolchain/`: Rust 1.99.1, Laravel CLI 0.5.5, PG 17.12 on 5433. System Rust 1.84 is unusable. | Phase 0 only imports the scaffold + documents env exports; `.toolchain/` gitignored. |
| "Create `.github/workflows/ci.yml` in Phase 6." | Scaffold ships `ci.yml` (rust job with Postgres 18 service + fmt/clippy/test, frontend job with Node 24/typecheck/check/build) and `dependabot.yml`. | Phase 6 **adapts** the scaffold workflow: pin toolchain `1.99`, align PG to `postgres:17-alpine`, keep npm cache/steps. |
| "IDs are `i64`; use `big_integer` for all integers." | IDs are `u64` (scaffold `User.id`); `integer` is 32-bit, `big_integer` is 64-bit. | `u64` IDs; `i64` + `big_integer` for money; `u32` + `integer` for stock/quantity. |
| "Factories in `database/factories/`." | Factories live beside models in `src/models/<model>.rs` with `#[factory]`. | Phase 1 puts `ProductFactory` (and later `OrderFactory` if needed) beside the model. |
| "Seeder is `#[seeder] pub async fn store()`." | Seeder CLI name = fn name; module must be declared/re-exported; default `database` seeder runs for bare `db:seed`. | `#[seeder(store, without_events)]`; register/re-export; default delegates to store; drop example user seeding. |
| "Use `Redirect::to(...)`/verify route helper." | `redirect!(handler, &model)` is compiler-checked; Inertia flash is separate from `Redirect::with`. | Use `redirect!` + `inertia::flash`/`Redirect::back`. |
| "Manual stock-ceiling check with field error as API allows." | Docs provide request-aware rules: `rules = Self::rules`, `request.model("product")`, `Rule::max_value(product.stock)` with `u32` quantity. | Use request-aware validation for the ceiling; `invalid!` remains available. |
| "Transaction API to be verified." | `db::transaction(async |tx| { ... }).await?`; closure return value; queries/`create!` join the tx. | Phase 4 uses the verified API and an `Outcome` enum for business rejection before any write. |
| "Fonts local/system unless approved." | Scaffold `app.html` pulls Instrument fonts from bunny.net. | Remove bunny.net; self-host `Instrument Serif` + `Archivo` (OFL) under `public/fonts/` (or system fallback) — no runtime external requests. |
| "Copy scaffold `.agents/skills/`." | Repo `.agents/skills` is a symlink to `../skills/` (tracked corpus). | Copy the 8 framework skill folders into `skills/` (tracked); symlink stays intact. |
| "Add `CLAUDE.md`/`LICENSE` if missing; merge `package.json`." | Scaffold ships `CLAUDE.md` (`@AGENTS.md`) and `LICENSE.md` (MIT, Laravel Holdings copyright); scaffold `package.json` equals repo's plus `name`/`description`; `package-lock.json` generated. | Add `CLAUDE.md`; add MIT `LICENSE.md` with project-owner copyright (matching README badge); keep repo `package.json` name/description + scaffold `package-lock.json`; `npm ci` in repo. |
| "All routes are Inertia pages; no API." | Scaffold ships `/api/version` + `tests/api.rs` + `example_middleware` + welcome example. | Phase 2 removes the scaffold examples so the final app has the 8 store routes + framework health `/up`. |
| "Check `docs/` for API notes." | Repo `docs/` holds unrelated left-over scripts from another project. | Write only **new** `docs/laravel-rust-api-notes.md` and `docs/screenshot.png`; leave the unrelated files untouched. |

### 0.7 Risk implications from `tech-stack-info.md`

- **Beta drift** → pin `laravel-rust = "0.4"` (resolved `0.4.0`); every API confirmed against bundled docs/source;
  record in `docs/laravel-rust-api-notes.md`; never translate PHP/Axum APIs from memory.
- **Cold build cost (~3 min)** → one backend job; cargo cache in CI; use targeted `cargo test <module>` locally;
  expect clippy cold run ~2–3 min; keep `CARGO_INCREMENTAL=0` semantics in CI.
- **Forward-only migrations** → get column types, FKs, indexes right in Phase 1; any change later is a new migration.
- **No Blade/Livewire/Filament** → MiniJinja shell only.
- **Inertia-only web routes** → no REST endpoints for pages; keep only framework health `/up`.
- **SSR optional** → `INERTIA_SSR=false` (already in `testing.rs`); SSR only if Tier B is approved.

---

## 1. Scope, locked decisions, and non-goals

### 1.1 Scope — Tier A "POC+ hardened" (Phases 0–7)

A working, tested, deployable-quality POC delivering everything `README.md` promises, with the draft's
defects fixed, the real scaffold baseline committed, full feature tests, CI, and a bespoke accessible UI.

- **Pinned baseline:** Laravel Rust `0.4.0`, Rust `1.99`, Inertia React 3.11, Tailwind 4.3, React 19.
- **Data:** products, orders, order_items + models + factories + idempotent seeder.
- **Storefront:** `/`, `/products/{product}`, live-resolved stock-aware session cart (`/cart`),
  transactional checkout, order confirmation (`/orders/{order}`).
- **Quality:** `#[laravel::test]` suite, factories with states, CI, typecheck/lint/fmt/build gates.
- **Docs:** README/AGENTS/CLAUDE reconciled with reality; verified API notes file.

**Product boundary stays:** no auth, no payments, **stock stays advisory** (never decremented), guest session cart,
snapshot order items, order status starts `"pending"`.

### 1.2 Decisions locked by best judgment (previously open in v1 §7)

| Decision | Choice | Why |
|---|---|---|
| Scope tier | **A** (Phases 0–7); B/C remain separate optional plans | Harden the POC without touching AGENTS §14 stop-and-ask boundaries |
| Database | **PostgreSQL** (local 17.12 on 5433 here; CI `postgres:17-alpine`; `.env.example` keeps default 5432 URL) | Matches scaffold feature `database-postgres` and `.env.example` |
| Cart source of truth | Session stores **`product_id` + `quantity` only**; pages/checkout resolve live product rows | Prevents stale price/name and deleted-product cart corruption; order items stay the snapshot |
| Stock at checkout | **Advisory** (not decremented); ceiling enforced on `add` and `update` | Matches POC boundary + AGENTS §10; decrement only in Tier C plan |
| Seeder assets | **Local** product images under `public/images/products/` (5 products); Wool Blend Socks has no image; Desk Brush `stock = 0` | Offline/CI-safe; D2 satisfied |
| Fonts | **Self-hosted** `Instrument Serif` (display) + `Archivo` (body) in `public/fonts/` with OFL license files; system mono stack; remove bunny.net | No runtime external requests, distinctive editorial voice |
| Design direction | **Field Goods / cargo manifest** (below) | Distinctive, grounded in the product |
| Unrelated `docs/` scripts | **Untouched** | Belong to another repository |
| Package manager | **npm** | Scaffold + `package-lock.json` + repo `.gitignore` say npm |
| Scaffold examples | Keep as-is in Phase 0 baseline commit; **remove** welcome handler/page/test, `routes/api.rs` + `tests/api.rs`, `example_middleware` in Phase 2 | Final route surface = 8 store routes + health `/up` |

### 1.3 Optional tiers (separate plans, only if approved)

- **Tier B — Bundled-stack showcase (Phase 8):** opaque order `public_id` (ULID/UUID + unique index + route
  binding) to de-enumerate confirmation URLs; catalog search via `laravel::search` (`GET /?q=`, validated,
  empty-results state); deferred props with skeleton; SSR (`npm run build:ssr`) + `laravel::head` SEO/OG
  (`INERTIA_SSR=true` documented and tested). Each item is a small plan with tests.
- **Tier C — Post-POC roadmap (Phase 9):** auth + order ownership, stock reservation/decrement with row locking,
  admin CRUD, payments, order history, email receipts. Each touches AGENTS §14 stop-and-ask boundaries.

### 1.4 Non-goals for Phases 0–7

Auth, payments, stock decrement/reservation, admin CRUD, order history, emails, refunds, SSR, search,
benchmarks, framework migration, cleanup of unrelated `docs/` scripts, deleting git-ignored toolchain.

---

## 2. Phase 0 — remaining verification checklist

Most of v1's API checklist is answered in §0.2. The following still get confirmed **while building Phases 1–3**
and recorded in the new `docs/laravel-rust-api-notes.md` (the notes file is written in Phase 0 with §0.2 and
updated as each item is proven by a passing test):

1. Query ordering method for `Product::query()` / `OrderItem::query()` (ascending `id`) and `exists()`/`count()`.
2. `u32` decode/encode against `table.integer("stock")` and `table.integer("quantity")`; `#[default]` on `Order.status`
   (or explicit status at create).
3. Request-aware validation compiles with `#[validate(anyone, rules = Self::rules)]` on the update route and
   `request.model::<Product>("product")`; error key is `quantity`.
4. `db::transaction(async |_tx| { ... Ok(Outcome) })` composes with `create!(Order)` / `create!(OrderItem)` and
   returns the enum value; rejection path writes nothing.
5. `with_session(json!({ "cart": [{"product_id": id, "quantity": n}] }))` round-trips `Vec<CartLine>`, and
   `assert_session_where("cart", |lines: Vec<CartLine>| ...)` / `assert_session_missing("cart")` compile.
6. How to assert an Inertia flash message in a feature test (if there is no direct helper, assert the redirect,
   session/DB state, and cover the rendered flash in a page test; record the limitation).
7. `redirect!(checkout::show, &order)` compiles and matches the route table; `inertia::flash("error", "...")?`
   before `Redirect::back()`/`Redirect::to("/cart")` works.
8. `Product` delete with an existing `order_items.product_id` nulls the FK (`null_on_delete`) and the order page
   still renders snapshot fields.
9. `laravel migrate`, `laravel db:seed store`, `laravel route:list`, `laravel key:generate` in the repo env with
   the local PG (already exercised in the scaffold via `cargo test`; CLI commands verified in repo Phase 0).

Rule: **installed docs win for framework behaviour; `AGENTS.md` wins for Crate & Cargo domain rules.** Record
any genuine conflict instead of silently picking a side.

---

## 3. Phased execution plan (Tier A)

Each phase follows TDD (red → green → refactor → commit), ends in a verifiable state, and lands in its own
commit(s). Commands run from the repo root with the env exports in Appendix A.

---

### Phase 0 — Import the verified scaffold and record API notes

**Goal:** the repo contains the pinned Laravel Rust `0.4.0` scaffold, baseline checks pass, docs are not
overwritten, and verified API notes are committed.

**Work:**
1. Add `/.toolchain/` to `.gitignore` (append; keep all existing rules and comments). Verify `git status`
   never lists `.toolchain/`, `.env`, `target/`, `node_modules/`, `public/build/`.
2. Copy scaffold files from `/tmp/opencode/scaffold/crate-and-cargo`:
   - **As-is:** `Cargo.toml`, `Cargo.lock`, `build.rs`, `rustfmt.toml`, `.cargo/config.toml`, `.editorconfig`,
     `.gitattributes`, `.npmrc`, `src/`, `database/` (default migrations, `schema/.gitkeep`, `seeders/mod.rs`),
     `resources/`, `public/favicon.ico`, `public/robots.txt`, `storage/` (with nested `.gitignore`s), `tests/`,
     `vite.config.ts`, `tsconfig.json`, `.github/`.
   - **`package.json`:** use scaffold fields plus keep repo's `name` (`crate-and-cargo`) and `description`.
     Copy scaffold `package-lock.json` (same dependency set; diff showed only name/description missing in scaffold).
   - **Do not overwrite:** repo `README.md`, `AGENTS.md`, `plan.md`, `tech-stack-info.md`, `execution-plan.md`,
     `.gitignore` (only append `/.toolchain/`), `.env.example` (repo's is a superset with the same keys; verified
     key-for-key), `docs/` leftovers.
   - **`CLAUDE.md`:** add with content `@AGENTS.md`.
   - **`LICENSE.md`:** add MIT license with project-owner copyright (README already shows an MIT badge; scaffold's
     file uses Laravel Holdings' copyright, so write ours rather than copying that line).
   - **`AGENTS.md`:** minimal merge now — splice the scaffold's "Project Layout / Commands / Conventions / Skills"
     facts (real paths, npm commands, doc-first rule) into the existing file while keeping all domain rules;
     full reconciliation is Phase 7.
   - **Framework skills:** copy the 8 directories from scaffold `.agents/skills/*` into tracked `skills/<name>/`
     (`writing-laravel-rust-apps`, `database-and-models`, `validation-and-input`, `auth-and-authorization`,
     `queues-and-workflows`, `testing-laravel-rust-apps`, `inertia-frontend`, `upgrading-laravel-rust`) so the
     existing `.agents/skills` symlink resolves them; leave the existing `skills/` corpus and `.agent`/`.agents`
     symlinks alone.
   - **Not copied:** scaffold's `node_modules/`, `target/`, `.env`, `public/build/`, and its own
     `README.md`/`AGENTS.md` (repo versions win).
3. Create local `.env` from `.env.example`; set `APP_KEY` via `laravel key:generate`; set local
   `DATABASE_URL=postgres://postgres@127.0.0.1:5433/laravel` (5433 is this machine's rootless PG; `.env.example`
   keeps the default portless URL for normal setups). Confirm `.env` stays gitignored.
4. Install frontend deps freshly in the repo: `npm ci` (never copy scaffold `node_modules`).
5. Run the repo baseline:
   - `cargo test` against `127.0.0.1:5433/laravel` (scaffold's `welcome` + `api` tests),
   - `cargo fmt --check`,
   - `cargo clippy --all-targets -- -D warnings`,
   - `npm run types:check`, `npm run check`, `npm run build`,
   - `laravel migrate` (four default migrations on the fresh `laravel` DB) and `laravel route:list`.
6. Write `docs/laravel-rust-api-notes.md` with §0.2's facts, source paths, the env recipe, and the open items
   from §2 marked "to confirm in Phase N".
7. Pin the version in `README.md` requirements/framework mention and in `AGENTS.md` "Tested against
   Laravel Rust 0.4.0 (Rust 1.99)".

**Commits:** `chore: import Laravel Rust 0.4.0 scaffold` (code + configs), `docs: record verified Laravel Rust API notes`.

**Exit criteria:** all baseline commands green in the repo; `Cargo.lock` + `package-lock.json` tracked;
`git status` shows only intended Phase 0 files; docs untouched except AGENTS merge + README version pin;
API notes committed.

**Risks/gates:** copying scaffold's `.env`/`node_modules`/`target` by accident; overwriting repo `package.json`
name/description; `.agents/skills` is a symlink (don't `rm`/replace); `npm ci` requires network (already used
successfully by scaffold install).

---

### Phase 1 — Data layer: migrations, models, factories, seeder, images

**Goal:** schema, typed models, factories, local images and an idempotent seeder, proven by tests.

**Work (TDD order):**
1. **Migrations** via `laravel make:migration create_products_table` etc. (never edit the four default
   migrations):
   - `products`: `table.id()`; `name` string; `slug` string `.unique()`; `description` text; `price_cents`
     `big_integer`; `stock` `integer`; `image_url` string `.nullable()`; `timestamps()`.
   - `orders`: `table.id()`; `customer_name` string; `customer_email` string; `total_cents` `big_integer`;
     `status` string `.default("pending")`; `timestamps()`.
   - `order_items`: `table.id()`; `order_id` `foreign_id("order_id").constrained().cascade_on_delete()` +
     `table.index(["order_id"])`; `product_id` `foreign_id("product_id").nullable().constrained().null_on_delete()`
     (C26: snapshot survives product deletion); `product_name` string; `unit_price_cents` `big_integer`;
     `quantity` `integer`; `line_total_cents` `big_integer`; `timestamps()`.
2. **Models** (`src/models/product.rs`, `order.rs`, `order_item.rs`), exported from `src/models/mod.rs`
   without disturbing `User`:
   - `Product { id: u64, name: String, slug: String, description: String, price_cents: i64, stock: u32,
     image_url: Option<String>, created_at: Timestamp, updated_at: Timestamp }` + `#[factory(Product)]`
     beside it with states `out_of_stock` (`stock = 0`) and `without_image` (`image_url = None`), defaults
     filled in `definition` (`fake.unique()` slug/name, realistic cents, stock > 0).
   - `Order { id: u64, customer_name: String, customer_email: String, total_cents: i64, #[default] status: String,
     created_at, updated_at }` (+ factory if tests benefit; otherwise explicit `create!`).
   - `OrderItem { id: u64, order_id: u64, product_id: Option<u64>, product_name: String, unit_price_cents: i64,
     quantity: u32, line_total_cents: i64, created_at, updated_at }`.
3. **Seeder** `database/seeders/store.rs`:
   - `#[seeder(store, without_events)] pub async fn store() -> laravel::Result<()>`; idempotent early return if
     any product exists (AGENTS §10; not destructive).
   - Six products (keep draft names/prices): Field Notes No. 1 (`1800`, stock 40), Enamel Camp Mug (`2400`, 18),
     Canvas Utility Tote (`4800`, 12), Brass Key Clip (`1200`, 60), Wool Blend Socks (`1600`, 24, `image_url:
     None`), **Desk Brush (`2000`, stock 0)** — sold-out seed product (D2). Image URLs are local root-relative
     paths `/images/products/<slug>.webp` for the five with images.
   - `database/seeders/mod.rs`: `mod store; pub use store::store;`; change the `#[seeder(default, ...)]`
     `database()` to delegate to `store().await` and remove the example `User` creation (no auth in POC;
     avoids duplicate-email failure on rerun).
4. **Local images:** produce five optimized product images (same aspect ratio, ~1200px wide, ≤ ~150 KB each) in
   `public/images/products/<slug>.webp` (generated or composed for this store; no external hotlinks). Verify
   each file exists and the seeder points only at existing local paths.
5. **Tests** (`tests/seeders.rs`, plus model/factory assertions):
   - factory states create rows matching the schema; `Product::factory().count(3)` works; no hardcoded IDs;
   - calling `store()` twice leaves exactly 6 products (count stays 6);
   - seeded catalogue contains a `stock == 0` product (Desk Brush) and one `image_url == None` product;
   - every non-`None` `image_url` starts with `/images/products/` and the file exists under `public/`.
6. Run `laravel migrate` on the dev DB and `laravel db:seed store`; verify with a second run (still 6 rows).

**Verification:** `cargo test seeder` / `cargo test`; `cargo fmt --check`; `cargo clippy --all-targets -- -D warnings`;
`laravel migrate`; `laravel db:seed store` twice.

**Exit criteria:** migrations apply on a fresh DB; seeder idempotent across runs and via tests; models compile
against column types (no `i64`/`u64` mismatch); images local; forward-only schema reviewed.

**Risks:** `u32` decode against `integer` (fallback: `i32` stock/quantity + `u32` in input converted, recorded);
`#[default]` on `Order.status` (fallback: pass `"pending".to_owned()` explicitly); FK ordering in migrations
(products → orders → order_items); seeder product order stable (tests query ordered by `id`).

---

### Phase 2 — Storefront read paths (and scaffold example removal)

**Goal:** catalog and product detail render with typed props, deterministic order, empty state, and correct 404s.

**Work (red → green):**
1. `src/routes/web.rs`: register the 8 routes from README (`products::index`, `products::show`, `cart::{show,
   add, update, remove}`, `checkout::{store, show}`) with `route.fallback(... 404)`. Remove the welcome route.
2. Remove scaffold examples: `src/http/handlers/welcome.rs`, `resources/js/pages/Welcome.tsx`,
   `resources/js/welcome/artwork.tsx`, `tests/welcome.rs`, `routes/api.rs` registration + `src/routes/api.rs` +
   `tests/api.rs`, `example_middleware` (and its `.append(...)` in `src/app.rs`). Keep `.health("/up")`.
3. Handlers under `src/http/handlers/store/` (`mod.rs` declaring `products`, `cart`, `checkout`; add
   `pub mod store;` to `src/http/handlers/mod.rs`):
   - `products::index() -> laravel::Result<Page>`: `Product::query()` with explicit ascending `id` ordering;
     `inertia::render("Store/Index", props! { products })`.
   - `products::show(product: Product) -> Page`: `inertia::render("Store/Show", props! { product })`.
4. Frontend foundations: `resources/js/lib/money.ts` (`Intl.NumberFormat("en-US", { style: "currency",
   currency: "USD" })` over cents); `resources/js/types/store.ts` (`Product`, `CartLine`, `Order`, `OrderItem`,
   shared props incl. `flash`, `cartCount`); typed `usePage` usage; `components/StoreLayout.tsx` reading
   `usePage().flash` (`toast`/`error` narrowed with `typeof`) and rendering dismissible status/alert regions;
   `pages/Store/Index.tsx` (catalog grid, image fallback block when `image_url` is null, price, stock badge
   "Sold out" when `stock === 0`, add-to-cart form, **empty-catalog state**); `pages/Store/Show.tsx`
   (detail, description, stock, add-to-cart form, back link); `StoreLayout` header with nav + cart count from
   shared `cartCount`.
   - Use Inertia `<Link>` for internal nav; `<Form>`/`useForm` for mutations (cards/cart/checkout); no raw
     `<form>` submits.
5. Tests `tests/products.rs`:
   - index renders `Store/Index` with `products` in ascending id order (create in reverse order to prove ordering);
   - empty catalog renders `Store/Index` with empty `products` (200);
   - show renders `Store/Show` with the product props; missing product ID → 404;
   - sold-out product present in props (stock 0);
   - product without image present.

**Verification:** `cargo test products`; `npm run types:check`; `npm run check`; `npm run build`.

**Exit criteria:** catalog/detail behaviour proven; no API routes besides framework health; build clean.

---

### Phase 3 — Session cart (live-resolved, stock-aware)

**Goal:** cart operations respect stock on every mutation, never write stale snapshots, and surface explicit errors.

**Design:** `CartLine { product_id: u64, quantity: u32 }` (Clone, Debug, Serialize, Deserialize, PartialEq) stored
in session key `"cart"` as `Vec<CartLine>`. `cart::show` resolves live `Product` rows (per-line `Product::find`,
small carts; dedupe if needed), drops lines whose product no longer exists (updating the session), computes
`subtotal` from live `price_cents * quantity`. Checkout (Phase 4) uses the same resolution.

**Work:**
1. `HandleInertiaRequests::share`: share `name` (existing) and lazy `cartCount` using a cloned `Session`
   (`inertia::lazy(async move || { ... })` summing quantities or counting lines — pick one, document in props
   type, test the page prop); drop the unused session `status` share.
2. `src/http/handlers/store/cart.rs`:
   - `show(session: Session) -> laravel::Result<Page>`: props `cart` (resolved lines with live `name`,
     `price_cents`, `image_url`, `quantity`, `line_total_cents`) and `subtotal`.
   - `add(product: Product, session: Session) -> laravel::Result<Redirect>`: `stock == 0` → `inertia::flash("error",
     "Sold out — …")?` + `Ok(Redirect::back())`; current qty ≥ `stock` → flash error "Only N left in stock…" +
     back; else increment or push `CartLine { product_id: product.id, quantity: 1 }`, `session.put("cart", cart)`,
     `Ok(Redirect::back())`.
   - `UpdateCartItem { #[validate(required, min_value(1), max_value(99))] pub quantity: u32 }` with
     `#[validate(anyone, rules = Self::rules)]`; `async fn rules(&self, request: &Request, rules: Rules)` gets the
     bound product via `request.model::<Product>("product").await?` and returns
     `Ok(rules.field("quantity", [Rule::max_value(product.stock)]))`.
   - `update(product: Product, session: Session, Valid(input): Valid<UpdateCartItem>) -> laravel::Result<Redirect>`:
     if the product is not in the cart → `inertia::flash("error", "That item is no longer in your cart.")?` +
     `Redirect::back()` (no silent no-op, no mutation); otherwise set `quantity = input.quantity`, put, back.
     Validation failures (0, 100, above stock) redirect back with a `quantity` error automatically.
   - `remove(product: Product, session: Session) -> laravel::Result<Redirect>`: retain lines with different
     `product_id`, put, back (absent line is harmless).
3. Frontend `resources/js/pages/Store/Cart.tsx`: line list with image/name/unit price/line total, per-line
   quantity `<Form>` (controlled numeric input, `min=1`, `max=min(99, product.stock)`, old-value resync,
   pending/disabled button) and remove action; **one cart-level error summary** for `errors.quantity` +
   `aria-invalid`/`aria-describedby` on quantity inputs (all line forms share field name `quantity`, so show the
   error once, not duplicated per row); checkout form (name, email, pending/disabled submit); empty-cart state
   with link to catalog; subtotal; submit buttons show progress text while pending.
4. Tests `tests/cart.rs`:
   - `add` new line → redirect back (`assert_redirect_back` with Referer), session cart has line qty 1;
     `add` again increments qty; `add` at stock ceiling blocked (qty unchanged + flash); `add` sold-out (`stock
     0`) blocked; missing product → 404.
   - `show` renders `Store/Cart` with live-resolved `cart` + `subtotal`; empty cart state (200, empty props);
     stale line whose product was deleted is dropped cleanly (session cart updated, no error);
     cart line's `price_cents` reflects a price update made after adding.
   - `update` valid quantity → redirect back, session qty updated; `0`, `100` → `assert_redirect_back_with_errors(&["quantity"])`,
     cart unchanged; quantity above stock → same field error, cart unchanged (e.g. stock 3, submit 4); line not in
     cart → flash error + redirect back, cart unchanged; missing product → 404.
   - `remove` existing line → removed; absent line → redirect back, cart unchanged; missing product → 404.
   - Shared lazy `cartCount` reflects session cart on a page response (assert on a page's shared prop).
   - Seed sessions with `with_session(json!({ "cart": [{ "product_id": product.id, "quantity": 1 }] }))` and
     assert with `assert_session_where("cart", |lines: Vec<CartLine>| ...)`, `assert_session_missing("cart")`.

**Verification:** `cargo test cart`; `npm run types:check`; `npm run check`.

**Exit criteria:** ceiling enforced on add and update; invalid quantities yield a visible field error (redirect
back, not 422); cart props derive from live products; no snapshot fields in session.

**Risks:** flash assertion helper unknown (see §2 item 6); `rules = Self::rules` + `request.model` signature
drift (docs are exact; if compile differs, read `.toolchain/.../docs/validation.md` and record); `u32` input
parsing for non-numeric/negative values (validator returns field error; test `-1`/`abc` if cheap).

---

### Phase 4 — Checkout & order confirmation (transactional)

**Goal:** atomic order creation with validated input, live totals, snapshot items, and a persistent confirmation page.

**Work:**
1. `src/http/handlers/store/checkout.rs`:
   - `CheckoutInput`: `#[laravel::input] #[validate(anyone)]`; `customer_name` required/max 255;
     `customer_email` required/email/max 255.
   - `enum CheckoutOutcome { Placed(Order), Rejected(&'static str) }` (or `String` reason).
   - `store(session: Session, Valid(input): Valid<CheckoutInput>) -> laravel::Result<Redirect>` (**Valid last**):
     - load `Vec<CartLine>`; empty → `inertia::flash("error", "Your cart is empty.")?; Ok(Redirect::to("/cart"))`.
     - `let outcome = db::transaction(async |_tx| -> laravel::Result<CheckoutOutcome> { ... }).await?;`
       Inside: for each line `Product::find(line.product_id).await?`; if missing → `Ok(Rejected("One of your items
       is no longer available."))`; if `line.quantity > product.stock` → `Ok(Rejected("… only N left…"))`;
       if line quantity is 0 → rejected; accumulate `(product, quantity, line_total)`; compute `total_cents` from
       live `price_cents`; `create!(Order { customer_name, customer_email, total_cents, status: "pending" })`
       (or via `#[default]`); loop `create!(OrderItem { order_id: order.id, product_id: Some(product.id),
       product_name: product.name, unit_price_cents: product.price_cents, quantity, line_total_cents:
       product.price_cents * quantity as i64 })`; return `Ok(Placed(order))`. No writes happen before all lines
       validate; DB errors propagate via `?` and roll back.
     - On `Rejected(msg)` → `inertia::flash("error", msg)?; Ok(Redirect::to("/cart"))` (cart untouched, no order).
     - On `Placed(order)` → `session.forget("cart"); inertia::flash("toast", "Order placed. Thank you!")?;
       Ok(redirect!(checkout::show, &order))`. (Stock is **not** decremented — advisory.)
   - `show(order: Order) -> laravel::Result<Page>`: `OrderItem::query().filter(OrderItem::order_id.eq(order.id))
     `.order_by(... id asc)` → `Store/Order` props `{ order, items }`.
2. Frontend `resources/js/pages/Store/Order.tsx`: confirmation with order id, customer name + email, status,
   snapshot line items (name, unit price, qty, line total), order total, links to catalog/cart; renders fine
   with deleted products.
3. Tests `tests/checkout.rs`:
   - empty cart with valid input → redirect `/cart`, flash error, 0 orders;
   - blank name; invalid email; over-length name/email → `assert_redirect_back_with_errors` for the field,
     0 orders, cart unchanged;
   - valid checkout (2 products, qty 2 + 1) → redirect `/orders/{order.id}` (or route assertion),
     DB has 1 order with customer fields, `status = "pending"`, live `total_cents`; 2 order_items with snapshot
     `product_name`, `unit_price_cents`, `quantity`, `line_total_cents`, `product_id = Some(id)`; session cart
     missing afterwards; flash toast;
   - price change between add-to-cart and checkout → order total and item `unit_price_cents` use the **live**
     price;
   - product deleted between add and checkout → no order/items, cart intact, redirect `/cart`;
   - stock drops below cart quantity between add and checkout → rejected, no order, cart intact, redirect `/cart`;
   - second submit after success → empty-cart redirect, still 1 order;
   - `GET /orders/{order}` renders `Store/Order` with `order` and `items` (ordered by id); persists on reload;
     missing order → 404; after deleting the product, confirmation still shows item snapshot (C26).
   - cart with 3 lines where line 2 is invalid → zero orders/items created (proves no partial order).

**Verification:** `cargo test checkout`; full `cargo test`; `cargo clippy --all-targets -- -D warnings`;
`npm run types:check`; `npm run check`.

**Exit criteria:** no path leaves an orphan order or orphan items; totals/database values match live prices;
tests cover invalid, happy, boundary, Inertia page, mutation + session effects.

**Risks:** transaction closure return/`Outcome` type ergonomics (verify in Phase 0/2 spike); integer overflow in
`price_cents * quantity` (use `i64` arithmetic; `saturating_mul` not needed at POC scale but keep qty ≤ 99);
`redirect!` with `&order` (verify signature against `docs/responses.md#redirecting-to-routes`).

---

### Phase 5 — Frontend design system & UX upgrade

**Goal:** replace the scaffold/draft generic UI with a deliberate, cohesive, accessible storefront.

**Direction — "Field Goods / cargo manifest":** warm bone-paper ground (`--color-paper #F4EFE6`), ink
(`--color-ink #1A1815`), oxide-red accent (`--color-oxide #B33A1A`), kraft muted (`--color-kraft #D9CDBB`),
deep green success + crimson error tokens; **`Instrument Serif`** display (self-hosted woff2) + **`Archivo`**
body (self-hosted woff2 + OFL license files in `public/fonts/`) + system mono for manifest labels
(`--font-mono: ui-monospace, ...`); hairline ink rules, hard offset shadows (`4px 4px 0 var(--color-ink)`),
asymmetric editorial grid with the first product featured, numbered catalog entries (`01`, `02`, …), stamp-style
`IN STOCK` / `SOLD OUT` labels, restrained hover/press transitions (transform/opacity only, honour
`prefers-reduced-motion`). Tokens live in `resources/css/app.css` via `@import "tailwindcss";` + `@theme` —
**no `tailwind.config.js`**. Remove `fonts.bunny.net` links from `resources/views/app.html`; add `@font-face`
rules + fallback stacks so offline rendering still looks intentional.

**Work:**
1. Tokens in `@theme` (color, fonts, type scale, spacing, radii, shadow, focus ring, motion).
2. Rework `StoreLayout.tsx`: header/nav (brand, catalog/cart with count), skip-to-content link, focus-visible
   ring, dismissible flash toast (`role="status"`, `toast`) and error banner (`role="alert"`, `error`), footer;
   `Index.tsx` (featured product, empty state, stock badges, image fallback), `Show.tsx`, `Cart.tsx`
   (quantity forms + shared error summary, remove, checkout, empty state), `Order.tsx` (success state),
   restyle `Error.tsx`. Responsive at 360 / 768 / 1280.
3. Accessibility: labelled inputs, `aria-invalid` + `aria-describedby` for errors, button loading text +
   `disabled` during pending, keyboard navigation, contrast AA/AAA on paper/ink/oxide, `prefers-reduced-motion`.
4. Type hygiene: no `as` casts / `any`; shared types in `resources/js/types/store.ts`; every list has an empty
   state; no duplicated `Product` interface across pages.
5. Verify: `npm run types:check`, `npm run check`, `npm run build`; visual check at three viewports (via local
   render/dev server); capture `docs/screenshot.png` for README.

**Exit criteria:** cohesive Field Goods design; all four UI states (loading/pending, error, empty, success) on
each screen; no external font/image requests; typecheck/lint/build clean.

**Risks:** self-hosted font binaries need license files and correct `@font-face` paths under `public/fonts/`
(Vite serves `public/` as root, so `/fonts/...`); contrast of oxide on paper must be checked; `vp check` is
strict (`denyWarnings`) so formatting must follow the scaffold's 4-space/single-quote config.

---

### Phase 6 — Quality gates & CI

**Goal:** make the verification checklist automatic and enforce it in CI.

**Work:**
1. Audit §4 test matrix for gaps; add any missing boundary/validation/flash/session/ordering assertions.
2. Adapt `.github/workflows/ci.yml` (already scaffolded):
   - `rust` job: pin `dtolnay/rust-toolchain@1.99` with `rustfmt` + `clippy`; Postgres service
     `postgres:17-alpine` (POSTGRES_PASSWORD=password, POSTGRES_DB=laravel, health check); env
     `DATABASE_URL=postgres://postgres:password@127.0.0.1:5432/laravel`, `CARGO_INCREMENTAL=0`,
     `CARGO_BUILD_BUILD_DIR='{workspace-root}/target'` (with the cache note); steps `cargo fmt --check`,
     `cargo clippy --all-targets -- -D warnings`, `cargo test`.
   - `frontend` job: Node 24, `npm ci`, `npm run types:check`, `npm run check`, `npm run build`.
   - Keep `.github/dependabot.yml`.
3. Document local parity (exact commands in §5 + env exports in Appendix A); run all AGENTS §6 commands.

**Verification (exact, from repo root with Appendix A env):**
`cargo test` · `cargo fmt --check` · `cargo clippy --all-targets -- -D warnings` · `npm ci` ·
`npm run types:check` · `npm run check` · `npm run build` · `laravel migrate` · `laravel db:seed store`.

**Exit criteria:** all green locally; workflow YAML valid and passes on branch/PR; no warnings.

**Risks:** CI `stable` vs `1.99` drift (pin `1.99`); PG 17 vs CI version differences (use 17 both sides);
cargo cache keys should include `Cargo.lock` (Swatinem default); cold clippy ~2–3 min is expected.

---

### Phase 7 — Documentation reconciliation & handoff

**Goal:** every doc tells the truth about commands, routes, schema, limitations, and tests.

**Work:**
1. `README.md`: fix D1 wording (update `0`/`100` → redirects back with a field error, not 422); describe seeder
   (six products, Desk Brush sold out, local images, Wool Blend Socks no image); pin framework/runtime versions
   (`laravel-rust 0.4.0`, Rust 1.99, PG 17); add Rust 1.99 + Laravel CLI + PostgreSQL requirements and the
   env-export setup; real clone URL or explicit placeholder; route table updated (8 store routes; note framework
   `GET /up` health check; no `/api/version`); cart semantics (session stores id+quantity, live prices, stock
   advisory, update ceiling, error behaviour); checkout semantics (transactional, snapshot items, not idempotent
   on concurrent double-submit); limitations updated (remove "No automated tests yet"; keep no auth/payments/
   stock reservation/admin/history/email; add guessable order URLs); tick roadmap items delivered (tests, CI);
   add `docs/screenshot.png`; seeded images/fonts local.
2. `AGENTS.md`: update file map to real scaffold layout (`src/app.rs`, `src/routes/`, `src/http/handlers/`,
   `src/http/middleware/`, `src/models/` incl. factories, `src/testing.rs`, `database/migrations/`,
   `database/seeders/`, `resources/js/{pages,components,lib,types}/`, `tests/` with actual names, `.agents/skills`
   → `skills/<framework-skill>/`); update conventions (npm not pnpm for this repo; `u64` ids; big_integer money;
   `Integer` stock/quantity; factories beside models; seeder registration + default delegation; env exports and
   DATABASE_URL port note; flash keys `toast`/`error`); keep "Tested against Laravel Rust 0.4.0"; update §11
   ("No automated test suite yet" removed); fix any test-helper names that drifted in Phase 0.
3. Mark `plan.md` header as historical draft superseded by `execution-plan.md`; leave `tech-stack-info.md`
   as research; mark `execution-plan.md` status as implemented (with phase checkboxes).
4. Confirm `CLAUDE.md` (`@AGENTS.md`) and `LICENSE.md` exist; note unrelated `docs/` scripts remain untouched.
5. Keep `docs/laravel-rust-api-notes.md` final (all §2 items confirmed with file/test references).

**Exit criteria:** a new developer/agent can go clone → env setup → `laravel migrate` → `laravel db:seed store`
→ `laravel dev` → `cargo test` / `npm run check` using only README/AGENTS; AGENTS definition of done fully checked.

---

### Phase 8 (optional, Tier B — only if approved) — Bundled-stack showcase

Separate small plans, each with tests: opaque order `public_id` (ULID/UUID column + unique index + route
binding; keep `id` internal) to de-enumerate `/orders/{order}`; catalog search via `laravel::search` with
validated `GET /?q=` query and empty-results state; deferred props with skeleton on the catalog; SSR build
(`npm run build:ssr`) + `laravel::head` titles/descriptions/OG metadata with `INERTIA_SSR=true` documented
and tested.

### Phase 9 (optional, Tier C — separate plans) — Post-POC roadmap

Auth + ownership; stock reservation/decrement inside the checkout transaction with row locking; admin product
CRUD; payments; order history; email receipts via notifications/queue. Every item touches AGENTS §14
stop-and-ask boundaries and must not be bundled here.

---

## 4. Test matrix (target for Phases 1–6)

Conventions: `#[laravel::test]` + `laravel::testing::prelude::*`; `refresh_database()` untouched (no manual table
cleanup); factories/inline `create!`; **no hardcoded IDs**; assert component + props, redirects, session and DB
state; use `with_session(json!({...}))` for cart state; cover ordering explicitly; flash assertions per §2 item 6.

| Endpoint / unit | Invalid & boundaries | Happy path | State assertions |
|---|---|---|---|
| `GET /` | empty catalog; sold-out product present; product without image | renders `Store/Index` with `products` ordered by `id` | — |
| `GET /products/{product}` | missing id → 404 | renders `Store/Show` with `product` | — |
| `GET /cart` | empty cart; line whose product was deleted (dropped) | renders `Store/Cart` with live `cart` + `subtotal` | subtotal from live prices; stale line removed from session; shared `cartCount` |
| `POST /cart/items/{product}` | `stock = 0` blocked + error flash; at stock ceiling blocked (qty unchanged); qty 1 on stock 1 then add again; missing product → 404 | first add creates line qty 1; second increments to 2 | redirect back; session cart |
| `POST /cart/items/{product}/update` | `0`, `100`, negative/non-numeric, above stock → `quantity` error, cart unchanged; line absent → error flash, cart unchanged; missing product → 404 | sets quantity within stock | redirect back; session cart; `quantity` error via `assert_redirect_back_with_errors` |
| `POST /cart/items/{product}/remove` | absent line harmless; missing product → 404 | removes line | redirect back; session cart |
| `POST /checkout` | empty cart → `/cart` + error; blank name; invalid email; over-length fields; price change between add & checkout → live total; deleted product → `/cart`, no order, cart intact; stock dropped below qty → rejected, no order, cart intact; invalid second of 3 lines → zero orders/items; double submit after success | creates order + items | redirect to `/orders/{order.id}`; DB order fields/total/`status = "pending"`; item snapshots/line totals/`product_id = Some`; session cart cleared; toast flash |
| `GET /orders/{order}` | missing → 404 | renders `Store/Order` with `order`, `items` ordered by `id`; persists on refresh; product deleted later still shows snapshot (C26) | — |
| Seeder | run twice; defaults/no args (`db:seed`) and `db:seed store` | seeds 6 products incl. Desk Brush stock 0 + Wool Blend Socks no image | count stays 6; image paths exist locally |
| Factories | `out_of_stock`, `without_image` overrides | valid rows | — |

---

## 5. Definition of done (per `AGENTS.md` §6)

- [ ] `cargo test` passes (run with `DATABASE_URL` pointing at local PG 5433)
- [ ] `cargo fmt --check` clean
- [ ] `cargo clippy --all-targets -- -D warnings` clean
- [ ] `npm run types:check`, `npm run check`, `npm run build` pass after frontend changes
- [ ] `laravel migrate` + `laravel db:seed store` work on the fresh local DB
- [ ] Every new behaviour has a test that fails if it regresses
- [ ] `README.md` / `AGENTS.md` updated for any changed convention, command, or limitation
- [ ] CI workflow green on the branch
- [ ] `.toolchain/`, `.env`, `target/`, `node_modules/`, `public/build/` never staged
- [ ] `docs/` unrelated scripts untouched

---

## 6. Risks & mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| Beta API drift (`rules = Self::rules`, `redirect!`, `inertia::flash`, session test helpers) | Medium | Verified shapes in §0.2; confirm each with a red→green test; record drift in API notes; installed docs win |
| `u32` vs PG `integer` decode / `#[default]` field | Low | Phase 1 compile check; fallback `i32` stock/quantity / explicit `status` |
| Transaction noise in tests (rollback vs rejection path) | Low | Business rejection returns `Ok(Rejected)` before writes; DB errors propagate; no partial-order test |
| Flash assertion helper missing | Medium | §2 item 6: assert redirect/session/DB; verify message rendering via Inertia page props/flash test or client check; document |
| Multiple cart line forms sharing `quantity` error key | Medium | Render one cart-level error summary + `aria-invalid`; document in API notes; test asserts the field error |
| Cold cargo build/clippy slow (~2–3 min) | Medium | Targeted `cargo test <module>` locally; one backend CI job + cargo cache; don't run fmt/clippy in parallel with test builds (lock contention) |
| Toolchain portability for other developers | Low | README documents Rust 1.99 + Laravel CLI + PG 17 + env exports; CI installs its own; `.toolchain/` stays local-only |
| `.agents/skills` symlink vs framework skills | Low | Copy scaffold framework skills into tracked `skills/<name>/`; never replace the symlink |
| Fonts/images offline or license issues | Low | Self-host OFL fonts + generated local product images committed under `public/`; fallback stacks/placeholder blocks; include OFL license files |
| Forward-only migration mistake | Medium | Review schema (types/FKs/indexes incl. C26) before first `migrate`; corrections only via new migration |
| Unrelated `docs/` leftovers cause confusion | Low | Document as unrelated; don't run/delete; only add new Crate & Cargo files (`laravel-rust-api-notes.md`, `screenshot.png`) |

---

## 7. Approval gate

All open decisions from v1 are resolved by best judgment in §1.2 (Tier A, PostgreSQL 17, id+quantity session
cart, advisory stock, local images/fonts, Field Goods design, npm, untouched `docs/` leftovers, scaffold
examples removed in Phase 2). Reply **approve** (or name any decision you want changed) and I will start at
Phase 0: import the verified scaffold, run the repo baseline, and report the exact command output before
moving to Phase 1.

---

## Appendix A — Rootless environment recipe (this machine)

Shell env for every repo command:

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

Verified baseline command sequence (run in scaffold; repeat in repo after Phase 0 import):

```bash
cargo test
cargo fmt --check
cargo clippy --all-targets -- -D warnings
npm ci
npm run types:check
npm run check
npm run build
laravel migrate
laravel db:seed store
```
