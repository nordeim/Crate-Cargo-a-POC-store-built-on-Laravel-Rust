# Crate & Cargo — Project Status Review (verified against ground truth, 2026-12-22)

## Executive summary

Phases 0–4 are complete and committed; `main == origin/main` at HEAD `6fbc73bd` feat: add transactional checkout and order confirmation. Every verification gate passes — 56/56 tests, `cargo fmt --check` clean, `cargo clippy --all-targets -- -D warnings` clean, `npm run types:check`/`check`/`build` pass, `laravel route:list` shows all 8 store routes. Phase 4 is fully closed (the earlier force-push of `8c29b729` → `6fbc73bd` succeeded). Phase 5 is partially in progress (fonts downloaded into `public/fonts/` but not yet applied to `app.html`/`app.css`); Phases 6–7 have not started.

Working tree is clean except untracked `.agent/`, `.agents/` symlinks, stray `docs/ff1` (URL text file — remove), and `docs/progress_log.bak` (backup — keep).

## Ground truth (commands run, all green)

| Check | Command | Result |
|---|---|---|
| Full backend suite | `cargo test --tests` | 56/56 pass — 23 cart, 14 checkout, 8 models, 6 products, 5 seeders |
| Format | `cargo fmt --check` | clean |
| Lint | `cargo clippy --all-targets -- -D warnings` | clean |
| Types | `npm run types:check` | pass |
| Frontend check | `npm run check` | pass |
| Build | `npm run build` | pass |
| Route surface | `laravel route:list` | all 8 store routes registered: `/`, `/products/{product}`, `/cart` + 3 cart mutations, `POST /checkout`, `GET /orders/{order}` |
| Push state | `git branch -vv` | `main == origin/main` |

## Commit ledger vs. master plan phases

| Commit | Phase | Content | Plan compliance |
|---|---|---|---|
| `f1b5f50` | 0 | Scaffold import (67 files) | ✅ per plan |
| `bb4d3d0` | 0 | execution-plan.md committed | ✅ |
| `8760d9f` | 0 | API notes + version pins | ✅ |
| `ca9a2f7` | 1 | Schema, models, factories, seeder, 5 WebP images | ✅ |
| `b1168d7` | 2 | Catalog + product pages, scaffold example removal | ✅ (1 documented deviation) |
| `f2e00be` | 3 | Session cart, live-resolved, stock-aware | ✅ |
| `6fbc73bd` | 4 | Checkout + order page + 14 tests | ✅ closed (amended from `8c29b729`, force-pushed) |

## Deviations ledger (all documented in the log/API notes, all reasonable)

| Deviation | Assessment |
|---|---|
| Phase 2 registered only 2 of 8 routes; cart/checkout routes added with handlers in Phases 3–4 | Good call — avoids dead stub handlers; recorded in API notes §2 |
| Seeder attribute `#[seeder(without_events)]` + fn name `store()` | Docs-verified correction to plan wording |
| CartItem adds `slug` + `stock` beyond plan field list | UI needs them; fine |
| CheckoutOutcome::Rejected(String) | Plan allowed this (stock message needs formatting) |
| Product images composed with Pillow (image-gen tool had empty billing) | Plan allowed "generated or composed"; script lives in `/tmp/opencode/`, not committed |
| Fonts downloaded (`public/fonts/`) but not yet applied | Phase 5 in progress; `app.html` still loads `fonts.bunny.net`; `app.css` lacks `@font-face` |

## What remains

| Phase | State | Key items |
|---|---|---|
| 5 — design system | partially in progress | Apply self-hosted fonts: add `@font-face` + `--font-sans`/`--font-mono` + shadow tokens to `resources/css/app.css`; remove `fonts.bunny.net` links from `resources/views/app.html`; progress bar `#F53003` → `#B33A1A` in `app.tsx`; restyle `Error.tsx`; trap audit (space-y/shadow-sm/gradient/raw-`<a>` absent); verify + `docs/screenshot.png`; commit |
| 6 — CI | not started | Adapt scaffold `ci.yml`: pin `dtolnay/rust-toolchain@1.99`, `postgres:17-alpine` |
| 7 — docs | not started | README/AGENTS reconciled for 422→redirect-back and tests-exist claims; this file finalized |

## Route table (current, reconciled with `src/routes/web.rs`)

| Method | URI | Handler | Inertia page |
|---|---|---|---|
| GET | `/` | `store::products::index` | `Store/Index` |
| GET | `/products/{product}` | `store::products::show` | `Store/Show` |
| GET | `/cart` | `store::cart::show` | `Store/Cart` |
| POST | `/cart/items/{product}` | `store::cart::add` | — |
| POST | `/cart/items/{product}/update` | `store::cart::update` | — |
| POST | `/cart/items/{product}/remove` | `store::cart::remove` | — |
| POST | `/checkout` | `store::checkout::store` | — |
| GET | `/orders/{order}` | `store::checkout::show` | `Store/Order` |
