# Crate & Cargo: Codebase Review, Audit and Redesign

**Repository:** `nordeim/Crate-Cargo-a-POC-store-built-on-Laravel-Rust` at `08b4014`
**Live site:** https://crate-cargo.jesspete.shop/
**Scope:** application code (`src/`, `resources/`, `database/`, `tests/`, `e2e/`), build, container and CI config, the four project documents, and the live UI. The vendored `skills/` directory was scanned for secrets only. It was not reviewed.

---

## 1. Verdict

The backend core is **better than a typical POC**. Cart mutations take row locks, stock uses conditional decrements, money is integer cents, the database has CHECK constraints, and receipts are session or owner scoped. Every gate the project defines passes.

The problems sit in what those gates do not test: stock changing under an existing cart, a few hostile inputs, the clean-container path, and the persistent UI shell. Visually the site is tidy and consistent but **static and flat**. It reads as a competent template, not a brand.

| Severity | Count |
|---|---|
| Critical | 0 |
| High | 4 |
| Medium | 12 |
| Low | 12 |
| Informational | 4 |

**Fix first:** H1 (customers get stuck), H2 (personal data crosses sessions), H4 (the documented Docker path serves errors), H3 (throttles can be bypassed).

### What was executed

| Check | Result |
|---|---|
| `cargo test --tests` (Rust 1.99.1, PostgreSQL 17) | 79 / 79 pass |
| `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings` | clean |
| `npm run types:check`, `npm run check`, `npm run build` | clean |
| Playwright E2E against a local debug build | 24 / 24 pass (`APP_NAME` must be set) |
| 7 new reproduction tests (`audit/audit_repro.rs`) | all 7 fail, confirming H2, H3, M1–M3, L2 and the server half of H1 |
| Live site: Chromium at 1440px and 390px, axe, console, headers | one serious axe violation; screenshots reviewed |
| OSV query of 389 locked crates | no advisories |
| `npm audit` | 1 high, 1 moderate |

**Not done:** the Docker images were not built, no load test was run, and no orders or accounts were created on the live site (guest cart actions only).

Confidence labels: **Verified** = executed and observed. **Reasoned** = read from code. **Assumed** = depends on a stated assumption.

---

## 2. Architecture as built, and alignment with the documents

```
Browser ─ Cloudflare tunnel ─ Laravel Rust (Axum) :8008 ─ PostgreSQL
                                 │  web routes: session, CSRF, Inertia
                                 ├─ handlers/store/{products,cart,checkout}, handlers/auth
                                 ├─ shared props: user + resolved cart (lazy)
                                 └─ Node SSR server :13714 (falls back to client rendering)
React 19 pages ─ persistent StoreLayout ─ CrateDrawer + ToastStack
```

- A database cart (`carts`, `cart_items`), one per session, with a lock on the cart row.
- Checkout runs in one transaction: lock, idempotency lookup, price snapshot, conditional stock decrement, order insert, cart clear.
- Accounts exist. Guest checkout still works. Order history is owner scoped.

### Documentation drift (finding M10)

| Document claim | Code reality |
|---|---|
| `CLAUDE.md`, `Project_Architecture_Document.md`: no authentication | Register, login, logout, order history |
| Both: stock is advisory and never decremented (ADR-004); "do not fix" | Checkout decrements stock transactionally |
| Both: session cart (ADR-003) | Database cart. The session cart is only a legacy import path |
| PAD design system: Instrument Serif, Archivo, paper `#f4efe6`, oxide | Big Shoulders, Instrument Sans, navy, bone, sun |
| `CLAUDE.md`, PAD: 56 tests. `AGENTS.md`: 67 | 79 |
| README: one seeded product has no image | All six have images |
| README, `AGENTS.md`: "cart badge pop" | `--animate-badge-pop` is defined and never used |
| README: removals offer an Undo that receives focus | True in the drawer, false on `/cart` |
| README intro: stops before authentication | README features list accounts |

This matters because the stale documents are agent instructions. An agent following `CLAUDE.md` could "restore" advisory stock or the session cart. **Fix:** regenerate the PAD from the code, make `CLAUDE.md` a short pointer to `AGENTS.md`, and remove hand-written test counts.

---

## 3. High findings

### H1. A cart line gets stuck when stock drops, and checkout is blocked
- **Location:** `resources/js/components/LineStepper.tsx` (`apply`), `src/http/handlers/store/cart.rs` (`UpdateCartItem::rules`)
- **Evidence (Verified, browser):** 4 mugs in the cart, stock set to 2, press "−". Quantity stays 4 with "You can pack up to 2 of this." At stock 0 the message is "up to 0". There are **0 Remove buttons**. Repro test R3 shows the server also rejects 10 → 9 when stock is 3.
- **Impact:** every decrease is refused while the line stays above stock. The only ways out are typing an exact valid number, or typing `0`, which nothing on screen suggests. Checkout keeps failing.
- **Fix:** clamp decreases to the cap, remove when the cap is 0, and always show a Remove button.
  ```ts
  const target = next < item.quantity ? Math.min(next, cap) : next;
  if (target < 1) return onRemove();
  if (target > cap) { /* existing message */ }
  ```
  Also flag over-stock lines in `ResolvedCart` so the UI can explain the change before checkout.

### H2. An idempotency key is global, so one session can read another's receipt
- **Location:** `checkout.rs`, `store` (lookup by `Order::idempotency_key` only)
- **Evidence (Verified, R2):** session A checks out with key `shared`. Session B submits the same key, is redirected to A's order, and reads `ada@example.com` with status 200. The lookup result is written into B's `placed_order_id`.
- **Impact:** disclosure of name, email and order contents. The shipped UI uses random UUIDs, so accidental collision is very unlikely. An attacker needs a known or leaked key, or a client that sends weak keys. Two sessions racing on one key would also hit the unique index and likely return a 500 (Reasoned).
- **Fix:** scope the key on the server. The cart id survives login, so no migration is needed:
  ```rust
  let scoped = input.idempotency_key.as_ref().map(|k| format!("{}:{k}", cart.id));
  ```
  Use `scoped` for both lookup and insert, and make the key required. Update the existing test that asserts the raw key.

### H3. Every proxy is trusted while port 8008 is published
- **Location:** `src/app.rs` `trust_proxies(["*"])`; `docker-compose*.yml` publishes `8008:8008` on all interfaces
- **Evidence (Verified, local):** 12 bad logins from one `X-Forwarded-For` value hit the throttle. 12 from rotating values never did. `X-Forwarded-Host: evil.example` became the canonical and Open Graph URL (R5).
- **Impact:** login and checkout throttles can be bypassed by anyone who reaches the backend directly. Absolute URLs can be poisoned. On the live site a spoofed `X-Forwarded-Host` did **not** get through Cloudflare. The `X-Forwarded-For` behaviour through the tunnel was not tested.
- **Fix:** trust only the tunnel or Docker gateway address, set from an env var. Bind the published port to `127.0.0.1`. Validate the host against `APP_URL`.

### H4. The documented clean Docker path serves errors, and SSR never starts
- **Location:** `Dockerfile`, `docker-compose.yml`, `docker/start-application-services.container.sh`
- **Evidence:**
  - The binary run without `APP_KEY` starts and listens, then returns **500** with "no encryption key has been specified" (Verified).
  - Neither the Dockerfile nor compose sets `APP_KEY`, and only `.env.example` is copied, which has it empty (Reasoned; image not built).
  - SSR starts only if `grep "^INERTIA_SSR=true" $APP_DIR/.env` matches. No `.env` exists, so `ENV INERTIA_SSR=true` is ignored (Reasoned).
  - `APP_NAME` is unset too, so titles read "· Laravel" (Verified locally).
- **Impact:** `docker compose up --build` reports success, because the script only checks the port, and then fails every page.
- **Fix:** require `APP_KEY` in compose (`${APP_KEY:?set APP_KEY}`), set `APP_NAME`, `APP_ENV=production` and `APP_DEBUG=false`, test `$INERTIA_SSR` as well as `.env`, and health-check `GET /` rather than the port. Add a CI job that builds the image and curls it.

---

## 4. Medium findings

| ID | Finding and location | Evidence | Impact | Recommended fix | Confidence |
|---|---|---|---|---|---|
| M1 | `cart::restore` writes quantity 0 when stock is 0 and the line exists | R1: **500**, `cart_items_quantity_range` violation | Server error on Undo | If the clamped quantity is 0, flash "sold out" and return before writing | Verified |
| M2 | `SignUp.name` lacks the control-character rule that checkout has | R4: NUL byte → **500**, invalid UTF-8 from PostgreSQL | Anyone can trigger 500s | Reuse `not_regex(r"[\p{Cc}\p{Cf}]")` | Verified |
| M3 | No throttle on `POST /register` or cart endpoints | R6: 30 accounts created | Account spam, bcrypt CPU load, unbounded `carts` rows | `Throttle::per_minute` buckets on both (after H3) | Verified (register), Reasoned (cart) |
| M4 | Header "Crate (n)" does nothing on `/cart` and `/checkout`: `StoreLayout` does not mount the drawer there | 0 dialogs open. After clicking Home, the drawer **pops open by itself** | Dead primary control, then a surprise modal. Toast "View crate" is equally dead | Render a `<Link href="/cart">` on those pages, or always mount the drawer | Verified (live) |
| M5 | Quantity input cannot be cleared: empty parses to the old value | Backspace keeps `1`; typing `2` gives **12** | Wrong quantities, especially on mobile | Hold a string draft, validate on blur or Enter | Verified (live) |
| M6 | Toasts live outside the modal `<dialog>` | "View crate" click is intercepted while the drawer is open | Errors raised from the drawer are dimmed, unclickable and likely unannounced | Put a status region inside the dialog | Verified (click), Reasoned (screen reader) |
| M7 | `crypto.randomUUID()` needs a secure context (`Checkout.tsx`) | On `http://shop.test:8008/checkout`: TypeError, **blank page** | Checkout unusable over plain HTTP on a LAN or IP | Issue the key from the server as a page prop | Verified |
| M8 | Tailwind scans the whole repository, including `skills/` | CSS is 132.68 kB and hash-identical to live. With `source(none)` it is **22.36 kB** | About six times the render-blocking CSS | `@import 'tailwindcss' source(none); @source '../js'; @source '../views';` (the views line keeps `antialiased`). With exactly these lines: 22.44 kB | Verified (sizes) |
| M9 | `/cart`: image link has no name (`alt=""`); Remove drops focus to `<body>` | axe `link-name` (serious); `activeElement` = BODY | WCAG 2.4.4 and 2.4.3 problems. The E2E axe suite missed it | Name the link or hide it from the tab order; focus Undo. Share one crate-line component with the drawer | Verified (live) |
| M10 | Project documents contradict the code | Section 2 | Misleads maintainers and agents | See Section 2 | Verified |
| M11 | Carts are keyed only by session, with no cleanup | `carts` has no `user_id`; no pruning job | A signed-in cart is lost on logout or expiry and does not follow users across devices. Orphan rows grow | Add `carts.user_id`, merge on login, schedule pruning | Reasoned |
| M12 | The SSH image (documented as the live runtime) adds sshd, Chromium and automation CLIs to the serving container | `Dockerfile.ssh`, `AGENTS.md` | Large attack surface; code can drift from git | Serve from the slim image; deploy by image tag, not `tar` over SSH | Reasoned |

---

## 5. Low and informational findings

| ID | Finding | Fix | Confidence |
|---|---|---|---|
| L1 | Sold-out tile renders `StockBadge` twice. The price-row copy is `absolute` with no positioned parent; with reduced motion it lands at page (16,16) behind the header | Use a separate inline "Sold out" label | Verified |
| L2 | Login always redirects to `/`, losing the intended `/orders` (R7) | Use the framework's intended redirect | Verified |
| L3 | No CSP, HSTS or Referrer-Policy. `nosniff` and `X-Frame-Options` are present; cookies are `Secure` | Add headers at the app or edge | Verified |
| L4 | Home has no `og:image`; `/sitemap.xml` is 404 | Add both | Verified |
| L5 | Product page: flat panel colour does not match the photo backdrop, leaving visible side bands | Feather the image edge or use cut-out photography | Verified |
| L6 | Mobile hero is the desktop photo at 35% opacity: muddy, product unreadable, subtitle hidden | Art-direct a portrait crop | Verified |
| L7 | Error page shows the raw framework message ("Not Found") as its footer and has no navigation | Remove the message; reuse the store shell | Verified |
| L8 | Stale `theme-color` (`#f4efe6`) and progress colour (`#B33A1A`); unused Archivo and Instrument Serif fonts | Align tokens, delete files | Verified |
| L9 | `npm audit`: `es-toolkit` (high, via Inertia; the affected `compat template` is probably unused), `semver` (moderate, dev only) | Update the lockfile | Verified (advisory), Assumed (reachability) |
| L10 | Guests keep only their last receipt; order history is unpaginated | Signed receipt token; paginate | Reasoned |
| L11 | CI actions are not SHA-pinned; no `cargo audit` or image build; Dependabot covers Actions only. The Dockerfile copies `src` before its dependency-cache step, so the cache never helps. Node is downloaded without a checksum | Pin, add jobs, fix layer order | Reasoned |
| L12 | 126 MB of unrelated `skills/` in the repo; leftover scaffold (`example-channel` returning `true`, hourly `inspire`, permissive CORS on nonexistent `api/*`) | Move skills out; delete leftovers | Verified |

**Informational**
1. Product facts and colours are hard-coded in `lib/catalog-craft.ts`. A new product gets a generic fallback.
2. The manual stock refund loop in checkout is unnecessary if the closure returns a typed error and lets the transaction roll back.
3. `toLocaleDateString()` under SSR can cause hydration mismatches (Reasoned).
4. The tree and history pattern scan found no committed credentials, only documented sample strings. Local setup scripts use the password `postgres`.

---

## 6. UI/UX critique of the live site

**What works:** strong condensed type, consistent tokens, good product photography, honest copy, no horizontal overflow, clean axe results on most pages, and a fast first paint (about 0.8–1.5 s in my single runs).

**Why it feels flat**

1. **No narrative.** A headline, a photo, a filter bar, a grid. Six products do not need search and sort above the fold. The toolbar makes a boutique look like an inventory screen.
2. **One beat of motion.** Cards fade up 10px once. Nothing responds to scroll, so scrolling reveals no surprise.
3. **Hard rectangles everywhere.** "No shadows, no radii" removes all depth. Split hero, block, block, block.
4. **Colour without light.** Six saturated tiles compete equally. None is the star.
5. **The crate is missing from the experience.** The brand is about packing a crate, yet adding an item only increments `Crate (1)`.
6. **Product pages are thin:** one image, three facts, no scale, detail, related goods or story.
7. **Utility pages are bare:** cart, checkout and login float in large empty areas, and the confirmation is a plain ledger.

---

## 7. Redesign: "Unpack the crate"

A working prototype of the landing page ships with this report (`src/`). It reuses the repository's photographs and self-hosted fonts. Cart state is local and nothing is ordered.

| Scene | What happens | Purpose |
|---|---|---|
| 1. Hero | Oversized headline, then the crate photo grows from an inset card to full bleed as you scroll | One cinematic object |
| 2. Manifesto | A statement lights up word by word | Pace and voice |
| 3. The unpacking | A pinned stage: each scroll step lifts one good out, the room changes to its colour, and name, price and facts follow | Replaces the grid as the primary story |
| 4. Pack your own | Tap goods into a six-slot crate with a live total | Makes the brand idea the interaction |
| 5. Close | A large sign-off and an honest demo note | Ending, not just a footer |

**Prototype checks (executed):** type check and build pass; axe reports no violations at 1440×900, 390×844, 1280×640 and with reduced motion; no horizontal overflow or console errors; Remove keeps focus inside the dialog and Escape closes it. It was tested in Chromium only, not Safari, Firefox or a physical phone. The single-file build is about 721 kB (426 kB gzipped) because images and fonts are inlined; a production port should serve them as separate files.

**UX rules the prototype follows**
- Every crate line has a Remove button (the H1 lesson).
- The crate drawer is a native modal `<dialog>` with its messages inside it.
- `prefers-reduced-motion` swaps pinned and scrubbed effects for a static stacked layout.
- Sold-out goods stay visible and cannot be added.

**Next steps beyond the landing page**
- Product page: large sticky gallery, material close-ups, a scale reference, sticky buy bar on mobile, "packs well with".
- Checkout: one column with a persistent summary, then a stamped "packing slip" confirmation.
- Catalogue: move search and sort to a `/goods` route, and show them once the range exceeds about 12.
- Photography: transparent cut-outs and three angles per product. This is the biggest single quality gain; CSS can only disguise square photos.

**Porting it into the Inertia app**
- Scroll hooks must not touch `window` during render (SSR). The prototype reads it in effects or behind a guard.
- Feed scenes from `products` props and move blurbs, facts and colours into database columns.
- Keep the existing server cart and replace only the local reducer with `router.post`.
- Carry over the existing E2E selectors or update them in the same commit.
- Lazy-load below-the-fold images and serve responsive sizes.

---

## 8. Target architecture

```
src/
  domain/            pure rules: quantity ceiling, pricing, order totals (unit tested)
  services/          CartService, CheckoutService (own the transactions)
  http/handlers/     parse → call service → map outcome to redirect or page
resources/js/
  features/catalog | crate | checkout | account
  components/ui/     accessible primitives (Radix dialog, toast)
  motion/            scroll hooks, reduced-motion policy
```

1. **One cart mutation path.** `setQuantity(product, n)` clamps to the ceiling and treats 0 as delete. Add, update and restore all use it, which removes H1 and M1 as a class.
2. **Cart owned by user or session**, with merge on login and scheduled pruning.
3. **Reconcile on read.** Return `adjustments[]` when stock or price changed, and show them.
4. **Server-issued checkout attempt** (`checkout_attempts(cart_id, key, order_id)`), replacing the client key.
5. **Explicit order lifecycle** (`pending → paid → packed → shipped`) as an enum with a CHECK, plus `orders.public_id` for URLs.
6. **Catalog content in the database:** facts, accent colour, image set, position.
7. **Operations:** structured logs with the `x-request-id` already sent, a readiness check that queries the database, immutable images, a volume for PostgreSQL or a managed database, and tested backups.
8. **Before real payments:** payment intents with webhook idempotency, stock reservation with expiry, email verification and password reset, an audited admin.

### Suggested order of work
1. H1 with a regression test, then H2.
2. H4 and H3, with an image-build smoke job in CI.
3. M1–M7 and M9. Turn `audit/audit_repro.rs` into permanent tests.
4. M8 (a one-line change), then the documentation reset.
5. Port the redesign scene by scene.

---

## Appendix: reproducing the evidence

```bash
cp audit/audit_repro.rs <repo>/tests/zz_audit_repro.rs
cd <repo>
export DATABASE_URL=postgres://postgres@127.0.0.1:5433/laravel
cargo test --test zz_audit_repro   # expected today: 7 failures
```

Each test asserts the correct behaviour, so it should pass once its finding is fixed. R2 and R6 may need adjusting to match the fix you choose.

No changes were committed or pushed to the repository. No deploy key was provided, and this was an audit, so no application code was modified.
