# AGENTS.md — Crate & Cargo

This file tells AI coding agents how to work on **Crate & Cargo**, a small store POC built on **Laravel Rust** with an Inertia + React + TypeScript + Tailwind frontend.

> **Relationship to the scaffold.** A new Laravel Rust app ships with its own `AGENTS.md`, a `CLAUDE.md` that imports `@AGENTS.md`, and eight skills under `.agents/skills/`. Those cover framework-wide conventions. This file adds **application-specific rules** for Crate & Cargo: domain rules, file map, patterns, anti-patterns, and the plan-first/TDD working agreement. When both exist, follow both; the application-specific rule wins for code in this repo.

**Tested against:** Laravel Rust `0.4.0` (Rust 1.99, `laravel-rust = "0.4"` in `Cargo.toml`). The framework is beta; releases before 1.0 may include breaking API changes, so update this line when you upgrade.

---

## 1. Project at a glance

- **Product:** a simple storefront with a product catalog, session cart, checkout, and order confirmation.
- **Backend:** Laravel Rust (Axum + Tokio), typed `#[model]` structs, forward-only migrations compiled into the binary.
- **Frontend bridge:** Inertia — no REST or GraphQL API. Handlers return `inertia::render("Store/Index", props! { ... })`.
- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 + Vite Plus.
- **State:** the cart lives in the **server-side session**; orders and order items live in the database.
- **Status:** proof of concept. No authentication, no payments, stock is advisory. See [§11](#11-known-limitations-and-beta-risks).

The full user-facing description, features, and quick start live in `README.md`. Do not duplicate them here.

---

## 2. Working agreement (non-negotiable)

Every change follows the same three gates. Do not skip a gate because the change "looks small."

### 2.1 Plan before you execute

- Read the relevant files first. Never propose code before you have read the file you intend to change and its nearest neighbours.
- Produce a written plan **before** editing: what changes, which files, why, and how you will verify it.
- For anything larger than a single-file fix, list the plan and **wait for confirmation** unless the user explicitly said to proceed.
- If a requirement is ambiguous, ask. A wrong assumption costs more than a question.

### 2.2 TDD is the default for code changes

- **Features:** failing test → minimal implementation → refactor under green.
- **Bugs:** write the regression test first, confirm it fails, fix, confirm it passes.
- **No feature ships without tests.** No exceptions for "obvious" code.
- Do not write tests that assert framework internals. Test **your application's behaviour**: response, redirect, database state, and Inertia page/props.

### 2.3 Verify before you hand off

Run the verification commands in [§6](#6-commands). Report the exact commands you ran and their results. If something could not be run, say so explicitly.

---

## 3. Before you change anything

1. **Read `README.md`** for the product boundary and current limitations.
2. **Read the nearest `AGENTS.md`.** If a subdirectory has one, it wins for files under it.
3. **Read the file you are changing and the files it calls.** Check the route, handler, model, migration, and page together.
4. **Read the installed framework docs for the exact API.** Use the `writing-laravel-rust-apps` skill under `.agents/skills/` to locate version-matched Markdown docs. **Never guess Laravel Rust APIs from Laravel PHP, Axum, or another Rust framework.** If the docs and your memory disagree, the installed docs win.
5. **Check whether the change touches a beta surface.** The highest-drift areas in this codebase are `#[laravel::input]`, route-model-binding handler signatures, Inertia prop serialization, and the test assertion API.

---

## 4. Planning protocol

A plan is not a summary of what you are about to do. It is a short, checkable contract.

Required plan format:

```text
Goal: one sentence.
Acceptance criteria: observable behaviour, Given/When/Then where useful.
Files to change: path → reason.
New tests: test file → test names → what each proves.
Risks / unknowns: beta APIs, migrations, or data assumptions.
Verification: exact commands to run.
```

Rules:

- **Do not implement during planning.** Stop after the plan and wait for approval for non-trivial work.
- **One concern per plan.** Do not mix a refactor with a behaviour change.
- **Name the migration impact.** Migrations are forward-only; a change that alters an existing column needs an explicit plan and usually a new migration.
- **Name the test impact.** If no test changes, explain why the existing tests already cover the behaviour.

---

## 5. TDD protocol

### 5.1 The loop

1. **Red** — write or update a test that expresses the desired behaviour and run it. Confirm it fails for the right reason, not because of a typo or a missing import.
2. **Green** — write the **smallest** implementation that makes the test pass. No speculative abstraction, no stubbed responses, no hardcoded branches.
3. **Refactor** — clean up names, duplication, and extraction while the test stays green.
4. **Repeat** — one behaviour per cycle.

### 5.2 Laravel Rust test conventions

- Put feature tests in `tests/`, organised by resource: `tests/products.rs`, `tests/cart.rs`, `tests/checkout.rs`.
- Annotate every test with `#[laravel::test]` and import `laravel::testing::prelude::*`.
- Keep `refresh_database()` enabled in `src/testing.rs`. Every test runs in a rolled-back transaction on an isolated database copy. **Do not write manual table cleanup or create tables inside tests**; schema belongs in migrations.
- Create records inline with factories and named states. Do not depend on the seeder unless the test is specifically about seeded data.
- **Never hardcode auto-increment IDs** in assertions. Use the created model's `id`; rollbacks do not reset sequences.
- Fake side-effect subsystems with a **named binding**: `let queue = queue::fake();`, not `let _ = queue::fake();` — the underscore drops the guard and disables the fake.

A feature test for an Inertia page should assert the component and the props it actually needs:

```rust
use laravel::testing::prelude::*;

#[laravel::test]
async fn storefront_lists_products(app: Application) -> laravel::Result<()> {
    Product::factory().count(3).create().await?;

    app.get("/")
        .await
        .assert_ok()
        .assert_inertia()
        .component("Store/Index")
        .has("products");

    Ok(())
}
```

A form test should assert both the redirect and the persisted state:

```rust
#[laravel::test]
async fn checkout_creates_an_order_and_clears_the_cart(
    app: Application,
) -> laravel::Result<()> {
    let product = Product::factory().create().await?;

    app.post(&format!("/cart/items/{}", product.id)).await.assert_redirect();

    app.post("/checkout")
        .form([
            ("customer_name", "Ada Lovelace"),
            ("customer_email", "ada@example.com"),
        ])
        .await
        .assert_redirect();

    app.assert_database_has(
        "orders",
        json!({
            "customer_name": "Ada Lovelace",
            "customer_email": "ada@example.com",
            "status": "pending",
        }),
    )
    .await;

    app.assert_database_count("order_items", 1).await;

    Ok(())
}
```

### 5.3 Endpoint coverage checklist

For every endpoint you add or change, cover the applicable cases:

- **Invalid input** — assert the validation error on the expected field.
- **Valid happy path** — assert the response/redirect **and** the persisted database state.
- **Boundary conditions** — empty cart, quantity `0` or `100`, out-of-stock product, missing model (404).
- **Inertia pages** — assert component name and the props the page relies on.
- **Mutations** — assert the redirect target and any session/flash effects.

If a case is intentionally out of scope for the POC (for example, authentication), say so in the test file or the PR description rather than leaving it silently uncovered.

---

## 6. Commands

Run these from the repository root.

| Purpose | Command |
|---|---|
| Backend tests | `cargo test` |
| One test or module | `cargo test checkout` |
| Format | `cargo fmt` / `cargo fmt --check` |
| Lint | `cargo clippy --all-targets -- -D warnings` |
| Frontend type check | `npm run types:check` |
| Frontend lint/format check | `npm run check` |
| Auto-fix frontend lint/format | `npm run check:fix` |
| Build frontend assets | `npm run build` |
| Run app commands | `laravel <command>` (e.g. `laravel migrate`, `laravel route:list`, `laravel db:seed store`), or `cargo run -- <command>` if the Laravel CLI is not installed |
| Run migrations | `laravel migrate` |
| Seed the catalog | `laravel db:seed store` |
| Full local dev (server + queue + Vite) | `laravel dev` |
| List routes | `laravel route:list` |

**Package manager:** use **npm** in this repo to match the scaffold scripts and the committed `package-lock.json` (this overrides the global pnpm preference).

`laravel dev` starts the Rust server, the queue worker, and Vite Plus together; saving a file in `src/`, `Cargo.toml`, `Cargo.lock`, or `.env` rebuilds and restarts the server, and frontend edits hot-reload through Vite.

Definition of done for a code change:

- [ ] `cargo test` passes.
- [ ] `cargo fmt` is clean.
- [ ] `cargo clippy --all-targets -- -D warnings` has no new warnings.
- [ ] `npm run types:check` and `npm run check` pass when frontend files changed.
- [ ] New behaviour has at least one test that would fail if the behaviour regressed.
- [ ] `AGENTS.md` or `README.md` updated if a convention, command, or limitation changed.

---

## 7. Architecture and file map

```text
src/
├── app.rs                    # Application::configure(), migrations, routing, middleware
├── lib.rs                    # mounts seeders module
├── main.rs                   # entry point (mimalloc)
├── routes/
│   └── web.rs                # Web route table; every route gets sessions + Inertia
├── http/
│   ├── mod.rs
│   ├── middleware/
│   │   ├── mod.rs
│   │   └── handle_inertia_requests.rs  # shared props (name + lazy cartCount)
│   └── handlers/
│       ├── mod.rs
│       └── store/
│           ├── mod.rs        # pub mod products; pub mod cart; pub mod checkout
│           ├── products.rs   # index, show
│           ├── cart.rs       # show, add, update, remove (CartLine, CartItem)
│           └── checkout.rs   # store, show (transactional)
├── models/
│   ├── mod.rs
│   ├── product.rs            # #[model] Product + #[factory(Product)] beside it
│   ├── order.rs              # #[model] Order (#[default] status "pending")
│   └── order_item.rs         # #[model] OrderItem (snapshot fields)
├── testing.rs                # test harness (refresh_database()); keep intact
├── config/                   # mod, cors, database, services
├── console/                  # mod, inspire
├── events/                   # mod
└── listeners/                # mod

database/
├── migrations/               # forward-only; compiled into the binary
│   ├── ..._create_users_table.rs
│   ├── ..._create_sessions_table.rs
│   ├── ..._create_cache_table.rs
│   ├── ..._create_jobs_table.rs
│   ├── ..._create_products_table.rs
│   ├── ..._create_orders_table.rs
│   └── ..._create_order_items_table.rs
├── schema/                   # schema dump (.gitkeep)
└── seeders/
    ├── mod.rs                # mod store; pub use store::store; database() delegates to store()
    └── store.rs              # #[seeder(store, without_events)] idempotent catalogue seeder

resources/js/
├── app.tsx                   # createInertiaApp, serverHead, progress bar
├── components/
│   ├── StoreLayout.tsx       # header, flash toast/error, layout, skip link
│   └── AddToCartForm.tsx
├── lib/
│   └── money.ts              # cents → USD formatter
├── pages/
│   ├── Error.tsx             # error page (receives { error: { status, message } })
│   └── Store/
│       ├── Index.tsx         # catalog grid, sold-out stamps, empty state
│       ├── Show.tsx          # product detail, add-to-cart
│       ├── Cart.tsx          # cart lines, quantity forms, checkout form
│       └── Order.tsx         # order confirmation, snapshot lines
└── types/
    └── store.ts              # shared types: Product, CartLine, CartItem, Order, OrderItem, FlashMessages, SharedProps

resources/views/
└── app.html                  # HTML shell loaded by Inertia (vite_react_refresh, vite, inertia_head, inertia)

resources/css/
└── app.css                   # Tailwind v4 @import + @theme (no tailwind.config.js)

public/
├── fonts/                    # self-hosted woff2 + OFL license files
├── images/products/          # local WebP product plates
├── build/                    # Vite Plus output (gitignored)
├── favicon.ico
└── robots.txt

tests/                        # feature tests, organised by resource (cart, checkout, models, products, seeders)

.github/
└── workflows/
    └── ci.yml                # fmt + clippy + test (rust), types:check + check + build (frontend)
```

Layer rules:

- **Routes** only wire method + URI to a handler. No logic.
- **Handlers** orchestrate: read input, call models/session, render or redirect. No raw SQL.
- **Models** describe rows and relationships. Queries use typed columns (`Product::query().filter(...)`), not string column names.
- **Pages** are typed against the `props! { ... }` payload. Keep page-only types in the page file; shared types in `resources/js/types/`.
- **Migrations** are the only place schema changes. Never create tables or columns inside tests or handlers.

---

## 8. Patterns to follow

### 8.1 Routes

```rust
// src/routes/web.rs
pub fn routes(route: &mut Router) {
    route.get("/", products::index);
    route.get("/products/{product}", products::show);
    route.get("/cart", cart::show);
    route.post("/cart/items/{product}", cart::add);
    route.post("/cart/items/{product}/update", cart::update);
    route.post("/cart/items/{product}/remove", cart::remove);
    route.post("/checkout", checkout::store);
    route.get("/orders/{order}", checkout::show);

    route.fallback(async || laravel::abort(404));
}
```

### 8.2 Handler + route-model binding

A handler parameter whose type is a `#[model]` struct is resolved from the route parameter with the matching snake-case name. A missing row returns 404 before the handler runs.

```rust
pub async fn show(product: Product) -> Page {
    inertia::render("Store/Show", props! { product })
}
```

If a route binds two parameters of the same model type, extract one and resolve the other with `request.model::<User>("friend").await?`.

### 8.3 Inertia pages and flash

```rust
pub async fn index() -> laravel::Result<Page> {
    let products = Product::query().get().await?;
    Ok(inertia::render("Store/Index", props! { products }))
}
```

- Pass **only the props the page needs**. Never dump a model with sensitive columns into props; password hashes and tokens must not be serialized.
- Flash a one-time message with `inertia::flash("toast", "...")?` before returning the redirect. On the client, read `usePage().flash` and check the type before rendering.
- After a `POST`/`PUT`/`PATCH`/`DELETE`, return `redirect!(...)`, `Redirect::to(...)`, or `Redirect::back()` so Inertia follows the redirect cleanly. Validation errors redirect back with errors attached automatically.

### 8.4 Validation

```rust
#[laravel::input]
#[validate(anyone)]
pub struct CheckoutInput {
    #[validate(required, max_length(255))]
    pub customer_name: String,
    #[validate(required, email, max_length(255))]
    pub customer_email: String,
}
```

- Every `#[laravel::input]` struct validated from a request **must** declare `#[validate(anyone)]`, `#[validate(authenticated)]`, or an authorize hook. Omitting it fails to compile.
- `Valid<T>` consumes the request body and **must be the handler's last argument**.
- Use `Option<T>` for nullable fields; use `Sometimes<T>` for partial updates where a missing field means "keep current" and `null` means "clear".
- Type rules like `string` or `integer` are unnecessary — the Rust field type enforces them. Use parenthesised rule arguments such as `max_length(255)` and `min_value(1)`.
- For money and exact decimals, use `laravel::numeric::Decimal`, **never `f64`**.

### 8.5 Models and writes

```rust
let products = Product::query().get().await?;

let order = create!(Order {
    customer_name: input.customer_name.clone(),
    customer_email: input.customer_email.clone(),
    total_cents,
    status: "pending".to_owned(),
})
.await?;

update!(product { stock: new_stock }).await?;
```

- `#[model]` generates `query`, `find`, `create`, `update`, and `delete`; a struct field cannot reuse those names.
- Timestamps update automatically on writes.
- Filtering uses typed columns: `Post::query().filter(Post::votes.gt(100))`. A wrong column type fails to compile.

### 8.6 Session cart

- The cart is a `Vec<CartLine>` stored under the `"cart"` session key.
- Read with `session.get("cart").unwrap_or_default()`, write with `session.put("cart", cart)`, clear with `session.forget("cart")`.
- Keep the cart **in the session or database, not in process memory**. Laravel Rust reads the session at request start and writes it back at request end, so a cart loaded at the start and saved at the end can overwrite a concurrent change. For the POC, this is acceptable; for production, move to a database-backed cart or a transaction.

### 8.7 Money

All prices, totals, and order amounts are **integer cents** (`price_cents`, `total_cents`, `unit_price_cents`, `line_total_cents`). Format on the client only, via `resources/js/lib/money.ts`. Do not introduce floats.

### 8.8 React / Inertia client

- Use Inertia's `<Link>` for internal navigation, not `<a>`.
- Prefer Inertia's `<Form>` component for submissions; use `useForm` when you need programmatic control. Never submit a raw `<form>` without Inertia.
- Type every page's props explicitly to match the Rust `props! { ... }` payload.
- Handle deferred props' initial `undefined` state with a loading/skeleton state.
- Tailwind v4: configure theme tokens in `resources/css/app.css` with `@import "tailwindcss";` and `@theme`; **do not create `tailwind.config.js`**.

---

## 9. Anti-patterns

### Framework footguns

| Anti-pattern | Why it is wrong | Do this instead |
|---|---|---|
| Axum's `Form<T>`, `Json<T>`, or `Query<T>` in a handler | Skips Laravel's error handling and returns plain text | `Valid<T>` for bodies, `Query<T>` (`#[laravel::query]`) for query strings |
| Putting `Valid<T>` anywhere but last | `Valid<T>` consumes the body | `Valid<T>` is the last argument; use `ValidRequest<T>` if you also need `Request` |
| Omitting `#[validate(anyone)]` | Does not compile | Declare `anyone`, `authenticated`, or an authorize hook |
| `let _ = queue::fake();` | Drops the fake guard immediately; the fake is disabled | `let queue = queue::fake();` |
| Hardcoding `id = 1` in tests | Rollbacks do not reset sequences | Use the created model's `id` |
| Manual table cleanup in tests | Bypasses the isolated, rolled-back test database | Keep `refresh_database()` enabled; change schema in migrations |
| `f64` for money | Rounding errors | `Decimal`, or integer cents in this POC |
| Editing a migration that has already run | Migrations are forward-only | Add a new migration |
| Creating `tailwind.config.js` | Tailwind v4 configures in CSS | `@theme` in `resources/css/app.css` |

### Application anti-patterns

| Anti-pattern | Why it is wrong | Do this instead |
|---|---|---|
| Adding a REST or JSON endpoint for the React pages | Defeats the Inertia design and doubles the contract | Return `inertia::render(...)` from web routes |
| Passing whole models with sensitive columns into props | Leaks data to the client | Pass only the fields the page needs |
| Writing business logic in routes | Routes are wiring only | Put orchestration in handlers, queries in models |
| Decrementing stock in the cart | Stock is advisory in this POC; decrementing without a transaction oversells | Leave stock unchanged until the reservation workflow lands【§11】 |
| Reading the cart into process memory and saving it later | Concurrent requests overwrite each other | Read and write the session once per request; move to a DB cart for production |
| Duplicating README content in `AGENTS.md` | Hurts agent performance and drifts | Point to `README.md` for product and setup |
| Guessing beta APIs from Laravel PHP | The Rust framework is "Laravel reimagined", not a port | Read the installed docs via the `writing-laravel-rust-apps` skill |

---

## 10. Domain rules

- **Money:** integer cents everywhere in Rust and the database. Client formatting only.
- **Stock is advisory.** The cart checks `product.stock` and blocks adding more than available, but checkout does **not** decrement stock. Concurrent checkouts can oversell. Do not "fix" this silently; it is a known POC limitation and needs a transaction or reservation workflow.
- **Cart is session-scoped.** No user authentication exists. The cart is a guest cart.
- **Order items are a snapshot.** `order_items` copies `product_name` and `unit_price_cents` at checkout time. Do not join back to `products` to display an order; the product may change or be deleted.
- **Order status starts as `"pending"`.** There is no payment provider and no status transition yet.
- **Checkout is not idempotent.** Re-submitting the checkout form after the cart is cleared is guarded by the empty-cart check, but a double submit before the first request completes is not. Do not add retry logic without a plan.
- **Seeder is idempotent.** `laravel db:seed store` returns early if `products` is non-empty. Do not make it destructive.

---

## 11. Known limitations and beta risks

These are intentional. Do not "fix" them as part of an unrelated change; propose a plan first.

- **No authentication.** No users, no ownership checks. Order confirmation URLs are guessable.
- **No payment provider.** Checkout creates an order record only.
- **No stock reservation.** See §10.
- **No admin CRUD.** Products are managed by editing the seeder.
- **No order history or email receipts.**
- **Automated tests exist.** A `#[laravel::test]` feature suite covers cart, checkout, models, products, and seeders (56 tests across `tests/cart.rs`, `tests/checkout.rs`, `tests/models.rs`, `tests/products.rs`, `tests/seeders.rs`).
- **Beta API surface.** Laravel Rust is `0.x`; releases before 1.0 may include breaking changes to APIs and configuration. The highest-risk surfaces in this repo are `#[laravel::input]`, route-model-binding handler signatures, Inertia prop serialization, and the test assertion API. **When an API does not compile, read the installed docs; do not "fix" it by reverting to a PHP pattern.**
- **No Blade, Livewire, or Filament in the beta.** Do not introduce them.
- **Forward-only migrations.** There is no down-migration path to rely on.

---

## 12. Maintenance and definition of done

### When to update this file

Update `AGENTS.md` when any of these change:

- a command, test convention, or verification step;
- a pattern that agents repeatedly get wrong;
- the framework version ("Tested against");
- a limitation that is removed or a new one that is accepted;
- the file map (new handler module, model, page directory).

Do **not** add product documentation or setup instructions here; those belong in `README.md`.

### When to add a test

Every behaviour change needs a test. Every bug fix needs a regression test that fails before the fix. If you truly cannot test something (for example, a visual layout), state that in the PR and add the closest observable assertion.

### Migration policy

- Schema changes go in a new timestamped migration under `database/migrations/`.
- Never edit a migration that has run in any shared environment.
- Migrations are compiled into the binary; run `laravel migrate` after adding one.
- If a migration changes an existing column, include a plan for existing data and note it in the PR.

### Seeder policy

- Keep `database/seeders/store.rs` idempotent.
- Adding seed data is a product change; update the README features if the catalog shape changes.

### Documentation policy

- `README.md` is for humans: what the app is, how to run it, limitations, roadmap.
- `AGENTS.md` is for agents: how to plan, test, and change the code without breaking conventions.
- When the two overlap, keep the detail in `README.md` and link to it.

---

## 13. Where to look

| Need | Look here |
|---|---|
| Product scope, setup, routes, limitations | `README.md` |
| Framework-wide conventions and commands | The scaffold's `AGENTS.md` (if present) |
| Version-matched framework docs | The `writing-laravel-rust-apps` skill under `.agents/skills/`; it locates the installed Markdown docs |
| Testing patterns and fakes | The `testing-laravel-rust-apps` skill; the `# Testing` section of the relevant subsystem guide |
| Validation rules and input conventions | The `validation-and-input` skill and `<docs>/validation.md` |
| Inertia server and client conventions | The `inertia-frontend` skill and `<docs>/inertia.md` |
| Models, migrations, queries | The `database-and-models` skill and `<docs>/models.md` |
| Framework source and issue tracker | `laravel/rust-framework` on GitHub |

If the docs and this file disagree, **the installed docs win for framework behaviour**, and this file wins for Crate & Cargo's domain rules. If you find a genuine conflict, report it rather than silently picking a side.

---

## 14. When to stop and ask

Stop and ask before proceeding when:

- the change requires a new dependency or a `Cargo.toml` feature change;
- the change alters an existing migration or the shape of persisted order data;
- the change touches authentication, payments, or stock decrementing (all explicitly out of scope);
- the installed docs and this file contradict each other;
- a test cannot be written for the behaviour you are about to implement;
- the plan would touch more than three files outside `tests/`;
- you are about to "fix" something in [§11](#11-known-limitations-and-beta-risks).

---

## 15. Scaffold conventions (framework-wide)

These facts come from the generated Laravel Rust `0.4.0` scaffold and apply to all code.

### Project layout

- `src/app.rs` — application configuration (`Application::configure()`), migrations, auth, routing, and middleware.
- `src/routes/` — route definitions (`web.rs`, `api.rs`, `channels.rs`).
- `src/http/handlers/` — request handlers organised by resource.
- `src/http/middleware/` — application middleware (including `HandleInertiaRequests`).
- `src/models/` — database models **and their factories** (same file as the model).
- `src/config/` — application configuration structs.
- `src/console/` — console commands.
- `src/events/` & `src/listeners/` — application events and listeners.
- `src/testing.rs` — test harness (`create()`, `configure()`, `refresh_database()`); keep it intact.
- `database/migrations/` — forward-only migrations compiled into the binary.
- `database/schema/` — schema dump location (`.gitkeep`).
- `database/seeders/` — seeders registered and re-exported from `database/seeders/mod.rs`.
- `resources/js/pages/` — Inertia React page components.
- `resources/js/types/` — shared page types (`store.ts`: Product, CartLine, Order, OrderItem, CartItem, FlashMessages, SharedProps).
- `resources/views/app.html` — HTML shell loaded by Inertia.
- `public/` — static assets (`favicon.ico`, `robots.txt`, later local images/fonts).
- `tests/` — feature and direct component tests (`#[laravel::test]`).

### Framework conventions

- **Docs first.** Check the installed framework docs for the exact API before writing code. Never guess Laravel Rust APIs from Laravel PHP or other Rust frameworks — use the `writing-laravel-rust-apps` skill to locate and read the version-matched Markdown docs for the installed `laravel-rust`.
- **Match sibling files** before adding code, and be disciplined about new folders. Organise by domain, keep a model's factory (and policy) in the same file as the model, and group small sets of events or listeners rather than splitting every type into its own file.
- **Keep handlers lean and resource-oriented**, using standard CRUD actions (`index`, `show`, `create`, `store`, `edit`, `update`, `destroy`). When an operation does not fit those verbs, add a focused sub-resource handler module rather than custom verb functions on an existing resource.
- **Write direct, idiomatic Rust.** Favour clear domain names, short cohesive functions, and shallow structure over layers of indirection (no speculative repositories or abstract wrappers). Comment only the non-obvious *why*, never narrate what the code does.
- **Test behaviour, not the framework.** Write HTTP feature tests (`app.get`, `app.post`, …) with named subsystem fakes (`mail::fake()`, `queue::fake()`, …), and test jobs, listeners, and scheduled logic directly in their own test files. Verify changes with real tests rather than throwaway scripts.

### Framework skills

Load the relevant skill under `.agents/skills/` (tracked source: `skills/`) when working in these areas:

- `writing-laravel-rust-apps` — locating version-matched framework docs, application structure, resource handlers, action functions, and Rust style.
- `database-and-models` — models, typed queries, relationships, forward-only migrations, schema builder, and factories.
- `validation-and-input` — typed request bodies (`Valid<T>`), query structs (`Query<T>`), authorization hooks, and custom rules.
- `auth-and-authorization` — session/request authentication, auth pages, `#[policy]` structs, and permission checks.
- `queues-and-workflows` — queued jobs, durable workflows, events, listeners, and scheduled tasks.
- `testing-laravel-rust-apps` — writing feature tests, database/factory/seeder setup, faking subsystems, and testing jobs and scheduled code directly.
- `inertia-frontend` — building Inertia v3 + React + TypeScript pages, forms, shared props, and Vite Plus assets.
- `upgrading-laravel-rust` — upgrading `laravel-rust` to the latest release and applying applicable changes from the bundled `docs/upgrade.md`.

---

## What to adjust before committing

1. **Merge, don't overwrite.** If `laravel new --rust` already created `AGENTS.md`, keep the scaffold's doc/skill pointers and splice these project-specific sections into it.
2. **Pin the version.** Replace the "Tested against" placeholder with the exact `laravel-rust` version from `Cargo.toml`.
3. **Confirm command names.** Verify `laravel db:seed store`, `npm run types:check`, and `npm run check` against the actual `package.json` and seeder registration.
4. **Confirm the test helpers.** Replace `.assert_ok()`, `.assert_inertia()`, `.component()`, `.has()`, and `.assert_database_count()` with the exact assertion names in your installed `docs/testing.md` if they differ in your `0.x` version.
5. **Add the test file names** you actually create under `tests/` so the file map stays truthful.
6. **Re-read the anti-patterns after the first agent session** and add any new trap that cost time.
