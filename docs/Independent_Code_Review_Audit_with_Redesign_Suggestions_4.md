# Crate & Cargo — Codebase, Architecture & UI/UX Audit

**Review target:** `nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust`  
**Reviewed revision:** `main` at `08b40146d7d566088a9e0ce92e717ac4fc9fa8a1` (2026-12-28)  
**Live site inspected:** `https://crate-cargo.jesspete.shop/`  
**Report type:** Mode C audit/review; no upstream source was modified  
**Overall assessment:** **Strong POC engineering, not production-ready. The highest-value next move is to secure checkout/receipt semantics and deployment lifecycle, then add a real editorial motion system rather than more surface decoration.**

---

## 1. Executive summary

Crate & Cargo is substantially better engineered than a typical storefront proof of concept. The current implementation uses integer minor units for money, typed Laravel Rust models, database-backed carts, row-lock serialization, batched product reads, conditional stock decrements in stable product order, transactional order/item writes, snapshot order lines, session-or-owner receipt authorization, self-hosted fonts, SSR metadata, and CI with Rust, TypeScript, Playwright, SSR and axe checks. Those are sound foundations and should be preserved.

The audit found **0 Critical, 4 High, 13 Medium, and 4 Low findings**, plus 3 informational notes. No finding is inflated by treating an explicitly accepted POC boundary as an implementation bug. Conversely, documented limitations are still identified as **production blockers** where relevant.

### Release recommendation

- **Disposable public POC:** reasonable to continue operating with the existing honest demo copy, provided order/account loss on container recreation is acceptable and clearly understood.
- **Production commerce:** **do not release** until idempotency is actor-bound, receipt access is capability-safe, persistent PostgreSQL is external to the disposable container, proxy trust is restricted, startup/SSR health is deterministic, and the High findings have regression tests.
- **Design:** the current visual system is coherent but not yet aspirational. Its problem is not simply a lack of gradients or shadows. It has a static information architecture—hero, filters, product grid—with little product storytelling, scroll choreography, editorial pacing, or distinctive interaction beyond entrance effects.

### Highest-priority actions

1. Bind checkout idempotency to an actor and request fingerprint; never return another actor's order; stop serializing the key to receipt props; handle cross-session unique collisions.
2. Make container startup honor `INERTIA_SSR` from the actual environment, supervise/restart SSR with the backend, and fail readiness when required SSR is degraded.
3. Move PostgreSQL data to durable managed storage or a real persistent volume; keep disposable containers disposable.
4. Rebuild `Project_Architecture_Document.md` and `CLAUDE.md` from executable truth. Their session-cart/advisory-stock/no-auth instructions now contradict the code.
5. Replace the static landing-page sequence with a restrained, reduced-motion-safe product narrative; keep shopping and checkout immediately accessible.

---

## 2. Review basis and verification ledger

### What was inspected

Primary GitHub/raw source was reviewed for the revision above, including:

- `AGENTS.md`, `CLAUDE.md`, `README.md`, `Project_Architecture_Document.md`
- `Cargo.toml`, `package.json`, CI and Dependabot configuration
- application setup, middleware, routes, auth/catalog/cart/checkout handlers
- models and all custom migration families relevant to products, carts, orders, constraints and ownership
- backend cart/checkout tests and Playwright store/race/SSR/accessibility specs
- frontend layout, catalog, product, cart, checkout and shared craft/token code
- host/container startup scripts and both Dockerfiles

The live catalog, two product pages, cart, checkout, login, registration, `/orders`, and a nonexistent route were fetched through the public URL. `/orders` led to the sign-in experience for an unauthenticated fetch. Live catalog/product HTML contained server-rendered content and product-specific metadata/titles. No account was created, no cart/order mutation was sent, and no cross-session or malicious input was attempted against the public demo.

### Verification limits

A local git clone, Rust/Node toolchain execution against the upstream repository, PostgreSQL, and an interactive browser renderer were not available in this workspace. This review therefore used GitHub's immutable revision/API and raw source plus live HTTP extraction. **No upstream test, lint, build, visual viewport, screen-reader, Lighthouse, or concurrency execution is claimed.** JSX extraction omitted some markup, so visual findings rely on the available live DOM, source styles/components and design tokens rather than a claimed screenshot review.

### Confidence vocabulary

- **Verified:** directly observed in source or fetched live content at the reviewed revision.
- **Reasoned:** concrete control/data-flow inference from source; requires the proposed regression test or deployment check to confirm at runtime.
- **Assumed:** dependent on an explicitly stated deployment/runtime assumption.

| Check | Method | Result |
|---|---|---|
| Revision identity | GitHub commits API | **Verified:** `08b40146…` |
| Document-to-code alignment | Compared four guidance documents with routes, models, handlers and migrations | **Verified:** major drift exists |
| Cart/checkout transaction design | Read handlers, schema and feature tests | **Verified:** strong baseline; edge cases below remain |
| Public read/auth routes | Live HTTP extraction | **Verified:** catalog/product SSR content present; guest `/orders` reaches login |
| Reported “79 tests / 24 specs” | Read repository claims and test inventory | **Verified as repository claims, not executed here** |
| WCAG, responsive rendering, visual performance | No interactive browser available | **Unverifiable here; do not infer full compliance from the axe smoke suite** |
| Runtime reproduction of findings | Not executed against public state | **Reasoned where noted; regression tests supplied conceptually** |

---

## 3. Architecture understanding validated against code

### Current, actual architecture

The implementation is a **modular monolith with server-driven React pages**, not an API-backed SPA:

1. Axum/Tokio through Laravel Rust receives web routes.
2. Typed route-model binding resolves products by slug and orders by numeric ID.
3. Inertia handlers render React pages and shared props; SSR is available through a separate Node process.
4. A `carts` row keyed by session is the lock anchor; `cart_items` holds quantities.
5. Cart mutations lock the cart row inside a transaction. Login re-keys the guest cart after session regeneration.
6. Checkout locks the same cart, resolves live products, computes snapshots/totals in cents, conditionally decrements stock by ascending product ID, writes order/items, and deletes cart lines in one transaction.
7. A nullable unique `orders.idempotency_key` maps same-session retries to an existing order.
8. Receipts authorize either the session's `placed_order_id` or the authenticated `orders.user_id` owner.
9. Signed-in order history batches item reads, avoiding N+1 queries but currently loading all history.
10. React/Tailwind provides the storefront, native-dialog cart drawer, toasts, steppers, auth and order pages.

### Where the documents align

- Money is integer cents in Rust/PostgreSQL and formatted in the client.
- Product route keys are slugs.
- Order items are snapshots and survive product deletion.
- Tailwind v4 is CSS-first with self-hosted fonts.
- Inertia is the frontend bridge; no parallel REST/GraphQL page API exists.
- Forward-only migrations and feature/browser tests are established conventions.

### Where they do not align

`CLAUDE.md` and the supposedly “DEFINITIVE, PRODUCTION-LOCKED” architecture document still specify a session-array cart, advisory stock that is never decremented, no authentication, guessable receipts, 56 tests, older fonts/colors, and no Dockerfile. `README.md` mixes old and new states: its opening still says “session cart” and “before authentication,” its migration summary lists only the original three tables, and its project-status section says auth/SSR tiers have not started even though its feature/route/test sections describe them as complete. `AGENTS.md` also retains stale “no authentication” domain text and older test totals in places.

This is not harmless prose drift: an agent following those documents could remove stock decrements, reintroduce session-cart writes, or duplicate authentication.

---

## 4. Findings by severity

## High

### F-01 — Idempotency is a global receipt capability rather than an actor-scoped retry mechanism

- **Location:** `src/http/handlers/store/checkout.rs` — `CheckoutInput`, `store`, `show`; `src/models/order.rs`; `database/migrations/2026_12_24_000002_add_idempotency_key_to_orders.rs`
- **Description:** `store` queries `Order::idempotency_key` globally before checking whether the found order belongs to the current user/session. It then returns `Placed(order)`, writes that order ID into the caller's `placed_order_id`, and redirects to the receipt. The key is also a normal serialized `Order` field; omitting it from the TypeScript interface does not remove it from the actual Inertia JSON. A key obtained from a receipt payload can therefore act as a bearer capability in another session. Separately, two different sessions using the same previously unused key can both miss the initial lookup; one can then hit the unique constraint, which this path does not translate into a re-query/retry response.
- **Evidence:** The early return is `CheckoutOutcome::Placed(order)` for any matching key; the success branch executes `session.put(PLACED_ORDER_KEY, order.id)`. `show` trusts that marker. The model does not `#[serde(skip)]` the key. Existing tests cover sequential same-session retry, not cross-session replay or simultaneous same-key requests.
- **Impact:** Receipt confidentiality depends on secrecy of a value unnecessarily sent to clients; cross-session retries can produce a server error rather than an idempotent result. Request details can also change on replay without detection because no request fingerprint is compared.
- **Severity:** **High**
- **Recommended fix:** Introduce a `checkout_attempts` record keyed by `(actor_scope, actor_id, key)` with `request_hash`, `order_id`, state and expiry. Derive actor scope from authenticated user or a server-owned session identifier. On replay, require the same actor and same normalized request/cart fingerprint; return a conflict for a different payload. Catch unique violation, rollback that attempt, then re-read and authorize. Mark the key `#[serde(skip)]` or use dedicated receipt DTOs. Keep order authorization independent of idempotency success.
- **Required regressions:** (a) session B replays A's key → no name/email/receipt access and no marker grant; (b) two concurrent sessions race one key → deterministic conflict/result, never 500 or duplicate; (c) same actor/key with changed name/cart → 409-style validation conflict; (d) receipt props do not contain the key.
- **Confidence:** **Reasoned** from complete control flow; do not exploit the public site to validate it.

### F-02 — The clean Docker image ignores its own `INERTIA_SSR=true` environment setting

- **Location:** `Dockerfile`; `docker/start-application-services.container.sh` — “Inertia SSR server” step
- **Description:** The image sets `ENV INERTIA_SSR=true` and comments that this enables SSR. The startup script instead tests only `grep -q "^INERTIA_SSR=true" "$APP_DIR/.env"`. A clean multi-stage image has `.env.example`, not `.env`; environment-only configuration therefore skips SSR.
- **Evidence:** The condition reads a file while the Dockerfile supplies an environment variable. The script explicitly says `.env` is not sourced. CI starts `node bootstrap/ssr/app.js` directly, so its SSR gate does not exercise this container branch.
- **Impact:** A clean deployment can silently fall back to client rendering on every page, weakening first-render content and the stated SEO behavior while appearing healthy.
- **Severity:** **High** for the documented container deployment path.
- **Recommended fix:** Test `${INERTIA_SSR:-false}` directly, validate the bundle exists, start SSR before the backend, and expose a `/ready` check that fails when required SSR is unavailable. Add a clean-image smoke test with no `.env` file and JavaScript disabled.
- **Confidence:** **Verified** configuration mismatch; live process outcome not inspected.

### F-03 — Orders, accounts and sessions are stored in a disposable container filesystem

- **Location:** `Dockerfile`; `docker/start-application-services.container.sh`; `README.md` — “Container recovery”
- **Description:** PostgreSQL data lives under `/app/.../.toolchain/pgdata`; recreation restores the image snapshot. The documentation explicitly says post-image orders and sessions are lost. Account rows are equally at risk even though the quoted paragraph emphasizes orders/sessions.
- **Evidence:** Embedded PostgreSQL is initialized inside the application directory. No durable application database architecture is defined; the README describes restoring source after rollback rather than restoring durable data.
- **Impact:** Irreversible customer/order/account loss during normal container recreation. Backups, point-in-time recovery, migration rollback planning and availability are undefined.
- **Severity:** **High** and a production blocker; intentionally tolerated only for a disposable POC.
- **Recommended fix:** Use managed PostgreSQL or a separately lifecycle-managed database with encrypted durable volumes, automated backups, restore drills and migration backups. Never use image snapshots as database backups. Make retention/loss copy explicit on the demo if this remains unchanged.
- **Confidence:** **Verified** as documented behavior.

### F-04 — “Source-of-truth” architecture and agent documents contradict implemented invariants

- **Location:** `CLAUDE.md`; `Project_Architecture_Document.md`; stale sections of `README.md` and `AGENTS.md`
- **Description:** Guidance alternately requires and forbids the current cart, stock, auth, receipt, design and deployment behavior.
- **Evidence:** The architecture document ADR-003/004 requires session carts and no stock decrement; current `cart.rs` uses database rows and `checkout.rs` decrements stock. It says no Dockerfile while two exist. Current routes include auth and order history.
- **Impact:** High probability of well-intentioned regressions, incorrect fixes, misleading onboarding and invalid audit conclusions.
- **Severity:** **High** maintainability/change-management risk.
- **Recommended fix:** Generate route/schema/test inventories from code where possible; mark historical plans immutable and dated; rewrite the PAD around current ADRs; make one document authoritative and link others rather than duplicating facts. Add a docs consistency check for key invariants and counts.
- **Confidence:** **Verified**

## Medium

### F-05 — Wildcard proxy trust makes IP/host-derived behavior deployment-dependent

- **Location:** `src/app.rs` — `.trust_proxies(["*"])`; auth/checkout throttling
- **Description:** Every hop is trusted for forwarded scheme/host/client information. This solves the tunnel redirect problem but also trusts spoofed headers if the origin can be reached directly or another proxy path is added.
- **Evidence:** Repository guidance says throttles use forwarded client IP and redirects use forwarded scheme/host. There is no source-level allowlist.
- **Impact:** Potential throttle bypass, incorrect absolute URLs, or host-related redirect/link poisoning when the origin is not strictly private.
- **Severity:** **Medium**, potentially High under a publicly reachable origin.
- **Recommended fix:** Restrict origin ingress to cloudflared/firewall rules and configure only actual proxy IPs/CIDRs. Validate allowed hosts. Add direct-origin spoofed-header integration tests.
- **Confidence:** **Reasoned**, conditional on network reachability (**Assumed** exposure not tested).

### F-06 — Legacy cart import forgets the source before durable completion

- **Location:** `src/http/handlers/store/cart.rs` — `import_session_cart`
- **Description:** The function calls `session.forget(CART_KEY)` before iterating and inserting legacy lines. The multi-line import is not wrapped in one transaction.
- **Evidence:** Any subsequent query/insert error returns early after the session copy has been forgotten; earlier inserts may remain.
- **Impact:** Partial or complete cart loss on a transient database failure during the one-time migration.
- **Severity:** **Medium** data-integrity edge case.
- **Recommended fix:** Lock the cart, insert/merge all valid lines in one transaction, and clear the legacy key only after commit. Make retries idempotent through the existing unique line key.
- **Confidence:** **Reasoned** failure path; **Verified** operation order.

### F-07 — Restoring an existing line at zero live stock can write quantity zero

- **Location:** `src/http/handlers/store/cart.rs` — `restore`; cart quantity CHECK migration
- **Description:** `quantity = min(stock, 99, input.quantity)` becomes zero when stock is zero. The `Some(mut line)` branch still executes `update!(line { quantity })`; only line creation is guarded by `quantity > 0`.
- **Evidence:** `cart_items_quantity_range` requires `1..=99`. Tests cover clamping to two and updating an existing in-stock line, not existing-line restore at zero stock.
- **Impact:** Database constraint error/server error instead of an honest sold-out state or harmless removal.
- **Severity:** **Medium** edge-case correctness.
- **Recommended fix:** If clamped quantity is zero, delete the existing line or reject with a field error inside the same transaction; add both existing and absent-line zero-stock tests.
- **Confidence:** **Reasoned**, directly supported by source and schema.

### F-08 — A guest session can retain only its most recent receipt

- **Location:** `src/http/handlers/store/checkout.rs` — `PLACED_ORDER_KEY`, success branch, `show`
- **Description:** Every placement overwrites one scalar `placed_order_id`.
- **Evidence:** After a guest places order B, order A no longer matches the marker and has no `user_id` owner, so A returns 404 even in the original session.
- **Impact:** A legitimate guest loses access to earlier confirmation pages after another purchase.
- **Severity:** **Medium** core guest-journey correctness.
- **Recommended fix:** Prefer a random public receipt ID plus a server-side guest-order grant set, or attach guest orders to an account on later login with explicit semantics. A bounded session set is a minimal POC fix; opaque IDs alone are not a substitute for authorization.
- **Confidence:** **Reasoned**; add a two-order guest regression.

### F-09 — Registration names lack the control-character defense already used at checkout

- **Location:** `src/http/handlers/auth.rs` — `SignUp.name`
- **Description:** Registration validates only required/max length. Checkout explicitly rejects `Cc`/`Cf` characters because PostgreSQL text rejects NUL and invisible formatting characters are misleading.
- **Evidence:** The two input DTOs use different rules for the same class of persisted display name.
- **Impact:** NUL can reach insertion as a server error; bidi/invisible controls can create deceptive account display names.
- **Severity:** **Medium** input validation.
- **Recommended fix:** Share a validated display-name rule/value object across registration and checkout; normalize only where semantics permit, and test NUL, C1 and bidi controls.
- **Confidence:** **Reasoned** based on the project's own documented PostgreSQL behavior.

### F-10 — Registration is not throttled

- **Location:** `src/routes/web.rs`; `src/http/handlers/auth.rs` — `register`
- **Description:** Login and checkout have explicit throttles; account creation has none.
- **Evidence:** `register` hashes a password and inserts a user on every valid request, with no route/handler limit visible.
- **Impact:** Cheap automated account creation and password-hash resource consumption on a public deployment.
- **Severity:** **Medium** abuse resistance for production; accepted POC hardening gap.
- **Recommended fix:** Add IP plus normalized-email throttles with bounded backoff, generic abuse responses, monitoring, and email verification before privileged capabilities. Do not rely on CAPTCHA as the only control.
- **Confidence:** **Verified** absence in application routes/handler; framework-global limits were not independently established.

### F-11 — Order history is unbounded and its principal filter lacks an explicit index

- **Location:** `src/http/handlers/store/checkout.rs` — `index`; `2026_12_28_000001_add_user_id_to_orders.rs`; `products.rs` — `index`
- **Description:** History loads every order for a user and every item for those orders before reducing in memory. `user_id` is added as a foreign key without an explicit composite history index. The catalog likewise loads all products for client filtering.
- **Evidence:** Both handlers call `.get()` without pagination. The order-item migration explicitly indexes `order_id`; the user migration does not similarly index `user_id`.
- **Impact:** Growing memory/latency and likely sequential scans as accounts/history/catalog grow.
- **Severity:** **Medium** scalability.
- **Recommended fix:** Keyset-paginate orders by `(id, cursor)`, aggregate unit counts in SQL or fetch only the current page, and add an index matching `user_id + descending id`. Paginate/server-query the catalog when it outgrows the intentionally small six-item POC.
- **Confidence:** **Verified** query shape/schema; query plans **Unverifiable** without PostgreSQL `EXPLAIN`.

### F-12 — Cart/session data has no retention or lifecycle policy

- **Location:** cart/session migrations; `current_cart`, `resolve`; worker configuration
- **Description:** Carts are keyed by session but have no expiry field or reaper. Expired sessions can leave carts/lines indefinitely. Cart product IDs deliberately have no FK and rely on read-time stale pruning, so abandoned stale lines need not be cleaned.
- **Evidence:** No scheduled cleanup path or TTL columns appear in the reviewed cart code/migrations; no custom jobs exist.
- **Impact:** Unbounded operational data growth and avoidable stale state.
- **Severity:** **Medium** at real scale.
- **Recommended fix:** Add `last_activity_at`/expiry, a bounded scheduled cleanup job with batch limits, and metrics. Consider `product_id` FK with cascade for carts while retaining nullable snapshot FKs on order items.
- **Confidence:** **Verified** in reviewed application scope.

### F-13 — Deep-linked catalog filters are not represented in SSR and do not scale with catalog size

- **Location:** `resources/js/pages/Store/Index.tsx`; `src/http/handlers/store/products.rs`
- **Description:** SSR always renders defaults/all products; only after mount does `filtersFromUrl` apply `q`, `sort`, and `stock`. Filtering and sorting are client-side over the full product payload.
- **Evidence:** Initial state is always `DEFAULTS`; a mount effect updates it. The Rust index takes no query input.
- **Impact:** Filtered shared links can flash the wrong result set/count, and every catalog growth increases HTML/props/download/work regardless of the view.
- **Severity:** **Medium** UX/scalability beyond six products.
- **Recommended fix:** Parse a typed query DTO in Rust, validate it, query/paginate server-side, and pass normalized filters plus result metadata to the page. Keep instant client refinement only as an optimization over SSR-correct state.
- **Confidence:** **Verified**

### F-14 — Several primary pages lack an H1 and useful route-specific head policy

- **Location:** `resources/js/pages/Store/Show.tsx`, auth pages and other non-catalog pages; `src/app.rs` head defaults
- **Description:** Product and auth page headings are H2s while the persistent layout provides no H1. Live auth/cart/checkout titles resolve generically to “Crate & Cargo,” unlike the polished catalog/product metadata. Private/auth routes do not define explicit route-level noindex policy in their handlers.
- **Evidence:** The catalog has the sole clear page H1 in reviewed landing code; product/auth source uses `h2`. Live product title is specific, while login/register/cart/checkout are generic.
- **Impact:** Weaker document structure, screen-reader orientation and search/social metadata; utility/private pages may be indexed as thin duplicate shells depending on framework defaults.
- **Severity:** **Medium** accessibility/SEO.
- **Recommended fix:** One descriptive H1 per page, route-specific titles/descriptions, and explicit `noindex,follow` for cart/checkout/account/auth as appropriate. Add SSR assertions for every route, not only catalog/product/404.
- **Confidence:** **Verified** source/live markup; indexing outcome depends on crawler behavior.

### F-15 — Tests leave the most important claims partially unproven

- **Location:** `tests/checkout.rs` — last-unit and idempotency tests; `e2e/store.spec.ts` — double-click; `e2e/a11y-smoke.spec.ts`
- **Description:** The backend last-unit test runs session A then session B sequentially, not concurrently. The browser double-click does not assert that two checkout requests reached the server, so UI processing/disabled behavior alone could satisfy it. Axe discards all violations below serious/critical, although moderate findings can still map to WCAG AA. Only empty/default states on five pages are scanned.
- **Evidence:** No `tokio::join!` in the last-unit test (unlike the parallel-add test), no POST count in the double-click spec, and an explicit severity filter in axe.
- **Impact:** Oversell/idempotency and WCAG claims can appear stronger than their executable evidence.
- **Severity:** **Medium** test quality.
- **Recommended fix:** Use independent sessions plus a barrier/`tokio::join!` for stock and same-key races; assert DB invariants and responses. Count network attempts separately from UI prevention. Assert all `wcag2a/2aa/21aa/22aa` violations and cover open drawer, errors, long names, mobile, keyboard and authenticated/order states. Add WebKit/Firefox projects and manual assistive-technology passes.
- **Confidence:** **Verified** test logic; not a claim that the underlying stock algorithm fails.

### F-16 — Dependency and image supply-chain coverage is incomplete

- **Location:** `.github/dependabot.yml`; `Dockerfile`; `Dockerfile.ssh`; CI
- **Description:** Dependabot configures only GitHub Actions, not Cargo, npm or Docker. Runtime base images are mutable tags; Node is downloaded without a checked-in checksum/signature verification step; the SSH image installs unversioned global browser tooling. CI does not show `cargo audit`, npm audit/OSV, image scanning or SBOM generation.
- **Evidence:** Direct configuration/source inspection.
- **Impact:** Vulnerable or non-reproducible dependencies can enter without an explicit detection gate; debug/SSH/browser tooling enlarges the deployed image's attack surface.
- **Severity:** **Medium** production supply-chain risk.
- **Recommended fix:** Enable Cargo/npm/Docker updates, use OSV-Scanner or equivalent plus `cargo audit`, pin image digests and verify Node checksums, generate an SBOM/provenance, and keep SSH/Playwright in a separate non-production debug image.
- **Confidence:** **Verified** configuration gap; no vulnerability is claimed without a scan.

### F-17 — SSR is not managed as one supervised lifecycle with the backend

- **Location:** `start_application_services.sh`; `docker/start-application-services.container.sh`; container recovery documentation
- **Description:** The host restart script manages only PostgreSQL/backend. The container script starts SSR with `setsid`, but its cleanup step targets only backend/PostgreSQL ports. Rebuilding assets and restarting the backend can leave an old SSR process serving old component code; invoking the container script again can attempt a second listener. SSR failure is logged as non-fatal without a dedicated readiness signal.
- **Evidence:** Startup/cleanup port lists omit `13714`; documentation separately notes that the backend probes SSR once and caches the Vite manifest.
- **Impact:** Stale SSR/client bundles, hydration inconsistencies, silent CSR fallback and uncertain restart state.
- **Severity:** **Medium** deployment reliability.
- **Recommended fix:** Use a real supervisor or separate versioned SSR/backend services with health checks and rolling deployment. At minimum manage PID files/ports for all three processes, restart SSR before backend, and check served bundle/version identity.
- **Confidence:** **Reasoned** lifecycle failure from **Verified** script behavior.

## Low

### F-18 — Drawer fallback image uses an empty URL

- **Location:** `resources/js/components/CrateDrawer.tsx` — cart line image
- **Description:** A missing product image becomes `src=""` rather than the existing `ProductImage` hatch fallback.
- **Evidence:** JSX extraction shows `item.image_url ?? ''`; `ProductImage` already implements the correct no-image behavior elsewhere.
- **Impact:** Broken-image UI and, depending on browser, an unnecessary request for the current document when an image-less line is shown.
- **Severity:** **Low** in the current seeded catalog, higher if image-less products return.
- **Recommended fix:** Reuse `ProductImage` or render a local fallback element; never use an empty URL as an image placeholder. Add drawer/cart no-image E2E coverage.
- **Confidence:** **Verified** source pattern; browser request behavior not executed.

### F-19 — Product craft content is a slug-keyed frontend side channel

- **Location:** `resources/js/lib/catalog-craft.ts`
- **Description:** Blurbs, facts, colors and ink live in a hard-coded map keyed by slug, with a generic fallback.
- **Evidence:** The file itself labels this illustrative and calls for server props later.
- **Impact:** New/renamed products silently lose content and color intent; editorial facts can drift from catalog data; frontend changes require deployment for content edits.
- **Severity:** **Low** for six fixed POC products; Medium before admin/CMS growth.
- **Recommended fix:** Move authored facts and design metadata into typed catalog fields or a validated CMS schema, with explicit accessible foreground/background pairs and fallback behavior.
- **Confidence:** **Verified**

### F-20 — SEO description truncation does not implement its word-boundary claim

- **Location:** `src/http/handlers/store/products.rs` — `truncate_description`, SEO price conversion
- **Description:** The function chooses a UTF-8 character boundary, not a word boundary, despite its comment. The nearby “lossless i64→f64 widening” comment is not mathematically true above `2^53`; ordinary store prices are unaffected.
- **Evidence:** Direct source inspection.
- **Impact:** Possible mid-word search snippets and misleading maintenance guidance; no realistic POC monetary rounding issue.
- **Severity:** **Low**
- **Recommended fix:** Truncate by character count at the last whitespace before the budget, add Unicode tests, and use a decimal string/exact minor-unit representation for structured data if supported.
- **Confidence:** **Verified**

### F-21 — One design token remains from the superseded palette

- **Location:** `resources/js/app.tsx` — Inertia progress color
- **Description:** Progress uses `#B33A1A` (old oxide) while the current documented accent is sun `#F4BF2A`.
- **Evidence:** Direct source/design-token comparison.
- **Impact:** Small but avoidable visual inconsistency in the most visible navigation feedback.
- **Severity:** **Low**
- **Recommended fix:** Read the active design token or update to the current token value; add a lightweight token-ownership convention.
- **Confidence:** **Verified**

## Informational

### I-01 — Existing strengths worth preserving

Conditional stock updates, stable lock ordering, cart row locking, integer cents, snapshot order items, unique line constraints, serialized credential fields, route-model binding, SSR product schema, local fonts/images, native dialog, honest stock/demo copy, and real CI are all good decisions. A redesign should not replace this with a heavier microservice or client-only architecture.

### I-02 — Accepted POC exclusions remain explicit scope decisions

Payments, stock reservation/expiration, admin CRUD, password reset, email verification and email receipts are not implemented. They are not counted as hidden defects. They become production requirements, with payment webhooks requiring their own actor-independent idempotency and signature verification design.

### I-03 — Do not equate automated checks with design quality or full accessibility

Axe, SSR assertions and responsive E2E checks are useful floors. They do not measure narrative quality, perceived motion polish, cumulative layout shift, actual screen-reader workflow, keyboard discoverability in every state, or cross-browser rendering. Those need explicit review and budgets.

---

## 5. UI/UX critique of the current public storefront

### What works

- Navy/bone/sun is recognizable and more ownable than a generic purple-gradient storefront.
- Big Shoulders plus Instrument Sans gives the loading-dock idea a clear typographic voice.
- Live stock, sold-out labels, result counts, empty states and honest demo language avoid deceptive commerce theater.
- Native dialog, focus-visible rings, reduced-motion guards, keyboard-preserving steppers and inline Undo show interaction care.
- Local imagery and self-hosted fonts avoid a fragile third-party visual dependency.

### Why it still feels flat

| Observation | Evidence | UX consequence | Design response |
|---|---|---|---|
| The landing page is one static stage followed immediately by utilities and cards | `Index.tsx`: hero, “Shop the crate,” search/sort/stock, grid | The brand is introduced but never develops a story or desire | Add three concise product-led chapters before the full catalog, while retaining a direct “Shop all six” route |
| The hero is approximately `34rem`, not a full-viewport cinematic scene | Hero layout classes | It behaves like a conventional banner, not a product moment | Use a `100svh` stage with layered image/mask/typography and one obvious scroll transformation |
| Motion is explicitly entrance-only | `resources/css/app.css` tokens/comments | Nothing responds to the reader's progress; products never change state or relationship | Add scroll-scrubbed scale/clip/mask and a structural convergence scene, not more fade-ups |
| Product facts are short side-channel rows | `catalog-craft.ts`, product Show page | Specifications exist but do not create tactile understanding | Turn real facts into annotated close-ups and comparison views; never invent sustainability or shipping claims |
| The catalog carries the entire discovery burden | Six tiles plus basic query/sort/stock controls | The experience moves from brand slogan straight to utility | Add a featured-object story and guided exploration; keep filters fast and URL-addressable |
| Deep-linked filters settle only after hydration | Mount-only URL parsing | A small but perceptible state correction undermines polish | SSR the filtered view and animate subsequent list updates with layout-aware transitions |
| Auth and utility pages reuse a centered narrow form with generic metadata | Auth source/live titles | The visual system becomes purely functional outside the catalog | Add consistent editorial framing, clear account benefits and route-specific titles without decorative clutter |
| The footer is only a demo disclaimer | `StoreLayout.tsx` | The journey ends abruptly | Add concise real navigation: goods, account/orders, demo limitations, stack/source; do not invent support or shipping policies |

### “AI slop” diagnosis

The issue is not square corners or flat color; those can be excellent. It is **uniform emphasis and predictable sequencing**. Nearly every section has the same informational weight, the headline does not evolve, imagery does not reveal details, and the only major motion is arrival. A more impressive site needs authored pacing: establish one object, reveal why it matters, let the reader manipulate or inspect it, then make purchase effortless. Apple's relevant lesson is disciplined product focus and scroll-linked causality—not copying black backgrounds, glass pills or oversized text.

---

## 6. Reimagined landing page: “Objects, in their element.”

### Design principles

1. **Product before performance.** Every animation explains material, scale, contents or selection.
2. **Commerce remains one action away.** Persistent crate access and a visible Shop CTA never yield to storytelling.
3. **One visual idea per viewport.** Avoid dense card walls, gratuitous gradients and floating decorative blobs.
4. **Real content only.** Use existing names, prices, descriptions, stock and facts; no unsupported shipping, sustainability, review or fulfilment claims.
5. **Motion is optional enhancement.** Reduced-motion and no-JS/SSR states contain the same content and actions.

### Proposed page sequence

#### 01 — Full-viewport opening: “Packed to last.”

- A `100svh` navy stage with the crate photograph treated as a large masked product plate, not a low-opacity background.
- Headline lines enter through vertical clip masks; the ampersand/brand rule draws once; copy and CTA follow with staggered masked entrances.
- Primary CTA: **Explore the goods**. Secondary text link: **Meet Field Notes No. 1**.
- On scroll, the image scales from roughly `1.08 → 0.86`, its clip inset expands into a framed plate, the headline translates at a slower rate, and the navy field yields to bone. This is the page's obvious scroll transformation.
- Ambient motion is limited to a subtle light/grain drift and pauses offscreen. No cursor-following gimmicks.

#### 02 — Structural scene: “Six goods. One working crate.”

- A sticky, viewport-height composition shows six real product plates initially dispersed around a crate outline.
- As scroll progresses, the plates scale, rotate slightly and **converge into a six-cell manifest**, while labels reorder from poetic names into practical specifications.
- A final state crossfades from the crate outline to the actual product grid and releases the sticky scene. The transformation changes composition and meaning, not just position.
- Mobile uses a shorter horizontal/snap sequence or a simple stacked manifest; never force a long scroll jail.

#### 03 — Featured object inspection: Field Notes No. 1

- Split editorial layout: large notebook image on a teal field, with three real annotations—64 ruled pages, board cover, warm white paper.
- Scroll moves an annotation rule across the image and swaps the masked detail crop. Price, live stock and Add to crate remain stationary and readable.
- A texture/detail toggle uses actual alternate photography only if available; otherwise do not fabricate gallery controls.

#### 04 — Tactile comparison: “Choose by use, not by hype.”

- An accessible comparison table/disclosure for capacity/material/use facts that already exist. On small screens it becomes labelled rows, not horizontal overflow.
- Selecting a product updates a large preview and URL hash/query without losing scroll position. Add-to-cart stays a normal server mutation.

#### 05 — The goods, now with momentum

- Keep search/sort/stock, but render query state on the server and show active-filter chips plus result count.
- List updates use FLIP/layout transitions: surviving cards reorder and resize, exits collapse, new cards mask in. No generic re-stagger on every keystroke.
- Preserve the current per-product colors but introduce a consistent image scale and more deliberate typographic hierarchy.

#### 06 — Quiet, honest ending

- Repeat the primary Shop CTA only if it adds value after the narrative.
- Include real demo limitations and repository/stack links, account/order access, and catalog navigation. Avoid fake testimonials, ratings, newsletter success or policy links.

### Motion specification

| Scene | Input | Transformation | Duration/easing | Reduced motion |
|---|---|---|---|---|
| Hero entrance | Mount | Masked headline, CTA and media reveal | 600–900 ms, `cubic-bezier(.16,1,.3,1)` | Immediate visible final state |
| Hero scroll | Real scroll position | Media scale/clip, headline parallax, ground color interpolation | Scrubbed, clamped | Static framed composition |
| Six-goods scene | Sticky scene progress | Plates converge into manifest; labels morph/reorder | Scrubbed with snap-free ending | Six-cell static manifest |
| Featured details | Scroll or explicit controls | Detail mask and annotation rule | 300–500 ms for direct controls | Instant swaps |
| Catalog updates | Filter state | FLIP reorder/resize + opacity only where needed | 250–400 ms | Instant update |
| Drawer/toasts | Open/close/state | Enter **and exit**, focus preserved | 200–300 ms | Instant or opacity-only |

Implementation should batch scroll reads in `requestAnimationFrame`, animate only `transform`, `opacity` and carefully chosen `clip-path`, use `IntersectionObserver` to stop offscreen work, and avoid React state updates on every scroll tick. A library such as Motion or GSAP is optional, not a prerequisite; native CSS/rAF is sufficient for this bounded scene. Never hijack wheel/touch input.

### Suggested frontend component boundaries

- `StorefrontHero` — SSR content, masked media, scroll progress driver
- `CrateConvergenceScene` — data-driven six-product structural scene
- `FeaturedObjectStory` — product/spec content and purchase action
- `ProductComparison` — accessible table/disclosures using real craft fields
- `CatalogExplorer` — server-backed query state, active filters, result status
- `ProductCard` / `ProductImage` / `AddToCartForm` — preserve existing commerce primitives
- `MotionProvider` — reduced-motion and offscreen policy; no business state
- `StoreLayout` — persistent shell, cart, toast and route metadata

Keep business logic out of motion components. Product/cart props remain the source of truth; animation derives only visual progress.

### Performance and accessibility budgets

- SSR all headline/product/filter content; no content depends on hydration.
- Responsive AVIF/WebP with explicit dimensions and `srcset`; eager-load only the hero, lazy-load below-fold scenes.
- Reserve scene geometry to avoid layout shift; target **LCP < 2.5 s, INP < 200 ms, CLS < 0.1** on an agreed mobile test profile, then measure rather than claiming the numbers.
- Keep initial route JavaScript within an agreed budget and lazy-load the featured scene if the hero alone is sufficient for LCP.
- Full keyboard operation, visible focus, semantic H1/sections, alt text based on meaning, screen-reader status messages, and a reduced-motion static equivalent.
- Test at 320 px, zoomed text, touch, WebKit and Firefox—not only desktop Chromium.

---

## 7. More robust target architecture (without microservice overreach)

### Keep the modular monolith; strengthen its seams

```text
HTTP routes / middleware
        ↓
Thin Inertia handlers (validation, actor, DTO mapping)
        ↓
Application use cases
  CatalogQuery | CartService | CheckoutService | ReceiptAuthorizer
        ↓
Domain values/invariants
  Money | Quantity | OrderStatus | Actor | CheckoutAttempt
        ↓
Typed repositories / unit-of-work
        ↓
Durable PostgreSQL  +  versioned SSR/backend processes  +  bounded worker
```

#### Transport

- Continue using Inertia; do not create a duplicate REST API for React.
- Return dedicated page DTOs rather than whole persistence models. Receipt DTOs exclude idempotency secrets/internal fields; shared user props include only what the UI needs.
- Add correlation IDs and structured logs for checkout attempt, actor type, order/public reference and outcome—never passwords, session IDs, idempotency keys, full names/emails or raw carts.

#### Application/domain

- `CheckoutService` owns the complete transaction, actor-scoped attempt lookup, request fingerprint, stock consumption, order creation and cart clearing.
- `ReceiptAuthorizer` is a single explicit policy used by receipt and history paths; no authorization decision is inferred from idempotency success.
- `CartService` owns locking, merge/re-key, legacy migration and zero-stock behavior.
- `CatalogQuery` validates filter/sort/cursor input and returns SSR-correct pages.
- Use typed `Money`, `Quantity`, `OrderStatus` and public `OrderReference` values where the framework permits. Keep arithmetic checked and integer-based.

#### Persistence

- Durable PostgreSQL outside the disposable app lifecycle.
- `orders`: public random reference, actor/user FK, customer snapshot, total, constrained status, timestamps.
- `checkout_attempts`: actor scope/id + key unique pair, normalized request hash, order relation, state, expiry; define retention.
- `order_items`: immutable snapshot fields; retain nullable product relation.
- `carts`: activity/expiry metadata and optional user ownership if cross-device carts become a feature.
- Indexes derived from real queries and verified with `EXPLAIN`: order history `(user_id, id DESC)`, attempt lookup, cart activity cleanup, item lookup.
- Stock remains safe under concurrency. Introduce reservations only with a payment flow, including expiry and reconciliation—not as a decorative status field.

#### Runtime and operations

- Run backend and SSR as supervised, version-matched processes or separate deployables with compatible asset/version headers.
- Liveness can be simple; readiness must include required dependencies (database and required SSR) and migration compatibility.
- Replace kill-by-port shell orchestration with a supervisor in production. Add graceful termination, drain, bounded startup, log rotation and restart policies.
- Keep the SSH/browser-enabled image out of production. Use a minimal non-root runtime image, pinned/verified dependencies and network ingress restricted to the tunnel/proxy.
- Add encrypted backups, restore drills, retention jobs, metrics/traces and actionable alerts for stock rejection, idempotency conflict, SSR degradation and database errors.

### Testing pyramid for the redesign

1. **Unit:** money/quantity bounds, status transitions, request fingerprinting, Unicode metadata/display-name validation.
2. **Feature:** actor-scoped idempotency, two guest orders, failed legacy import retry, zero-stock restore, registration abuse/input, pagination.
3. **True concurrency:** independent sessions and database connections synchronized at a barrier; assert stock, order count and cart state after both complete.
4. **Browser:** Chromium/WebKit/Firefox, keyboard-only drawer/checkout, direct deep links, reduced motion, back/forward, offline/error retry, long/localized text.
5. **Accessibility:** all WCAG-tagged axe violations plus manual VoiceOver/NVDA passes; do not filter moderate findings out of the AA gate.
6. **Visual/motion:** deterministic reduced-motion screenshots and final-keyframe visual regressions; avoid arbitrary sleeps.
7. **Deployment:** clean image with environment-only config, no `.env`, persistent external DB, restart/recreation, SSR readiness and asset-version match.
8. **Supply chain/performance:** dependency/image scans, SBOM, and measured route performance budgets.

---

## 8. Prioritized remediation plan

### Phase 0 — Preserve evidence (before changes)

- Pin the audit revision, capture current route/schema inventories and run the full existing gates locally.
- Add failing regressions for F-01, F-06, F-07, F-08 and F-09. Confirm each fails for the intended reason before implementation.

### Phase 1 — Correctness and security (small, atomic changes)

1. Actor-bound idempotency + safe DTOs + unique-collision handling.
2. Receipt grant fix and guest multi-order behavior.
3. Transactional legacy import and zero-stock restore.
4. Shared display-name validation and registration throttle.
5. Restrict proxy trust/ingress and document the required topology.

Run backend tests, formatting, clippy and targeted E2E after each logical change; do not bundle payment/admin scope.

### Phase 2 — Deployment and data integrity

1. Externalize durable PostgreSQL and prove backup/restore.
2. Fix environment-based SSR activation and supervise SSR/backend versions.
3. Add readiness and clean-container/recreation smoke tests.
4. Add history indexes/pagination and cart retention.
5. Add dependency/image scanning and separate debug tooling.

### Phase 3 — Documentation and SSR UX

1. Rewrite PAD/CLAUDE/README from current code; archive historical plans.
2. Move catalog filtering into typed server queries while preserving URLs.
3. Add page H1s and route-specific head/noindex rules; expand SSR tests.
4. Move craft content into validated server data before expanding the catalog.

### Phase 4 — Editorial redesign

1. Build the static, accessible SSR version of every new section first.
2. Add the hero scroll transformation and six-product convergence behind reduced-motion capability checks.
3. Add FLIP catalog updates and drawer exit transitions without altering cart business logic.
4. Browser-verify responsiveness, keyboard, screen readers, performance and cross-browser behavior.
5. Measure against the agreed budgets and remove any effect that does not improve comprehension or perceived quality.

---

## 9. Pre-mortem

| Failure mode | Current exposure | Required treatment |
|---|---|---|
| Malicious/replayed input | Global idempotency lookup; registration name gap; wildcard forwarded headers | Actor binding/fingerprints, shared validation, proxy allowlist, abuse tests |
| Concurrent retries/buyers | Strong cart/stock baseline; cross-session same-key collision and insufficient race proof remain | Unique-conflict re-query, independent-session barrier tests, DB invariant assertions |
| Partial database/network failure | Legacy import clears source early; auth/re-key can split session/cart outcome | Commit-before-forget, idempotent retry/compensation, structured actionable errors |
| Empty/deleted/sold-out data | Good snapshot/stale-line handling; zero-stock existing restore and empty image URL remain | Explicit zero branch, shared image fallback, no-image E2E |
| Scale | All history/catalog loaded; carts retained; history index not explicit | Keyset pagination, query-derived indexes, bounded retention and `EXPLAIN` evidence |
| Deployment/restart | Environment-only SSR ignored; SSR/backend lifecycle split; DB in image | Supervisor/readiness/version checks, durable DB, clean recreation test |
| Rich motion redesign | Potential scroll jank, content blocking, motion sensitivity, hydration drift | SSR-first scenes, rAF/offscreen limits, reduced-motion static parity, measured budgets |
| Content growth | Slug-keyed craft map and fixed six-item assumptions | Validated server-owned content and responsive data-driven scenes |

---

## 10. Final assessment

The project should **not** be rewritten. Its best architectural decision is a small server-driven modular monolith with concrete transactional safeguards. The right evolution is equally disciplined: close actor/receipt and lifecycle gaps, make deployment durable and observable, align documentation, then add an authored visual narrative on top of the same commerce primitives.

The landing page should become more memorable through **product-focused transformations, editorial pacing and meaningful structural motion**, not through indiscriminate glassmorphism, gradients, shadows or animation volume. That approach would make the site feel aspirational while preserving the clarity, accessibility and honesty that the current POC already gets right.
