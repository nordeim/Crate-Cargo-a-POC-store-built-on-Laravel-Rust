# Crate & Cargo

Small store POC built on **Laravel Rust 0.4.0** (beta) — typed `#[model]` structs, Inertia + React 19 + TypeScript frontend bridge, a server-side session cart, and a transactional checkout that writes orders and order items to PostgreSQL.

**Tech stack**: Laravel Rust `0.4.0` (Axum + Tokio), Rust 1.99 (edition 2024), PostgreSQL 17, Inertia, React 19 + TypeScript strict, Tailwind CSS v4 (CSS-first `@theme`, no `tailwind.config.js`), Vite Plus.

**Status**: proof of concept. All phases 0–7 complete (catalog, session cart, checkout, order confirmation, design system, CI, documentation). `main == origin/main` at HEAD `00151032`.

## Foundational Principles

### Three working gates (non-negotiable, from AGENTS.md §2)
Every change follows: **plan → TDD → verify**. Do not skip a gate because the change "looks small."

1. **Plan before you execute** — read the file you intend to change and its nearest neighbours; produce a written plan (goal, acceptance criteria, files, tests, risks, verification) before editing; for anything larger than a single-file fix, wait for user confirmation.
2. **TDD is the default** — failing test → minimal implementation → refactor under green. No feature ships without tests. Test application behaviour (response, redirect, database state, Inertia page/props), not framework internals.
3. **Verify before you hand off** — run the verification commands below and report exact output.

### Meticulous Approach (six-phase workflow)
ANALYZE → PLAN → VALIDATE → IMPLEMENT → VERIFY → DELIVER for every implementation task.

### Project-specific principles
- No authentication, no payments, stock is advisory (never decremented), session-scoped guest cart, snapshot order items. Do not silently "fix" these known POC limitations.
- Preserve product limits unless a separate approved plan expands scope (Tier C: auth, stock reservation, admin, payments).
- AGENTS.md wins for Crate & Cargo domain rules; the scaffold's AGENTS.md/skills cover framework conventions.

## Implementation Standards

### Rust / Laravel Rust (0.4.0)
- Toolchain: rootless under `.toolchain/` (Rust 1.99.1, clippy, rustfmt, Laravel CLI 0.5.5). Env prefix for every command:

  ```bash
  export RUSTUP_HOME="$PWD/.toolchain/rustup" CARGO_HOME="$PWD/.toolchain/cargo" PATH="$PWD/.toolchain/cargo/bin:$PWD/.toolchain/laravel:$PATH" DATABASE_URL="postgres://postgres@127.0.0.1:5433/laravel"
  ```

- `#[model]` generates `query`, `find`, `create`, `update`, `delete`; a struct field cannot reuse those names. IDs are `u64` (`schema.id()` = big_increments).
- Money: integer cents (`price_cents`, `total_cents`, `unit_price_cents`, `line_total_cents`) mapped to `table.big_integer` + `i64`. Stock/quantity: `table.integer` + `u32`. Never `f64` for money.
- `#[default]` for DB-defaulted columns (e.g. Order `status: String` defaults to `"pending"`); omit the field in `create!` to use the default.
- Filters use typed columns (`Product::query().filter(Product::stock.eq(..))`), not string column names.
- `create!(Model { .. })` / `create!([ .. ])` wrap inserts in a transaction; inside `db::transaction` they run in a savepoint and compose.
- `db::transaction(async |tx| { ... Ok(value) }).await?` — commits on `Ok`, rolls back on `Err`; queries on the connection join the active transaction.
- `Valid<T>` consumes the body and **must be the handler's last argument**. `Session` is `FromRequestParts` and can precede `Valid<T>` (e.g. `async fn add(session: Session, Valid(form): Valid<AddToCart>)`).
- Every `#[laravel::input]` validated from a request must declare `#[validate(anyone)]`, `#[validate(authenticated)]`, or an authorize hook — otherwise it fails to compile.
- Request-aware rules: `async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules>`; `Rule::max_value(product.stock)` / `Rule::min_value(1)` etc. via `request.model::<Product>("product").await?`.
- Web/Inertia validation failures redirect back with errors + old input (302), **not** 422 (422 is JSON/API only). Use `assert_redirect_back_with_errors(&["field"])` in tests.
- `redirect!(handler, &model)` / `route!(handler, args)` are compiler-checked against handler functions; route names come from handler paths, not strings. Avoid `Redirect::to(format!(...))`.
- `inertia::flash("toast", "...")?` before a redirect, or `inertia.flash("toast", ...).back()` with an Inertia arg. `invalid!(field => "msg")` redirects back with errors.
- Migrations are forward-only, compiled into the binary via the Cargo build script; register with `laravel::db::migrations!(fn migrations = "database/migrations")` in `src/app.rs`. Never edit a ran migration; add a new one.
- Factories live beside the model struct (`#[factory(Product)] pub struct ProductFactory`) and are re-exported from `src/models/mod.rs`. `User::factory().count(n).create().await`.
- Seeders: `#[seeder(store, without_events)] pub async fn store()` — CLI name = function name; `database()` default delegates to `store()`. Idempotent early return if products exist.
- Tests: `#[laravel::test]`, import `laravel::testing::prelude::*`, `refresh_database()` in `src/testing.rs`. Never hardcode auto-increment IDs; use the created model's `id`. Fake subsystems with a named binding (`let queue = queue::fake();`).

### Frontend (React 19 + TypeScript + Tailwind v4 + Inertia)
- Use Inertia's `<Link>` for internal navigation, never raw `<a href>`. Use `<Form>`/`useForm` for submissions, never raw `<form>`.
- Type every page's props explicitly to match the Rust `props! { ... }` payload. Keep page-only types in the page file; shared types in `resources/js/types/store.ts`.
- `usePage().flash` is typed `unknown` — narrow with `typeof value === 'string'` before rendering.
- Inertia shares `errors` automatically on Inertia responses; there is no shared `old` prop — `<Form>` preserves typed input client-side on validation errors.
- Handle loading/error/empty/success states for every list and form.
- Tailwind v4: configure theme tokens in `resources/css/app.css` with `@import "tailwindcss";` and `@theme`; **do not create `tailwind.config.js`**.
- Tailwind v4 traps (from `docs/Tailwind-V4-Validation-Report.md`): avoid `space-y-*` combined with child `mt-*` (mobile nav); `shadow-sm` weight shift (pin `--shadow-sm` if byte-identical shadows matter); `hover:` under `(hover:hover)` only; standalone `translate/scale/rotate` properties, not `transform`; bare-HSL theme vars resolve transparent — use full color values; gradients interpolate in oklab.
- Money formatting client-only via `resources/js/lib/money.ts` (`formatMoney` over cents).

## Development Workflow

### Environment setup
```bash
# Rootless toolchain (already installed under .toolchain/)
export RUSTUP_HOME="$PWD/.toolchain/rustup"
export CARGO_HOME="$PWD/.toolchain/cargo"
export PATH="$PWD/.toolchain/cargo/bin:$PWD/.toolchain/laravel:$PATH"

# Project-local Postgres 17 on 127.0.0.1:5433 (trust auth, DB laravel)
export DATABASE_URL="postgres://postgres@127.0.0.1:5433/laravel"

npm ci
laravel key:generate   # creates .env with APP_KEY
laravel migrate
laravel db:seed store
laravel dev            # Rust server + queue worker + Vite Plus
```

### Build commands (verify before documenting — they exist in package.json/Cargo.toml)

| Command | Purpose |
|---|---|
| `cargo test --tests` | Full backend integration test suite |
| `cargo fmt --check` | Rust formatting check |
| `cargo clippy --all-targets -- -D warnings` | Rust lint (deny warnings) |
| `npm run types:check` | TypeScript type check (`tsc --noEmit`) |
| `npm run check` | Vite Plus lint + format + type check |
| `npm run build` | Build frontend assets |
| `laravel migrate` | Apply forward-only migrations |
| `laravel db:seed store` | Seed the product catalog |
| `laravel route:list` | List all registered routes |

`laravel dev` starts the Rust server, queue worker, and Vite Plus together; file edits hot-reload via Vite.

#### Startup sequence (services must start in order)

Each service depends on the previous one:

| Order | Service | Port |
|---|---|---|
| 1 | PostgreSQL 17 | `127.0.0.1:5433` |
| 2 | Rust backend | `http://127.0.0.1:8008` |

**Recommended:** use `./start_application_services.sh` — it kills existing services,
starts both in order with `setsid`, and health-checks each before proceeding.
Logs go to `.toolchain/{pg,backend}.log`.

**Note:** Run `npm run build` before starting services (and after any frontend
change) so the backend can serve built frontend assets from `public/build/`.
No separate Vite dev server is needed.


### Definition of done for a code change
- [ ] `cargo test --tests` passes (56/56 currently)
- [ ] `cargo fmt --check` clean
- [ ] `cargo clippy --all-targets -- -D warnings` no new warnings
- [ ] `npm run types:check` and `npm run check` pass when frontend files changed
- [ ] New behaviour has at least one test that would fail if it regressed
- [ ] `AGENTS.md` or `README.md` updated if a convention, command, or limitation changed

## Testing Strategy

- Feature tests in `tests/`, organised by resource: `tests/cart.rs`, `tests/checkout.rs`, `tests/models.rs`, `tests/products.rs`, `tests/seeders.rs`.
- Annotate every test with `#[laravel::test]` and `use laravel::testing::prelude::*;`.
- Current suite: 56 tests — 23 cart, 14 checkout, 8 models, 6 products, 5 seeders.
- Endpoint coverage for every endpoint: invalid input → field error asserted; valid happy path → redirect + persisted DB state; boundaries (empty cart, qty 0/100/above-stock, out-of-stock, missing model 404); Inertia pages → component name + relied-upon props; mutations → redirect target + session/flash effects.
- Test helpers: `assert_inertia().component().has().equals().satisfies().has_count().flash()`; `assert_redirect_back_with_errors(&["field"])`; `assert_redirect_to_route(handler, &model)`; `with_session(json!({...}))`; `assert_session_where("cart", |lines: Vec<CartLine>| ...)`; `assert_session_missing("cart")`; `follow_redirects()`.
- `cargo test cart` filters by name substring; use `cargo test --tests` for the full suite.

## Code Quality Standards

### Linting & formatting
- `cargo fmt --check` / `cargo clippy --all-targets -- -D warnings` (Rust)
- `npm run check` (Vite Plus: fmt + lint + types, `denyWarnings: true`, `typeAware: true`, `typeCheck: true`); targeted `npx vp check --fix <files>` only — never repo-wide `check:fix` blindly
- `vite.config.ts` extends `lint.ignorePatterns`/`fmt.ignorePatterns` with `skills/**`, `docs/**`, `.agent/**`, `.agents/**`, `.toolchain/**`

### General coding practices
- Early returns; avoid deeply nested conditionals. Composition over inheritance. Self-documenting code. Comment only the non-obvious *why*, never narrate *what*.
- Pass only the props the page needs; never dump sensitive model columns into props.
- Keep handlers lean and resource-oriented (`index`, `show`, `store`, `update`, `destroy`); routes only wire method + URI to handler.

## Git & Version Control

- Branch: `main`, `main == origin/main`. Commit prefixes: `feat:`/`test:`/`chore:`/`docs:` (conventional commits).
- Never stage: `.toolchain/`, `.agent/`, `.agents/`, `.env`, `target/`, `node_modules/`, `public/build/`. `.agent/` and `.agents/` are untracked symlinks to `../skills/` — do not stage.
- Stage deletions explicitly; verify `git status` before commit.
- Do not force-push rewritten history without explicit user approval.

## Error Handling & Debugging

### Beta API drift (highest-risk surfaces)
`#[laravel::input]`, route-model-binding handler signatures, Inertia prop serialization, and the test assertion API. When an API does not compile, read the installed framework docs in `.toolchain/cargo/registry/.../laravel-rust-0.4.0/docs/` (also `https://laravel.com/rust/docs/0.x/<page>.md`) — do not guess from Laravel PHP, Axum, or other Rust frameworks.

### Framework footguns to avoid
- Axum's `Form<T>`/`Json<T>`/`Query<T>` in handlers — use `Valid<T>` for bodies, `Query<T>` (`#[laravel::query]`) for query strings
- `Valid<T>` anywhere but last — it consumes the body; use `ValidRequest<T>` if you also need `Request`
- `let _ = queue::fake();` — drops the fake guard; use `let queue = queue::fake();`
- Hardcoding `id = 1` in tests — rollbacks do not reset sequences
- Editing a migration that has run — add a new migration instead
- `f64` for money — rounding errors; use integer cents
- Creating `tailwind.config.js` — Tailwind v4 configures in CSS via `@theme`

### Application anti-patterns
- Adding a REST/JSON endpoint for React pages — defeats Inertia; return `inertia::render(...)`
- Passing whole models with sensitive columns into props — leaks data
- Writing business logic in routes — routes are wiring only
- Decrementing stock in the cart — stock is advisory; leaves overselling risk
- Reading cart into process memory and saving later — concurrent overwrite risk

## Communication & Documentation

- `README.md` is for humans (product scope, setup, routes, limitations, roadmap).
- `AGENTS.md` is for agents (how to plan, test, change code without breaking conventions).
- `docs/laravel-rust-api-notes.md` records verified framework API facts and env recipes.
- Keep detail in `README.md`; link from `AGENTS.md`. Do not duplicate product documentation in `AGENTS.md`.
- `plan.md` is a superseded draft (defects C1–C26 folded into `execution-plan.md`).
- `docs/` contains unrelated leftovers from another repo (`setup_pg*.sh`, `ssh*.sh`, `ssh_git_wrapper_v3.py`) — leave untouched; only add `docs/laravel-rust-api-notes.md` and `docs/screenshot.png`.

## Project-Specific Standards

### Domain rules (AGENTS.md §10)
- **Money**: integer cents everywhere in Rust and the database; client formatting only.
- **Stock is advisory**: cart checks `product.stock` and blocks over-stock adds; checkout does **not** decrement stock. Concurrent checkouts can oversell — do not fix silently.
- **Cart is session-scoped**: guest cart under `"cart"` session key; live-resolved each request (`Vec<CartLine> { product_id: u64, quantity: u32 }`).
- **Order items are a snapshot**: `order_items` copies `product_name` and `unit_price_cents` at checkout time; do not join back to `products`.
- **Order status starts as `"pending"`**: no payment provider, no status transition yet.
- **Checkout is not idempotent**: double submit before the first request completes is not guarded; do not add retry logic without a plan.
- **Seeder is idempotent**: `laravel db:seed store` returns early if `products` is non-empty.

### Known limitations (intentional, do not fix silently)
- No authentication; no payments; no stock reservation; no admin CRUD; no order history or email receipts.
- Beta API surface (0.x; breaking changes possible before 1.0).
- No Blade, Livewire, or Filament. Forward-only migrations (no down path).

### Architecture / file map
```
src/
├── app.rs           # Application::configure(), migrations, routing, middleware
├── lib.rs           # mounts database/seeders/mod.rs
├── main.rs          # mimalloc
├── routes/
│   └── web.rs       # route table (all web routes: sessions + Inertia)
├── http/
│   └── handlers/
│       ├── mod.rs
│       └── store/
│           ├── mod.rs        # pub mod products; pub mod cart; pub mod checkout
│           ├── products.rs   # index, show
│           ├── cart.rs       # show, add, update, remove (CartLine, CartItem)
│           └── checkout.rs   # store, show (transactional)
├── models/
│   ├── mod.rs
│   ├── product.rs     # #[model] Product (+ factory beside it)
│   ├── order.rs       # #[model] Order (#[default] status "pending")
│   └── order_item.rs  # #[model] OrderItem (snapshot fields)
├── testing.rs       # test harness (refresh_database())
├── config/          # mod, cors, database, services
├── console/         # mod, inspire
├── events/ & listeners/
└── http/middleware/ # HandleInertiaRequests (shares name + lazy cartCount)
database/
├── migrations/      # forward-only (users, sessions, cache, jobs, products, orders, order_items)
├── schema/          # schema dump (.gitkeep)
└── seeders/
    ├── mod.rs       # #[seeder(default, without_events)] database() delegates to store()
    └── store.rs     # #[seeder(store, without_events)] idempotent catalogue seeder
resources/
├── js/
│   ├── app.tsx              # createInertiaApp, serverHead, progress bar
│   ├── lib/money.ts         # formatMoney (cents → USD)
│   ├── types/store.ts       # Product, CartLine, Order, OrderItem, CartItem, FlashMessages, SharedProps
│   ├── components/
│   │   ├── StoreLayout.tsx  # skip link, nav, dismissible flash banners, cart count
│   │   └── AddToCartForm.tsx
│   └── pages/
│       ├── Error.tsx        # error page (restyled in Field Goods language)
│       └── Store/
│           ├── Index.tsx    # catalog grid, sold-out stamps, empty state
│           ├── Show.tsx     # product detail, add-to-cart
│           ├── Cart.tsx     # cart lines, quantity forms, checkout form
│           └── Order.tsx    # order confirmation, snapshot lines
├── views/app.html       # HTML shell (no external font links; self-hosted fonts)
└── css/app.css          # Tailwind v4 @import + @theme (@font-face + shadow tokens)
tests/          # #[laravel::test] feature tests by resource
public/
├── fonts/        # woff2 + OFL files (Instrument Serif + Archivo, applied in app.css)
├── images/products/  # 5 local WebP plates
├── build/          # Vite Plus output (gitignored)
└── favicon.ico, robots.txt
.env (gitignored), .env.example, Cargo.toml, Cargo.lock, vite.config.ts, tsconfig.json, package.json, package-lock.json
```

### Framework skills (load from `skills/<name>/` when working in these areas)
- `writing-laravel-rust-apps` — version-matched docs location, app structure, resource handlers, Rust style
- `database-and-models` — models, typed queries, migrations, factories
- `validation-and-input` — `Valid<T>`, `Query<T>`, authorization hooks, custom rules
- `testing-laravel-rust-apps` — feature tests, fakes, seeder setup
- `inertia-frontend` — Inertia pages, forms, shared props, Vite Plus assets
- `auth-and-authorization`, `queues-and-workflows`, `upgrading-laravel-rust`

## What to stop and ask before (AGENTS.md §14)
- New dependency or `Cargo.toml` feature change
- Altering an existing migration or the shape of persisted order data
- Touching authentication, payments, or stock decrementing
- Installed docs contradict this file
- A test cannot be written for the behaviour
- A plan would touch more than three files outside `tests/`
- "Fixing" something in the Known Limitations section
