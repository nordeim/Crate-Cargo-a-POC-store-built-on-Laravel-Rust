# Crate & Cargo — Master Project Architecture Document (PAD) v1.0

**Classification:** Internal Engineering Reference  
**Status:** HISTORICAL v1.0 BODY + CURRENT-STATE OVERRIDES (below)  
**Companion Document:** README.md (user-facing), **AGENTS.md (authoritative rules)**  
**Last Updated:** 2026-12-28  
**Audience:** Senior Engineers, Tech Leads, DevOps, and Onboarding Engineers  
**Rule:** Every architectural decision in this document traces to a specific rationale. Nothing is here "because it's popular."

---

## Current-state overrides (2026-12-28) — read before the v1.0 body

The v1.0 body below was accurate on 2026-12-22. It has since been superseded
in specific, named ways; where it disagrees with this block or with
`AGENTS.md`, **this block and AGENTS.md win.** The superseded ADRs are kept
below deliberately — they are history, not instructions, and following them
today would reintroduce resolved security bugs.

| v1.0 says | The code now does | Where |
|---|---|---|
| Stock is advisory, never decremented (ADR-004); concurrent checkouts can oversell | Checkout conditionally decrements stock inside one transaction, in stable product order; a shortage rolls back the whole attempt and rejects with the live stock; two buyers cannot both take the last unit (race-tested) | `src/http/handlers/store/checkout.rs`, `tests/checkout.rs` |
| Cart is session-stored (ADR-003) | The cart is database-backed: `carts` row keyed by session (the lock anchor), `cart_items` lines with a unique `(cart_id, product_id)` and a `1..=99` CHECK; the legacy session cart is imported once, transactionally, forget-after-commit | `src/http/handlers/store/cart.rs` |
| No authentication; guest session is the only ownership check | Accounts exist: register/login (both throttled; remember-me), logout; checkouts stamp `orders.user_id`; receipts render for the placing session (a bounded set of its orders) or the owner; signed-in order history | `src/http/handlers/auth.rs`, `checkout.rs` |
| 56 tests | No fixed counts anywhere: run `cargo test --tests` (9 suites) and `PLAYWRIGHT_BASE_URL=… npx playwright test` (29 specs at this writing) | `tests/`, `e2e/` |
| Instrument Serif + Archivo, paper `#f4efe6` | Big Shoulders Variable + Instrument Sans, navy `#0c1530` / bone / sun tokens; the old font files are deleted | `resources/css/app.css`, `public/fonts/` |
| Idempotency: any session's key returns its order | The retry key is scoped to the placing cart on both lookup and insert and never serializes to clients; cross-session replay places its own order, never the first session's receipt | `checkout.rs`, `src/models/order.rs` |
| No Dockerfile | A multi-stage clean-build Dockerfile, a compose file (loopback-bound ports, required APP_KEY, named pgdata volume, healthcheck on /up) and an SSH-enabled development image | `Dockerfile`, `docker-compose*.yml` |
| — | SSR is on (`INERTIA_SSR=true`, SSR server supervised before the backend), the catalog SSRs deep-linked filters, every page carries a server-set title, private pages are `noindex`, and every response carries CSP/HSTS/Referrer-Policy | `src/http/middleware/security_headers.rs`, `src/app.rs` |
| — | Carts carry `last_activity_at`/`user_id` with a bounded daily `cart:prune`; orders have the `(user_id, id)` history index | `src/console/cart_prune.rs`, migrations |

For anything not listed here, `AGENTS.md` and the code remain the reference.

---

## Revision Block — v1.0 (Tracked Changes)

- `[SR, SR]` Initial architecture capture after Phases 0–7 complete; every decision validated against the installed `laravel-rust 0.4.0` crate docs and source.

---

## Table of Contents

1. [System Overview & Decisions](#1-system-overview--decisions)
2. [High-Level System Topology](#2-high-level-system-topology)
3. [Application Architecture](#3-application-architecture)
4. [Data Architecture](#4-data-architecture)
5. [Design System Reference](#5-design-system-reference)
6. [Security Architecture](#6-security-architecture)
7. [Worker / Background Service Architecture](#7-worker--background-service-architecture)
8. [Testing Strategy](#8-testing-strategy)
9. [Build & Deployment](#9-build--deployment)
10. [Developer Handbook](#10-developer-handbook)
11. [Known Issues & Outstanding Tasks](#11-known-issues--outstanding-tasks)
12. [Key Files Reference](#12-key-files-reference)
13. [Glossary](#13-glossary)

---

## 1. System Overview & Decisions [MANDATORY]

### 1.1 Document Metadata & Purpose

This PAD is the single source of truth for the Crate & Cargo codebase — a small storefront POC built on Laravel Rust `0.4.0` with an Inertia + React 19 + TypeScript + Tailwind CSS v4 frontend. It exists to onboard engineers and AI agents, support debugging, and record why every technical choice was made. It is grounded in executable truth (Cargo.toml, package.json, migrations, CI workflow, test suite), not prose.

### 1.2 Technology Stack Summary

| Layer | Technology | Version | Key Rationale |
|---|---|---|---|
| Language | Rust | 1.99 (edition 2024) | Required by `laravel-rust 0.4.0` (`rust-version = "1.99"`); system Rust 1.84 is too old |
| Backend Framework | Laravel Rust | `0.4` (resolved `0.4.0`) | Typed `#[model]` structs, forward-only migrations, Inertia integration; beta but verified |
| Runtime | Axum + Tokio | via laravel-rust | Async web server and task execution |
| Database | PostgreSQL | 17 (local), `postgres:17-alpine` (CI) | Matches `database-postgres` Cargo feature; forward-only migrations compiled into binary |
| ORM / Models | Laravel Rust `#[model]` | `0.4` | Compile-time-checked queries, typed columns, `Serialize` for Inertia props |
| Frontend Bridge | Inertia React | `3.11` | Server-driven pages, no REST/GraphQL API |
| UI Runtime | React | `19.3.0` | TypeScript strict, Vite Plus dev server |
| Styling | Tailwind CSS | `4.3.3` | CSS-first `@theme` configuration; no `tailwind.config.js` |
| Bundler | Vite Plus | `@voidzero-dev/vite-plus-core@8.3.8001` | `vp dev`, `vp build`, `vp check` (fmt + lint + typecheck) |
| Validation | Laravel Rust `#[laravel::input]` + `Valid<T>` | `0.4` | Typed request bodies, `Valid<T>` as last handler argument |
| Testing | `#[laravel::test]` + `laravel::testing::prelude::*` | `0.4` | HTTP feature tests with `refresh_database()`, 56 tests |
| CI | GitHub Actions | `actions/checkout@v7`, `dtolnay/rust-toolchain@1.99`, `actions/setup-node@v7` | Rust job (fmt, clippy -D warnings, test) + frontend job (types:check, check, build) |

### 1.3 Architecture Decision Records (ADRs) [MANDATORY]

**ADR-001: Laravel Rust as backend framework**

- **Context:** A store POC needed a compiled Rust binary backend with typed models and an Inertia frontend bridge, without building a separate REST/GraphQL API layer.
- **Decision:** Laravel Rust `0.4.0` (Axum + Tokio), pinning `laravel-rust = "0.4"` in `Cargo.toml`.
- **Rationale:** Provides typed `#[model]` structs with compile-time-checked queries, forward-only migrations compiled into the binary, and native Inertia integration. Verified against installed crate docs/source before adoption; system Rust 1.84 was too old, so a rootless toolchain (Rust 1.99.1) was installed under `.toolchain/`.
- **Consequences:** Beta API surface (0.x) may include breaking changes before 1.0; all APIs confirmed against bundled docs/source; recorded in `docs/laravel-rust-api-notes.md`. Single compiled Rust binary as deployment artifact.
- **Alternatives Rejected:** Axum/Tokio standalone (would require hand-rolling Inertia, models, migrations); Laravel PHP (not Rust; contradicts stack-validation goal).

**ADR-002: Inertia as frontend bridge (no REST/GraphQL API)**

- **Context:** The React frontend needs server-rendered pages with shared state (cart count, flash messages) without maintaining a separate API contract.
- **Decision:** Inertia React 3.11; handlers return `inertia::render("Store/Page", props! { ... })` directly; no API routes for pages.
- **Rationale:** Eliminates API duplication and contract drift; handlers are lean resource-oriented wiring only; Inertia shares `errors` automatically and `<Form>` preserves input client-side on validation errors.
- **Consequences:** All navigation uses Inertia `<Link>`; all submissions use Inertia `<Form>`/`useForm`; raw `<form>` and `<a href>` for internal navigation are prohibited. Framework health endpoint `GET /up` is the only non-page route; scaffold's `/api/version` was removed in Phase 2.
- **Alternatives Rejected:** REST + GraphQL (doubles the contract, violates Inertia design); separate API layer for pages (anti-pattern per AGENTS §9).

**ADR-003: Session-scoped guest cart (id + quantity only, live-resolved)**

- **Context:** No authentication exists in the POC; the cart must work for unauthenticated guests without a separate API layer.
- **Decision:** Cart stored as `Vec<CartLine>` under the `"cart"` session key, where `CartLine { product_id: u64, quantity: u32 }`. Pages and checkout resolve live `Product` rows on every request; order items are a snapshot.
- **Rationale:** Prevents stale price/name and deleted-product cart corruption; matches POC boundary (stock advisory, never decremented); `Create!(OrderItem)` snapshots `product_name`/`unit_price_cents` at checkout time.
- **Consequences:** Cart loaded at request start and written back at request end can overwrite concurrent changes (acceptable for POC; DB-backed cart deferred to Tier C); session read/write once per request.
- **Alternatives Rejected:** Snapshot name/price in session (stale data risk, C10); database-backed cart (over-engineering for guest POC).

**ADR-004: Advisory stock (never decremented at checkout)**

- **Context:** Stock checks should prevent overselling at add/update time, but the POC has no transactional reservation workflow.
- **Decision:** Stock ceiling enforced on `cart::add` and `cart::update` via request-aware validation (`Rule::max_value(product.stock)`); checkout does **not** decrement stock.
- **Rationale:** Matches AGENTS §10 domain rule ("stock is advisory"); concurrent checkouts can oversell — documented as a known limitation, not silently "fixed."
- **Consequences:** `CheckoutOutcome::Rejected` returned before any write if stock dropped between add and checkout; order totals computed from live prices inside `db::transaction`.
- **Alternatives Rejected:** Stock decrement inside checkout transaction (Tier C only; requires row locking and reservation workflow).

**ADR-005: Integer-cents money everywhere**

- **Context:** Prices, totals, and order amounts must avoid floating-point rounding errors.
- **Decision:** All money stored as `big_integer` columns (`i64` in Rust: `price_cents`, `total_cents`, `unit_price_cents`, `line_total_cents`); formatted on the client only via `resources/js/lib/money.ts`.
- **Rationale:** `laravel-rust` docs confirm `table.big_integer` is 64-bit; `i64` cents with integer arithmetic is exact; `f64` is prohibited per AGENTS §9 anti-patterns.
- **Consequences:** `price_cents * quantity as i64` uses i64 arithmetic (qty ≤ 99, no overflow risk at POC scale); client formatting only via `money.ts`.
- **Alternatives Rejected:** `f64` for money (rounding errors); `Decimal` type (over-engineering for integer cents).

**ADR-006: Tailwind CSS v4 CSS-first configuration (no `tailwind.config.js`)**

- **Context:** Styling must be configured in CSS, not JavaScript, per Tailwind v4's paradigm.
- **Decision:** `@import "tailwindcss";` + `@theme` in `resources/css/app.css`; custom color/shadow/font tokens defined as CSS variables.
- **Rationale:** Tailwind v4 eliminates `tailwind.config.js`; automatic content detection scans `resources/js`; Vite Plus `vp check` enforces `denyWarnings` + `typeAware` + `typeCheck`.
- **Consequences:** No `tailwind.config.js` file; bare-HSL theme vars resolve transparent (must use full color values); v4 interpolates gradients in oklab; `space-y-*` + child `mt-*` mobile-nav trap avoided.
- **Alternatives Rejected:** `tailwind.config.js` (legacy, not auto-detected in v4; requires `@config` bridge).

**ADR-007: Test-driven development with `refresh_database()`**

- **Context:** Every feature/bug needs a test; tests must be isolated and not depend on shared state.
- **Decision:** `#[laravel::test]` feature tests in `tests/<resource>.rs`; `refresh_database()` enabled in `src/testing.rs`; no manual table cleanup; factories beside models.
- **Rationale:** AGENTS §2.2 TDD gate is non-negotiable; `refresh_database()` gives each test an isolated rolled-back transaction; factories live beside models (verified scaffold convention).
- **Consequences:** 56 tests across cart/checkout/models/products/seeders; no hardcoded auto-increment IDs; `with_session(json!({...}))` seeds cart state in tests.
- **Alternatives Rejected:** `database/factories/` directory (not the scaffold convention); manual table cleanup in tests (bypasses isolated test database).

---

## 2. High-Level System Topology [MANDATORY]

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         CLIENT LAYER (Browser)                              │
│  React 19 + Inertia React 3.11 + Tailwind CSS v4                            │
│  • Inertia <Link> / <Form> / useForm for all nav & submissions              │
│  • usePage().flash (unknown → narrowed with typeof)                         │
│  • Field Goods / cargo manifest design system                               │
└──────────────────────┬──────────────────────────────────────────────────────┘
                       │ Inertia (SSR=false, SSR optional via INERTIA_SSR=true)
                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                      APPLICATION LAYER (Rust binary)                        │
│  Laravel Rust 0.4.0 (Axum + Tokio) — compiled Rust binary                   │
│  • src/routes/web.rs — 8 store routes + route.fallback(404)                 │
│  • src/http/handlers/store/ — products, cart, checkout                      │
│  • src/http/middleware/handle_inertia_requests.rs — shared props            │
│  • Session cart (Vec<CartLine> under "cart" key)                            │
│  • db::transaction() for atomic checkout                                    │
└──────────────────────┬──────────────────────────────────────────────────────┘
                       │ SQLx / typed queries
                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         DATA LAYER (PostgreSQL 17)                          │
│  Forward-only migrations compiled into binary                               │
│  • products, orders, order_items (+ default users/sessions/cache/jobs)      │
│  • order_items: snapshot (product_name, unit_price_cents)                   │
│  • product_id: Option<u64>, null_on_delete (survives product deletion)      │
└─────────────────────────────────────────────────────────────────────────────┘

Key constraints:
- No REST/GraphQL API for pages (Inertia only); framework GET /up health check
- Stock is advisory (never decremented); guest cart (no authentication)
- Forward-only migrations; no down-migration path
- Queue/cache use database driver (SESSION_DRIVER=database, CACHE_STORE=database, QUEUE_CONNECTION=database)
```

---

## 3. Application Architecture [MANDATORY]

### 3.1 The Layer Model

```
Layer 0: Routes (src/routes/web.rs) — Wiring only.
  Rule: Wire method + URI to handler. No logic. route.fallback(async || laravel::abort(404)).

Layer 1: Handlers (src/http/handlers/store/) — Orchestration.
  Rule: Read input, call models/session, render or redirect. No raw SQL.
  Valid<T> must be the last handler argument; Session is FromRequestParts (can precede Valid<T>).

Layer 2: Models (src/models/) — Rows and relationships.
  Rule: #[model] structs with typed columns. Queries use typed columns, not string names.
  #[model] generates query/find/create/update/delete; field names cannot reuse those.

Layer 3: Migrations (database/migrations/) — Schema (forward-only).
  Rule: Only place for schema changes. Never create tables/columns in tests or handlers.

Layer 4: Frontend (resources/js/) — Inertia pages.
  Rule: Typed props matching Rust props! { ... }; <Link>/<Form>/useForm only; no raw <form>.
```

### 3.2 Annotated Directory Structure

```
crate-and-cargo/
├── Cargo.toml                          # lib name "app", laravel-rust = "0.4" (features: database-postgres, redis, sqs), rust-version = "1.99"
├── Cargo.lock                          # tracked lockfile
├── build.rs                            # Cargo build script (compiles migrations into binary)
├── rustfmt.toml                        # Rust formatting config
├── .cargo/config.toml                  # includes optional config.local.toml
├── .editorconfig                       # editor conventions
├── .gitattributes                      # git attributes
├── .npmrc                              # npm config
├── .github/
│   ├── workflows/
│   │   └── ci.yml                      # Rust job (fmt, clippy -D warnings, test, PG 17 service) + frontend job (types:check, check, build, Node 24)
│   └── dependabot.yml
├── .env.example                        # env template (never commit .env)
├── .gitignore                          # excludes .toolchain/, .env, target/, node_modules/, public/build/
├── .toolchain/                         # (gitignored) rootless Rust 1.99.1, Laravel CLI 0.5.5, PG 17.12 data/socket/log
├── database/
│   ├── migrations/
│   │   ├── 0001_01_01_000000_create_users_table.rs    # default (scaffold)
│   │   ├── 0001_01_01_000001_create_sessions_table.rs # default (scaffold)
│   │   ├── 0001_01_01_000002_create_cache_table.rs    # default (scaffold)
│   │   ├── 0001_01_01_000003_create_jobs_table.rs     # default (scaffold)
│   │   ├── 2026_12_22_013653_create_products_table.rs # id, name, slug(unique), description, price_cents(big_integer), stock(integer), image_url(nullable), timestamps
│   │   ├── 2026_12_22_013658_create_orders_table.rs   # id, customer_name, customer_email, total_cents(big_integer), status(default "pending"), timestamps
│   │   └── 2026_12_22_013703_create_order_items_table.rs # id, order_id FK(cascade+index), product_id FK(nullable, null_on_delete), product_name, unit_price_cents(big_integer), quantity(integer), line_total_cents(big_integer), timestamps
│   ├── schema/                         # schema dump (.gitkeep)
│   └── seeders/
│       ├── mod.rs                      # mod store; pub use store::store; database() delegates to store()
│       └── store.rs                    # #[seeder(store, without_events)] idempotent; 6 products (Desk Brush stock 0, Wool Blend Socks no image)
├── src/
│   ├── app.rs                          # Application::configure(), migrations, routing, middleware
│   ├── lib.rs                          # mounts seeders module
│   ├── main.rs                         # entry point (mimalloc)
│   ├── testing.rs                      # test harness (refresh_database()); keep intact
│   ├── config/                         # mod, cors, database, services
│   ├── console/                        # mod, inspire
│   ├── events/                         # mod
│   ├── listeners/                      # mod
│   ├── http/
│   │   ├── mod.rs
│   │   ├── middleware/
│   │   │   ├── mod.rs
│   │   │   └── handle_inertia_requests.rs  # shared props: name + lazy cartCount (Session clone in inertia::lazy)
│   │   └── handlers/
│   │       ├── mod.rs                  # pub mod store
│   │       └── store/
│   │           ├── mod.rs              # pub mod products; pub mod cart; pub mod checkout; pub use cart::CartLine
│   │           ├── products.rs         # index (ascending id order), show (404 if missing)
│   │           ├── cart.rs             # show/add/update/remove; CartLine {product_id: u64, quantity: u32}; CartItem resolved live; request-aware stock ceiling
│   │           └── checkout.rs         # store (transactional, db::transaction, CheckoutOutcome enum), show (order_items ordered by id)
│   └── models/
│       ├── mod.rs
│       ├── product.rs                  # #[model] Product + #[factory(Product)] (out_of_stock, without_image states)
│       ├── order.rs                    # #[model] Order (#[default] status "pending")
│       └── order_item.rs               # #[model] OrderItem (snapshot fields)
├── resources/
│   ├── js/
│   │   ├── app.tsx                     # createInertiaApp (serverHead: true, progress #B33A1A)
│   │   ├── lib/money.ts                # formatMoney: Intl.NumberFormat USD over cents
│   │   ├── types/store.ts              # Product, CartLine, CartItem, Order, OrderItem, FlashMessages, SharedProps
│   │   ├── components/
│   │   │   ├── StoreLayout.tsx         # header/nav, skip link, dismissible flash (toast/error), cart count
│   │   │   └── AddToCartForm.tsx
│   │   └── pages/
│   │       ├── Error.tsx               # { error: { status, message } } — Field Goods restyled
│   │       └── Store/
│   │           ├── Index.tsx           # catalog grid, sold-out stamps, empty state
│   │           ├── Show.tsx            # product detail, add-to-cart
│   │           ├── Cart.tsx            # line list, quantity forms, shared error summary, checkout
│   │           └── Order.tsx           # order confirmation, snapshot lines, customer name/email/status
│   ├── views/app.html                  # HTML shell (vite_react_refresh, vite, inertia_head, inertia; no external font links)
│   └── css/app.css                     # Tailwind v4 @import + @theme (color/shadow/font tokens; no tailwind.config.js)
├── public/
│   ├── fonts/                          # self-hosted woff2 + OFL (Instrument Serif 400, Archivo 400/600)
│   ├── images/products/                # 5 local WebP plates
│   ├── build/                          # Vite Plus output (gitignored)
│   ├── favicon.ico
│   └── robots.txt
├── tests/
│   ├── cart.rs          # 23 tests: add/update/remove, stock ceiling, sold-out, session cart, cartCount
│   ├── checkout.rs      # 14 tests: empty cart, validation, transactional order, snapshots, live pricing, rejection
│   ├── models.rs        # 8 tests: model/factory behaviour
│   ├── products.rs      # 6 tests: ordering, empty state, 404, sold-out, no-image
│   └── seeders.rs       # 5 tests: idempotent seeder, sold-out + no-image, local image paths
├── skills/                            # tracked framework skills (8, copied from scaffold)
├── LICENSE.md                         # MIT, project-owner copyright
├── CLAUDE.md                          # @AGENTS.md
├── AGENTS.md                          # agent conventions (domain rules win over scaffold)
├── README.md                          # human-facing product contract
├── plan.md                            # HISTORICAL DRAFT — superseded by execution-plan.md
├── execution-plan.md                  # master plan v2 (status: implemented, all phases 0–7)
├── tech-stack-info.md                 # feasibility research (kept)
└── docs/
    ├── laravel-rust-api-notes.md      # verified framework facts (0.4.0)
    ├── screenshot.png
    └── (unrelated pre-existing scripts — untouched)
```

### 3.3 Critical Code Patterns

**Pattern 1: Transactional checkout with business rejection before any write** (`src/http/handlers/store/checkout.rs:64–116`)

```rust
pub async fn store(session: Session, Valid(input): Valid<CheckoutInput>) -> laravel::Result<Redirect> {
    let lines: Vec<CartLine> = session.get(cart::CART_KEY).unwrap_or_default();

    if lines.is_empty() {
        inertia::flash("error", "Your cart is empty.")?;
        return Ok(Redirect::to("/cart"));
    }

    let outcome = db::transaction(async |_tx| -> laravel::Result<CheckoutOutcome> {
        let snapshots = match snapshot_lines(&lines).await? {
            Ok(snapshots) => snapshots,
            Err(message) => return Ok(CheckoutOutcome::Rejected(message)),
        };

        let total_cents: i64 = snapshots.iter().map(|line| line.line_total_cents).sum();

        let order = create!(Order {
            customer_name: input.customer_name.clone(),
            customer_email: input.customer_email.clone(),
            total_cents,
        })
        .await?;

        for line in &snapshots {
            create!(OrderItem {
                order_id: order.id,
                product_id: Some(line.product_id),
                product_name: line.product_name.clone(),
                unit_price_cents: line.unit_price_cents,
                quantity: line.quantity,
                line_total_cents: line.line_total_cents,
            })
            .await?;
        }

        Ok(CheckoutOutcome::Placed(order))
    }).await?;
    // ...
}
```

**Why this pattern:** All line validation (product existence, stock ceiling, quantity > 0) happens inside `db::transaction` **before** any `create!`. Business rejection returns `Ok(Rejected)` and writes nothing; real DB errors propagate via `?` and roll back. `create!` inside a transaction runs in a savepoint and composes. Stock is never decremented (advisory).

**Pattern 2: Request-aware stock-ceiling validation** (`src/http/handlers/store/cart.rs:137–149`)

```rust
#[laravel::input]
#[validate(anyone, rules = Self::rules)]
pub struct UpdateCartItem {
    #[validate(required, min_value(1), max_value(99))]
    pub quantity: u32,
}

impl UpdateCartItem {
    async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
        let product: Product = request.model("product").await?;
        Ok(rules.field("quantity", [Rule::max_value(product.stock)]))
    }
}
```

**Why this pattern:** `#[validate(anyone)]` is required for `Valid<T>` to compile. `rules = Self::rules` enables request-aware rules; `request.model::<Product>("product")` resolves the route-bound product (404 if missing). `Rule::max_value(product.stock)` enforces the stock ceiling as a real field error instead of a manual branch. Web validation failures redirect back (302) with errors, not 422.

**Pattern 3: Lazy shared cartCount via cloned Session** (`src/http/middleware/handle_inertia_requests.rs`)

```rust
// HandleInertiaRequests::share returns Props; cartCount wraps a cloned Session in inertia::lazy
```

**Why this pattern:** `Session` is `Clone` (clones share request state). Data that may change in the handler (cart count) is wrapped in `inertia::lazy(async move || ...)` over a cloned `Session`, so it resolves at render time with current session state. The unused scaffold `status` share was dropped.

---

## 4. Data Architecture [CONDITIONAL]

### 4.1 Database Schema

```mermaid
erDiagram
    products ||--o{ order_items : "contains"
    orders ||--|{ order_items : "has"
    products {
        u64 id PK
        string name
        string slug UK
        text description
        big_integer price_cents
        integer stock
        string image_url null
        timestamp created_at
        timestamp updated_at
    }
    orders {
        u64 id PK
        string customer_name
        string customer_email
        big_integer total_cents
        string status default "pending"
        timestamp created_at
        timestamp updated_at
    }
    order_items {
        u64 id PK
        u64 order_id FK index cascade_on_delete
        u64 product_id FK null_on_delete index
        string product_name
        big_integer unit_price_cents
        integer quantity
        big_integer line_total_cents
        timestamp created_at
        timestamp updated_at
    }
```

### 4.2 Data Models

| Model | Fields (Rust type → SQL column) | Notes |
|---|---|---|
| `Product` | `id: u64` → id (big_increments PK); `name`, `slug`, `description` → string/text; `price_cents: i64` → big_integer; `stock: u32` → integer; `image_url: Option<String>` → string nullable; `created_at/updated_at: Timestamp` → timestamps | `#[model]` + `#[factory(Product)]` beside it; `out_of_stock`/`without_image` factory states |
| `Order` | `id: u64` → id; `customer_name`, `customer_email` → string; `total_cents: i64` → big_integer; `status: String` → string `default("pending")` via `#[default]`; timestamps | `#[model]`; `#[default]` lets `create!` omit status |
| `OrderItem` | `id: u64` → id; `order_id: u64` → FK constrained cascade; `product_id: Option<u64>` → FK nullable null_on_delete; `product_name`, `unit_price_cents: i64`, `quantity: u32`, `line_total_cents: i64` → snapshot fields; timestamps | `#[model]`; snapshot survives product deletion (C26) |

Default scaffold migrations also create `users`, `sessions`, `cache`, `jobs` tables (required because `.env.example` uses database sessions/cache/queue).

### 4.3 Persistence Strategy

- **Migrations:** Forward-only, compiled into the binary via `build.rs`; registered via `laravel::db::migrations!(fn migrations = "database/migrations")` in `src/app.rs`; run in name (timestamp) order; `laravel make:migration` scaffolds files; never edit a ran migration (add a new one).
- **Seeders:** `database/seeders/store.rs` with `#[seeder(store, without_events)]`; idempotent early return if products exist (AGENTS §10); `database/seeders/mod.rs` declares `mod store; pub use store::store;` and default `database()` delegates to `store()`.
- **Session cart:** `Vec<CartLine>` under `"cart"` key; read with `session.get("cart").unwrap_or_default()`, written with `session.put("cart", cart)`, cleared with `session.forget("cart")`.
- **Connection pooling / caching:** Database driver for sessions, cache, and queue (`.env.example` defaults); Redis blocks present but unused by this POC.

---

## 5. Design System Reference [CONDITIONAL]

### 5.1 Typographic System

| Face | Source | Usage | Fallback |
|---|---|---|---|
| Instrument Serif | Self-hosted woff2 (`public/fonts/instrument-serif-latin-400.woff2`), SIL OFL | Display headings | `ui-serif, Georgia, 'Times New Roman', serif` |
| Archivo | Self-hosted woff2 (`public/fonts/archivo-latin-400/600.woff2`), SIL OFL | Body text (400/600) | `ui-sans-serif, system-ui, sans-serif` |
| System mono | System stack | Manifest labels | `ui-monospace, 'SFMono-Regular', 'Menlo', 'Consolas', 'Liberation Mono', monospace` |

Fonts are self-hosted with license files (`public/fonts/OFL-*.txt`); no runtime external font requests. Vite Plus scans `resources/js` for Tailwind classes.

### 5.2 Color Tokens

| Token | Hex | Usage | Contrast (vs paper #f4efe6) |
|---|---|---|---|
| `--color-paper` | `#f4efe6` | Ground / page background | — |
| `--color-paper-deep` | `#e9e1d2` | Elevated surfaces | — |
| `--color-ink` | `#1a1815` | Primary text, rules, shadows | AAA |
| `--color-ink-soft` | `#4c463c` | Secondary text | AA |
| `--color-oxide` | `#b33a1a` | Accent, progress bar | AA |
| `--color-kraft` | `#d9cdbb` | Muted surfaces | — |
| `--color-forest` | `#2f5d3a` | Success | — |
| `--color-crimson` | `#9b2c1f` | Error | — |

### 5.3 Component Primitives

- **StoreLayout:** Header/nav (brand, catalog/cart with count), skip-to-content link, `focus-visible` ring, dismissible flash toast (`role="status"`), error banner (`role="alert"`), footer.
- **Store/Index:** Catalog grid, featured product, empty state, stock badges ("IN STOCK"/"SOLD OUT" stamps), image fallback block.
- **Store/Show:** Product detail, description, stock, add-to-cart form, back link.
- **Store/Cart:** Line list with image/name/unit price/line total, per-line quantity `<Form>` (controlled input, `min=1`, `max=min(99, stock)`), shared error summary for `errors.quantity`, remove action, checkout form, empty state, subtotal.
- **Store/Order:** Order confirmation with order id, customer name/email, status, snapshot line items, order total, links to catalog/cart; renders correctly with deleted products.
- **Error:** `{ error: { status, message } }` — restyled in Field Goods language (paper ground, ink type, stamp, serif, link home).

### 5.4 Motion / Animation

- Restrained hover/press transitions: `transform`/`opacity` only.
- Honors `prefers-reduced-motion`.
- Tailwind v4 renders `translate-y-*`/`scale-*`/`rotate-*` through standalone CSS properties, not `transform: matrix(...)`.
- `hover:` variants are wrapped in `@media (hover: hover)`; touch-emulating headless browsers can produce false hover-parity failures (probe hovers in Playwright).

---

## 6. Security Architecture [MANDATORY]

### 6.1 Security Rules

| Rule | Enforcement |
|---|---|
| No `f64` for money | AGENTS §9 anti-pattern; clippy would flag via code review; integer cents (`big_integer`/`i64`) enforced in models/migrations |
| `Valid<T>` must be last handler argument | Rust compiler enforces (consumes body); `ValidRequest<T>` if `Request` also needed |
| Every `#[laravel::input]` needs `#[validate(anyone)]`/`[authenticated]`/`[authorize]` | Fails to compile if omitted |
| No raw `<form>` for submissions | Code review; Inertia `<Form>`/`useForm` required |
| No raw `<a href>` for internal nav | Code review; Inertia `<Link>` required |
| No `tailwind.config.js` | Tailwind v4 CSS-first; `vite.config.ts` config |
| Stock is advisory (never decremented) | AGENTS §10 domain rule; code review |
| No authentication / ownership checks | Documented limitation; order confirmation URLs are guessable (known risk) |

### 6.2 Security Utilities

- `laravel::validation::{Rule, Rules}` — typed validation rules
- `inertia::flash("toast"/"error", "...")` — one-time flash messages before redirect
- `invalid!(field => "message")` — post-validation dynamic errors (redirect back + errors)
- `Redirect::back()` / `Redirect::to("/path")` — post-mutation redirects (Inertia follows cleanly)

### 6.3 Authentication & Authorization

- **No authentication.** No users, no ownership checks. Order confirmation URLs are guessable (known limitation, AGENTS §11).
- **No RBAC.** All routes are public guest routes.
- **CSRF protection:** Automatic on all web routes (Inertia + sessions).
- **Session:** `SESSION_DRIVER=database`; `SESSION_LIFETIME=120`; `SESSION_ENCRYPT=false`.

### 6.4 Threat Model

| Threat | Mitigation | Status |
|---|---|---|
| Overselling via concurrent checkout | Documented limitation (advisory stock); no reservation workflow yet | Open (Tier C) |
| Guessable order confirmation URLs | Documented limitation (no auth); URLs are sequential `/orders/{id}` | Open (Tier B: opaque `public_id`) |
| Stale cart data (price/name deleted) | Live-resolved on every request; order items are snapshot | Mitigated |
| Session cart concurrent overwrite | Read/write once per request; acceptable for POC | Accepted (POC) |
| Beta API drift (0.x) | Verified against installed docs/source; recorded in API notes | Mitigated |

---

## 7. Worker / Background Service Architecture [CONDITIONAL]

### 7.1 Worker Directory Structure

No custom worker code exists in this POC. The scaffold provides `src/console/mod.rs` + `src/console/inspire.rs` and `src/events/mod.rs` + `src/listeners/mod.rs`, all unused. `QUEUE_CONNECTION=database` with `DB_QUEUE_TABLE=jobs` is configured but no jobs are defined.

### 7.2 Job Queue Configuration

| Setting | Value | Notes |
|---|---|---|
| `QUEUE_CONNECTION` | `database` | Database-backed queue |
| `DB_QUEUE_TABLE` | `jobs` | Jobs table from default migration |
| `DB_QUEUE` | `default` | Default queue name |
| Jobs defined | None | No queued jobs in this POC |

### 7.3 Flow / Pipeline Patterns

No async job flows or pipelines exist in this POC. Checkout is synchronous within `db::transaction` (HTTP request completes before response).

---

## 8. Testing Strategy [MANDATORY]

### 8.1 Test Distribution

| Category | File | Test Count | Framework | Location |
|---|---|---|---|---|
| Cart feature | `tests/cart.rs` | 23 | `#[laravel::test]` + `laravel::testing::prelude::*` | Add/update/remove, stock ceiling, sold-out, session cart, `cartCount` |
| Checkout feature | `tests/checkout.rs` | 14 | `#[laravel::test]` | Empty cart, validation, transactional order, snapshots, live pricing, rejection |
| Models | `tests/models.rs` | 8 | `#[laravel::test]` | Model/factory behaviour, schema conformance |
| Products | `tests/products.rs` | 6 | `#[laravel::test]` | Ordering, empty state, 404, sold-out, no-image |
| Seeders | `tests/seeders.rs` | 5 | `#[laravel::test]` | Idempotent seeder, sold-out + no-image, local image paths |
| **Total** | — | **56** | — | — |

### 8.2 Test Patterns

- **RED → GREEN → REFACTOR:** Every behaviour change starts with a failing test.
- **Feature tests only:** HTTP feature tests (`app.get`, `app.post`, …) assert response, redirect, database state, and Inertia page/props — not framework internals.
- **Isolation:** `refresh_database()` in `src/testing.rs`; every test runs in a rolled-back transaction on an isolated database copy.
- **Factories:** Live beside models (`#[factory(Product)]`); `Product::factory().count(3).create().await?`; `out_of_stock`/`without_image` states.
- **No hardcoded IDs:** Use the created model's `id`; rollbacks do not reset sequences.
- **Cart seeding in tests:** `with_session(json!({ "cart": [{ "product_id": id, "quantity": n} }]))`; assert with `assert_session_where("cart", |lines: Vec<CartLine>| ...)` / `assert_session_missing("cart")`.
- **Flash assertions:** `.follow_redirects().await.assert_ok().assert_inertia().flash("error", "...")` (confirmed Phase 3).
- **Validation failures:** `.assert_redirect_back_with_errors(&["field"])` for web/Inertia (302, not 422).

### 8.3 Coverage Thresholds

No formal coverage threshold is configured. All user-facing behaviours (cart mutations, checkout, catalog, ordering, seeder idempotency) are covered by feature tests.

### 8.4 Pre-PR / Pre-Deploy Checklist

- [ ] `cargo test` passes (56/56)
- [ ] `cargo fmt --check` clean
- [ ] `cargo clippy --all-targets -- -D warnings` clean
- [ ] `npm run types:check`, `npm run check`, `npm run build` pass
- [ ] `laravel migrate` + `laravel db:seed store` work on fresh DB
- [ ] New behaviour has a regression test
- [ ] `README.md` / `AGENTS.md` updated if convention/command/limitation changed

---

## 9. Build & Deployment [MANDATORY]

### 9.1 Production Build

```bash
npm run build      # Vite Plus frontend assets → public/build/
cargo build --release  # Compiled Rust binary → target/release/
```

Serve the binary from `target/release/` with `public/build/` available as static assets. Server-side rendering is optional (`INERTIA_SSR=true`); when enabled, build the SSR bundle with `npm run build:ssr`, which writes to `bootstrap/ssr/`.

### 9.2 Environment Variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `APP_NAME` | Yes | `"Crate & Cargo"` | App display name |
| `APP_ENV` | Yes | `local` | Environment |
| `APP_KEY` | Yes | *(generated)* | Encryption key (`laravel key:generate`) |
| `APP_URL` | Yes | `http://localhost:8000` | Base URL |
| `DB_CONNECTION` | Yes | `postgres` | Database driver |
| `DATABASE_URL` | Yes | `postgres://postgres@127.0.0.1/laravel` | DB connection string |
| `SESSION_DRIVER` | No | `database` | Cart session driver |
| `CACHE_STORE` | No | `database` | Cache driver |
| `QUEUE_CONNECTION` | No | `database` | Queue driver |
| `INERTIA_SSR` | No | `false` | SSR toggle |

### 9.3 Docker Configuration

No Dockerfile or docker-compose.yml exists in this POC. Deployment is a compiled Rust binary plus built frontend assets.

### 9.4 CI/CD Pipeline

`.github/workflows/ci.yml` — two jobs:

**Rust job:**
- `actions/checkout@v7`
- `dtolnay/rust-toolchain@1.99` with `rustfmt` + `clippy`
- `cargo fmt --check`
- `Swatinem/rust-cache@v2` (cache-on-failure: true)
- `cargo clippy --all-targets -- -D warnings`
- `cargo test`
- Service: `postgres:17-alpine` (POSTGRES_PASSWORD=password, POSTGRES_DB=laravel, port 5432, health check `pg_isready`)
- Env: `CARGO_TERM_COLOR=always`, `CARGO_INCREMENTAL=0`, `CARGO_BUILD_BUILD_DIR='{workspace-root}/target'`, `DATABASE_URL=postgres://postgres:password@127.0.0.1:5432/laravel`

**Frontend job:**
- `actions/checkout@v7`
- `actions/setup-node@v7` (node-version: 24, cache: npm)
- `npm ci`
- `npm run types:check`
- `npm run check`
- `npm run build`

Triggered on push to `main`/`master`/`0.x` and pull requests. `contents: read` permission; concurrency group per workflow+ref with cancel-in-progress for PRs.

---

## 10. Developer Handbook [MANDATORY]

### 10.1 Local Setup

```bash
# 1. Export rootless toolchain env (required for every command)
export RUSTUP_HOME="$PWD/.toolchain/rustup"
export CARGO_HOME="$PWD/.toolchain/cargo"
export PATH="$PWD/.toolchain/cargo/bin:$PWD/.toolchain/laravel:$PATH"
export DATABASE_URL="postgres://postgres@127.0.0.1:5433/laravel"

# 2. Start project-local PostgreSQL 17 (already initialized at .toolchain/pgdata)
/usr/lib/postgresql/17/bin/pg_ctl -D "$PWD/.toolchain/pgdata" -l "$PWD/.toolchain/pg.log" \
  -o "-p 5433 -k $PWD/.toolchain/pgsock" start

# 3. Install frontend dependencies
npm ci

# 4. Generate application key
laravel key:generate

# 5. Run migrations and seed
laravel migrate
laravel db:seed store

# 6. Start dev server
laravel dev
```

`laravel dev` starts the Rust server, queue worker, and Vite Plus together; file edits hot-reload via Vite.

### 10.2 Common Commands

| Command | Location | Purpose |
|---|---|---|
| `cargo test` | repo root | Full backend integration test suite |
| `cargo test <module>` | repo root | Filter tests by name substring |
| `cargo fmt --check` | repo root | Rust formatting check |
| `cargo clippy --all-targets -- -D warnings` | repo root | Rust lint (deny warnings) |
| `npm run types:check` | repo root | TypeScript type check |
| `npm run check` | repo root | Vite Plus fmt + lint + typecheck |
| `npm run build` | repo root | Build frontend assets |
| `laravel migrate` | repo root | Apply forward-only migrations |
| `laravel db:seed store` | repo root | Seed product catalog |
| `laravel route:list` | repo root | List all registered routes |
| `laravel key:generate` | repo root | Generate APP_KEY |

### 10.3 Code Style Rules

- **Rust:** `cargo fmt` (printWidth 120, tabWidth 4, singleQuote); `cargo clippy --all-targets -- -D warnings`; early returns, composition over inheritance, comment only non-obvious *why*.
- **TypeScript:** `vp check` (denyWarnings, typeAware, typeCheck); strict mode; no `any`; shared types in `resources/js/types/store.ts`.
- **Tailwind v4:** CSS-first `@theme` in `resources/css/app.css`; no `tailwind.config.js`; avoid `space-y-*` + child `mt-*`; no `shadow-sm`; `hover:` under `(hover:hover)` only.
- **Comments:** No `as any` casts; no duplicated `Product` interface across pages; every list has an empty state.

### 10.4 Git Workflow

- **Branch:** `main` (`main == origin/main`)
- **Commit prefixes:** `feat:`/`test:`/`chore:`/`docs:` (conventional commits)
- **Never stage:** `.toolchain/`, `.agent/`, `.agents/`, `.env`, `target/`, `node_modules/`, `public/build/`
- **Force-push:** Only with explicit user approval (`--force-with-lease`)
- **Staging:** Verify `git status` before commit; stage deletions explicitly

---

## 11. Known Issues & Outstanding Tasks [MANDATORY]

| Priority | Issue | Impact | Status |
|---|---|---|---|
| MEDIUM | Concurrent checkouts can oversell (stock is advisory, never decremented) | Data integrity (oversell) | Open (Tier C plan) |
| MEDIUM | Order confirmation URLs are guessable (sequential `/orders/{id}`, no auth) | Information disclosure | Open (Tier B: opaque `public_id`) |
| LOW | No order history or email receipts | User experience | Open (Tier C plan) |
| LOW | No admin CRUD for products | Catalog management | Open (Tier C plan) |
| LOW | No payment provider | Checkout is record-only | Open (Tier C plan) |
| LOW | No SSR/SEO metadata (`laravel::head`) | Discoverability | Open (Tier B plan) |
| LOW | Cold cargo build ~2–3 min | CI feedback time | Accepted (cargo cache in CI) |

---

## 12. Key Files Reference [MANDATORY]

| File | Lines | Purpose |
|---|---|---|
| `src/routes/web.rs` | 16 | Route table — 8 store routes + fallback(404) |
| `src/http/handlers/store/checkout.rs` | 132 | Transactional checkout store/show |
| `src/http/handlers/store/cart.rs` | 180 | Cart add/update/remove; CartLine/CartItem; stock ceiling |
| `src/http/handlers/store/products.rs` | — | Product index/show handlers |
| `src/http/middleware/handle_inertia_requests.rs` | — | Shared props: name + lazy cartCount |
| `src/models/product.rs` | 42 | Product model + factory (out_of_stock, without_image) |
| `src/models/order.rs` | 14 | Order model (#[default] status "pending") |
| `src/models/order_item.rs` | 15 | OrderItem model (snapshot fields) |
| `src/models/mod.rs` | — | Model/factory re-exports |
| `src/testing.rs` | — | Test harness (refresh_database()) |
| `database/migrations/*_create_products_table.rs` | 16 | Products table migration |
| `database/migrations/*_create_orders_table.rs` | 14 | Orders table migration |
| `database/migrations/*_create_order_items_table.rs` | 22 | Order items table migration (snapshot + FKs) |
| `database/seeders/store.rs` | 65 | Idempotent seeder (6 products) |
| `database/seeders/mod.rs` | — | Seeder module registration |
| `resources/js/app.tsx` | — | createInentiaApp entry |
| `resources/js/lib/money.ts` | — | formatMoney (cents → USD) |
| `resources/js/types/store.ts` | 64 | Shared TypeScript types |
| `resources/js/components/StoreLayout.tsx` | — | Layout, nav, flash, cart count |
| `resources/js/pages/Store/{Index,Show,Cart,Order}.tsx` | — | Store pages |
| `resources/js/pages/Error.tsx` | — | Error page (Field Goods restyled) |
| `resources/css/app.css` | 53 | Tailwind v4 @theme tokens |
| `resources/views/app.html` | — | HTML shell (no external font links) |
| `vite.config.ts` | 53 | Vite Plus config (lint/fmt ignore patterns) |
| `tests/{cart,checkout,models,products,seeders}.rs` | — | 56 feature tests |
| `.github/workflows/ci.yml` | 79 | CI pipeline (Rust + frontend) |
| `docs/laravel-rust-api-notes.md` | — | Verified framework API facts (0.4.0) |
| `AGENTS.md` | — | AI agent conventions (domain rules) |
| `execution-plan.md` | — | Master plan v2 (implemented, all phases 0–7) |

---

## 13: Glossary [CONDITIONAL]

| Term | Definition |
|---|---|
| Inertia | Server-driven frontend bridge; pages rendered server-side, client-side navigation without full reloads |
| `#[model]` | Laravel Rust macro generating `query`/`find`/`create`/`update`/`delete` for a typed struct |
| `Valid<T>` | Request body extractor; consumes body; must be last handler argument |
| `CartLine` | Session-stored cart reference: `{ product_id: u64, quantity: u32 }` |
| `CartItem` | Cart line resolved against live product: adds name, slug, price, stock, image_url, line_total |
| `CheckoutOutcome` | `Placed(Order)` / `Rejected(String)` — business rejection before any DB write |
| `db::transaction` | Atomic transaction block; commits on Ok, rolls back on Err; `create!` joins via savepoint |
| Snapshot order items | `order_items` copies `product_name`/`unit_price_cents` at checkout time; no join back to `products` |
| Advisory stock | Stock checked at add/update but never decremented at checkout |
| Forward-only migrations | Migrations have no down path; schema changes are additive via new migrations |
| Field Goods / cargo manifest | Bespoke design direction: bone-paper ground, ink type, oxide-red accent, stamp shadows, serif/mono pairing |

---
