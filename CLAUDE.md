# Crate & Cargo

A small demo storefront built on **Laravel Rust 0.4.0** — typed `#[model]` structs,
Inertia + React 19 + TypeScript + Tailwind CSS v4, PostgreSQL 17, SSR, and a
transactional checkout that consumes stock.

## Read AGENTS.md first — it is the single source of truth

**`AGENTS.md` owns every project rule**: the rootless toolchain and commands,
container recovery and post-restart sanity order, the verified framework API
facts, frontend and testing conventions, and the domain rules (database-backed
carts with row locking, stock consumed at checkout, cart-scoped idempotency,
session-or-owner receipts).

This file deliberately does **not** duplicate those facts. Earlier versions of
this document described a session cart, advisory stock and "no authentication" —
all superseded — and agents following them reintroduced resolved bugs.
When the code and any document disagree, the code wins; fix the document.

## Where things are

| Need | Go to |
|---|---|
| How to run, test, format, lint, deploy | `AGENTS.md`, then `README.md` |
| Why the architecture is what it is | `Project_Architecture_Document.md` (ADRs, regenerated 2026-12-28) |
| The verified framework API | `docs/laravel-rust-api-notes.md` + `skills/` |
| The audit trail | `docs/audit-remediation-plan.md` and the reports it cites |
