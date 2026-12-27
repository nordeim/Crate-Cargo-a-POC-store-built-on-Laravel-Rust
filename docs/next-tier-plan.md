# Crate & Cargo — Next Tier: Auth, Playwright CI, SSR

Sources: the two audit follow-ups (`docs/robustness-and-redesign-plan.md` roadmap),
framework docs verified against installed laravel-rust 0.4.0 (authentication.md,
authorization.md, head.md, inertia.md §SSR, passwords.md, verification.md).

Everything below was API-verified against the installed framework source before
planning. The session guard is **already registered** in `src/app.rs`
(`auth.session::<model::Users<User>>()`), the `User` model derives `Authenticatable`,
and the SSR/build wiring (`build:ssr`, `ssr` npm scripts, `{{ inertia_head }}` in
`app.html`, `serverHead: true` in `app.tsx`, vite `--ssr` config) all ship in the
scaffold already.

---

## Scope decisions (recommendations, needing your sign-off)

| # | Decision | Recommendation | Why |
|---|---|---|---|
| D1 | Email verification + password reset | **Defer both** | Both require real email. The POC runs `MAIL_MAILER=log` — reset links would land in backend logs, which is worse than not offering them. Needs `password_reset_tokens` migration + mailer config; do it when a real mail provider arrives. Login/register/logout need no email. |
| D2 | Guest checkout | **Keep it** | Orders stay placeable without an account. Auth *adds* ownership (`orders.user_id`, history), never requires login. |
| D3 | Receipt access model | **Session OR owner** | A receipt renders if this session placed the order (current behavior) *or* the logged-in user owns it. No breaking change for existing demo sessions. |
| D4 | Cart across login | **Follow the user** | Login regenerates the session ID, which orphans the session-keyed DB cart. The login handler re-keys `carts.session_id` to the new session so a filled guest cart survives sign-in. |
| D5 | Auth page styling | Loading-dock system | Navy/bone/sun, Big Shoulders — same component language, focused linear forms like Checkout. |
| D6 | Playwright package | `@playwright/test` devDependency | This tier's only new dependency (approved scope). CI installs Chromium itself. |
| D7 | SSR runtime | On in the container | `INERTIA_SSR=true`, SSR server started by the start script; framework auto-falls back to CSR if it dies. |

## What each phase reverses from the docs

- "No authentication… no order history" → removed; roadmap items checked off.
- "SSR build and SEO metadata using `laravel::head`" → done.
- CI gap (audit-1 M11 / audit-2 M-08: no browser tests in CI) → closed.

---

## Phase A — Auth backend (all tests first-class)

| # | Item | Detail |
|---|---|---|
| A1 | **Migration**: `orders.user_id` | Nullable `foreign_id("user_id").constrained().null_on_delete()` — existing orders stay guest-owned; forward-only. |
| A2 | **Auth handlers** (`src/http/handlers/auth.rs`, new) | `show_login`/`login` (`#[laravel::auth::page(login)]`), `show_register`/`register` (`RedirectIfAuthenticated` group on the GETs). Inputs per docs: `Login { email (lowercase transform), password: Password, remember }`, `SignUp { name, email (unique), password (confirmed) }`. Login uses `auth.attempt(..).remember(..).throttle(Limit::per_minute(5))`; register uses `create!` + `auth.login`. Logout: `auth.logout()` + `inertia.clear_history()` + history-encryption enabled in the Inertia middleware's `configure`. |
| A3 | **Cart re-key on login** | Capture `session.id()` before `attempt`; after success, `UPDATE carts SET session_id = <new> WHERE session_id = <old>`. One helper in `cart.rs` (`rekey_cart(&session, old_id)`), unit-tested. |
| A4 | **Checkout stamps ownership** | `Authenticated<User>`-optional in `checkout::store`: when logged in, `orders.user_id = Some(user.id)`. Guest flow untouched. |
| A5 | **OrderPolicy** | `view(user, order) = order.user_id == Some(user.id)` (session-placed access stays in the handler as the guest half of the OR). `show` becomes: `placed == Some(id) || user owns order`, else 404. |
| A6 | **Order history** | `GET /orders` (Authenticate middleware) → user's orders, newest first, with item counts. `Store/Orders` page later in Phase B. |
| A7 | **Shared props** | `HandleInertiaRequests::share` adds `user: Option<User>` (via `request.user().await?`). `User` already `#[serde(skip)]`s password/remember-token — the doc's leak-safe design. |
| A8 | **Tests** (target ~+14) | register→login→logout round-trip; wrong password → field error; login throttle → rate-limited; guest cart survives login (re-key); checkout stamps user_id; history lists only own orders; stranger still 404 on receipts; owner reads order in a fresh session (cookie or not); register validation (dup email, weak password). |

## Phase B — Auth frontend + order history UI

| # | Item | Detail |
|---|---|---|
| B1 | `auth/Login.tsx`, `auth/Register.tsx` | Guest-only pages; focused single-column forms, inline errors, `useForm`, honest copy ("Demo store — accounts are local only"). |
| B2 | Header account menu | Logged out: "Sign in" link. Logged in: name + dropdown (Order history, Sign out). The drawer/header read the new shared `user` prop. |
| B3 | `Store/Orders.tsx` | Order history: reference, date, item count, total; each row links to its receipt. Empty state with honest copy. |
| B4 | Receipt page | Adds "Signed in as {name} — this order is saved to your account" when owned. |
| B5 | Checkout page | When logged in, prefill name/email from `user`; note that the order will attach to the account. |
| B6 | Tests | Rust feature tests cover props; browser behaviour covered in Phase C's suite. |

## Phase C — Playwright suite + CI job (covers A+B too)

| # | Item | Detail |
|---|---|---|
| C1 | `@playwright/test` + `playwright.config.ts` | `e2e/` directory; baseURL from env (CI: `127.0.0.1:8008`); `retries: 1`; Chromium project; webServer **not** used — CI starts the backend itself (production assets + release binary, per audit M-08). |
| C2 | **Journey specs** | `e2e/store.spec.ts`: catalog (hero, tiles, filters, result count) → add → toast+badge → drawer stepper → remove → undo → full cart → checkout → **one order from a double-click** → receipt copy. `e2e/auth.spec.ts`: register → header shows name → order in history → logout → login (wrong then right password) → guest cart survives login. `e2e/a11y-smoke.spec.ts`: axe-core (via `@axe-core/playwright`) on `/`, `/cart`, `/checkout`, `/login` — zero serious findings. |
| C3 | **Race regressions** (the audits' browser-only bugs, now permanent CI) | identical toasts re-announce (two adds); stepper keeps focus at the cap (`aria-disabled`, not `disabled`); typed+blur submits once (assert one request via page-level request count). |
| C4 | **CI `e2e` job** (`.github/workflows/ci.yml`) | `needs: [rust, frontend]`; services: postgres 17; steps: rust toolchain + cache → `cargo build --release` → `npm ci && npm run build` → `migrate --force` + `db:seed store --force` via the binary → start backend (`SERVER_HOST=0.0.0.0`, test `.env`) in background with health wait on `/up` → `npx playwright install --with-deps chromium` → `npx playwright test` → upload traces on failure. |
| C5 | Local parity | The container already has Chromium deps; `npx playwright install chromium` once there. The suite runs against the live container the same way (`PLAYWRIGHT_BASE_URL` env). |

## Phase D — SSR + SEO metadata (after C, so the suite verifies SSR HTML)

| # | Item | Detail |
|---|---|---|
| D1 | **Fix window access for SSR** | `Index.tsx`'s `filtersFromUrl` reads `window.location.search` in a `useState` initializer → crashes in Node. Guard with `typeof window === 'undefined'` defaults + hydrate from the URL in an effect (or move filter state to Inertia's URL feature — smallest diff wins: guard + effect). Audit the other two window users (LineStepper, ToastStack — handler-only, safe). |
| D2 | **Enable SSR** | `INERTIA_SSR=true` in `.env`; `npm run build:ssr`; start script gains the SSR server (`node bootstrap/ssr/app.js` alongside the binary, logged, non-fatal — the framework falls back to CSR automatically if it dies). Multi-stage Dockerfile gains the SSR bundle + node runtime step. |
| D3 | **Head metadata** (`laravel::head`) | `with_head` defaults in `app.rs`: title template `… · Crate & Cargo`, default description, canonical. Handlers: catalog (title/description), product `show` (name, description, canonical slug URL, OG tags, **Product JSON-LD** with price/availability per head.md's structured-data section). Drop per-page `<Head title>` where the server now owns titles (head.md: avoid double titles). |
| D4 | **SSR verification** | Playwright gains `e2e/ssr.spec.ts`: fetch `/` and `/products/{slug}` as raw HTML (no JS) → assert hero headline and product name present in the response body (server-rendered), head meta/OG/JSON-LD present. This is the gate that catches SSR regressions forever. |
| D5 | **Container rollout** | `INERTIA_SSR=true`, `build:ssr`, start-script update, README recovery runbook gains the SSR-server line (order: pg → ssr → backend). |

## Phase E — Docs + final verification

- AGENTS.md: auth conventions (guard already registered, page attributes, throttle, cart re-key, policy pattern), SSR conventions (window-usage rule, head::merge, title ownership), Playwright rules (where specs live, what must never regress, CI job).
- README: features (accounts, order history, SEO), routes table (+`/login`, `/register`, `/logout`, `/orders`), limitations rewrite (auth now exists; email flows still deferred), CI section, roadmap checkboxes.
- Full gates: `cargo fmt/clippy/test` (expect ~81+), `vp check`, `npm run build` + `build:ssr`, CI green on the e2e job, live journey through the public URL including register→history→logout, SSR HTML spot check externally, 320px + reduced-motion re-checks, zero console errors.

## Sequencing & risk

A → B → C → D → E. Auth first (it changes order semantics the tests must encode);
Playwright before SSR so the SSR spec lands in an already-running suite; SSR last
because it touches runtime and is the only phase with a Node dependency at runtime.

Risks: SSR + React 19 hydration quirks (mitigated: framework falls back to CSR on
any SSR failure, so worst case is today's behavior); CI minutes (~4-6 min for the
e2e job with the Rust release build cached); the cart re-key has a small race if
the same user logs in on two tabs simultaneously (last re-key wins, cart lines are
never duplicated thanks to the unique key — acceptable for the POC, documented).
