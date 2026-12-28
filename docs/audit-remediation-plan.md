# Crate & Cargo — Audit Remediation & Enhancement Plan

**Source audits:** `mock-concept-design-for-reference/CRATE_AND_CARGO_AUDIT_REPORT_1.md` (Report 1) and `mock-concept-design-awesome-for-reference/CRATE_CARGO_CODEBASE_AUDIT_2.md` (Report 2), reviewed against `main` at `b2585a1f`.
**Method:** every finding was re-validated against the current code before it entered this plan; invalidated findings were dropped. Framework APIs (`Redirect::intended`, `trust_hosts`, custom `#[middleware]` with `with_header`, `Throttle`, `lock_for_update`, `db::is_unique_violation`) were verified against the installed laravel-rust 0.4.0 docs.
**Execution:** strict TDD — each phase starts with failing regression tests (red), then the fix (green), then `cargo fmt`/`clippy`/`vp check` and the full suite.

---

## Validation matrix (finding → disposition)

| ID (Report 1 / Report 2) | Finding | Code reality | Plan |
|---|---|---|---|
| H1 / — | Cart line stuck above stock; no Remove button; server rejects decreases | **Confirmed.** `UpdateCartItem::rules` adds `max_value(product.stock)`, so 10→9 with stock 3 fails validation; `LineStepper.apply` rejects any `next > cap`, including decreases; `onRemove` only fires below 1 | **P1** |
| H2 / F-01 | Idempotency lookup is global; replay writes A's order into B's session marker; key serialized to receipt props | **Confirmed.** `checkout.rs` filters by key alone, then `session.put(PLACED_ORDER_KEY, order.id)`; `Order` model has no `#[serde(skip)]` on `idempotency_key` | **P2** |
| H3 / F-05 | `trust_proxies(["*"])` + port 8008 published on all interfaces | **Confirmed** in `src/app.rs` + both compose files | **P4** |
| H4 / F-02 | Clean Docker path: no APP_KEY guard, SSR gated on a `.env` grep that clean images don't have, health check is port-only | **Confirmed.** `Dockerfile` sets `ENV INERTIA_SSR=true` but `start-application-services.container.sh` greps `.env`; compose publishes 8008 unbound, no `APP_KEY` requirement | **P4** |
| M1 / F-07 | `restore` writes quantity 0 to an existing line at zero stock → CHECK violation → 500 | **Confirmed.** `Some(mut line) => update!(line { quantity })` with `quantity = min(0,…)= 0` | **P1** |
| M2 / F-09 | `SignUp.name` lacks the control-character rule checkout has | **Confirmed** in `src/http/handlers/auth.rs` | **P3** |
| M3 / F-10 | No throttle on `POST /register` | **Confirmed** in `src/routes/web.rs` (only checkout and login are throttled) | **P3** |
| M4 / — | Header "Crate (n)" dead on `/cart`+`/checkout` (drawer unmounted); stale open state pops the drawer after navigation | **Confirmed.** `isCartPage` suppresses `CrateDrawer`, `openDrawer` still sets state | **P6** |
| M5 / — | Quantity input can't be cleared (empty parses to old value) | **Confirmed.** `onChange` parses `''` → `NaN` → `item.quantity` | **P1** |
| M6 / — | Toasts render outside the drawer `<dialog>`; drawer-raised errors are dimmed/unannounced | **Confirmed.** `ToastStack` mounts in `StoreLayout`, not in the dialog | **P6** |
| M7 / — | `crypto.randomUUID()` in Checkout needs a secure context → blank page on plain-HTTP LAN | **Confirmed.** `useState(() => crypto.randomUUID())` | **P6** |
| M8 / — | Tailwind scans the whole repo (skills/, docs/, e2e/) → 132.7 kB CSS vs ~22 kB | **Confirmed.** `app.css` has `@source '../js'` but no `source(none)`; built CSS measured 132,688 bytes | **P5** |
| M9 / — | `/cart` image link has `alt=""`; Remove drops focus to `<body>` | **Confirmed** (`Cart.tsx` line 84–86); axe `link-name` | **P1** |
| M10 / F-04 | CLAUDE.md + PAD still teach session cart, advisory stock, no auth, 56 tests, old fonts | **Confirmed** by grep (CLAUDE.md lines 3, 22, 127, 185, 248; PAD lines 56, 81, 89, 114, 152, 258) | **P8** |
| M11 / F-12 | Carts keyed by session only; no pruning, no expiry | **Confirmed.** No `user_id`, no activity column, no cleanup job | **P5** (pruning job + `user_id` merge-on-login) |
| — / F-06 | `import_session_cart` forgets the session key before inserting, non-transactional | **Confirmed** in `cart.rs` | **P2** |
| — / F-08 | Guests keep only their most recent receipt (`PLACED_ORDER_KEY` scalar) | **Confirmed** in `checkout.rs` | **P2** |
| — / F-11 | Order history unbounded; no index on `orders.user_id` | **Confirmed.** Migration adds FK without index; `.get()` unpaginated | **P5** (index now; pagination deferred until history grows — documented) |
| — / F-13 | Deep-linked catalog filters not SSR'd; client-side only over full payload | **Confirmed.** `Index.tsx` initializes `DEFAULTS`, reads URL after mount | **P6** (server-parsed filters + SSR'd filtered view) |
| — / F-14 | "Pages lack H1" | **INVALIDATED.** All nine pages have `<h1>` (verified by grep). The sub-claims that hold: auth/cart/checkout/orders have no route-specific titles and no `noindex` | **P6** (head policy only) |
| — / F-15 | Last-unit test is sequential; double-click spec doesn't count POSTs; axe filters to serious/critical | **Confirmed** (`two_sessions_cannot_both_buy_the_last_unit` has no `tokio::join!`; spec asserts UI only) | **P7** |
| — / F-16 | Dependabot covers Actions only; no cargo/npm/docker ecosystem; no `cargo audit`/OSV/SBOM in CI; Node downloaded without checksum | **Confirmed** (`.github/dependabot.yml`, `ci.yml`, `Dockerfile`) | **P5** (dependabot ecosystems + `cargo audit`/`npm audit` CI job; checksum pin deferred — noted) |
| — / F-17 | SSR process unsupervised; cleanup step doesn't manage port 13714; rebuild+restart can serve stale SSR | **Confirmed** in start scripts | **P4** |
| — / F-18 | Drawer cart line uses `image_url ?? ''` | **Confirmed** (`CrateDrawer.tsx` line 119) | **P1** |
| — / F-19 | Craft content (facts/colours) hardcoded in `catalog-craft.ts` | **Confirmed** — by design, flagged in the file itself | **P9** moves the fields the landing scenes need into server props; full DB columns deferred until admin CRUD exists (documented) |
| — / F-20 | `truncate_description` cuts on a character boundary, not a word boundary despite its comment | **Confirmed** | **P6** |
| — / F-21 | Inertia progress colour `#B33A1A` is the old oxide token | **Confirmed** (`app.tsx` line 7) | **P6** |
| L1 / — | Sold-out tile renders two stock badges; absolute price row escapes its box under reduced motion | **Confirmed** in `ProductCard.tsx` | **P6** |
| L2 / — | Login always redirects to `/`, losing the intended page | **Confirmed** (`Ok(Redirect::to("/"))`) | **P3** |
| L3 / — | No CSP, HSTS, Referrer-Policy | **Confirmed** — framework ships only X-Frame-Options + nosniff | **P6** |
| L4 / — | Home has no `og:image`; `/sitemap.xml` 404 | **Confirmed** | **P6** |
| L8 / — | Stale `theme-color #f4efe6`; unused Archivo + Instrument Serif fonts served | **Confirmed** (`app.html`, `public/fonts/`) | **P6** |
| L9 / — | `npm audit`: es-toolkit high, semver moderate | Confirmed as advisory; reachability assumed low (dev-only/inertia-compat) | **P5** (lockfile refresh in CI gate, not a code change) |
| L11 / F-16 | CI actions not SHA-pinned; Dockerfile layer order hurts cache; Node download unverified | **Confirmed** | Partial in **P5** (layer order fix); SHA-pinning + digests noted as follow-up (deliberate: churn-heavy for a POC) |
| L12 / — | Leftover scaffold: `example-channel`, hourly `inspire`, permissive CORS | **To verify in P8** (channels.rs / routes) | **P8** |
| — / F-03 | DB lives in the disposable container filesystem | **Confirmed** — accepted POC boundary; compose gains a named volume + backup script | **P4** (mitigation) |
| — / I-2 (R1) | Manual stock-refund loop in checkout is unnecessary (rollback handles it) | **Confirmed** — the transaction rolls back all decrements on error; the loop is dead weight | **P2** (simplify via typed early-return; keep behaviour, tests prove it) |
| H1–H4 prototypes | Design concepts (rounded pills, shadows, gradients) | **Adapted**: the standing brutalist rules forbid radii/shadows/gradients. The motion ideas (scroll-scrubbed hero, one-good-per-step unpacking, convergence scene, pack-your-own crate) port into the flat navy/bone/sun system | **P9** |

**Dropped/deferred:** F-14 H1 claim (invalidated); pagination of history (index now, paginate when it grows); Node checksum + digest pinning + SHA-pinning (follow-up note); F-19 full CMS columns (server props now, DB columns when admin CRUD exists); F-03 managed DB (named volume + backup script + docs).

---

## Phase plan

### P0 — Failing regression tests (TDD red) — `tests/audit_repro.rs`

Adapt the auditor's `audit/audit_repro.rs` (7 tests) to the current codebase. All must fail for the intended reason before any fix:

1. `r1_restore_sold_out_existing_line_is_not_a_500` → fails on CHECK-violation 500 (M1)
2. `r2_idempotency_key_does_not_cross_sessions` → fails: B reads A's receipt (H2)
3. `r3_quantity_can_be_lowered_after_stock_drops` → fails: validation rejects 10→9 at stock 3 (H1)
4. `r4_register_rejects_nul_in_name` → fails: 500 (M2)
5. `r5_forwarded_host_from_client_is_ignored` → fails: canonical follows `X-Forwarded-Host` (H3)
6. `r6_registration_is_rate_limited` → fails: 30 accounts, no throttle (M3)
7. `r7_login_returns_to_intended_page` → fails: redirect to `/` not `/orders` (L2)

Plus: `r8_guest_can_still_read_their_previous_receipt` (F-08, fails), `r9_receipt_props_do_not_leak_the_idempotency_key` (F-01b, fails), `r10_idempotent_replay_of_the_same_key_with_a_different_cart_is_rejected`… deferred to P2 design (same key + changed payload → 409-ish conflict is part of actor-scoping; minimal POC scope: scope to cart, so different cart = different key → new order. Documented).

**Files:** add `tests/audit_repro.rs` (later dissolved into the per-feature suites as each fix lands).

### P1 — Cart correctness (H1, M1, M5, M9, F-18)

**Server** — `src/http/handlers/store/cart.rs`:
- `UpdateCartItem::rules`: drop the `max_value(product.stock)` dynamic rule. The handler becomes the single authority:
  - quantity above stock **but below the line's current quantity** (a decrease) → clamp to `max_quantity(stock)` and accept.
  - quantity above stock **and above current** (an increase) → reject with a field error carrying the cap.
- `restore`: when the clamped quantity is 0, flash "sold out" and remove the existing line (or skip creation) — never write 0.
- `resolve`: add `over_stock: bool` per `CartEntry` (quantity > stock) so the UI can explain the mismatch; over-stock lines no longer break the stepper.

**Client**:
- `resources/js/components/LineStepper.tsx`: clamp decreases to the cap (audit's `target = next < item.quantity ? Math.min(next, cap) : next`); always-visible Remove button (`aria-label="Remove …"`); string-draft input state so the box can be cleared without jumping back to the old value (validate on blur/Enter/debounce); errors revert to server truth.
- `resources/js/pages/Store/Cart.tsx`: name the product image link (`aria-label` / descriptive `alt`); on Remove, move focus to the Undo button (the drawer already does this — share the pattern).
- `resources/js/components/CrateDrawer.tsx`: replace `image_url ?? ''` with the `ProductImage` fallback.

**Tests:** `tests/cart.rs` — decrease-above-stock accepted+clamped; update to 0 rejected (use Remove); restore-at-zero-stock existing line → flash + no 500; restore-at-zero-stock absent line → no write. `e2e/store.spec.ts` — stepper lowers an over-stock line; Remove button visible in the drawer.

### P2 — Idempotency, receipts, import safety (H2/F-01, F-06, F-08, I-2)

**`src/http/handlers/store/checkout.rs`**:
- Scope the key to the actor's cart: `format!("{}:{key}", cart.id)` for **both** lookup and insert. The cart id survives login (re-key keeps the row), so same-person retries still map back; a stolen key from another session maps to a different scope → normal new-order path (no leak). No migration needed.
- On `create!(Order …)` unique violation (two concurrent same-cart attempts raced): re-query by scoped key and return the existing order — no 500.
- Replace `session.put(PLACED_ORDER_KEY, order.id)` scalar with a bounded session set `placed_order_ids` (keep the last 10) so guests can re-open earlier receipts (F-08). `show` authorizes membership in the set OR ownership.
- Receipt props: stop serializing the idempotency key. Add `#[serde(skip)]` on `Order.idempotency_key` (verify model macro supports it; otherwise render an explicit receipt DTO in `show`).
- Simplify the stock-refund loop (I-2): return a typed `CheckoutOutcome::Short` and let the transaction rollback do the refunding; reject message reads the live stock (behaviour unchanged, tests prove it).

**`src/http/handlers/store/cart.rs`**:
- `import_session_cart`: wrap the line inserts in `db::transaction`; move `session.forget(CART_KEY)` to after commit. Unique-violation on a line keeps meaning "already imported" (idempotent retry).

**Tests:** `tests/checkout.rs` — cross-session same-key replay (B gets their own new order, never A's receipt; A's email nowhere in B's props); concurrent same-cart same-key (`tokio::join!`) → exactly one order, no error; second guest order keeps the first receipt reachable; receipt HTML/props contain no idempotency key; legacy import survives a failed insert (seed legacy, force failure via a duplicate line, assert session key retained and DB state sane).

### P3 — Input validation & abuse control (M2/F-09, M3/F-10, L2)

**`src/http/handlers/auth.rs`**:
- `SignUp.name`: add `not_regex(r"[\p{Cc}\p{Cf}]")` (same rule as checkout).
- `login`: replace `Redirect::to("/")` with `Redirect::intended(products::index, ())` (framework stores the guest's intended GET URL; falls back to the catalog).

**`src/routes/web.rs`**:
- `POST /register` gets `Throttle::per_minute(5).bucket("register")`.
- (After P4) throttles key on the real client IP once proxies are restricted.

**Tests:** `tests/auth.rs` — NUL/C1/bidi in register name rejected with a field error (not 500); 6th registration in a minute throttled; login from a guest `/orders` visit redirects back to `/orders`.

### P4 — Proxy trust & deployment lifecycle (H3/F-05, H4/F-02, F-17, F-03 mitigation)

**`src/app.rs`**:
- `trust_proxies` from config: a `TRUSTED_PROXIES` env var (comma-separated CIDRs/IPs). Default: `"*"` **only** when `APP_ENV != production`; in production the default is the Docker bridge ranges and the tunnel address must be set. Compose/container set it explicitly. (Keeps the live tunnel working — the tunnel's NAT address is the immediate peer.)
- `trust_hosts([APP_URL host])` in production (framework supports it; forged `Host`/`X-Forwarded-Host` then 400s) — this is also the R5 fix.

**`docker/start-application-services.container.sh`**:
- SSR gate: test `${INERTIA_SSR:-false}` (env) OR `.env` — env wins; validate the bundle exists; start SSR **before** the backend; add a readiness curl; record the PID and clean it up.
- Cleanup step manages 13714 as well as 8008/5433.

**`docker-compose.yml` + `docker-compose-laravel-rust.yml`**:
- `APP_KEY: ${APP_KEY:?set APP_KEY}` (fail fast), `APP_NAME`, `APP_ENV=production`, `APP_DEBUG=false`, `TRUSTED_PROXIES`.
- Bind the published app port to loopback: `127.0.0.1:8008:8008` (the host-side cloudflared reaches it via localhost).
- Named volume for the pgdata path + a `backup-db.sh` script (pg_dump to `./backups/`, gitignored) — the F-03 mitigation.
- Health check curls `GET /up`, and a smoke comment documents verifying `/` renders 200 with `data-server-rendered`.

**`Dockerfile`**: fix layer order (copy `Cargo.toml`/lock before `src` in the server stage so the dependency cache helps); keep `ENV INERTIA_SSR=true` (now honored by the fixed script).

**Tests:** `tests/audit_repro.rs` r5 (forged host ignored in production-mode tests — configure `APP_ENV=testing` in the test harness and assert the host check exists; where the framework restricts it to production, the test asserts config wiring). CI: extend the e2e job with a `docker build` smoke (build the image, run, curl `/` expecting 200 + `data-server-rendered`) — marked as a follow-up job if the runner lacks Docker; document it either way.

### P5 — Payload, data hygiene, supply chain (M8, F-11 index, F-12, F-16 partial, L9)

**`resources/css/app.css`**: `@import 'tailwindcss' source(none);` + explicit `@source '../js';` + `@source '../views';` (keeps `antialiased` from `app.html`). Expect ~110 kB smaller CSS. **Verify** the visual result is identical (built CSS diff should only lose unused classes).

**Migration** `2026_12_29_000001_add_orders_history_index.rs`: index on `orders (user_id, id desc)`.

**Cart lifecycle** (`src/http/handlers/store/cart.rs` + migration + `src/console/mod.rs` or the scheduler home):
- Add `carts.last_activity_at` (updated on each mutation) + `carts.user_id` (nullable, set at login via rekey).
- `cart::prune_stale(older_than: Days)` scheduled daily: delete carts (and their lines) idle beyond retention; bound the batch.

**`.github/dependabot.yml`**: add `cargo`, `npm`, `docker` ecosystems.
**`.github/workflows/ci.yml`**: add a `audit` job — `cargo audit` (needs `cargo-audit` install) and `npm audit --audit-level=high`, non-blocking on the POC initially? No — make it blocking for high+ but allow documented ignores.

**Test:** pruning job test (create stale cart, run the command, assert gone; fresh cart stays).

### P6 — Headless polish: security headers, SEO, a11y (L1, L3, L4, L8, M4, M6, M7, F-13, F-14-part, F-20, F-21)

**`src/http/middleware/security_headers.rs`** (new, custom `#[middleware]`): `Content-Security-Policy` (script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'), `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `Referrer-Policy: strict-origin-when-cross-origin`. Registered in `app.rs`. (CSP needs care with Inertia's inline `data-page` JSON script → allow it via `'unsafe-inline'` for that one script tag? Inertia uses `<script type="application/json">` which is data, not executable — CSP script-src doesn't block JSON script tags. Verify in e2e.)

**`src/http/handlers/store/products.rs`**:
- `index`: `og_image` (hero), `head::merge` stays; **parse a typed `CatalogQuery` input** (`q`, `sort`, `stock` via `#[laravel::input]` + query extraction) and pass `initialFilters` to the page so SSR renders the filtered view (F-13). Client keeps instant refinement; URL stays the source of truth.
- `truncate_description`: back off to the last whitespace before the budget (F-20).

**Route head policy** (`auth.rs`, `cart.rs`, `checkout.rs` handlers): `head::merge` per page — `Sign in · Crate & Cargo` etc., plus `Robots::NoIndex` on `/login`, `/register`, `/cart`, `/checkout`, `/orders`, `/orders/{id}` (private pages shouldn't be indexed).

**Server-issued idempotency key** (M7): `checkout::create` generates the UUID server-side (the framework's `uuid` / `rand` — check what's available; else `laravel::str::uuid` if provided) and passes it as a prop; `Checkout.tsx` drops `crypto.randomUUID()`.

**`resources/js/components/StoreLayout.tsx`**: always mount the drawer (delete `isCartPage`); on `/cart` the header Crate button opens the drawer like everywhere else (M4).

**`resources/js/components/CrateDrawer.tsx`**: an `aria-live="polite"` status region inside the dialog for drawer-raised errors (M6) — drawer interactions report there instead of relying on the layout-level toasts.

**`resources/js/pages/Store/Index.tsx` + `ProductCard.tsx`**: single inline "Sold out" label (fix double badge + absolute-row escape, L1).

**`resources/views/app.html`**: `theme-color` → `#0c1530` (navy, L8). Delete unused Archivo + Instrument Serif font files + their `@font-face` blocks.

**`resources/js/app.tsx`**: progress colour → `#f4bf2a` (sun, F-21).

**`src/routes/web.rs`**: `GET /sitemap.xml` handler (static list of catalog + product slugs, `Content-Type: text/xml`, noindex-free) (L4).

**Tests:** e2e — security headers present on `/`; CSP doesn't break Inertia (full journey still passes); filtered deep link SSRs the filtered view (`?q=mug` returns HTML containing only matching names); auth pages noindex; checkout works over plain HTTP (no `randomUUID`) — covered by the suite's base URL already being http.

### P7 — Test hardening (F-15)

- `tests/checkout.rs`: rewrite last-unit as a true race — two independent sessions/app instances with `tokio::join!` + a pre-created stock of 1; assert exactly one order and stock 0.
- `e2e/store.spec.ts`: double-click test counts checkout POSTs (route listener) and asserts exactly one request reached the server (idempotency) while the UI also prevented a second.
- `e2e/a11y-smoke.spec.ts`: include `moderate` impacts in the gate (fix whatever surfaces); add the open-drawer and error states to the scanned pages.
- Add `webkit` project to Playwright config if the container has it; otherwise document the Chromium-only scope honestly.

### P8 — Documentation reset (M10/F-04, L12)

- **`CLAUDE.md`**: gutted to a short pointer — "read AGENTS.md; here's the stack one-liner" — no duplicated facts that drift.
- **`Project_Architecture_Document.md`**: regenerate the drift-prone sections (ADR-003/004 replaced by current cart/stock ADRs; test counts removed in favour of "run `cargo test`"; font/colour table updated) with a header noting the regenerated date + revision.
- **`README.md`**: intro paragraph rewritten (database cart, transactional stock, accounts, SSR); migration summary updated; remove hand-written counts where they rot.
- **`AGENTS.md`**: add the new conventions (actor-scoped idempotency, clamped updates, security-header middleware, SSR filters, pruning job, register throttle, trust_proxies config).
- **Leftover scaffold**: verify and delete `example-channel` / hourly `inspire` / permissive CORS if present (`src/routes/channels.rs`, console schedule).
- **`docs/`**: archive the two new audit reports into `docs/` (they currently live only in the ignored mock folders — copy them in for the record).

### P9 — Landing redesign: "The working crate" (Report 1 §7 + Report 2 §6, brutalist-squared)

Port the *motion concepts* from both prototypes into the flat navy/bone/sun system (no radii, no shadows, no gradients — the prototypes' pills/shadows are re-rendered as squared colour fields; nesting depth ≤ 4 per component; `motion-safe:` only).

**New files**:
- `resources/js/hooks/motion.ts` — `useReducedMotion`, `useScrollProgress` (rAF, writes `--p` CSS var, no re-render), `useSeen` (IntersectionObserver entrance). Ported from Report 1's prototype, SSR-safe (no `window` during render).
- `resources/js/pages/Store/scenes/StorefrontHero.tsx` — `100svh` navy stage; the crate photo as a flat inset plate that opens to full-bleed via `clip-path` scrubbed by `--p`; headline parallax; "Explore the goods" CTA + text link to the featured product. Reduced motion: static framed composition.
- `resources/js/pages/Store/scenes/Unpacking.tsx` — the pinned scene: each scroll step lifts one good out on its own colour field (server product props + craft colours), name/price/facts follow; side rail jumps between goods; reduced motion: stacked static sections (Report 1's scene 3, squared).
- `resources/js/pages/Store/scenes/PackYourOwn.tsx` — tap goods into a six-slot crate grid with a live subtotal (real `router.post` add/remove mutations against the server cart, clamped by stock); the count badge pops; reduced motion: identical layout, no drop animation.
- `resources/js/pages/Store/scenes/Closing.tsx` — large sign-off, honest demo note, real footer navigation (goods, account/orders, stack/source) (Report 2 §6.06).

**Modified**:
- `resources/js/pages/Store/Index.tsx` — becomes the scenes + the catalog below (catalog keeps URL filters from P6, per-product colours, "Shop all six" anchor); the catalog grid stays the commerce workhorse.
- `resources/css/app.css` — `--ease-glide` token, `.feather` edge-softening mask (mask, not gradient — a mask is compositing, allowed: it's not a colour gradient; verify against the "no gradients" rule: masks are fine), scene CSS (`--p` scrubbing, clip-path insets), `pop` keyframe under `motion-safe:`.
- `resources/js/components/StoreLayout.tsx` — footer upgraded to the real navigation.
- `resources/js/lib/catalog-craft.ts` — extended with the scene copy (blurb/line/facts) it already owns; landing scenes read it via a server-passed `craft` prop assembled in `products::index` (P9 server change: merge craft fields into the props once, keyed by slug — the F-19 server-props direction without DB columns).

**Rules enforced:** every scene SSRs its full content (no JS-dependent content); reduced-motion static parity tested in e2e (`prefers-reduced-motion: reduce` emulation); axe passes on all new scenes; all existing e2e selectors for the catalog still pass (scenes are additive above the grid, filter/search selectors unchanged); `document title`/head untouched.

**Tests:** `e2e/store.spec.ts` — scenes render in raw HTML (SSR), "Pack your own" adds/removes via the real endpoints, reduced-motion emulation still shows all content, axe on the new scenes. `e2e/ssr.spec.ts` — landing assertions extended (scene copy server-rendered).

---

## Execution order & gates

P0 → P1 → P2 → P3 → P4 → P5 → P6 → P7 → P8 → P9. Backend phases (P1–P3) each land with their red→green tests in the same commit. Infra (P4) verified by container restart + the README sanity order. P9 lands last with full e2e + manual viewport passes through the public URL.

**Every phase:** `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test --tests`, `npm run types:check`, `npx vp check`, `npm run build:ssr`, Playwright suite, live-URL sanity, commit.

**Definition of done:** all findings in the matrix marked fixed or explicitly deferred with rationale; 79+ backend tests green including the new regressions; 24+ e2e specs green; live site verified; AGENTS/README/PAD/CLAUDE reconciled.

---

## Execution status (2026-12-28) — all phases complete

| Phase | Status | Commit(s) |
|---|---|---|
| P0 Failing repro suite (9 red) | ✅ | `a9aa066f` |
| P1 Cart correctness (H1, M1, M5, M9, F-18) | ✅ | `35b0f1be` |
| P2 Actor-scoped idempotency, receipts, import (H2/F-01, F-06, F-08, I-2) | ✅ | `21df9968` |
| P3 Input validation + abuse control (M2/F-09, M3/F-10, L2) | ✅ | `3ede5712` |
| P4 Proxy trust, host checking, SSR lifecycle, durable compose (H3/F-05, H4/F-02, F-17, F-03 mitigation) | ✅ | `10960d32` |
| P5 CSS payload (-83%), cart lifecycle + prune, history index, dependabot + audit CI (M8, F-11, F-12, F-16 partial, L9) | ✅ | `0f4c9dd5` |
| P6 Security headers, SSR'd filters, server-issued keys, sitemap, noindex, honest labels (L1, L3, L4, L8, M4, M6, M7, F-13, F-14 head, F-20, F-21) | ✅ | `e2a6e34c` |
| P7 True concurrency race, POST-counting double-click, widened axe gate (F-15) | ✅ | `51c31e05` |
| P8 Docs reset + leftover removal (M10/F-04, L12) | ✅ | `d2fe4ef4` |
| P9 "The working crate" landing scenes (Reports §7 / §6, brutalist-squared) | ✅ | `731a1bc6` |

**Final gates:** 100/100 backend tests (9 suites + audit repros), 33/33 Playwright specs,
`cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `npm run types:check`,
`npx vp check` clean; live external URL, SSR, CSP/HSTS, sitemap and tunnel CSRF verified.

**Explicitly deferred with rationale** (not hidden as fixed):
- F-03 durable managed PostgreSQL: mitigated with a named volume + `docker/backup-db.sh`;
  a managed database, automated backups/restore drills and PITR remain production work.
- F-11 keyset pagination of order history: index `(user_id, id)` added now; paginate
  when real account history grows beyond a POC.
- F-16 SHA-pinned actions / image digests / Node checksum / SBOM: dependabot ecosystems
  + `cargo audit` + `npm audit` CI job added; digest pinning is follow-up hardening.
- F-19 craft metadata in DB columns: landing scenes now read authored copy via server
  props; full typed DB columns wait for admin CRUD.
- F-14 missing H1s: invalidated against the code — all nine pages already have one.
