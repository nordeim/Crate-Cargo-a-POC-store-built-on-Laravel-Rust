# Crate & Cargo — Robustness Hardening + "Loading Dock" Redesign Plan

Sources: `Independent_Code_Review_Audit_with_Redesign_Suggestions_{1,2}.md`, adapted from
`mock_redesign_sample/`. Every framework API below was verified against the installed
laravel-rust 0.4.0 docs/source before planning.

---

## Design direction — "The Loading Dock, squared"

The mock sample is the chosen inspiration: deep ink-navy stage, warm bone ground, one
saturated sun-yellow accent, Big Shoulders condensed display type, Instrument Sans body,
per-product colour-field tiles, a cart drawer, honest copy.

**Adaptation rule:** the mock uses rounded pills, soft shadows and one gradient. This
codebase's hard aesthetic rules are squared edges, no shadows, no gradients. The mock is
therefore rendered in a **nautical-brutalist** form: flat colour fields, 2px ink borders,
square buttons, solid navy overlays instead of gradient fades. The palette, type scale,
layout and component structure carry over unchanged.

Solves audit-1 §6 ("one colour, one weight", tiny mono text everywhere, weak imagery,
metaphor competing with shopping) and audit-2 §8 (same visual volume everywhere,
theatrically inaccurate states).

---

## Phase 0 — Contain (security, small diffs)

| # | Item | Audit | Change |
|---|---|---|---|
| 0.1 | **Order PII is public** | C1 / H-01 | `checkout::store` stores `placed_order_id` in the session; `checkout::show` aborts 404 unless it matches. Sequential URLs stop leaking name/email. Tests: stranger gets 404, owner keeps receipt. *(Replaces the documented "guessable order URLs" limitation.)* |
| 0.2 | **Tracked `.env`** | H1 / C-01 | `git rm --cached .env`, add `.env.example`, exclude `.env`, `.toolchain/pgdata`, logs from `.dockerignore`. ⚠ `APP_KEY` rotation remains a manual owner action. |
| 0.3 | **Stale committed build** | H2 | `git rm -r --cached public/build`, add to `.gitignore`. CI already builds it. |
| 0.4 | **SSH image hardening** | C2 / H-05 | Compose: require `SSH_PUB_KEY` (`:?`), bind `127.0.0.1:2222:2222`, drop `NOPASSWD:ALL`. **Needs owner decision** — the live demo depends on this container. |
| 0.5 | **Dockerfile cannot clean-build** | H3 / H-02 | Multi-stage Node+Cargo build. **Proposed as follow-up** — heavy (11+ min cargo), live-demo risk. |

## Phase 1 — Backend integrity (robustness core)

| # | Item | Audit | Change |
|---|---|---|---|
| 1.1 | **Overselling** | H5 / H-04 | Conditional `UPDATE products SET stock = stock - qty WHERE stock >= qty` (audit-1's tested snippet), sorted by product id for consistent lock order, inside the existing `db::transaction`; shortage → rollback + per-line flash "Only N left of X — check your crate". **Reverses the "stock is advisory" rule — owner approval required.** |
| 1.2 | **No checkout throttle** | H6a | `Throttle::per_minute(10).bucket("checkout")` on the POST route. Works with the existing `trust_proxies` for correct per-IP keying. |
| 1.3 | **Checkout not idempotent** | H6b / H-03 | New nullable **unique** `orders.idempotency_key` column (migration). Checkout page generates `crypto.randomUUID()` into a hidden field; `store` inserts with the key; unique violation → look up the existing order → redirect to its receipt. Double-clicks and retries return the original order. |
| 1.4 | **Cart write races** | H4 | `add`/`update`/`remove` wrapped in `cache::lock(format!("cart:{}", session.id()), 10s).block(5s).get(..)` — serialises each session's read-modify-write. Verified via parallel-request script in Phase 3. |
| 1.5 | **99-cap bypass** | M1 | One shared ceiling `min(stock, 99)` enforced in `add`, `update` (already has stock rule; add 99) and `checkout` snapshot validation. Test: stock 200, add at 99 → capped. |
| 1.6 | **NUL byte → 500** | M2 | Reject control characters in `customer_name`/`email` validation. Test: name with `\0` → validation redirect, not 500. |
| 1.7 | **Per-line N+1 queries** | M-04 / L4 | `Product::query().filter(Product::id.is_in(&ids))` + `HashMap` keyed by id for `cart::resolve` and `checkout::snapshot_lines`; batch `create!([..])` for order items. |
| 1.8 | **No DB invariants** | M-06 | Forward-only migration: `CHECK (price_cents >= 0)`, `CHECK (stock >= 0)` on products; `CHECK (quantity > 0)`, `CHECK (line_total_cents >= 0)` on order_items; `CHECK (total_cents >= 0)` on orders. |
| 1.9 | **Start script overrides `.env`** | M12 | `docker/start-application-services.container.sh`: honour `DATABASE_URL` from `.env` (`${DATABASE_URL:-default}`), stop sourcing `.env` as shell. |

## Phase 2 — Redesign (mock adaptation)

**Tokens** (`resources/css/app.css` `@theme`): navy `#0c1530`, bone `#f7f5ef`, sun `#f4bf2a`,
per-product colour/ink pairs; Big Shoulders Variable (display, uppercase, tight leading) +
Instrument Sans Variable (body 16px), self-hosted OFL woff2 in `public/fonts/` (no npm deps);
mono reserved for true metadata only. Fix `motion-reduced:` → `motion-reduce:` (L6).

| # | Change | Fixes |
|---|---|---|
| 2.1 | **Persistent layout**: header + drawer + toast host live in a persistent Inertia layout — toasts/undo survive navigation | M10 |
| 2.2 | **Shared cart props**: `HandleInertiaRequests` shares `cart: { items, subtotal }` (batch-resolved, only when non-empty) — the drawer renders on every page | enables 2.5 |
| 2.3 | **Catalog**: hero (hero.webp, flat navy overlay, huge display headline, CTA), filter bar with result count (`role="status"`), colour-field tiles (two lead tiles double-width on lg), honest stock chips, `h2` card titles, URL-backed filters (survive back/forward), staggered entry, `preserveScroll` on add | 6.7, L10, M9, M6 |
| 2.4 | **Product page**: 2-col split — colour field + large image / info column with **one** price, description, CTA, honest stock line, facts `<dl>` from static craft map (marked illustrative); drop duplicate price/stock panels and "Catalog ref" | 6.8, 6.9 |
| 2.5 | **CrateDrawer replaces the `/cart` page**: native `<dialog>` slide-over — steppers with `aria-disabled` (never lose focus), minus-at-1 removes with an **inline Undo banner** (focus handed to Undo; persists until dismissed/superseded), live-subtotal announcement, checkout CTA, empty state. `/cart` route + page removed; tests updated | 6.10, M5, M-02, M10 |
| 2.6 | **Checkout page**: linear form, inline per-field errors (each line is its own form so server errors bind to the right input), one-time submit, idempotency hidden field, order summary aside, honest note "Demo store — no payment is processed" | M8/M-03, H6b UX side |
| 2.7 | **Confirmation**: "Thank you, {name}" + "Order received" (no "Packed" stamp), reference, snapshot ledger, total, honest demo note; session-gated via 0.1 | M-07, L11 |
| 2.8 | **Error page**: per-status copy (403/404/419/429/500/503) | M3 |
| 2.9 | **Toasts**: keyed by visit identity (repeats always announced), "View crate" action on add-toasts, actionable toasts persist until dismissed, pause on hover/focus | M4/M-09, M-10 |
| 2.10 | **Remove**: `FreeShippingMeter` (unmodelled shipping promise), global `undo.ts` listener approach, `CatalogControls` (replaced) | M-07, M-02 |
| 2.11 | **Craft map** (`lib/catalog-craft.ts`): slug → `{ color, ink, blurb, facts }`, single source, clearly illustrative | — |
| 2.12 | **Images**: copy the mock's 6 product webp + hero into `public/images/`; seeder's two `None` image_urls get paths; one-time SQL for the live container DB | 6.4 |

## Phase 3 — Verification gates

1. `cargo fmt --check` · `cargo clippy --all-targets -- -D warnings` · `cargo test --tests` (56 existing + new regression tests: order 404 for strangers, oversell last-unit, same-key checkout → one order, 99-cap, NUL rejection, control-char, constraints migration)
2. `npm run types:check` · `npm run check` · `npm run build`
3. Container: sync → build → restart → README sanity order (services, asset hash, external 200, tunnel CSRF POST)
4. agent-browser E2E: full journey + **new** assertions — stranger `/orders/{id}` → 404; rapid double-submit → one order; 10 parallel adds → badge 10; identical add twice → two toasts; stepper focus retained at cap; filters survive Back; keyboard-only pass; 320px reflow; navy/bone/sun contrast spot checks; external URL smoke

## Phase 4 — Docs reconciliation

AGENTS.md (domain rules: stock now decremented at checkout, checkout idempotent, orders
session-scoped; drawer architecture; craft map; fonts; the two recovered-image URLs),
README (features, honest-copy policy, limitations rewrite, drop stale roadmap/LICENSE/
screenshot claims — L9/L-01).

## Out of scope (follow-ups)

Authentication · payments/reservations · SSR/SEO · Playwright/Vitest CI (M-08/M-11) ·
Dockerfile multi-stage rewrite (H3, proposed separately) · PAD/CLAUDE full rewrite
(targeted corrections only) · `npm audit` transitive bumps (L3).

## Sequencing

Phase 0 (0.1–0.3) → Phase 1 (1.1–1.8) with tests green after each → Phase 2 redesign
(interaction fixes baked into new components) → Phase 3 gates → Phase 4 docs. Each phase
commits separately (`feat:`/`fix:`/`docs:` prefixes).
