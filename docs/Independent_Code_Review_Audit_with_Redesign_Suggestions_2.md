# Crate & Cargo — Codebase Review, Architecture Audit & UI/UX Redesign

**Repository:** `nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust`  
**Reviewed snapshot:** `43075fd95c58ef581990bf9561b3f6b8ca4ef143` (`main`, commit message `docker config`)  
**Review type:** static architecture, correctness, security, reliability, testing, deployment, accessibility and UX review  
**Repository source changes made by this review:** none

> This is a POC audit, not a claim that the POC should already be a production store. Intentional scope limits are identified as such. They become release blockers only when the stated goal changes from stack validation to accepting real customer orders.

## 1. Executive summary

Crate & Cargo is a well-bounded modular monolith with unusually good documentation for a small POC. The strongest decisions are the use of integer cents, server-authoritative live prices, typed request validation, transactional order/order-item creation, snapshot line items that survive product deletion, and feature tests that assert observable behavior. Inertia is a good fit: adding a parallel REST API would increase contract drift without improving the storefront.

The main problems are not the choice of Laravel Rust or Inertia. They are the gap between a polished POC narrative and release-safe operational behavior:

- A tracked `.env` and a broad Docker `COPY . .` create a credible secret/local-data exposure path.
- Public, sequential order URLs disclose customer name and email without an ownership check.
- Checkout is transactional but not idempotent and does not inventory-lock, reserve, or decrement stock.
- The new Docker path is not a clean-build deployment artifact: it does not compile the backend, build frontend assets, or initialize schema, while startup expects all three to exist.
- The cart UI contains request-coordination defects that backend feature tests cannot catch.
- The interface has a coherent visual language, but it overuses borders, stamps, mono microcopy and manifest metaphors. More importantly, it sometimes communicates states the domain does not support (“Packed”, free shipping).

### Finding counts

| Severity | Count | Release meaning |
|---|---:|---|
| Critical | 1 | Stop and investigate/remediate exposure before distributing an image or deploying |
| High | 5 | Block real-customer release or make the affected path explicitly development-only |
| Medium | 11 | Correct before scaling the interaction, data set or deployment model |
| Low | 3 | Documentation, dependency hygiene and maintainability improvements |
| **Total** | **20** | Counts include documented POC boundaries where they are production release blockers |

### Recommended decision

**Keep the stack and modular-monolith shape. Do not rewrite into microservices.** First contain sensitive files, make deployment honest and reproducible, then add order ownership and idempotent/inventory-safe checkout. In parallel, simplify the storefront around product photography, product evidence and an accurate order summary rather than adding more decorative “cargo” styling.

## 2. Scope, evidence and limitations

### Reviewed material

- `README.md`, `AGENTS.md`, `CLAUDE.md`, and `Project_Architecture_Document.md`.
- Route registration, application/middleware setup, product/cart/checkout handlers, models and store migrations.
- Inertia layout, catalog/cart/order pages, catalog controls, quantity stepper, toast/undo logic, shared types, money/shipping helpers, CSS tokens and motion.
- Cart, checkout, model and product feature tests; seeder and catalog data.
- Cargo/npm/Vite configuration, Dependabot, CI, both Dockerfiles, Docker ignore rules and container startup scripts.
- GitHub repository/tree/commit APIs and the public workflow-run/job APIs.

### External execution evidence

At the reviewed commit, public GitHub Actions run [`51601446009`](https://github.com/nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust/actions/runs/51601446009) is marked **successful**. Its **Rust** job reports successful format, Clippy and test steps; its **Frontend** job reports successful typecheck, lint/format and asset-build steps. This is externally observed CI evidence, **not a local test run** and not evidence that Docker, browser interactions, accessibility or concurrent checkout were exercised.

### What was not verified

- A local `git clone`, Rust/PostgreSQL runtime, browser session and container build were not available through the file/web tooling used for this review. Source was instead read through GitHub’s immutable commit/raw/API views. No local execution is claimed.
- The contents or operational validity of values in the tracked `.env` were deliberately not reproduced or assessed. The finding concerns the verified exposure mechanism; rotation is required if any value is real or reused.
- The committed PNG screenshots were located and linked, but not rendered through an image-review tool. UI critique below is a code- and content-based heuristic evaluation, not a Lighthouse, axe, screenshot-diff or usability-study result.
- No dependency vulnerability claim is made about the repository solely from version strings. A current `cargo audit`, `npm audit`, image scan and secret scan remain required.
- Concurrency and timing findings are code-derived failure paths until the supplied regression scenarios are run against two real clients.

### Confidence vocabulary

- **Verified:** directly observed in source, repository metadata or CI API.
- **Reasoned:** follows from the inspected code but was not executed in this environment.
- **Assumed:** dependent on an explicitly stated environmental assumption.
- **Unverifiable:** requires runtime, credentials, browser or infrastructure not available here.

## 3. Documentation-to-code alignment

| Document claim | Codebase evidence | Assessment |
|---|---|---|
| Eight store routes plus fallback and `/up` | `src/routes/web.rs` registers the eight store routes; `src/app.rs` registers health | **Aligned — Verified** |
| Inertia rather than a parallel API | Handlers render `Store/*`; no store REST/GraphQL routes observed | **Aligned — Verified** |
| Integer cents and typed quantities | Models/migrations use `i64`/`big_integer` money and `u32`/`integer` quantity | **Aligned — Verified** |
| Session cart stores IDs and quantities only | `CartLine` contains `product_id` and `quantity`; display lines resolve live products | **Aligned — Verified** |
| Transactional order and item persistence | `checkout::store` wraps snapshot validation and creates in `db::transaction` | **Aligned — Verified** |
| Snapshots survive product deletion | Nullable `product_id` uses `null_on_delete`; tests assert retained snapshot | **Aligned — Verified** |
| Stock is advisory and checkout is not idempotent | No stock mutation or idempotency record exists in checkout | **Aligned, but release-blocking beyond POC — Verified** |
| 56 backend feature tests | Documented distribution matches the reviewed modules; CI’s test step is green | **CI success Verified; exact local count not rerun** |
| Self-hosted fonts and Tailwind v4 CSS-first tokens | `resources/css/app.css` declares local `@font-face`, `@theme`, custom variants | **Aligned — Verified** |
| `.env` is gitignored and must never be committed | `.gitignore` ignores it, but repository tree contains tracked `.env` | **Contradiction — Verified** |
| PAD §9.3: no Dockerfile exists | Root contains `Dockerfile` and `Dockerfile.ssh`, added by the reviewed commit | **Stale — Verified** |
| `CLAUDE.md` records HEAD `00151032` | Reviewed `main` is `43075fd9…` | **Stale — Verified** |
| README quick start is clone-ready | Clone URL still contains `<your-org>` and “What remains” acknowledges it | **Unfinished onboarding — Verified** |
| README roadmap still lists feature tests | Earlier sections describe 56 implemented feature tests | **Stale roadmap entry — Verified** |

The architectural model itself is mostly truthful. Documentation drift is concentrated in the newest operational changes and in absolute statements (“DEFINITIVE”, “single source of truth”) that were not updated when Docker files landed. Prefer an ADR changelog with a reviewed commit/date and a small documentation reconciliation check at release time over “production-locked” language for a beta POC.

## 4. Findings

### C-01 — Sensitive local state can enter source history and container layers

- **Location:** tracked `.env`; `.dockerignore`; `Dockerfile` application-copy step; `docker/start-application-services.container.sh` local `pgdata` paths.
- **Description:** the repository tree contains `.env` even though project rules say it must never be staged. The Docker build copies the repository with `COPY . .`; `.dockerignore` excludes neither `.env` nor `.toolchain/`. The Dockerfile comment explicitly says `.env` and `.toolchain/` are included. A developer’s `.toolchain/pgdata` can contain the complete local database, including orders and customer fields.
- **Evidence:** [`.env` in tree](https://github.com/nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust/blob/43075fd95c58ef581990bf9561b3f6b8ca4ef143/.env), [`.dockerignore`](https://github.com/nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust/blob/43075fd95c58ef581990bf9561b3f6b8ca4ef143/.dockerignore), [`Dockerfile`](https://github.com/nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust/blob/43075fd95c58ef581990bf9561b3f6b8ca4ef143/Dockerfile). Secret values are intentionally not reproduced here.
- **Impact:** application keys, database credentials, session-signing material, customer data and local toolchain state can be disclosed through Git history or exported image layers. Possession of a real application/session key can undermine cookie/session trust depending on framework use.
- **Severity:** **Critical** as a release/distribution gate. This does not assert that a live production credential was confirmed.
- **Recommended fix:** immediately inventory and rotate any real/reused secret; remove `.env` from tracking while preserving `.env.example`; if sensitive values entered history, use the project’s approved history-purge process rather than only deleting the latest file. Exclude `.env`, `.env.*` except `.env.example`, `.toolchain/`, database files, logs and editor/agent state from Docker context. Inject runtime configuration through the deployment secret mechanism. Add pre-commit/CI secret scanning and inspect existing image layers before further distribution.
- **Confidence:** **Verified** exposure path; **Unverifiable** live-secret validity without prohibited credential handling.

### H-01 — Order confirmation is an unauthenticated PII lookup

- **Location:** `src/routes/web.rs` `GET /orders/{order}`; `checkout::show`; `resources/js/pages/Store/Order.tsx` customer receipt.
- **Description:** route-model binding loads any sequential order ID and the page renders customer name, email, items, total and status. There is no authentication, ownership policy or separate receipt capability.
- **Evidence:** [`web.rs`](https://github.com/nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust/blob/43075fd95c58ef581990bf9561b3f6b8ca4ef143/src/routes/web.rs), [`checkout.rs`](https://github.com/nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust/blob/43075fd95c58ef581990bf9561b3f6b8ca4ef143/src/http/handlers/store/checkout.rs), [`Order.tsx`](https://github.com/nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust/blob/43075fd95c58ef581990bf9561b3f6b8ca4ef143/resources/js/pages/Store/Order.tsx). Tests explicitly assert email in the public confirmation props.
- **Impact:** enumeration can disclose customer identity, contact information and purchase history. An opaque identifier alone would reduce enumeration but would not provide authorization.
- **Severity:** **High** for any shared or production deployment; documented POC limitation, not an accidental route.
- **Recommended fix:** require authentication and an order-ownership policy. If guest checkout is mandatory, use a high-entropy, single-purpose receipt token stored hashed, with expiry/revocation and minimal receipt fields; still add authenticated ownership for ongoing order history. Add cross-customer and enumeration regression tests. Do not log tokens or full email addresses.
- **Confidence:** **Verified**.

### H-02 — The Docker path cannot produce a ready app from a clean checkout

- **Location:** `Dockerfile`; `.dockerignore`; `docker/start-application-services.container.sh`.
- **Description:** `target/` is excluded from build context and a clean clone has no `public/build/`, but the Dockerfile runs neither `cargo build --release` nor `npm run build`. Startup expects `target/release/crate-and-cargo`. Startup also creates a fresh database without running migrations or seeding.
- **Evidence:** the Dockerfile’s build steps install tools/dependencies only; startup invokes `$PWD/target/release/crate-and-cargo`; no migration command appears in the container script. CI has no Docker job.
- **Impact:** a clean image is expected to fail backend startup or serve an uninitialized application. A developer image may appear to work only because untracked host artifacts were copied, making behavior non-reproducible.
- **Severity:** **High** for the newly advertised container path.
- **Recommended fix:** create explicit Node and Cargo build stages with locked dependencies, copy only required manifests/source, run frontend and release builds, then copy versioned assets and the binary into a minimal non-root runtime image. Keep PostgreSQL as a separate development service. Run migrations as a controlled release job, not independently in every replica. Add a clean-checkout container smoke test that waits on `/up` and exercises catalog/cart/checkout against a fresh database.
- **Confidence:** **Reasoned** from build/start scripts; container build not executed here.

### H-03 — Checkout has no idempotency boundary

- **Location:** `checkout::store`; `tests/checkout.rs` `a_second_checkout_after_success_reports_an_empty_cart`.
- **Description:** every valid request with a non-empty session cart creates a new order. There is no client attempt ID, unique database key or stored prior response. The existing test covers a second request **after** the first response cleared the cart, not simultaneous requests or a failure after commit but before session/response completion.
- **Evidence:** unconditional `create!(Order …)` inside the transaction; no idempotency column in the orders migration; sequential-only test.
- **Impact:** double clicks, multiple tabs, browser retries, proxy/client retries or lost responses can create duplicate orders. If the database commit succeeds but clearing/persisting the session or delivering the response fails, the same cart can be submitted again.
- **Severity:** **High** for real orders; explicitly documented as a POC limitation.
- **Recommended fix:** generate a checkout attempt ID when rendering/starting checkout. Persist an attempt record with actor/session, key, normalized request hash, state and resulting order; enforce a database unique constraint. Same key + same payload returns the original order; same key + different payload is rejected. Make order creation and attempt completion one transaction. Keep the UI processing disable, but treat it as convenience rather than the integrity mechanism. Add concurrent same-key and post-commit/lost-response tests.
- **Confidence:** **Verified** absence; **Reasoned** failure sequences.

### H-04 — Inventory checks do not prevent concurrent oversell

- **Location:** `checkout::snapshot_lines`; `checkout::store`; products/order migrations.
- **Description:** checkout reads each product and checks `quantity > stock`, but neither locks the row nor reserves/decrements inventory. Two transactions can both observe sufficient stock and commit.
- **Evidence:** only `Product::find`, comparison and order inserts occur; no conditional stock update, lock or reservation table exists. README/PAD already document this boundary.
- **Impact:** overselling, unfulfillable orders and inconsistent customer expectations.
- **Severity:** **High** production blocker; accepted/documented POC behavior.
- **Recommended fix:** choose and document one model. For immediate decrement, lock products in stable ID order and perform a conditional `UPDATE … SET stock = stock - qty WHERE id = … AND stock >= qty`, checking affected rows. For carts/payment delay, use expiring reservations and define `available = on_hand - reserved`. Batch-fetch rows, use checked totals, roll back all lines on conflict, and test two independent sessions against the same last unit.
- **Confidence:** **Reasoned** race derived from verified code and documented behavior.

### H-05 — The SSH image defeats least privilege and shares host identity

- **Location:** `Dockerfile.ssh` sudoers, host-key generation and runtime user; `docker/start-sshd-and-app.sh`.
- **Description:** the SSH user receives `pete ALL=(ALL) NOPASSWD:ALL`, making the nominally rootless account root-equivalent. `ssh-keygen -A` runs at image build, so private host keys reside in image layers and containers created from that image can share host identity. The image also installs unpinned global browser tooling and extends a mutable custom `v1` tag.
- **Evidence:** [`Dockerfile.ssh`](https://github.com/nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust/blob/43075fd95c58ef581990bf9561b3f6b8ca4ef143/Dockerfile.ssh).
- **Impact:** anyone who obtains SSH access can administer the container; anyone who can pull the image may extract host keys and impersonate that host. Accidentally publishing this development image substantially expands attack surface.
- **Severity:** **High** if distributed or reachable beyond an isolated disposable dev environment.
- **Recommended fix:** keep SSH entirely out of the application runtime image. If a private development variant is unavoidable, remove blanket sudo, generate host keys at container startup with strict permissions, mount them from a protected volume/secret, pin tool versions/base digest, firewall the port and label the image non-production. Prefer an orchestrator exec/debug mechanism.
- **Confidence:** **Verified** configuration; exposure impact **Reasoned** on image/network distribution.

### M-01 — Blur can submit a typed quantity twice

- **Location:** `QuantityStepper.tsx` `handleChange`, `handleBlur`, `apply`, `beginSubmit`.
- **Description:** a valid edit schedules a 500 ms timer. Blurring before it fires calls `apply(parsed)` and submits, but `handleBlur` does not clear the pending timer. The timer closure still compares against the old `item.quantity`, so it can call `beginSubmit(parsed)` again.
- **Evidence:** timer cleanup exists in `handleChange` and the prop-sync effect, but not in `handleBlur` before `apply`.
- **Impact:** redundant or competing Inertia visits, confusing pending state and unnecessary session writes. Global finish listeners make the visible result harder to reason about.
- **Severity:** **Medium**.
- **Recommended fix:** centralize submission in one function that cancels the timer, flushes the latest valid value once and uses request-scoped `onSuccess`/`onError`/`onFinish` callbacks. Disable only the affected line and ignore stale responses with a line revision. Add fake-timer unit coverage for edit→blur at 0/499/500 ms and a browser test asserting exactly one update request.
- **Confidence:** **Reasoned** deterministic code path; not browser-executed.

### M-02 — Undo restoration is consumed by unrelated successful visits

- **Location:** `ToastStack.tsx` persistent `router.on('success')` listener; `lib/undo.ts` single session-storage slot; remove handlers.
- **Description:** clicking Undo stores one global pending restore and posts “add one”. The next successful Inertia visit of **any kind** clears that ref and posts the quantity update. Navigation or another mutation can win the race. Multiple removals also share one storage key and pending ref.
- **Evidence:** listener does not match request URL, product ID or operation token; `RESTORE_EXPIRY_MS` limits age but not operation identity.
- **Impact:** premature “item not in cart” errors, wrong quantities, lost undo or a surprise later update.
- **Severity:** **Medium**.
- **Recommended fix:** preferably add a server `restore` command that sets the desired quantity atomically with stock validation. Otherwise use the initiating visit’s request-scoped callbacks, key state by product ID, cancel superseded operations and never use a global success listener for a specific mutation. Test two removals, undo while navigating, undo while another line updates, sold-out restoration and network failure.
- **Confidence:** **Reasoned** race from verified global listener.

### M-03 — One line’s quantity error marks every line invalid

- **Location:** `Cart.tsx` `quantityError`; `CartLineRow`; `QuantityStepper` `aria-invalid`/`aria-describedby`.
- **Description:** the single `errors.quantity` string is passed to every row. Each input therefore receives the same invalid state and error association, and the UI cannot identify the rejected product.
- **Evidence:** `Cart` computes one `quantityError`; every `CartLineRow` receives it unchanged.
- **Impact:** misleading visible/accessibility feedback and poor recovery when stock changed for one item.
- **Severity:** **Medium**.
- **Recommended fix:** return field keys scoped by stable product/line ID (for example `lines.<id>.quantity`) and include the failing line ID in the mutation/response. Render the error beside that input, focus or scroll it into view after rejection, and announce one message through a persistent live region.
- **Confidence:** **Verified**.

### M-04 — Cart and checkout perform per-line product queries

- **Location:** `cart::resolve`; `checkout::snapshot_lines`.
- **Description:** both functions call `Product::find` inside a loop. A cart with `L` lines requires `L` product lookups, plus order/item writes at checkout.
- **Evidence:** loop bodies directly await `Product::find(line.product_id)`.
- **Impact:** database round trips grow linearly and checkout lock duration grows with cart size. This is acceptable at six seeded products and tiny carts but becomes a latency/throughput problem under real traffic.
- **Severity:** **Medium** at scale.
- **Recommended fix:** de-duplicate IDs, batch-fetch existing products with a typed `IN` query, construct a `HashMap<u64, Product>`, and preserve session line order. Use one batch item insert where the framework supports it. Add a query-count test with 1, 10 and 100 distinct lines and a duplicate-line normalization test.
- **Confidence:** **Verified**.

### M-05 — Catalog loading and filtering are unbounded

- **Location:** `products::index`; `Store/Index.tsx`; `products.indexOf(product)` during card rendering.
- **Description:** the handler loads every product and ships all fields to the browser; all search/filter/sort work is client-side. `products.indexOf(product)` for each visible card also adds an avoidable O(n²) lookup path during rendering.
- **Evidence:** `Product::query().order_by(Product::id).get()` has no pagination; the grid calls `indexOf` per product.
- **Impact:** payload, memory, main-thread work and database reads grow with the catalog. Client-only filtering cannot provide complete result counts once pagination is introduced without moving query state to the server.
- **Severity:** **Medium** beyond the six-product POC.
- **Recommended fix:** paginate and bound page size; move search/sort/stock filters into validated URL query state and typed database queries; use a keyed map or original index map for entry numbers; return only required card fields. Preserve filter state in links and support a real no-results response.
- **Confidence:** **Verified**.

### M-06 — Database constraints do not enforce core domain invariants

- **Location:** product, order and order-item migrations.
- **Description:** columns permit negative prices/totals, negative stock/quantity at the SQL level and arbitrary status strings. Rust’s `u32` helps only after rows enter the application through typed paths; it is not a database invariant.
- **Evidence:** migrations define types/nullability/defaults but no checks for `price_cents >= 0`, `stock >= 0`, `quantity > 0`, totals or allowed order states.
- **Impact:** administrative SQL, future imports, migrations or another writer can persist values that fail model decoding or produce invalid receipts/totals.
- **Severity:** **Medium**.
- **Recommended fix:** add forward-only migrations with non-negative money/stock checks, positive quantity, line-total consistency where practical, and an explicit status enum or constrained text strategy supported by the framework. Use checked arithmetic at the application boundary. Test invalid direct writes and migration behavior on existing data before applying constraints.
- **Confidence:** **Verified**.

### M-07 — UI promises fulfillment/shipping states the domain does not have

- **Location:** `Store/Order.tsx` “Your order is packed”/“Packed”; `FreeShippingMeter.tsx`; order status default.
- **Description:** every order starts as `pending` and no fulfillment transition exists, yet confirmation says it is packed. The shipping meter says free shipping is unlocked even though there is no shipping quote, charge or fulfillment workflow; its cosmetic nature is explained in code comments, not at the decision point.
- **Evidence:** `Order` defaults to `pending`; `FreeShippingMeter` hardcodes 5,000 cents and displays “This crate ships free”.
- **Impact:** users receive stronger promises than the system can honor, and downstream design treats placeholder presentation as domain truth.
- **Severity:** **Medium** correctness/trust issue.
- **Recommended fix:** use “Order received” and render a timeline from real status transitions. Remove the shipping meter until shipping is modeled, or calculate and display subtotal, shipping, tax and grand total from a server quote. Keep the POC disclosure concise and adjacent to the final action rather than relying on footer/comments.
- **Confidence:** **Verified**.

### M-08 — CI does not exercise the highest-risk browser or container paths

- **Location:** `package.json` scripts; `.github/workflows/ci.yml`; README’s manual screenshot journey.
- **Description:** frontend CI performs typecheck, lint/format and build only. No frontend unit/browser test script is declared, and no CI job builds/starts the Docker image. The documented E2E evidence is a manual journey with screenshots.
- **Evidence:** workflow jobs contain no Playwright/browser, accessibility or Docker steps; package scripts contain no test command.
- **Impact:** debounce/undo races, focus/live-region problems, mobile overflow and broken clean-container startup can coexist with a fully green pipeline.
- **Severity:** **Medium**.
- **Recommended fix:** add focused Vitest tests for reducers/timers/storage parsing, Playwright tests for two-request races and complete keyboard journeys, automated axe checks plus manual screen-reader passes, responsive visual tests, and a clean Docker build/smoke job. Add concurrency tests on the Rust side. Publish JUnit/traces only without customer data.
- **Confidence:** **Verified** configuration gap; coverage effectiveness remains to be measured.

### M-09 — Identical consecutive flash messages can be suppressed

- **Location:** `ToastStack.tsx` `lastToastRef` and `lastErrorRef` effects.
- **Description:** a toast is pushed only when its message differs from the previous string. Adding the same product twice can produce the same flash string on consecutive responses; if no intervening render resets the ref to `null`, the second event is treated as the first.
- **Evidence:** deduplication key is message content, not flash/visit identity.
- **Impact:** a successful repeated action may lack confirmation; repeated errors may also fail to re-announce.
- **Severity:** **Medium** interaction/accessibility feedback.
- **Recommended fix:** attach a server flash event ID or use the Inertia visit/response identity, while guarding React Strict Mode effect replay explicitly. Test two identical additions and two identical validation failures in consecutive visits. Do not remove deduplication without testing double-effect behavior.
- **Confidence:** **Reasoned** because actual Inertia flash-clearing timing must be browser-verified.

### M-10 — Undo is a short, non-pausable time limit

- **Location:** `ToastCard` `TOAST_MS = 5500`; success timer and progress animation.
- **Description:** removal undo shares the auto-dismissing success toast and disappears after 5.5 seconds. Hovering, focusing the Undo button or using keyboard navigation does not pause expiry.
- **Evidence:** one unconditional `setTimeout` for non-error toasts; no focus/hover/document-visibility handling.
- **Impact:** users with motor, cognitive or screen-reader needs can lose the only recovery action before reaching it. The visual progress bar does not make the operation adjustable.
- **Severity:** **Medium** accessibility/UX risk; formal WCAG conformance requires assistive-technology testing.
- **Recommended fix:** keep actionable undo until dismissed or another cart operation supersedes it; otherwise provide a clearly communicated longer duration with pause on hover/focus and on hidden tabs. Preserve a persistent live region and move focus only when the user initiates it.
- **Confidence:** **Verified** timer behavior; **Reasoned** user impact.

### M-11 — Container lifecycle and persistence are disposable by design but not guarded

- **Location:** `Dockerfile`; `start-application-services.container.sh`; `start-sshd-and-app.sh`.
- **Description:** PostgreSQL initializes with `--auth=trust`; no named volume or external database is declared; backend and SSH/PostgreSQL run as background children while the script waits on one process. Port listening is treated as readiness, and migrations are not a release step.
- **Evidence:** startup script process/wait logic and image configuration.
- **Impact:** container replacement can lose all local order data; termination can bypass graceful cleanup of every child; a listening socket does not prove application readiness. Trust auth is especially dangerous if network binding changes later.
- **Severity:** **Medium** for the stated development environment, **High** if reused for real deployment.
- **Recommended fix:** label and enforce development-only use, use a named volume or separate PostgreSQL service with authenticated least-privilege credentials, add proper signal forwarding/reaping and graceful shutdown, and distinguish liveness from readiness. Do not solve this by adding more process logic to a production single container; separate services instead.
- **Confidence:** **Reasoned** operational behavior from scripts; no container run performed.

### L-01 — Absolute architecture claims are stale after the Docker change

- **Location:** `Project_Architecture_Document.md` §9.3; `CLAUDE.md` HEAD; README clone URL/roadmap.
- **Description:** PAD says no Dockerfile exists, CLAUDE records an older HEAD, and README still contains `<your-org>` plus a completed feature-test roadmap item.
- **Evidence:** documentation-to-code alignment table above.
- **Impact:** onboarding engineers can follow the wrong deployment model or assume the audit document was generated from current executable truth.
- **Severity:** **Low** individually, but operationally important around secrets and deployment.
- **Recommended fix:** reconcile all four documents in the same change as deployment conventions; replace HEAD equality claims with “reviewed at” metadata; remove completed roadmap entries and the placeholder clone URL. Link one canonical deployment guide rather than duplicating it.
- **Confidence:** **Verified**.

### L-02 — Unused infrastructure features enlarge build and review surface

- **Location:** `Cargo.toml` `laravel-rust` features; queue/cache documentation.
- **Description:** `redis` and `sqs` features are enabled although the POC uses database-backed queue/cache and defines no jobs. This is not a vulnerability, but it increases dependencies, compile work and the amount of beta API surface to review.
- **Evidence:** enabled features versus documented/observed application usage.
- **Impact:** slower builds and unnecessary dependency/attack surface in a stack-validation POC.
- **Severity:** **Low**.
- **Recommended fix:** confirm no transitive/runtime requirement depends on these features, then disable unused features and measure clean build/lockfile changes. Reintroduce them only with an implemented use case and deployment configuration.
- **Confidence:** **Verified** configuration; safe removal requires a build/test run.

### L-03 — Dependency update automation covers only GitHub Actions

- **Location:** `.github/dependabot.yml`.
- **Description:** the only configured ecosystem is `github-actions`; Cargo and npm manifests are not covered. The lockfiles improve reproducibility but do not provide update discovery or security-response workflow.
- **Evidence:** Dependabot configuration contains one update block.
- **Impact:** framework, Rust and frontend fixes rely on manual monitoring, especially important for beta Laravel Rust and network-exposed development tooling.
- **Severity:** **Low** process/dependency-health gap.
- **Recommended fix:** add grouped, cooled-down Cargo and npm update entries with a manageable cadence; add `cargo audit` and npm audit in CI with reviewed, time-bounded exceptions only. Include Docker base-image scanning and secret scanning. A green audit is evidence only for its database/date, not proof of no vulnerabilities.
- **Confidence:** **Verified**.

## 5. What is already strong

These are observed strengths, not generic recommendations:

1. **Appropriate architectural restraint.** Routes are wiring, handlers are small, models are typed and Inertia avoids a redundant API contract.
2. **Correct money representation at POC scale.** Integer cents and client-only formatting avoid binary floating-point money arithmetic.
3. **Server-authoritative pricing.** Cart display and checkout resolve current product prices rather than trusting hidden browser totals.
4. **Atomic relational writes.** Order and item creation share a transaction, and rejection occurs before order insertion.
5. **Durable snapshots.** Order items retain name and unit price after product deletion; tests cover both product deletion and order cascade.
6. **Useful backend behavior tests.** Invalid input, stock ceilings, missing products, empty carts, deleted products and persisted confirmation are exercised through observable responses/session/database state.
7. **Session-count efficiency.** `HandleInertiaRequests` sums session quantities directly; it does **not** re-run product resolution on every page. A potential global N+1 was therefore ruled out.
8. **Accessibility foundations.** Skip link, semantic tables/lists, labels, focus-visible styles, reduced-motion variants and explicit status/alert roles exist. The findings above address coordination and timing rather than claiming an inaccessible baseline.
9. **CI least privilege and concurrency control.** `contents: read` and workflow concurrency are present, and the current run is externally green.

## 6. Pre-mortem and missing regression scenarios

| Failure mode | Current protection | Residual risk and required test |
|---|---|---|
| Malformed name/email/quantity | Typed validation, max lengths, stock rules and database transaction | Add whitespace/normalization policy tests, scoped UI errors and direct SQL constraint tests |
| Two customers buy the last unit | Pre-insert stock comparison | Two independent sessions start checkout concurrently; exactly one may succeed once real inventory is required |
| Same checkout is retried | Submit processing state and cart clearing after success | Two concurrent requests with one key return one order; same key/different payload fails; lost response can be recovered |
| Product is deleted or repriced | Live lookup, rejection and snapshot persistence | Existing tests are good; add a batch-resolution test with mixed deleted/valid lines |
| Database write fails after earlier item | Transaction rollback | Existing rejection tests help; add injected failure during a later item insert and assert no attempt/order/items leak |
| Session save/response fails after order commit | None across the two systems | Idempotency record returns the original order on retry; never rely on distributed session/DB atomicity |
| Large catalog/cart | Typed queries but unbounded reads and per-line lookups | Query-count, payload-size and 95th-percentile latency budgets at agreed scale |
| Browser requests finish out of order | Local `pending` flags and global listeners | Rapid edits across two rows, navigation during undo, offline/error retry, stale response cannot overwrite newer state |
| Empty/null data | Empty catalog/cart/order-items states and no-image fallbacks | Browser tests for long names, missing images, zero stock and malformed persisted prototype/session state |
| Container starts on fresh infrastructure | Port wait only | Clean build, fresh DB, migration release, readiness, graceful termination and persistent-volume restart tests |

## 7. Recommended target architecture

### 7.1 Preserve the modular monolith

Do not introduce API gateways, microservices or an event bus to solve these problems. Keep one deployable Laravel Rust application and Inertia frontend, but make domain boundaries explicit:

```text
src/
├── http/
│   ├── handlers/store/       # HTTP extraction, policies, render/redirect only
│   ├── requests/             # Typed input + normalization
│   └── presenters/           # Explicit Inertia DTOs; no whole-model PII dumps
├── domain/
│   ├── catalog/              # Product queries, pricing rules
│   ├── cart/                 # Line normalization, quantities, cart repository
│   ├── inventory/            # Availability, reservations, stock commands
│   └── ordering/             # Checkout command, totals, status transitions
├── application/
│   ├── checkout_order.rs     # Idempotent transactional use case
│   └── release_reservations.rs
├── infrastructure/
│   ├── persistence/          # Batched typed queries/locking adapters
│   └── outbox/               # Durable post-commit side effects
└── support/                  # Money/newtypes, correlation IDs, observability
```

This is a target module map, not a demand to create layers for their own sake. Start by extracting `checkout_order` and batched product resolution; add repositories only where they make transaction/query semantics testable. Keep page-specific DTOs small and preserve `u64`/`i64` server-side boundaries. If IDs can exceed JavaScript’s safe integer range, serialize public identifiers as strings.

### 7.2 Idempotent, inventory-safe checkout sequence

1. Validate and normalize input; require an authenticated actor or explicitly scoped guest identity.
2. Authorize cart checkout and derive the attempt key from the client request. Reject key reuse with a different normalized payload.
3. Begin one database transaction with a correlation ID.
4. Load or create the checkout attempt using a unique constraint. If already complete, return its original order without repeating writes.
5. De-duplicate and sort product IDs to establish deterministic lock order. Batch-load products **for update** or execute conditional stock updates.
6. Validate availability using the selected inventory model. On any shortage, roll back/respond with line-specific conflicts; do not partially reserve silently.
7. Compute line and order totals using checked integer arithmetic and a single currency. Include real shipping/tax components only when modeled.
8. Insert order and item snapshots, complete the attempt, and write an outbox event in the same transaction. If the cart becomes database-backed, clear/close it in this transaction too.
9. Commit. Redirect to an authorized order route. A worker reads the outbox for receipts/analytics; retries never recreate the order.
10. Emit structured outcome logs/metrics with order/attempt/correlation IDs, never full email, tokens or cart PII.

For delayed payment, replace immediate decrement with reservations containing `expires_at`, `status` and a unique cart/attempt relationship. Define expiry, capture, cancellation and abandoned-cart behavior before coding.

### 7.3 Data additions

- `orders`: UUID/ULID `public_id` (unique), nullable `customer_id`, currency, explicit state, subtotal/shipping/tax/total as required, created timestamps; sequential internal ID may remain.
- `checkout_attempts`: actor/guest scope, idempotency key, request hash, state, resulting order, timestamps; unique scoped key.
- `inventory_reservations` **or** atomic stock decrement invariants, not an ambiguous mixture.
- `outbox_messages`: event ID, aggregate ID, type, schema version, payload with minimized PII, available/attempt timestamps.
- Checks for non-negative money/stock and positive quantities; indexes derived from actual query plans rather than added indiscriminately.

### 7.4 Authorization and privacy

- Policy-check every order read and mutation. Opaque IDs are defense-in-depth, not a substitute for policy.
- Return explicit order DTOs; mask email on shared receipts where full value is unnecessary.
- Define retention/deletion for guest PII and abandoned attempts. Avoid customer values in logs, analytics and browser persistence.
- Add rate limiting/abuse controls to public cart and checkout mutations, with a retry contract that respects idempotency.

### 7.5 Deployment target

- Multi-stage, locked Node/Cargo builds; minimal non-root runtime with only binary, migrations and versioned static assets.
- External managed/authenticated PostgreSQL for real environments; disposable Compose PostgreSQL plus named volume for development only.
- Runtime secrets from the platform; no `.env`, toolchain, database, SSH keys or host logs in build context/layers.
- Separate migration/release step, liveness `/up` and meaningful readiness, graceful shutdown, resource limits and restart policy.
- Structured logs, correlation/trace propagation, metrics for checkout outcomes, inventory conflicts, database latency, outbox backlog and worker retries.
- CI gates: backend format/lint/test/audit, frontend type/lint/unit/browser/a11y/build/audit, secret scan, container build/scan/smoke. Run browser tests against production assets as well as the dev server.

## 8. UI/UX critique

### What works

The bone/ink/oxide palette, Instrument Serif/Archivo pairing, local assets, manifest references and stamp motion form a recognizable identity. The catalog includes useful empty/no-result/sold-out/no-image states. Cart and confirmation use sensible two-column desktop structures, and focus/reduced-motion considerations are visible in source.

### Why the current pages feel weaker than the concept

1. **Everything has the same visual volume.** Two-pixel ink borders, hard shadows, dashed rules, badges and uppercase labels appear on headers, cards, controls, toasts and receipts. With few quiet surfaces, primary actions and product content do not dominate.
2. **The metaphor competes with shopping.** “Manifest”, “crate”, “waybill”, “field goods”, “packed” and “stamp” recur across labels. The theme is coherent, but common tasks require decoding brand language instead of scanning “Products”, “Cart”, “Order received” and “Total”.
3. **The layout is a conventional boxed grid beneath a small page header.** The catalog does not create a strong editorial entry point or use the strongest product story as a full-bleed visual moment. Product cards have equal weight regardless of inventory or merchandising intent.
4. **Microcopy is overused at 10–11 px with wide tracking.** It creates texture but reduces scan speed, especially on mobile and for low-vision users. Reserve mono labels for true metadata and use body-sized text for decisions.
5. **Repetition substitutes for information.** Product detail repeats price/unit price and availability in multiple panels while offering little material, dimension, care, delivery or returns evidence. The purchase panel should answer hesitation, not restate the same values.
6. **Motion decorates more than it explains.** Fade-rise on whole pages/cards and stamp effects do not clarify changes in quantity, stock, price or order state. Motion should preserve object constancy between catalog, cart and receipt.
7. **Some messages are theatrically inaccurate.** “Packed” and free-shipping promises are more consequential than visual taste; accurate state language is part of premium design.

## 9. Proposed UI/UX direction — “Modern field journal”

Keep the field-goods origin, but move from decorative paperwork to **quiet editorial utility**: tactile materials, confident product imagery, generous negative space, precise commerce information and one decisive accent.

### 9.1 Experience principles

- **Product first.** Image, name, price, availability and primary action occupy the strongest contrast/scale positions.
- **One dominant action per region.** “Add to cart” is solid; secondary actions are quiet text/outline; destructive actions are separated.
- **Metadata is quiet, not tiny.** Use 12–14 px mono only for SKU/stock/date; use 16–18 px body copy for descriptions and decisions.
- **Borders communicate structure, not decoration.** Remove hard shadows from routine cards. Use tonal surfaces and spacing; reserve a stamp treatment for a real status transition.
- **Tell the truth.** “Order received” until fulfillment records “Packed”; shipping/tax appear only when calculated.
- **Progressive brand expression.** Editorial hero and material storytelling carry the brand; checkout becomes exceptionally plain and reassuring.

### 9.2 Page redesign

**Catalog / home**

- Full-viewport opening composition: concise statement, one featured product/material story, large image with a scroll-driven crop/parallax transformation, and a direct “Shop the field edit” action.
- A compact category/availability bar with URL-backed search and filters. Show active filter chips and result count; avoid a separate heavy control box.
- Asymmetric editorial grid: one lead product spans two columns, remaining products use consistent image ratios and restrained information. On mobile, return to a predictable single/two-column rhythm rather than preserving decorative asymmetry.
- Product cards expose name, concise material/use line, price, honest stock and one add action. Quick add preserves scroll and gives line-specific feedback.

**Product detail**

- 7/5 desktop split between a real gallery and sticky purchase column; stacked on mobile with purchase action remaining reachable without covering content.
- Breadcrumb + product name + price + variants/quantity + availability + delivery/returns + add action appear before decorative metadata.
- Accordions for materials, dimensions, care and shipping; meaningful spec content replaces duplicated price panels.
- Use slug-based public URLs and SSR/metadata/social images when SEO becomes a requirement.

**Cart**

- Line list and a calm order summary. Each error belongs to its product; quantity updates show local pending state and cannot be overwritten by stale responses.
- Undo remains until dismissed/superseded. Stock changes explain the remedy (“Only 2 remain—update quantity”).
- Summary itemizes subtotal, shipping, tax and total only when real. Do not use a cosmetic free-shipping bar.
- Keep checkout as a distinct focused step rather than placing a long customer form beside line editing.

**Checkout**

- Short, linear sections with autocomplete, correct input types, inline validation and a review step. Explicit “Place test order” when running as a POC; “Pay” only with a real payment state.
- Disable repeat submission for usability and enforce server idempotency for correctness.
- Preserve entered data on failure and focus an error summary linked to fields.

**Confirmation**

- “Order received” with real reference, masked contact detail and accurate status timeline.
- Receipt lines remain snapshots; deleted products do not break the page.
- Authenticated order history and guest receipt recovery replace sequential public URLs.

### 9.3 Motion and accessibility specification

- Hero: masked/staggered copy and media entrance; one scroll-linked image crop/scale, driven by real scroll progress and disabled under reduced motion.
- Catalog→cart: 160–240 ms opacity/transform transitions, shared product thumbnail where supported, cart badge update plus persistent status announcement. Avoid layout shifts and large perpetual background animation.
- Drawers/toasts/accordions: animate enter **and** exit, keep focus stable/trapped only in true modal contexts, restore focus to trigger, support Escape and keyboard operation.
- Maintain WCAG 2.2 AA targets: visible focus, 44 px pointer targets where applicable, text contrast, no information by color alone, zoom/reflow at 320 CSS px and 400%, reduced motion, and manual VoiceOver/NVDA verification.
- Use a persistent live-region host rather than inserting competing nested live regions. Pause or remove actionable timeouts.

### 9.4 Suggested token direction

| Role | Direction | Usage |
|---|---|---|
| Canvas | warm chalk `#F5F2EB` | Main ground; large quiet regions |
| Ink | deep green-black `#17201B` | Body text and primary action |
| Muted | `#59625B` | Secondary copy; verify contrast on every surface |
| Accent | dark oxide `#963B24` | Text/action accent; bright oxide may be decorative only |
| Surface | `#E8E3D8` | Alternating editorial bands, not every card |
| Success | `#28563D` | Real availability/order states with text/icon |
| Type | Instrument Serif + Archivo + restrained mono | Large expressive display, highly legible body, sparse metadata |

These are design candidates, not certified contrast combinations; run automated and manual checks on actual foreground/background/size pairs.

## 10. Remediation sequence

| Stage | Outcome | Work items | Exit evidence |
|---|---|---|---|
| **0 — Contain** | No secret/local-data distribution | C-01; inventory/rotate if needed; tighten ignore rules; remove SSH from runtime; mark dev images | Secret/image scan reviewed; clean context contains no environment/database files |
| **1 — Make artifacts real** | Clean clone can build/run repeatably | H-02, M-11, L-01; multi-stage build, migration release, smoke test | CI builds image from clean checkout and passes fresh-DB journey + graceful restart |
| **2 — Protect orders** | One authorized, idempotent, inventory-safe order per attempt | H-01, H-03, H-04, M-06 | Authorization/enumeration, concurrent same-key and last-unit tests pass |
| **3 — Repair interaction state** | One intent produces one predictable visible/server mutation | M-01, M-02, M-03, M-09, M-10 | Fake-timer + Playwright race suite, keyboard and live-region review pass |
| **4 — Scale deliberately** | Bounded queries and truthful DTOs | M-04, M-05; batch/paginate; explicit presenters | Query-count/payload budgets at agreed catalog/cart sizes |
| **5 — Recompose the experience** | Product-led, accurate, accessible storefront | M-07 and Section 9; content model, responsive layouts, SSR/SEO if needed | Usability tasks, responsive visual suite, axe + manual AT review |
| **6 — Operate and maintain** | Observable, updateable system | L-02, L-03; outbox/metrics/audits | Dashboards/alerts and dependency response workflow exercised |

Effort should be estimated after choosing the guest/auth and inventory models; those decisions materially change schema and test scope.

## 11. Verification ledger

| Check | Method | Result |
|---|---|---|
| Reviewed identity | GitHub commit/tree API | **Verified:** `43075fd95c58ef581990bf9561b3f6b8ca4ef143` |
| Backend CI | Public workflow jobs API | **Verified externally:** Rust format/lint/test steps successful at reviewed commit |
| Frontend CI | Public workflow jobs API | **Verified externally:** typecheck/lint-format/build successful at reviewed commit |
| Route/model/migration alignment | Full source inspection of listed files | **Verified:** alignment and exceptions recorded in §3 |
| Cart/checkout query and transaction paths | Handler inspection | **Verified:** per-line lookups, live checks, transaction boundaries |
| Browser race behavior | Code-path analysis only | **Reasoned:** M-01/M-02/M-09 need supplied regression scenarios |
| Docker clean build/runtime | Build/start script inspection only | **Reasoned:** H-02/M-11 require a real container run |
| Secret values | Not read/reproduced | **Unverifiable:** validity/reuse; exposure path itself is verified |
| WCAG/usability | Heuristic source review only | **Reasoned:** automated/manual browser and AT testing still required |
| Repository tests/audits run locally | Not run in this environment | **Unverifiable locally:** use project commands and add the gates in §10 |

## 12. Bottom line

The project already proves the stack choice effectively. Its next maturity step is not more abstraction or more visual ornament. It is to make the operational artifact reproducible, customer data private, order creation retry-safe, inventory semantics explicit, and every interface promise traceable to real state. A quieter, product-led redesign will look more premium **and** expose fewer misleading interactions.
