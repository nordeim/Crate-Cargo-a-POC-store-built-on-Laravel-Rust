# Crate & Cargo — Progress Log (compacted)

## Current state
- Phases 0–4 complete & committed (`main == origin/main`, HEAD `6fbc73bd` feat: add transactional checkout and order confirmation); Phase 5 partially in progress (fonts downloaded, not applied); Phases 6–7 not started.
- Git: `main`, working tree clean except untracked `.agent/`, `.agents/` symlinks, stray `docs/ff1`, and `docs/progress_log.bak` (do not stage). Local PG 17.12 on `127.0.0.1:5433` (trust auth, DB `laravel`, migrated + seeded with 6 products).

## Decisions locked (v2)
Tier A "POC+ hardened"; PostgreSQL 17; session cart stores only `CartLine { product_id: u64, quantity: u32 }` (live-resolved each request); stock advisory (never decremented); local product images + self-hosted fonts; "Field Goods / cargo manifest" design; npm; unrelated `docs/` scripts untouched; scaffold examples removed in Phase 2. Tier B/C (auth, stock reservation, admin, payments, search, SSR, opaque IDs) are separate optional plans.

## Rootless toolchain (project-local, never stage)
Env prefix for every command:
`export RUSTUP_HOME="$PWD/.toolchain/rustup" CARGO_HOME="$PWD/.toolchain/cargo" PATH="$PWD/.toolchain/cargo/bin:$PWD/.toolchain/laravel:$PATH" DATABASE_URL="postgres://postgres@127.0.0.1:5433/laravel"`
Rust 1.99.1, Laravel CLI 0.5.5, laravel-rust 0.4.0 (edition 2024). System Rust 1.84 too old. PG env on 5433 (the environment's 5432 requires an unknown password).

## Verification commands (every change)
`cargo test` | `cargo fmt --check` | `cargo clippy --all-targets -- -D warnings` | `npm run types:check` | `npm run check` | `npm run build` | `laravel route:list`

## Git hygiene
Never stage: `.toolchain/`, `.agent/`, `.agents/`, `.env`, `target/`, `node_modules/`, `public/build/`. Stage deletions explicitly. Commit prefixes: `feat:`/`test:`/`chore:`/`docs:`.

## Phase 4 — complete (`6fbc73bd`)
Committed and force-pushed to `main == origin/main`; `main` branch is clean.
- Backend: `src/http/handlers/store/checkout.rs` (`CheckoutInput`, `CheckoutOutcome`, transactional `store` via `db::transaction`, `create!(Order {...})` omitting `status` for `#[default]` "pending", `OrderItem` snapshot per line; `session.forget("cart")` on success; stock NOT decremented). `Valid<T>` last arg; routes `POST /checkout → checkout::store`, `GET /orders/{order} → checkout::show`; `pub mod checkout;` in `store/mod.rs`.
- Frontend: `resources/js/pages/Store/Order.tsx` (order ref, customer, status, snapshot lines, total, links; snapshot persists after product deletion).
- Tests: `tests/checkout.rs` (14 tests) all pass; full suite 56/56.
- `docs/laravel-rust-api-notes.md` §3.4/§4 updated: open items #4/#7 confirmed.

## Phase 3 — complete (`f2e00be`)
Cart committed: `CartLine { product_id: u64, quantity: u32 }`, `CartItem` adds slug+stock; GET `/cart`, POST `/cart/items/{product}`, POST `/cart/items/{product}/update`, POST `/cart/items/{product}/remove`; stock-aware validation (`Request::model::<Product>("product").await?` + `Rule::max_value(product.stock)`); lazy `cartCount` shared prop (Session clone sums quantities); frontend `Store/Cart.tsx` with controlled quantity forms, `aria-invalid`/`aria-describedby` errors; `tests/cart.rs` 23 tests passing; full suite 42/42 (23 cart + 8 models + 6 products + 5 seeders).

## Phase 2 — complete (`b1168d7`)
`/` and `/products/{product}` + fallback; removed welcome scaffold (handler/page/artwork/test, `routes/api.rs`, `tests/api.rs`, `example_middleware`); `Store/Index.tsx` + `Store/Show.tsx`; Tailwind v4 tokens, `money.ts`, `store.ts` types, `StoreLayout.tsx`, `AddToCartForm.tsx`.

## Phase 1 — complete (`ca9a2f7`)
3 migrations (`products`, `orders`, `order_items`; `order_id` FK cascade+index, `product_id` nullable null_on_delete); models + factories beside models (`Product/ProductFactory` `out_of_stock`/`without_image`, `Order` `#[default]` status, `OrderItem`); idempotent seeder `store()` (6 products incl. Desk Brush stock 0, Wool Blend Socks image None); 5 local WebP plates `public/images/products/`; `tests/models.rs` (8), `tests/seeders.rs` (5).

## Phase 0 — complete (`f1b5f50`/`bb4d3d0`/`8760d9f`)
Scaffold imported; `execution-plan.md` v2 + `docs/laravel-rust-api-notes.md` committed; `.env` generated (APP_KEY, DATABASE_URL port 5433); `npm ci` done; baseline green; AGENTS.md version pinned (Laravel Rust 0.4.0, Rust 1.99); `CLAUDE.md` = `@AGENTS.md`; MIT `LICENSE.md`; 8 framework skills copied into `skills/<name>/`; `.gitignore` appended `/.toolchain/`.

## Framework API facts (laravel-rust 0.4.0)
- IDs `u64`; `schema.id()` = big_increments; `table.integer` = 32-bit, `table.big_integer` = 64-bit → i64 cents/big_integer, u32 stock/quantity/integer.
- Factories live beside models (`#[factory(Product)]`), re-exported from `src/models/mod.rs`; `create!(Model{..})`/`create!([..])` wrap in tx; `create!` inside `db::transaction` runs in savepoint → composes.
- `#[laravel::input] #[validate(anyone)]`; `Valid<T>` must be last arg; `Session` is `FromRequestParts` (can precede `Valid<T>`); request-aware `rules = Self::rules`, `async fn rules(&self, request: &Request, rules: Rules)`, `Rule::max_value/min_value`.
- Web/Inertia validation failures redirect back with errors + old input (302), NOT 422 (422 only JSON/API). README "422" wording is wrong → fix in Phase 7.
- `redirect!(handler, &model)` compiler-checked; `db::transaction(async |tx| ...)` rolls back on `Err`, returns closure value; `create!` joins active tx in savepoint.
- Testing: `assert_inertia().component().has().equals().satisfies().has_count().flash()`; `assert_redirect_back_with_errors(&["field"])`; `assert_redirect_to_route`; `with_session()`; `assert_session_where/missing/has`; `follow_redirects()`; `flash(path, expected)`/`has_flash`/`missing_flash` on page assertion.
- Inertia: `errors` prop shared automatically, no shared old prop; `<Form>` preserves input client-side; `usePage().flash` is unknown → narrow with `typeof === 'string'`.

## Tailwind v4 traps (docs/Tailwind-V4-Validation-Report.md)
No `tailwind.config.js`; `@theme` in `resources/css/app.css`; avoid `space-y-*` + child `mt-*` (mobile nav); `shadow-sm` weight shift; `hover:` under `(hover:hover)`; standalone transform properties; bare-HSL vars resolve transparent; gradients interpolate oklab. `npx vp check --fix <files>` safe targeted; never repo-wide `check:fix`.

## Not started
Phase 5: design system polish + self-hosted fonts (remove `fonts.bunny.net` links in `resources/views/app.html`, local woff2 + OFL under `public/fonts/`), `docs/screenshot.png`.
Phase 6: CI + quality gates (adapt scaffold `ci.yml`: pin Rust 1.99, `postgres:17-alpine`).
Phase 7: README/docs reconciliation ("422 errors" → redirect back; "No automated tests yet"; checklist qty 0/100 → 422 is wrong).

## Relevant files
- `execution-plan.md` (master plan v2), `docs/laravel-rust-api-notes.md`, `README.md`, `AGENTS.md`, `plan.md` (superseded draft), `docs/Tailwind-V4-Validation-Report.md`
- `src/http/handlers/store/{mod,products,cart}.rs` + `checkout.rs` (to create), `src/routes/web.rs`, `src/http/middleware/handle_inertia_requests.rs`
- `resources/js/types/store.ts`, `lib/money.ts`, `components/StoreLayout.tsx`, `pages/Store/{Index,Show,Cart,Order}.tsx`, `resources/views/app.html`, `resources/css/app.css`, `vite.config.ts`, `tsconfig.json`, `package.json`
- `tests/{cart,products,models,seeders}.rs` + `checkout.rs` (to create)
- Framework docs: `.toolchain/cargo/registry/.../laravel-rust-0.4.0/docs/`
- `.toolchain/` (toolchain + PG data/socket/log), never stage.
