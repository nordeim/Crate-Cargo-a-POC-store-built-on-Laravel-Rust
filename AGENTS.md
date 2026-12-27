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
| Backend tests | `cargo test --tests` (56/56 on `main`) |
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

**Post-restart sanity order:** backend `200` → served asset hash equals `public/build/assets/` on disk → external URL `200` → tunnel CSRF POST returns `302` with `Location: https://crate-cargo.jesspete.shop/...` → browser smoke (add-to-cart shows toast + badge pop; no console/page errors). Full runbook with commands: README → "Container recovery and post-restart sanity checks".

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
- Filtering uses typed columns (`Product::query().filter(Product::stock.eq(..))`), not string column names.
- Seeder: `#[seeder(store, without_events)] pub async fn store()`; register with `mod store; pub use store::store;`; idempotent early return if products exist.
- Migrations are forward-only, compiled into the binary via `build.rs`; never edit a ran migration — add a new one.
- `inertia::flash("toast", "...")?` before a redirect; `usePage().flash` is `unknown` — narrow with `typeof === "string"`.

---

## Frontend (React 19 + TypeScript + Tailwind v4 + Inertia)

- Use Inertia's `<Link>` for internal navigation, never raw `<a href>`.
- Use `<Form>`/`useForm` for submissions, never raw `<form>`.
- Type every page's props explicitly to match Rust `props! { ... }`; shared types in `resources/js/types/store.ts`.
- Tailwind v4: configure tokens in `resources/css/app.css` via `@import "tailwindcss";` + `@theme`. **Do not create `tailwind.config.js`**.
- Money formatting client-only via `resources/js/lib/money.ts`.
- Fonts self-hosted under `public/fonts/` (`Instrument Serif` + `Archivo`, SIL OFL) — no external font requests; `resources/views/app.html` has no `fonts.bunny.net` links.
- Tailwind v4 traps: avoid `space-y-*` + child `mt-*`; no `shadow-sm`; `hover:` only under `(hover:hover)` — use the `hovers:` / `group-hovers:` custom variants defined in `resources/css/app.css`; standalone transform properties, not `transform`; full color values (bare HSL resolves transparent); gradients interpolate in oklab.
- Flash feedback renders as floating toasts (`ToastStack`), auto-dismissing for success and persistent for errors; cart removals stash an undo payload via `lib/undo.ts` before submitting.

---

## Testing conventions (`#[laravel::test]`)

- Feature tests in `tests/`, organised by resource: `tests/cart.rs`, `tests/checkout.rs`, `tests/models.rs`, `tests/products.rs`, `tests/seeders.rs`.
- `refresh_database()` enabled in `src/testing.rs` — every test runs in a rolled-back transaction on an isolated copy. No manual table cleanup; schema belongs in migrations.
- Create records inline with factories (`Product::factory().count(3).create().await?`); never hardcode auto-increment IDs.
- Seed cart in tests with `with_session(json!({ "cart": [{ "product_id": id, "quantity": n }] }))`; assert with `assert_session_where("cart", \|lines: Vec<CartLine>\| ...)`.
- Fake subsystems with a named binding: `let queue = queue::fake();` (not `let _ =`).
- Tests assert behaviour (response, redirect, DB state, Inertia page/props), not framework internals.

---

## Domain rules (preserved from AGENTS.md)

- Money: integer cents everywhere; client formatting only.
- Stock is advisory — never decremented at checkout.
- Cart is session-scoped (`Vec<CartLine> { product_id: u64, quantity: u32 }` under `"cart"`), live-resolved each request.
- Order items are a snapshot (`product_name`, `unit_price_cents`); do not join back to `products`.
- Order status starts `"pending"`; no payment provider, no status transition.
- Checkout is not idempotent (double-submit before first response is not guarded).
- Seeder is idempotent — `laravel db:seed store` returns early if products exist.

---

## Known limitations (intentional — do not silently fix)

No authentication, no payments, no stock reservation, no admin CRUD, no order history or email receipts. Order confirmation URLs are guessable (sequential IDs). Beta API surface may drift before 1.0. Forward-only migrations — no down path.

---

## Where to look

- Product scope, setup, routes, limitations: `README.md`
- Agent instructions: this file (`AGENTS.md`)
- Verified framework API facts: `docs/laravel-rust-api-notes.md`
- Framework skills: `skills/<name>/` (`writing-laravel-rust-apps`, `database-and-models`, `validation-and-input`, `testing-laravel-rust-apps`, `inertia-frontend`, `upgrading-laravel-rust`)
- Framework docs: `.toolchain/cargo/registry/.../laravel-rust-0.4.0/docs/` or `https://laravel.com/rust/docs/0.x/<page>.md`
- `plan.md` is a superseded draft — do not implement from it; use `execution-plan.md`.
