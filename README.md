# Crate & Cargo

A small store POC built on **Laravel Rust** — typed Rust models, Inertia pages, a database-backed cart, and a transactional checkout that consumes stock and writes orders to PostgreSQL.

> **Status: proof of concept.** This repository is an application-layer POC on top of the Laravel Rust beta. It is not production-ready. See [Limitations](#limitations) before deploying anything.

[![Status: beta](https://img.shields.io/badge/status-beta-orange.svg)](#limitations)
[![Rust](https://img.shields.io/badge/Rust-1.99%2B-000000.svg?logo=rust)](https://rustup.rs)
[![Laravel Rust](https://img.shields.io/badge/Laravel%20Rust-0.4.0-FF2D20.svg)](https://laravel.com/rust)
[![Inertia](https://img.shields.io/badge/Inertia-React%20%2B%20TypeScript-9553E9.svg)](https://inertiajs.com)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](#license)

---

## What this is

Crate & Cargo is a deliberately small storefront used to validate a specific stack choice: **Laravel Rust as the backend, Inertia as the frontend bridge, and a compiled Rust binary as the deployment artifact.**

The POC exercises the parts of the framework that matter for a real store, short of payments:

- Typed models and compile-time-checked queries
- Inertia page rendering with no REST or GraphQL API
- A database-backed cart with row-lock serialisation (concurrent requests for one session cannot lose updates)
- Inventory-safe checkout: stock is consumed by conditional decrements inside the order's transaction
- Idempotent checkout: a repeated submit maps back to the order its key already created
- Typed request validation; Inertia/browser validation failures redirect back with field errors (not 422; 422 is JSON-only)
- Forward-only migrations, CHECK constraints for domain invariants, and a seeded catalog
- Order and order-item persistence with receipt pages scoped to the placing session

It intentionally stops before payments, email flows and admin CRUD. Those are listed in [Roadmap](#roadmap).

---

## Features

- **Product catalog** — seeded products with name, description, price, stock, and a photograph each; search, sort and in-stock filters live in the URL so Back/Forward restore the exact view.
- **Product detail page** — per-product colour field, one price, one action, honest stock line, and a facts list.
- **Database-backed cart** — `carts`/`cart_items` tables keyed by session; every mutation takes a row lock in a transaction, so parallel requests (double taps, multiple tabs) cannot lose updates. A legacy session cart migrates automatically on its next request.
- **Crate drawer** — the cart is a slide-over on every page (native `<dialog>`: focus trap, Escape, backdrop) plus a full `/cart` view; steppers keep keyboard focus at the cap (`aria-disabled`, never `disabled`), typed edits debounce and can never submit twice, and removals offer an inline Undo that receives focus.
- **Stock-aware everywhere** — one ceiling (`min(stock, 99)`) for add, update and checkout; sold-out and scarcity copy tells the truth.
- **Inventory-safe checkout** — stock is consumed by conditional decrements inside the order's transaction; two buyers cannot both take the last unit.
- **Idempotent checkout** — one key per checkout page view; a repeated submit returns the order that already exists. `POST /checkout` is rate-limited (10/minute).
- **Private receipts** — `/orders/{id}` renders only for the session that placed the order; guessing sequential ids gets a 404.
- **Order confirmation** — "Order received" copy with a `CC-NNNN` reference and a snapshot ledger; no fulfilment claims the domain can't honour.
- **Toast feedback** — keyed by visit identity so identical messages always announce again; successes carry a View-crate action, errors persist until dismissed.
- **Motion & polish** — staggered card entrance and drawer slide only, behind `prefers-reduced-motion` and `(hover: hover)` guards.
- **Accounts** — register, sign in (throttled, remember-me), sign out; a filled guest cart follows the person through login; signed-in checkouts attach to the account and appear in **order history** (`/orders`), readable from any session the owner signs into.
- **Server-side rendering + SEO** — initial HTML renders on the server (`INERTIA_SSR=true`); products carry canonical slug URLs, Open Graph tags and Product/Offer JSON-LD (price + availability) so search listings and link previews see everything before JavaScript runs.
- **No API boilerplate** — handlers return `inertia::render("Store/Index", props! { ... })` directly.

---

## Tech stack

| Layer | Technology |
|---|---|
| Backend framework | Laravel Rust `0.4.0` (beta, `0.4` crate requirement) |
| Runtime | Axum + Tokio |
| Database | PostgreSQL by default; SQLite and MySQL supported |
| ORM | Laravel Rust typed `#[model]` structs |
| Frontend bridge | Inertia |
| Frontend | React 19 + TypeScript |
| Styling | Tailwind CSS v4 |
| Bundler / dev server | Vite Plus |
| Validation | Laravel Rust `#[laravel::input]` + `Valid<T>` |

A new Laravel Rust application ships with Inertia, React, TypeScript, Tailwind, and Vite Plus already configured.

---

## Requirements

- **Rust 1.99 or later** — install via [rustup](https://rustup.rs). On Windows, use the rustup installer; on macOS/Linux, `rustup update` is enough if Rust is already present.
- **Laravel Rust `0.4.0`** (beta) — pinned by `laravel-rust = "0.4"` in `Cargo.toml` and `Cargo.lock`. Framework APIs are beta and may change in later `0.x` releases.
- **Node.js (LTS)** — for the frontend toolchain.
- **Git**
- **The new Laravel CLI** — the Composer-based installer does **not** support `--rust`. Install the CLI from Laravel:

  ```bash
  curl -fsSL https://laravel.com/install.sh | sh
  ```

  On Windows:

  ```powershell
  powershell -ExecutionPolicy Bypass -c "irm https://laravel.com/install.ps1 | iex"
  ```

  Open a new terminal and confirm:

  ```bash
  laravel --version
  ```

  The output must start with `Laravel CLI`. If it does not, another `laravel` binary is earlier on your `PATH`.

- **A database** — PostgreSQL by default. See [Environment](#environment).

---

## Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/<your-org>/crate-and-cargo.git
cd crate-and-cargo

# 2. Install frontend dependencies
npm install

# 3. Create your environment file and application key
cp .env.example .env
laravel key:generate

# 4. Configure the database (see Environment), then:
laravel migrate

# 5. Seed the catalog
laravel db:seed store

# 6. Start the app, queue worker, and Vite Plus together
laravel dev
```

Open the URL printed by `laravel dev`.

`laravel dev` starts the Rust application, a queue worker, and the Vite Plus development server in one command, so you do not need a separate `npm run dev` terminal.

### Starting from a fresh Laravel Rust scaffold instead

If you are recreating this POC rather than cloning it:

```bash
laravel new crate-and-cargo --rust
cd crate-and-cargo
```

Then overlay the application files described in [Project structure](#project-structure) and continue from step 3 above.

---

## Environment Variables

Most settings live in `.env`. Copy `.env.example` to `.env` and set `APP_KEY` via `laravel key:generate`. Variables are grouped by purpose below; only the Database and Session groups are required for this POC.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `APP_NAME` | Yes | `"Crate & Cargo"` | Application display name |
| `APP_ENV` | Yes | `local` | Application environment |
| `APP_KEY` | Yes | *(generated)* | Application encryption key (`laravel key:generate`) |
| `APP_URL` | Yes | `http://localhost:8000` | Base URL for the app |
| `DB_CONNECTION` | Yes | `postgres` | Database driver (`postgres` or `sqlite`) |
| `DATABASE_URL` | Yes | `postgres://postgres@127.0.0.1/laravel` | Database connection string |
| `SESSION_DRIVER` | No | `database` | Cart session storage driver |
| `SESSION_LIFETIME` | No | `120` | Session lifetime in minutes |
| `CACHE_STORE` | No | `database` | Cache store driver |
| `QUEUE_CONNECTION` | No | `database` | Queue connection driver |
| `INERTIA_SSR` | No | `false` | Enable server-side rendering |

See `.env.example` for the full commented template, including optional Redis, mail, broadcasting, and AWS/SQS blocks that this POC does not use.

**Local setup note:** This repo's project-local PostgreSQL runs on port `5433`, so local development uses `DATABASE_URL=postgres://postgres@127.0.0.1:5433/laravel`. `.env.example` keeps the default portless URL for normal setups; override it in your local `.env` (never committed).

Do not commit `.env`; it holds your application key and database credentials.

### Database driver

The starter uses PostgreSQL by default. To use SQLite:

1. In `Cargo.toml`, replace the `database-postgres` feature on `laravel-rust` with `database-sqlite`.
2. Point `.env` at a SQLite file:

   ```dotenv
   DB_CONNECTION=sqlite
   DATABASE_URL=sqlite://database/database.sqlite
   ```

3. Re-run `laravel migrate`.

Do not commit `.env`; it holds your application key and database credentials.

---

## Database and seeding

Migrations live in `database/migrations/` and are compiled into the binary via the Cargo build script. This POC adds three migrations:

| Migration | Table | Purpose |
|---|---|---|
| `..._create_products_table.rs` | `products` | Catalog: name, slug, description, price in cents, stock, optional image |
| `..._create_orders_table.rs` | `orders` | Customer name, email, total in cents, status |
| `..._create_order_items_table.rs` | `order_items` | Order line snapshot: product name, unit price, quantity, line total |

Run them with:

```bash
laravel migrate
```

Seed the store catalog with:

```bash
laravel db:seed store
```

The seeder is idempotent: if `products` already contains rows, it returns without inserting duplicates. It seeds six products with varied stock, including one product without an image to exercise the placeholder UI.

---

## Running the app

```bash
laravel dev
```

This starts:

- the Rust web server,
- the background queue worker,
- and the Vite Plus development server with HMR

in one process group.

#### Starting services with the startup script (recommended)

The project includes `start_application_services.sh`, which starts all services
in the correct dependency order using `setsid`, kills any existing services
first for a clean restart, and health-checks each service before proceeding:

| Order | Service | Port | Log |
|---|---|---|---|
| 1 | PostgreSQL 17 | `127.0.0.1:5433` | `.toolchain/pg.log` |
| 2 | Rust backend | `http://127.0.0.1:8008` | `.toolchain/backend.log` |

```bash
./start_application_services.sh
```

The script sources `.env`, so `SERVER_PORT` and `DATABASE_URL` overrides are honored.
Logs are written under `.toolchain/`. Stop any service with its port's process,
or simply re-run the script for a clean restart.

**Important:** Run `npm run build` at least once before starting services, and again
after any frontend change. The Vite frontend is no longer a separate service —
`npm run build` bundles assets into `public/build/`, which the Rust backend serves
directly. A single domain (port 8008) is all that's needed externally.

#### Manual startup sequence

If you prefer to start services individually, they must be started in this order
because each depends on the previous one:

1. **PostgreSQL 17** (port `5433`) — trust auth, database `laravel`.
   ```bash
   /usr/lib/postgresql/17/bin/pg_ctl \
       -D "$PWD/.toolchain/pgdata" \
       -o "-p 5433 -k $PWD/.toolchain/pgsock -h 127.0.0.1" \
       -l "$PWD/.toolchain/pg.log" \
       start
   ```

2. **Rust backend** (port `8008`, set via `SERVER_PORT` in `.env`):
   ```bash
   export RUSTUP_HOME="$PWD/.toolchain/rustup"
   export CARGO_HOME="$PWD/.toolchain/cargo"
   export PATH="$PWD/.toolchain/cargo/bin:$PWD/.toolchain/laravel:$PATH"
   export DATABASE_URL="postgres://postgres@127.0.0.1:5433/laravel"
   target/release/crate-and-cargo
   ```

No separate frontend service is needed: the backend serves both the Inertia pages
and the built frontend assets from `public/build/`.

### Production build (required before starting services)

The deployment artifact is a compiled Rust binary plus the built frontend assets.
Frontend assets must be built before the backend can serve them:

```bash
npm run build
cargo build --release
```

`npm run build` writes versioned assets to `public/build/`; the backend serves them
at `/build/...` automatically (no separate Vite dev server is needed). Re-run
`npm run build` after any frontend change.

Serve the binary from `target/release/` with `public/build/` available as static assets.
Server-side rendering is optional and is toggled with `INERTIA_SSR=true`; when enabled,
build the SSR bundle with `npm run build:ssr`, which writes to `bootstrap/ssr/`.

Exact production instructions should follow the version-matched Laravel Rust documentation
for your installed version.

---

## Container recovery and post-restart sanity checks

The application runs in the `crate-cargo-app-ssh` container (image `nordeim/laravel-rust-vite-demo-app:ssh`), reachable via SSH on port `2222` (user `pete`, key `~/.ssh/id_ed25519_laravel_container`) and on the app port `8008`. It is published externally at **`https://crate-cargo.jesspete.shop`** through a Cloudflare tunnel running on the host.

Two operational facts drive this procedure:

1. **Recreating the container rolls `/app` back to the image snapshot.** A plain `docker restart` keeps the filesystem; a **recreate** (e.g. `docker compose up` creating a new container) restores whatever the image was built with — application sources, `node_modules` additions, built frontend assets, and the database at `.toolchain/pgdata`. Products come back seeded from the image, but **orders and sessions created after the image build are lost**. (The volume mounted at `/var/lib/postgresql/data` belongs to the `postgres:17` base image and is not used by the app's rootless PostgreSQL on port 5433.)
2. **The backend caches the Vite manifest in memory.** After any `npm run build`, the backend must be restarted, or it keeps serving the previous build's assets.

### Recovery after a container recreate

The git repository is the source of truth; the container is disposable. Run from the repo root on the host.

**1. Detect the rollback** (optional but cheap — if these components are missing, `/app` has reverted):

```bash
ssh -i ~/.ssh/id_ed25519_laravel_container -p 2222 pete@localhost \
  'ls /app/crate-Cargo-a-POC-store-built-on-Laravel-Rust/resources/js/components/'
# Re-imagined UI is present when you see ToastStack.tsx and QuantityStepper.tsx
```

**2. Re-sync sources** (`tar` over SSH — needs nothing installed inside the container; include `src` whenever backend code changed):

```bash
tar czf - resources src vite.config.ts package.json public/fonts docs AGENTS.md README.md | \
  ssh -i ~/.ssh/id_ed25519_laravel_container -p 2222 pete@localhost \
  'tar xzf - -C /app/crate-Cargo-a-POC-store-built-on-Laravel-Rust'
```

**3. Rebuild the frontend and run the gates** (inside the container):

```bash
ssh -i ~/.ssh/id_ed25519_laravel_container -p 2222 pete@localhost \
  'cd /app/crate-Cargo-a-POC-store-built-on-Laravel-Rust && npm run check && npm run build'
```

Backend changes also need `cargo build --release` with the rootless toolchain env (see [Troubleshooting](#troubleshooting)), typically ~11 minutes.

**4. Restart services** (picks up the fresh Vite manifest; health-checks both services):

```bash
ssh -i ~/.ssh/id_ed25519_laravel_container -p 2222 pete@localhost \
  'cd /app/crate-Cargo-a-POC-store-built-on-Laravel-Rust && ./start_application_services.sh'
```

### Post-restart sanity checks

Run these in order after **any** restart or recreate. Each is a single command from the host.

| # | Check | Command | Expected |
|---|---|---|---|
| 1 | Services up | `ssh -i ~/.ssh/id_ed25519_laravel_container -p 2222 pete@localhost 'ps aux | grep -E "postgres -D|release/crate-and-cargo" | grep -v grep; curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8008/'` | Two processes, `200` |
| 2 | Fresh assets served | compare `curl -s http://localhost:8008/ | grep -oE 'assets/Index-[^"]+\.js'` with `ssh … 'ls /app/…/public/build/assets/ | grep "^Index"'` | Hashes match |
| 3 | External URL up | `curl -s -o /dev/null -w "%{http_code}" https://crate-cargo.jesspete.shop/` | `200` |
| 4 | Tunnel POST flow (CSRF + proxy trust) | the curl sequence below | `302` with `Location: https://crate-cargo.jesspete.shop/…` |
| 5 | Browser smoke | `agent-browser open https://crate-cargo.jesspete.shop/` → click "ADD TO CART" | Toast appears, header count reads `1`, no console/page errors |
| 6 | Database expectations | `ssh … 'psql -h /app/…/.toolchain/pgsock -p 5433 -U postgres -d laravel -c "SELECT count(*) FROM products"'` | 6 products; orders/sessions may have reverted after a recreate |

**Check 4 in full** — the tunnel's CSRF round-trip and the `trust_proxies` regression check (a tokenless POST must still be a `403`; a valid POST must redirect to the public origin, never `http://localhost`):

```bash
rm -f /tmp/cc.jar
curl -s -c /tmp/cc.jar -o /dev/null https://crate-cargo.jesspete.shop/
XSRF=$(grep -i xsrf /tmp/cc.jar | awk '{print $7}' | python3 -c "import urllib.parse,sys; print(urllib.parse.unquote(sys.stdin.read().strip()))")
curl -s -b /tmp/cc.jar -H "X-XSRF-TOKEN: $XSRF" -H "Referer: https://crate-cargo.jesspete.shop/" \
  -o /dev/null -w "POST: %{http_code} → %{redirect_url}\n" -X POST https://crate-cargo.jesspete.shop/cart/items/1
# Expected: POST: 302 → https://crate-cargo.jesspete.shop/
```

If check 4 redirects to `http://localhost/`, `src/app.rs` lost its `trust_proxies(["*"])` line — every cart/checkout POST will fail in browsers with Inertia's "Network error" (mixed-content block). Restore the line (see the commit history), rebuild the backend, and restart services.

> **Tip — make recreation painless:** rebuild the image from the current repo (`docker compose up --build`) so the snapshot includes the latest sources and build, or add a bind mount for `/app/crate-Cargo-a-POC-store-built-on-Laravel-Rust` in the compose file so recreations stop reverting code. Until then, run the recovery procedure after every container recreate.

---

## Routes and pages

All routes are web routes. They automatically receive sessions, encrypted cookies, CSRF protection, and Inertia. The framework also provides a `GET /up` health check; the scaffold's `/api/version` example was removed in Phase 2.

| Method | URI | Handler | Inertia page | Behavior |
|---|---|---|---|---|
| GET | `/` | `store::products::index` | `Store/Index` | List products |
| GET | `/products/{product}` | `store::products::show` | `Store/Show` | Product detail |
| GET | `/cart` | `store::cart::show` | `Store/Cart` | Full crate view with steppers and undo |
| POST | `/cart/items/{product}` | `store::cart::add` | — | Add one unit, redirect back |
| POST | `/cart/items/{product}/update` | `store::cart::update` | — | Set quantity (1..=min(stock, 99)), redirect back |
| POST | `/cart/items/{product}/restore` | `store::cart::restore` | — | Undo a removal: recreate/set the line at the given quantity (clamped to live stock) |
| POST | `/cart/items/{product}/remove` | `store::cart::remove` | — | Remove line, redirect back |
| GET | `/login` | `auth::show_login` | `auth/Login` | Guest-only sign-in page |
| POST | `/login` | `auth::login` | — | Throttled sign-in (5/min per email+IP) |
| GET | `/register` | `auth::show_register` | `auth/Register` | Guest-only account creation |
| POST | `/register` | `auth::register` | — | Create account, sign straight in |
| POST | `/logout` | `auth::logout` | — | Sign out everywhere, clear client history |
| GET | `/orders` | `store::checkout::index` | `Store/Orders` | Signed-in order history |
| GET | `/checkout` | `store::checkout::create` | `Store/Checkout` | Focused checkout step (summary + form) |
| POST | `/checkout` | `store::checkout::store` | — | Idempotent, stock-consuming order placement (10/min rate limit) |
| GET | `/orders/{order}` | `store::checkout::show` | `Store/Order` | Receipt — session-scoped (404 for other sessions) |

Product URLs bind by **slug** (`#[model(route_key = "slug")]`), and cart mutation URLs follow the same route key. Cart mutations use `Redirect::back()` with an Inertia flash toast and run inside a transaction that locks the session's cart row. Checkout validation failures redirect back with field-level errors attached; stock shortages reject with the live stock and refund any partial decrements. Signed-in checkouts stamp `orders.user_id`; receipts render for the placing session **or** the owning account.

---

## Project structure

Only the paths this POC adds or changes are listed.

```text
crate-and-cargo/
├── Cargo.toml                         # database driver feature lives here
├── .env.example                       # copy to .env
├── database/
│   ├── migrations/
│   │   ├── ..._create_products_table.rs
│   │   ├── ..._create_orders_table.rs
│   │   └── ..._create_order_items_table.rs
│   └── seeders/
│       ├── mod.rs
│       └── store.rs                   # #[seeder] store
├── src/
│   ├── http/
│   │   └── handlers/
│   │       ├── mod.rs
│   │       └── store/
│   │           ├── mod.rs
│   │           ├── products.rs        # index, show
│   │           ├── cart.rs            # show, add, update, remove
│   │           └── checkout.rs        # store, show
│   ├── models/
│   │   ├── mod.rs
│   │   ├── product.rs                 # #[model] Product
│   │   ├── order.rs                   # #[model] Order
│   │   └── order_item.rs              # #[model] OrderItem
│   └── routes/
│       └── web.rs                     # route table
└── resources/
    └── js/
        ├── components/
        │   └── StoreLayout.tsx        # header, toast/error flash, layout
        ├── lib/
        │   └── money.ts               # cents → USD formatter
        └── pages/
            └── Store/
                ├── Index.tsx
                ├── Show.tsx
                ├── Cart.tsx
                └── Order.tsx
```

## Design System

The storefront uses the **"loading dock, squared"** direction — a deep ink-navy stage, warm bone ground, one sun-yellow accent, per-product colour fields, and flat squared surfaces (no shadows, no radii). Motion is entrance-only and reduced-motion safe. Tailwind CSS v4 is configured in CSS via `@theme` in `resources/css/app.css`; there is **no `tailwind.config.js`**.

### Color tokens

| Token | Hex | Usage |
|---|---|---|
| `--color-navy` | `#0c1530` | Primary text, header, primary buttons |
| `--color-navy-deep` | `#080d1e` | Hover state for navy surfaces |
| `--color-navy-soft` | `#59627a` | Secondary text |
| `--color-bone` | `#f7f5ef` | Ground / page background |
| `--color-bone-deep` | `#edeae1` | Elevated surfaces (summary aside, image fallbacks) |
| `--color-sun` | `#f4bf2a` | Single accent: CTA highlights, focus rings, undo actions |
| Per-product | `lib/catalog-craft.ts` | Tile colour + paired ink, sampled from each product photograph |

### Typography

| Face | Usage | Fallback stack |
|---|---|---|
| Big Shoulders Variable (self-hosted, woff2, OFL) | Display headings, prices | `'Arial Narrow', 'Oswald', sans-serif` |
| Instrument Sans Variable (self-hosted, woff2, OFL) | Body text | `ui-sans-serif, system-ui, sans-serif` |
| System mono | True metadata only | `ui-monospace, 'SFMono-Regular', 'Menlo', 'Consolas', 'Liberation Mono', monospace` |

Fonts are self-hosted under `public/fonts/` with license files (`public/fonts/OFL-*.txt`); there are no runtime external font requests. Vite Plus scans `resources/js` for used Tailwind classes and ignores `src/`, `storage/`, `target/`, `skills/`, `docs/`, `.agent/`, `.agents/`, `.toolchain/`.

### Copy policy

Interface copy must tell the truth about domain state: "Order received" (never "Packed" or "Shipped"), stock and sold-out language from live values, and no shipping or fulfilment promises — the demo processes no payments and ships nothing, and the checkout says so at the point of decision.


---

## Verification checklist

After `laravel dev` starts:

- [ ] `cargo check` passes before the dev server is started.
- [ ] `GET /` renders the seeded products.
- [ ] “Add to cart” updates the cart without a full page reload.
- [ ] Updating cart quantity to `0`, `100`, or above live stock redirects back with a field error (cart unchanged).
- [ ] Checkout with a blank name or email returns validation errors under the fields.
- [ ] A valid checkout redirects to `/orders/{id}` and shows the order and line items.
- [ ] Refreshing `/orders/{id}` still works; the order is in the database.
- [ ] The cart is empty after checkout.
- [ ] A product with `stock = 0` shows “Sold out” and cannot be added.

## Testing

This POC uses a test-driven workflow (RED → GREEN → REFACTOR). Every behaviour change has a test that fails without it.

### Commands

Run from the repository root with the rootless toolchain exported (see Appendix A):

| Command | Purpose |
|---|---|
| `cargo test` | Full backend integration test suite |
| `cargo test cart` / `cargo test checkout` | Filter to a single test module |
| `cargo fmt --check` | Rust formatting check |
| `cargo clippy --all-targets -- -D warnings` | Rust lint (deny warnings) |
| `npm run types:check` | TypeScript type check (`tsc --noEmit`) |
| `npm run check` | Vite Plus fmt + type-aware lint + typecheck |
| `npm run build` | Build frontend assets |

### Test suite inventory

| Module | Tests | What it covers |
|---|---|---|
| `tests/cart.rs` | 28 | Add/update/remove/**restore**, hard 99 cap, sold-out block, database cart, **parallel adds to one session**, stale-line pruning, shared count |
| `tests/auth.rs` | 12 | Register/login/logout round-trips, duplicate email in any case, throttle message, **guest cart follows login**, ownership stamping, per-user history, guest redirect, owner-in-fresh-session, stranger 404 |
| `tests/checkout.rs` | 19 | Empty cart, validation errors (incl. NUL bytes), transactional order creation, snapshot items, live pricing, stock consumption, **idempotent retry**, **last-unit oversell**, **session-scoped receipts** |
| `tests/models.rs` | 9 | Model/factory behaviour, schema conformance, **CHECK-constraint rejections** |
| `tests/products.rs` | 6 | Catalog ordering, empty state, 404, sold-out, no-image product |
| `tests/seeders.rs` | 5 | Idempotent seeder, sold-out product, local image paths |

Run `cargo test --tests` for the current count (9 suites; the audit-fix era added the idempotency, receipt, pruning and filter regressions on top of the originals). All green on `main`.

### Prerequisites

Tests require a running PostgreSQL server. Local development uses the project-local PG on `127.0.0.1:5433` (trust auth, database `laravel`). Set `DATABASE_URL=postgres://postgres@127.0.0.1:5433/laravel` before running `cargo test`. CI uses `postgres:17-alpine` as a service container.

### Isolation

`src/testing.rs` enables `refresh_database()`; every test runs in a rolled-back transaction on an isolated database copy. Tests create records inline with factories and never hardcode auto-increment IDs.

## E2E test results

The full journey is verified through the public URL (`https://crate-cargo.jesspete.shop`) after every robustness or design change, using a real browser:

- **Catalog** — hero, six colour-field tiles, URL-backed search/sort/stock filters with a live result count.
- **Add → feedback** — toast announces every add (identical messages re-announce), header badge pops, "View crate" opens the drawer.
- **Drawer** — native `<dialog>` with focus inside; steppers update live; minus at 1 removes and hands focus to an Undo banner; Undo restores the exact quantity through the atomic restore command (clamped if stock dropped).
- **Checkout** — double-clicking "Place order" produces exactly one order (idempotency key); stock is decremented by exactly the units bought; the receipt says "Order received" with a `CC-NNNN` reference and no fulfilment claims.
- **Privacy** — a second browser session opening the same order URL gets a 404; no name or email leaks.
- **Errors** — 404 shows honest per-status copy, not a route table line.
- **Responsive** — 320 px reflow on `/`, `/cart` and `/checkout` with no horizontal overflow; motion is entrance-only and disabled under reduced motion.
- **Console** — zero page errors across the journey.



This is a POC. The following are **known and intentional**:

- **Authentication without email flows.** Accounts exist (register/login/logout, order history), but email verification and password resets need a real mail provider — the log mailer would strand reset links in server logs.
- **No payment provider.** Checkout creates an order record; it does not charge anything, and the checkout says so at the point of decision.
- **Stock is consumed immediately, not reserved.** Checkout decrements inside its transaction (two buyers cannot both take the last unit), but there is no hold-and-capture workflow for delayed payment.
- **No admin CRUD.** Products are managed by editing the seeder and re-running it.
- **No email receipts.** Signed-in users have order history; guests keep only their confirmation view.
- **Beta API surface.** Laravel Rust is in beta, and releases before 1.0 may include breaking changes to APIs and configuration. The `#[laravel::input]` macro shape and route-model-binding signatures are the most likely points of drift.
- **Automated tests exist.** A `#[laravel::test]` feature suite covers auth, cart, checkout, models, products, seeders and the audit regressions across `tests/` — including true concurrency (parallel adds, a `tokio::join!` last-unit race), cart-scoped idempotency, restore, receipt privacy and database-constraint regressions. Run `cargo test --tests` for the current count. A Playwright suite (`e2e/`) runs in CI against production assets: the full store and auth journeys, the browser-race regressions from the audits, an axe accessibility gate (moderate and up), raw-HTML SSR gates, the security headers and the sitemap.

## Troubleshooting

| Issue | Solution |
|---|---|
| `rustc` too old (system Rust 1.84, need ≥1.99) | Use the rootless toolchain under `.toolchain/`: export `RUSTUP_HOME="$PWD/.toolchain/rustup" CARGO_HOME="$PWD/.toolchain/cargo" PATH="$PWD/.toolchain/cargo/bin:$PWD/.toolchain/laravel:$PATH"` |
| PostgreSQL on port 5432 requires an unknown password | Use the project-local PG on `127.0.0.1:5433` (trust auth). Set `DATABASE_URL=postgres://postgres@127.0.0.1:5433/laravel` for local runs. |
| Mobile nav gap differs between engines | Tailwind v4 rewrites `space-y-*` to `:where(...)` with zero specificity, so a child's `mt-*` wins. Avoid combining `space-y-*` containers with explicit `mt-*`/`mb-*` children. |
| `shadow-sm` renders heavier than expected | Tailwind v4 shifted shadow token values. Avoid `shadow-sm` or pin `--shadow-sm` in `resources/css/app.css`. |
| `npm run check:fix` rewrites unrelated files | `vite.config.ts` ignores `skills/`, `docs/`, `.agent/`, `.agents/`, `.toolchain/`. Run targeted `npx vp check --fix <files>` instead of repo-wide `check:fix`. |
| Old frontend still served after `npm run build` | The backend caches the Vite manifest in memory. Restart services: `./start_application_services.sh`, then verify the served asset hash matches `public/build/assets/` on disk. |
| Code inside the container reverted | A container **recreate** rolls `/app` back to the image snapshot (sources, builds, database). Follow [Container recovery and post-restart sanity checks](#container-recovery-and-post-restart-sanity-checks). |
| Inertia shows "Network error" on every cart/checkout POST through `https://crate-cargo.jesspete.shop` | `src/app.rs` lost `trust_proxies(["*"])` — redirects resolve to `http://localhost` and browsers block them as mixed content. Restore the line, `cargo build --release`, restart services. |
| Tunnel POST returns `403` with a valid CSRF token | The `X-XSRF-TOKEN` header must carry the URL-decoded cookie value (as Inertia does in browsers). When testing with curl, decode it: `python3 -c "import urllib.parse; print(urllib.parse.unquote('…'))"`. |


---

## Roadmap

- [x] Authentication — registration, login (throttled, remember-me), logout; receipts are session-or-owner scoped
- [x] Stock decrement inside a checkout transaction (immediate consumption, not reservation)
- [ ] Password reset + email verification (need a real mail provider — the log mailer makes reset links useless)
- [ ] Admin product CRUD
- [ ] Payment provider integration
- [x] Order history for signed-in customers
- [ ] Email receipt via Laravel Rust notifications
- [x] Feature tests with `#[laravel::test]` (79 and growing)
- [x] SSR build and SEO metadata using `laravel::head`
- [x] CI workflow running `cargo check`, `cargo test`, `npm run check`, **and a Playwright e2e job against production assets**

## Project Status

All Tier A phases (0–7) are complete and committed on `main`. Phase tracking:

| Phase | Deliverable | Status |
|---|---|---|
| 0 | Scaffold import + API notes + baseline | ✅ Complete |
| 1 | Data layer: migrations, models, factories, seeder, images | ✅ Complete |
| 2 | Storefront read paths: catalog, product pages, scaffold removal | ✅ Complete |
| 3 | Session cart: live-resolved, stock-aware | ✅ Complete |
| 4 | Checkout & order confirmation: transactional | ✅ Complete |
| 5 | Frontend design system & UX: Field Goods / cargo manifest | ✅ Complete |
| 6 | Quality gates & CI: toolchain 1.99, PG 17-alpine | ✅ Complete |
| 7 | Documentation reconciliation: README, AGENTS, plan.md | ✅ Complete |

Optional tiers B (search/SSR/SEO/opaque IDs) and C (auth/stock reservation/admin/payments) are not started and are separate plans.


This POC exists to evaluate the stack, so issues and small pull requests are welcome, especially ones that:

- add a failing test that reproduces a bug,
- document a beta API change,
- or tighten the limitations section with a concrete finding.

Before opening a PR, run:

```bash
cargo check
npm run check
```

For framework-level questions, use the [Laravel Rust documentation](https://laravel.com/rust/docs) and the framework repository.

---

## License

MIT. See [`LICENSE.md`](LICENSE.md) for the full text.

---

## Acknowledgments

- [Laravel Rust](https://laravel.com/rust) and its docs for the framework, typed models, and Inertia integration
- [Axum](https://github.com/tokio-rs/axum) and [Tokio](https://tokio.rs) for the asynchronous foundation
- [Inertia](https://inertiajs.com) for the server-driven frontend bridge
- [Vite Plus](https://viteplus.dev/) and [Tailwind CSS](https://tailwindcss.com) for the frontend toolchain

---

## What remains

These items are tracked for the next work session:

1. **Replace `<your-org>`** in the clone URL with the real repository path.
2. ~~Retake `docs/screenshot.png`~~ — done: the landing page of the loading-dock UI, captured through the public URL (1280×2038, full page).

Already done in prior commits:
- Seeder command confirmed (`laravel db:seed store`).
- `LICENSE.md` added (MIT, project-owner copyright).
- Framework version pinned: Laravel Rust `0.4.0`, Rust 1.99 (`laravel-rust = "0.4"`).
- Route table reconciled with `src/routes/web.rs` (all 8 store routes registered).
