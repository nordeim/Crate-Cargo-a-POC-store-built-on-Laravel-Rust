# Crate & Cargo — Progress Log (compacted)

## Current state
- All phases 0–7 complete & committed (`main == origin/main`, HEAD `8c9b9abf` docs: Phase 7 reconciliation); working tree clean except untracked `.agent/`/`.agents/` symlinks (do not stage) and `docs/progress_log.bak` (backup, keep untracked).
- Local PG 17.12 on `127.0.0.1:5433` (trust auth, DB `laravel`, migrated + seeded with 6 products).
- Verification suite green: 56/56 tests (23 cart + 14 checkout + 8 models + 6 products + 5 seeders), `cargo fmt --check` clean, `cargo clippy --all-targets -- -D warnings` clean, `npm run types:check`/`check`/`build` pass.

## Decisions locked (v2 — Tier A "POC+ hardened")
PostgreSQL 17; session cart stores only `CartLine { product_id: u64, quantity: u32 }` (live-resolved each request); stock advisory (never decremented); local product images + self-hosted fonts; "Field Goods / cargo manifest" design; npm; unrelated `docs/` scripts untouched; scaffold examples removed in Phase 2. Tier B/C (auth, stock reservation, admin, payments, search, SSR, opaque IDs) are separate optional plans.

## Rootless toolchain (project-local, never stage)
Env prefix for every command:
`export RUSTUP_HOME="$PWD/.toolchain/rustup" CARGO_HOME="$PWD/.toolchain/cargo" PATH="$PWD/.toolchain/cargo/bin:$PWD/.toolchain/laravel:$PATH" DATABASE_URL="postgres://postgres@127.0.0.1:5433/laravel"`
Rust 1.99.1, Laravel CLI 0.5.5, laravel-rust 0.4.0 (edition 2024). System Rust 1.84 too old. PG env on 5433 (the environment's 5432 requires an unknown password).

## Verification commands (every change)
`cargo test` | `cargo fmt --check` | `cargo clippy --all-targets -- -D warnings` | `npm run types:check` | `npm run check` | `npm run build` | `laravel route:list`

## Git hygiene
Never stage: `.toolchain/`, `.agent/`, `.agents/`, `.env`, `target/`, `node_modules/`, `public/build/`. Stage deletions explicitly. Commit prefixes: `feat:`/`test:`/`chore:`/`docs:`.

## Phase 0 — complete (`f1b5f50`/`bb4d3d0`/`8760d9f`)
Scaffold imported; `execution-plan.md` v2 + `docs/laravel-rust-api-notes.md` committed; `.env` generated (APP_KEY, DATABASE_URL port 5433); `npm ci` done; baseline green; AGENTS.md version pinned (Laravel Rust 0.4.0, Rust 1.99); `CLAUDE.md` = `@AGENTS.md`; MIT `LICENSE.md`; 8 framework skills copied into `skills/<name>/`; `.gitignore` appended `/.toolchain/`.

## Phase 1 — complete (`ca9a2f7`)
3 migrations (`products`, `orders`, `order_items`; `order_id` FK cascade+index, `product_id` nullable null_on_delete); models + factories beside models (`Product/ProductFactory` `out_of_stock`/`without_image`, `Order` `#[default]` status, `OrderItem`); idempotent seeder `store()` (6 products incl. Desk Brush stock 0, Wool Blend Socks image None); 5 local WebP plates `public/images/products/`; `tests/models.rs` (8), `tests/seeders.rs` (5).

## Phase 2 — complete (`b1168d7`)
`/` and `/products/{product}` + fallback; removed welcome scaffold (handler/page/artwork/test, `routes/api.rs`, `tests/api.rs`, `example_middleware`); `Store/Index.tsx` + `Store/Show.tsx`; Tailwind v4 tokens, `money.ts`, `store.ts` types, `StoreLayout.tsx`, `AddToCartForm.tsx`.

## Phase 3 — complete (`f2e00be`)
Cart committed: `CartLine { product_id: u64, quantity: u32 }`, `CartItem` adds slug+stock; GET `/cart`, POST `/cart/items/{product}`, POST `/cart/items/{product}/update`, POST `/cart/items/{product}/remove`; stock-aware validation (`Request::model::<Product>("product").await?` + `Rule::max_value(product.stock)`); lazy `cartCount` shared prop (Session clone sums quantities); frontend `Store/Cart.tsx` with controlled quantity forms, `aria-invalid`/`aria-describedby` errors; `tests/cart.rs` 23 tests passing; full suite 42/42 (23 cart + 8 models + 6 products + 5 seeders).

## Phase 4 — complete (`6fbc73bd`)
Backend: `src/http/handlers/store/checkout.rs` (`CheckoutInput`, `CheckoutOutcome`, transactional `store` via `db::transaction`, `create!(Order {...})` omitting `status` for `#[default]` "pending", `OrderItem` snapshot per line; `session.forget("cart")` on success; stock NOT decremented). `Valid<T>` last arg; routes `POST /checkout → checkout::store`, `GET /orders/{order} → checkout::show`; `pub mod checkout;` in `store/mod.rs`.
Frontend: `resources/js/pages/Store/Order.tsx` (order ref, customer, status, snapshot lines, total, links; snapshot persists after product deletion).
Tests: `tests/checkout.rs` (14 tests) all pass; full suite 56/56.
`docs/laravel-rust-api-notes.md` §3.4/§4 updated: open items #4/#7 confirmed.

## Phase 5 — complete (`33993da0` + `8148ac7f`)
Frontend design system & UX upgrade ("Field Goods / cargo manifest"):
- Self-hosted fonts applied: `public/fonts/` has `archivo-latin-400/600.woff2`, `instrument-serif-latin-400.woff2`, `OFL-Archivo.txt`, `OFL-InstrumentSerif.txt`; `resources/css/app.css` has `@font-face` rules + `--font-sans`/`--font-mono`/`--shadow-hard` tokens; `resources/views/app.html` bunny.net links removed; `resources/js/app.tsx` progress bar `#B33A1A`.
- `Error.tsx` restyled in Field Goods language.
- Trap audit clean: zero `space-y-*`/`space-x-*`, zero `shadow-sm`, zero `bg-gradient-to-*`, zero raw `<a href>` internal links.
- `docs/screenshot.png` captured.
- Verification: `npm run types:check`/`check`/`build` pass.

## Phase 6 — complete (`30aad880`)
CI adapted: `.github/workflows/ci.yml` pins `dtolnay/rust-toolchain@1.99` (was `stable`) and `postgres:17-alpine` (was `postgres:18-alpine`); all other scaffold settings retained (Swatinem/rust-cache@v2, CARGO_INCREMENTAL=0, actions/checkout@v7, actions/setup-node@v7 Node 24, npm cache, types:check/check/build).

## Phase 7 — complete (`8c9b9abf`)
Documentation reconciliation:
- `README.md`: fixed D1 wording (update `0`/`100` → redirects back with a field error, not 422); described seeder (six products, Desk Brush sold out, local images, Wool Blend Socks no image); pinned framework/runtime versions (`laravel-rust 0.4.0`, Rust 1.99, PG 17); route table updated (8 store routes + `GET /up` health; no `/api/version`); cart/checkout semantics documented; limitations updated (removed "No automated tests yet"; added guessable order URLs); roadmap ticks: Feature tests [x], CI workflow [x]; `docs/screenshot.png` referenced.
- `AGENTS.md`: expanded file map (§7) with middleware, config, testing.rs, types/store.ts, fonts, images; updated route example (§8.1) to all 8 routes; §11 limitations reflect 56-test suite; kept "Tested against Laravel Rust 0.4.0".
- `plan.md`: marked `HISTORICAL DRAFT — Superseded by execution-plan.md`.
- `execution-plan.md`: marked status `implemented (all phases 0–7 complete)`.
- Stray `docs/gg1`, `docs/nn1` removed.

## Framework API facts (laravel-rust 0.4.0)
- IDs `u64`; `schema.id()` = big_increments; `table.integer` = 32-bit, `table.big_integer` = 64-bit → i64 cents/big_integer, u32 stock/quantity/integer.
- Factories live beside models (`#[factory(Product)]`), re-exported from `src/models/mod.rs`; `create!(Model{..})`/`create!([..])` wrap in tx; `create!` inside `db::transaction` runs in savepoint → composes.
- `#[laravel::input] #[validate(anyone)]`; `Valid<T>` must be last arg; `Session` is `FromRequestParts` (can precede `Valid<T>`); request-aware `rules = Self::rules`, `async fn rules(&self, request: &Request, rules: Rules)`, `Rule::max_value/min_value`.
- Web/Inertia validation failures redirect back with errors + old input (302), NOT 422 (422 only JSON/API).
- `redirect!(handler, &model)` compiler-checked; `db::transaction(async |tx| ...)` rolls back on `Err`, returns closure value; `create!` joins active tx in savepoint.
- Testing: `assert_inertia().component().has().equals().satisfies().has_count().flash()`; `assert_redirect_back_with_errors(&["field"])`; `assert_redirect_to_route`; `with_session()`; `assert_session_where/missing/has`; `follow_redirects()`.
- Inertia: `errors` prop shared automatically, no shared old prop; `<Form>` preserves input client-side; `usePage().flash` is unknown → narrow with `typeof === 'string'`.

## Tailwind v4 traps (docs/Tailwind-V4-Validation-Report.md)
No `tailwind.config.js`; `@theme` in `resources/css/app.css`; avoid `space-y-*` + child `mt-*` (mobile nav); `shadow-sm` weight shift; `hover:` under `(hover:hover)`; standalone transform properties; bare-HSL vars resolve transparent; gradients interpolate oklab. `npx vp check --fix <files>` safe targeted; never repo-wide `check:fix`.

## Tier A complete — nothing remains
No Phase 8/9 work started (optional tiers: auth, stock reservation, admin CRUD, payments, search, SSR, opaque IDs — each a separate plan if approved).

## Relevant files
- `execution-plan.md` (master plan v2, status implemented), `docs/laravel-rust-api-notes.md`, `README.md`, `AGENTS.md`, `plan.md` (superseded draft), `docs/Tailwind-V4-Validation-Report.md`
- `src/http/handlers/store/{mod,products,cart,checkout}.rs`, `src/routes/web.rs`, `src/http/middleware/handle_inertia_requests.rs`
- `resources/js/types/store.ts`, `lib/money.ts`, `components/StoreLayout.tsx`, `pages/Store/{Index,Show,Cart,Order}.tsx`, `pages/Error.tsx`, `resources/views/app.html`, `resources/css/app.css`, `vite.config.ts`, `tsconfig.json`, `package.json`
- `tests/{cart,products,models,seeders,checkout}.rs`
- Framework docs: `.toolchain/cargo/registry/.../laravel-rust-0.4.0/docs/`
- `.toolchain/` (toolchain + PG data/socket/log), never stage.
