# Crate & Cargo

A small store POC built on **Laravel Rust** — typed Rust models, Inertia pages, a session cart, and a checkout that writes orders to the database.

> **Status: proof of concept.** This repository is an application-layer POC on top of the Laravel Rust beta. It is not production-ready. See [Limitations](#limitations) before deploying anything.

[![Status: beta](https://img.shields.io/badge/status-beta-orange.svg)](#limitations)
[![Rust](https://img.shields.io/badge/Rust-1.99%2B-000000.svg?logo=rust)](https://rustup.rs)
[![Laravel Rust](https://img.shields.io/badge/Laravel%20Rust-0.4.0-FF2D20.svg)](https://laravel.com/rust)
[![Inertia](https://img.shields.io/badge/Inertia-React%20%2B%20TypeScript-9553E9.svg)](https://inertiajs.com)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](#license)

---

## What this is

Crate & Cargo is a deliberately small storefront used to validate a specific stack choice: **Laravel Rust as the backend, Inertia as the frontend bridge, and a compiled Rust binary as the deployment artifact.**

The POC exercises the parts of the framework that matter for a real store before authentication or payments are introduced:

- Typed models and compile-time-checked queries
- Inertia page rendering with no REST or GraphQL API
- Server-side session state for the cart
- Typed request validation; Inertia/browser validation failures redirect back with field errors (not 422; 422 is JSON-only)
- Forward-only migrations and a seeded catalog
- Order and order-item persistence

It intentionally stops before authentication, stock reservation, payments, and admin CRUD. Those are listed in [Roadmap](#roadmap).

---

## Features

- **Product catalog** — seeded products with name, description, price, stock, and optional image.
- **Product detail page** — per-product route with stock state.
- **Session cart** — add, update quantity, and remove items without an API layer.
- **Stock-aware cart** — blocks adding more than available stock; shows “Sold out” when stock is zero.
- **Checkout** — validates name and email, creates an `orders` row and `order_items` rows, clears the cart, and redirects to the confirmation page.
- **Order confirmation** — persisted order with line items, total, and customer details.
- **Toast and validation feedback** — Inertia flash messages and field-level errors.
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

## Environment

Most settings live in `.env`. The important values for this POC are:

```dotenv
APP_NAME="Crate & Cargo"
APP_ENV=local
APP_KEY=
APP_URL=http://localhost:8000

DB_CONNECTION=postgres
DATABASE_URL=postgres://postgres@127.0.0.1/laravel
```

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

### Production build

The deployment artifact is a compiled Rust binary plus the built frontend assets. The general shape is:

```bash
npm run build
cargo build --release
```

Serve the binary from `target/release/` with `public/build/` available as static assets. Server-side rendering is optional and is toggled with `INERTIA_SSR=true`; when enabled, build the SSR bundle with `npm run build:ssr`, which writes to `bootstrap/ssr/`.

Exact production instructions should follow the version-matched Laravel Rust documentation for your installed version.

---

## Routes and pages

All routes are web routes. They automatically receive sessions, encrypted cookies, CSRF protection, and Inertia. The framework also provides a `GET /up` health check; the scaffold's `/api/version` example was removed in Phase 2.

| Method | URI | Handler | Inertia page | Behavior |
|---|---|---|---|---|
| GET | `/` | `store::products::index` | `Store/Index` | List products |
| GET | `/products/{product}` | `store::products::show` | `Store/Show` | Product detail |
| GET | `/cart` | `store::cart::show` | `Store/Cart` | Cart with subtotal |
| POST | `/cart/items/{product}` | `store::cart::add` | — | Add one unit, redirect back |
| POST | `/cart/items/{product}/update` | `store::cart::update` | — | Set quantity, redirect back |
| POST | `/cart/items/{product}/remove` | `store::cart::remove` | — | Remove line, redirect back |
| POST | `/checkout` | `store::checkout::store` | — | Create order and items, redirect to confirmation |
| GET | `/orders/{order}` | `store::checkout::show` | `Store/Order` | Order confirmation |

Cart mutations use `Redirect::back()` with an Inertia flash toast. Checkout validation failures redirect back with field-level errors attached.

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

For the full scaffold layout — including `build.rs`, `vite.config.ts`, `resources/views/app.html`, and the `bootstrap/ssr/` output — see the official directory structure documentation.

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

---

## Limitations

This is a POC. The following are **known and intentional**:

- **No authentication.** There are no users, sessions beyond the guest cart, or ownership checks. Order confirmation URLs are guessable.
- **No payment provider.** Checkout creates an order record; it does not charge anything.
- **Stock is advisory, not reserved.** The cart checks `product.stock`, but checkout does not decrement it. Concurrent checkouts can oversell. A production version needs a transaction or a stock-reservation workflow.
- **No admin CRUD.** Products are managed by editing the seeder and re-running it.
- **No order history or email receipts.** The confirmation page is the only post-checkout view.
- **Beta API surface.** Laravel Rust is in beta, and releases before 1.0 may include breaking changes to APIs and configuration. The `#[laravel::input]` macro shape and route-model-binding signatures are the most likely points of drift.
- **Automated tests exist.** A `#[laravel::test]` feature suite covers cart, checkout, models, products, and seeders (56 tests across `tests/cart.rs`, `tests/checkout.rs`, `tests/models.rs`, `tests/products.rs`, `tests/seeders.rs`).

---

## Roadmap

- [ ] Authentication — registration, login, logout, password reset
- [ ] Stock reservation and decrement inside a checkout transaction
- [ ] Admin product CRUD
- [ ] Payment provider integration
- [ ] Order history for signed-in customers
- [ ] Email receipt via Laravel Rust notifications
- [x] Feature tests with `#[laravel::test]`
- [ ] SSR build and SEO metadata using `laravel::head`
- [x] CI workflow running `cargo check`, `cargo test`, and `npm run check`

---

## Contributing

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

MIT. See `LICENSE` for the full text.

---

## Acknowledgments

- [Laravel Rust](https://laravel.com/rust) and its docs for the framework, typed models, and Inertia integration
- [Axum](https://github.com/tokio-rs/axum) and [Tokio](https://tokio.rs) for the asynchronous foundation
- [Inertia](https://inertiajs.com) for the server-driven frontend bridge
- [Vite Plus](https://viteplus.dev/) and [Tailwind CSS](https://tailwindcss.com) for the frontend toolchain

---

## What remains

These items are tracked for the next work session:

1. **Replace `<your-org>`** in the clone URL (L97) with the real repository path.
2. **Add `docs/screenshot.png`** once the UI is stable, then reference it in the top section with `![Crate & Cargo storefront](docs/screenshot.png)`.

Already done in prior commits:
- Seeder command confirmed (`laravel db:seed store`).
- `LICENSE.md` added (MIT, project-owner copyright).
- Framework version pinned: Laravel Rust `0.4.0`, Rust 1.99 (`laravel-rust = "0.4"`).
- Route table reconciled with `src/routes/web.rs` (all 8 store routes registered).
