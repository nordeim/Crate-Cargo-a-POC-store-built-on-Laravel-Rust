# Crate & Cargo: codebase review, audit and redesign

Repository: `nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust` at `43075fd` ("docker config").

## 1. Verdict

The application core is small, readable and better tested than most proofs of concept. All of its own gates pass on a clean clone. The serious problems sit **around** that core: what gets deployed, what was committed, who can read orders, and how the UI behaves in a real browser. The existing tests do not look at any of these.

**About the "ugly" demo.** The committed `public/build/` is the **previous** UI. It has "Update" buttons and no search, sort, stepper, shipping meter or toasts. The README screenshots show the same old version. Any deployment that serves the committed assets, including the provided Docker image, shows the old design. I could not reach `crate-cargo.jesspete.shop`, so I have not confirmed which build the live demo serves. **Check that first: run `npm run build` and restart the backend.** The current source is noticeably better, though it still has the design problems in section 6.

| Severity | Count |
|---|---|
| Critical | 2 |
| High | 6 |
| Medium | 12 |
| Low | 11 |

### Fix these first
1. Stop strangers reading orders (C1).
2. Remove the default SSH key from the compose file (C2).
3. Rotate `APP_KEY` and untrack `.env` (H1).
4. Stop committing `public/build`, and build it in the image (H2, H3).
5. Add a checkout throttle and transactional stock decrement (H5, H6).

## 2. How this was verified

Confidence labels: **Verified** means executed and observed. **Reasoned** means inferred from code. **Assumed** means it rests on a stated assumption.

| Check | Result |
|---|---|
| `cargo test --tests` (Rust 1.99.1, PostgreSQL 17) | 56/56 pass |
| `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check` | clean |
| `npm ci`, `types:check`, `check`, `build` | pass |
| `npm audit` | 1 high, 1 moderate |
| OSV query of 436 crates in `Cargo.lock` | no advisories returned |
| HTTP probes against a running debug server | see findings |
| Headless Chromium flows, desktop and 320 px | see findings |
| axe-core on `/`, `/products/1`, `/cart` | 1 moderate (heading order) |
| Docker build or run | **not run** (no Docker available) |
| Live demo | **not reachable** |
| GitHub Actions history | **not checked** (API rate limit) |
| `skills/` directory (126 MB) | **not reviewed**; scanned only for private-key material |

## 3. Understanding of the project, checked against the code

A Laravel Rust 0.4 (Axum, Tokio) monolith. Inertia delivers React 19 pages, so there is no JSON API. PostgreSQL stores products, orders and order items. The guest cart is a `Vec<{product_id, quantity}>` in a database-backed session, resolved against live prices on every request. Checkout re-validates the cart and writes a snapshot inside `db::transaction`.

```
routes/web.rs ─► handlers/store/{products,cart,checkout} ─► #[model] structs ─► PostgreSQL
                      │                    ▲
                      ▼                    │ shared props: name, cartCount
              inertia::render ──► React pages (Index, Show, Cart, Order, Error)
```

### Claims that hold
- 56 tests with the stated per-file split (23/14/8/6/5).
- Eight store routes plus a 404 fallback; integer cents throughout.
- Order items are a snapshot; `product_id` is nullable with `null_on_delete`.
- CSRF is enforced (403 without a token). Cookies are `HttpOnly`/`SameSite=Lax`, and `Secure` when `APP_URL` is HTTPS.
- Fonts are self-hosted and there is no `tailwind.config.js`.

### Claims that do not hold

| Document says | Code shows |
|---|---|
| PAD §9.3: no Dockerfile or compose file exists | Two Dockerfiles and two compose files |
| AGENTS/CLAUDE: never stage `.env` or `public/build/` | Both are tracked |
| AGENTS: restart after `npm run build` to serve new assets | Committed assets predate the current UI |
| CLAUDE anti-pattern: do not read the cart into memory and save later | `cart::add`, `update` and `remove` do exactly that |
| CLAUDE cites "AGENTS.md §2, §10, §11, §14" | AGENTS.md has no numbered sections |
| Start script: `.env` overrides of `DATABASE_URL` are honored | Line 157 overwrites it |
| README: "What remains: add `docs/screenshot.png`" | The file exists, and shows the old UI |
| README: `LICENSE` | The file is `LICENSE.md` |
| README/CLAUDE status: HEAD `00151032` | HEAD is `43075fd` |
| PAD and CLAUDE component lists | Omit `ProductCard`, `CatalogControls`, `QuantityStepper`, `ToastStack`, `FreeShippingMeter` and `lib/undo.ts` |

## 4. Findings

### Critical

#### C1. Anyone can read any customer's name and email
- **Location:** `src/routes/web.rs` (`/orders/{order}`), `checkout.rs` `show`.
- **Evidence (Verified):** client A placed an order. A separate client with a new session requested `/orders/1` and received the name and email.
- **Impact:** sequential IDs allow every order to be enumerated. The README lists this as known, but the app is configured for a public domain, where it is a PII leak.
- **Fix:** keep the placed order ID in the session and return 404 otherwise. For shareable receipts, use `url::temporary_signed_route` with the `ValidateSignature` middleware, or a UUID public key. A UUID alone hides the URL but is not authorization.

#### C2. The compose file grants a fixed SSH key access with passwordless sudo
- **Location:** `docker-compose-laravel-rust.yml` (`SSH_PUB_KEY` default), `Dockerfile.ssh` line 22.
- **Evidence (Reasoned):** if `SSH_PUB_KEY` is unset, a hard-coded public key is written to `authorized_keys`. The user has `NOPASSWD:ALL`, and port 2222 is published on all interfaces.
- **Impact:** anyone else who runs this file gives the holder of the matching private key root access to the container.
- **Fix:** use `${SSH_PUB_KEY:?set SSH_PUB_KEY}`, remove the sudo rule and bind to `127.0.0.1:2222:2222`. Preferably delete the SSH image and use `docker exec`. Rebuild and re-publish any image already built with the default. Also generate host keys at container start, not at image build.

### High

#### H1. `.env` with a real `APP_KEY` is committed
- **Evidence (Verified):** `git ls-files` lists `.env`; it was added in `6b275cd`. It contains a populated `APP_KEY` and the public `APP_URL`, with `APP_ENV=local`.
- **Impact:** the key that protects cookies is public, and remains in history.
- **Fix:** rotate the key first, then `git rm --cached .env`. Rewrite history only with the owner's approval; rotation is what removes the risk. Set `APP_ENV=production` on the server.

#### H2. The committed frontend build is stale
- **Evidence (Verified):** "Undo", "Search the manifest", "Back to top" and "Quantity of" exist in a fresh build and not in the committed one. Serving the committed build rendered the old catalog and cart. Its CSS is 137 KB against 40 KB fresh.
- **Impact:** visitors get an outdated UI, and source changes appear to have no effect.
- **Fix:** `git rm -r --cached public/build`, build in CI or the image, and fail CI if `public/build` is tracked.

#### H3. The Docker image cannot start from a clean clone
- **Location:** `Dockerfile`, `.dockerignore`, `docker/start-application-services.container.sh`.
- **Evidence (Reasoned, high confidence):**
  - The script executes `target/release/crate-and-cargo`, but `.dockerignore` excludes `target/`.
  - No step runs `cargo build`, and no Rust toolchain is installed (it expects a gitignored `.toolchain/`).
  - No step runs `npm run build`, migrations or the seeder.
- **Impact:** `docker compose up --build` works only with artifacts from the author's machine, if at all.
- **Fix:** a multi-stage build (section 8.4) with PostgreSQL as its own service.

#### H4. Concurrent cart requests lose updates
- **Location:** `cart.rs` `add` (97-135), `update`, `remove`.
- **Evidence (Verified):** 10 parallel "add" requests in one session left `cartCount` at **2**.
- **Impact:** items silently disappear with double taps, multiple tabs or slow networks.
- **Fix:** store the cart in `carts`/`cart_items` with a unique `(cart_id, product_id)` and update it atomically. A smaller interim step is a per-session `cache::lock` around each read-modify-write. Disabling buttons does not cover multiple tabs.

#### H5. Stock is never consumed, so the store oversells
- **Evidence (Verified):** with `stock = 1`, two sessions both ordered the item. Stock stayed at 1 and 2 units were sold. A transaction without a lock or conditional write does not prevent this.
- **Note:** documented as intentional for the POC. It blocks any real sale.
- **Fix:** section 8.3 gives a change that I compiled and tested.

#### H6. Checkout has no throttle and is not idempotent
- **Evidence (Verified):** 5 parallel checkouts of one cart created 2 orders. A script created 120 orders in 1.4 s with no 429.
- **Impact:** duplicate orders, and unbounded writes by anyone.
- **Fix:** `.middleware(Throttle::per_minute(10).bucket("checkout"))`, plus an idempotency token with a unique column on `orders`. Behind Cloudflare, configure `trust_proxies`, or all visitors may share one IP bucket.

### Medium

| ID | Finding and evidence | Fix | Confidence |
|---|---|---|---|
| M1 | **The 99-per-line cap is bypassed.** `add` checks only stock; with stock 200, adding at 99 gave 100. | One `max_quantity(stock) = min(stock, 99)` used by add, update and checkout | Verified |
| M2 | **A NUL byte in the name returns 500.** PostgreSQL rejects `0x00` at insert. | Reject control characters in validation | Verified |
| M3 | **The error page says "no entry for this route" for every status**, including 500 (`Error.tsx`). | Copy per status: 403, 404, 419, 429, 500, 503 | Verified (404, 500) |
| M4 | **A repeated toast never appears.** The second identical "added to your cart" showed 0 toasts (`ToastStack.tsx` ~117-125 dedupes by string). | Flash a unique ID, or subscribe to Inertia's flash event | Verified |
| M5 | **Keyboard focus is lost after "+".** The focused button is `disabled` while pending, so focus moves to `<body>` (WCAG 2.4.3). | `aria-disabled` and ignore clicks while pending | Verified |
| M6 | **"Add to cart" jumps to the top** (scroll 925 → 0). `AddToCartForm` sets no `preserveScroll`. | `options={{ preserveScroll: true }}` | Verified |
| M7 | **Typing then tabbing sends the update twice.** Blur submits and the debounce timer still fires. | Clear `timerRef` in `apply` | Verified (0.9 s latency) |
| M8 | **A rejected quantity stays in the box, and every row is marked invalid.** Input kept 9 after the server refused it; 2 of 2 inputs had `aria-invalid`. | Key errors by product; reset the value on error | Verified |
| M9 | **Search and filters reset on Back** (`Index.tsx` 14-16 uses local state). | Keep them in the query string or Inertia remembered state | Verified |
| M10 | **Toast and undo lifetime is fragile.** Each page mounts its own layout, so navigation drops toasts. A failed removal leaves a stale undo in `sessionStorage`. Undoing a now sold-out item triggers a follow-up update that raises a second error. | Persistent Inertia layout; stash undo in `onSuccess`; server-side restore endpoint | Reasoned |
| M11 | **No frontend tests**, and CI does not catch stale assets, Docker breakage or dependency advisories. Dependabot covers Actions only. | Vitest, Playwright smoke and axe; add npm and cargo to Dependabot | Verified (by inspection) |
| M12 | **The start script ignores a `.env` database override** (line 157 hard-codes `DATABASE_URL`). It also `source`s `.env` as shell code. | Use `${DATABASE_URL:-default}` and let the framework read `.env` | Reasoned |

### Low

| ID | Finding | Fix | Confidence |
|---|---|---|---|
| L1 | Hashed assets have `ETag` but no `Cache-Control` | `immutable` caching at proxy or app | Verified |
| L2 | No CSP, HSTS or Referrer-Policy (`X-Frame-Options` and `nosniff` are present) | Add headers in middleware or proxy | Verified |
| L3 | `npm audit`: `es-toolkit` 1.52 (high, via Inertia), `semver` (moderate, via nodemon) | `npm audit fix`. I have not checked whether the vulnerable path is reachable | Verified |
| L4 | N+1 queries: one product lookup per cart line, one insert per order item | `where in` and bulk insert | Reasoned |
| L5 | Every cookieless GET writes a session row (50 requests, 50 rows) | Confirm session pruning is scheduled | Verified |
| L6 | `motion-reduced:transition-none` is not a Tailwind variant and generates no CSS (`FreeShippingMeter.tsx` 36) | `motion-reduce:` | Verified |
| L7 | Unused scaffold: `example-channel`, `ExampleEvent`, hourly `inspire`, user auth, `redis`/`sqs` features, CORS for absent `api/*` | Remove | Reasoned |
| L8 | `skills/` is 126 MB of unrelated material; `docs/` holds another project's scripts and logs | Move out; check third-party licences | Verified (size) |
| L9 | Documentation drift (section 3); `tech-stack-info.md`, `plan.md` and `execution-plan.md` add noise | Keep README, AGENTS and one architecture doc | Verified |
| L10 | Catalog jumps from `h1` to `h3` | Make card titles `h2` | Verified (axe) |
| L11 | "Orders over $50 ship free" and a "Packed" stamp describe things the system does not do | Remove, or implement | Reasoned |

## 5. What is done well
- Thin routes and handlers, typed models, a clear snapshot design and integer money.
- Server-side re-validation at checkout, using live prices.
- Tests assert behaviour and database state, including rejection paths.
- A skip link, labelled controls, visible focus styles and reduced-motion guards. axe found almost nothing, and there is no overflow at 320 px.
- Pinned toolchain, lockfiles and a sensible CI baseline.

## 6. UI/UX critique of the current source

1. **One colour, one weight.** Beige paper on beige cards on beige photos. Nothing leads the eye.
2. **Too much tiny text.** The source uses `text-[10px]` 39 times and `text-[11px]` 38 times, with `font-mono` 84 times and `uppercase` 69 times. Small tracked capitals are used for body information.
3. **Unstable typography.** Labels use the system mono stack, so they render differently on each OS (Courier-like in my Linux captures).
4. **Weak imagery.** Flat vector drawings, plus a striped "No image" placeholder in the main grid.
5. **Theme over shopping.** "Manifest", "waybill", "manifest lines" and "pack this item" make simple actions harder to read.
6. **Every box is framed and shadowed**, so the primary action looks like any other panel.
7. **Products start too low.** At 320×700 the first card begins at y=678, below a hero, three decorative chips and stacked filters.
8. **Redundant detail page.** Price appears three times and stock twice; the slug is shown as "Catalog ref."
9. **The sort control hides its affordance** (`appearance-none` with no chevron).
10. **Cart is a detour.** Adding gives a toast, and reviewing needs a full page change.

## 7. Redesign: UI/UX

A working prototype ships with this report (`src/`). It is a front-end concept with in-memory data. It does **not** talk to the Rust backend, and places no orders.

**Direction: "the loading dock".** Keep the crate idea, but express it through colour and photography instead of paperwork vocabulary.

| Element | Current | Proposed |
|---|---|---|
| Colour | Beige monochrome | Deep ink-navy stage, warm white ground, one saturated "container colour" per product |
| Type | Instrument Serif + Archivo + system mono | Big Shoulders (condensed display) + Instrument Sans; body 16 px, metadata 14 px |
| Imagery | Vector drawings, one missing | One art-directed studio set (AI-generated placeholders; replace with real photography) |
| Hero | Text block and chips | Full-width photograph of the packed crate with one clear action |
| Grid | Six identical framed cards | Colour-field tiles, two large and four standard |
| Cart | Separate page | Slide-over drawer from any page, with steppers and undo |
| Product page | Three price repeats | Large image, one price, one button, materials and size facts |
| Checkout | Sidebar beside lines | Focused page, inline errors, one-time submit, unguessable reference |

Interaction rules: never move scroll or focus on add; keep filters when navigating back; announce every cart change in a live region; no decorative claims.

Carry-over into the real app: replace `StoreLayout` with a persistent Inertia layout holding the drawer, move tokens into `@theme`, and self-host the two fonts under `public/fonts/`. Product facts in the prototype (sizes, materials) are illustrative and need real data.

## 8. Redesign: architecture and code layout

Keep the monolith, Inertia and Laravel Rust. The scale does not justify more services. Add a domain layer so that rules live in one place.

### 8.1 Layout
```
src/
  domain/
    money.rs              # Cents newtype, checked arithmetic
    cart.rs               # Quantity (1..=99), add/set/remove as pure functions
    checkout.rs           # place_order(): lock, decrement, snapshot, idempotency
  http/
    handlers/store/       # parse input, call domain, render or redirect
    middleware/           # shared props, security headers, order access
  models/
resources/js/
  app/                    # bootstrap, persistent StoreLayout
  features/{catalog,cart,checkout,orders}/   # components, hooks, types together
  ui/                     # Button, Field, Dialog, Toast, Stepper
  pages/                  # thin Inertia entry points
tests/                    # Rust feature tests
e2e/                      # Playwright + axe
```

### 8.2 Data model
| Change | Why |
|---|---|
| `carts`, `cart_items (unique cart_id, product_id)` | Atomic updates (H4) |
| `orders.public_id uuid unique`, `orders.idempotency_key unique` | Safe references and retries (C1, H6) |
| `products.sku`, `is_active`, `archived_at` | Retire products without deleting |
| CHECK `price_cents >= 0`, `stock >= 0`, `quantity between 1 and 99` | Database enforces invariants; none exist today |
| `orders.status` as a Rust enum with allowed transitions | No free-form strings |

Add these in new migrations; never edit applied ones.

### 8.3 Tested change: stop overselling and throttle checkout

I applied this to a scratch copy. All 56 tests and a new oversell test passed, the new test failed without the decrement, and clippy reported no warnings. The throttle compiled, but its 429 behaviour was **not** exercised.

Inside the `db::transaction` in `checkout.rs`, before creating the order (import `laravel::db::{self, col}`):

```rust
// Conditional decrement: the row lock taken by UPDATE serialises buyers.
let mut ordered: Vec<&SnapshotLine> = snapshots.iter().collect();
ordered.sort_by_key(|line| line.product_id); // consistent lock order
for line in ordered {
    let changed = db::table("products")
        .filter(col("id").eq(line.product_id as i64))
        .filter(col("stock").ge(line.quantity as i64))
        .decrement("stock", line.quantity as i64)
        .await?;
    if changed == 0 {
        return Err(laravel::abort(409)); // rolls back earlier decrements
    }
}
```

In `routes/web.rs`:

```rust
route
    .post("/checkout", checkout::store)
    .middleware(Throttle::per_minute(10).bucket("checkout"));
```

Before shipping it: map the 409 to the friendly "Only N left" flash, replace the `as` casts with `i64::try_from`/`i64::from`, and update the "stock is advisory" rule in AGENTS, CLAUDE and README. That rule currently tells contributors not to make this change, so it needs the owner's approval.

### 8.4 Deployment (sketch, not built or run)
```dockerfile
FROM node:24-slim AS web
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM rust:1.99-slim AS server
WORKDIR /app
COPY . .
RUN cargo build --release --locked

FROM debian:trixie-slim
WORKDIR /app
COPY --from=server /app/target/release/crate-and-cargo ./
COPY --from=server /app/resources ./resources
COPY public ./public
COPY --from=web /app/public/build ./public/build
USER 65532
ENV SERVER_HOST=0.0.0.0
CMD ["./crate-and-cargo"]
```
Add `.env` and `public/build/` to `.dockerignore`. Run `migrate` as a release step. Check which runtime files the framework needs against its `deployment.md`.

### 8.5 CI additions
Fail if `.env` or `public/build` is tracked; add `npm audit --audit-level=high` and `cargo audit`; build the image; run Playwright and axe against it.

## 9. Order of work

| Phase | Scope | Done when |
|---|---|---|
| 0: contain | C1, C2, H1 | Stranger gets 404; key rotated; no default SSH key |
| 1: ship correctly | H2, H3, M12 | Clean clone to running store with one command |
| 2: integrity | H4, H5, H6, M1, M2 | Concurrency tests pass |
| 3: interaction | M3 to M10, L6, L10 | Playwright covers each case |
| 4: redesign | Sections 6 and 7 | Visual review at 320, 768 and 1280 px |
| 5: hygiene | M11, L1 to L5, L7 to L9, L11 | Docs match code |

No commits or pushes were made to the audited repository.
