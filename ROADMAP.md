# Roadmap

Tracking completed baseline capabilities and planned follow-up work for **HarborBooks (`bill-commission-management-system`)**.

## Phase 1: v0.1.0 Baseline (Completed)

- [x] **Core data model & infrastructure** — Next.js 15 App Router, TypeScript, Tailwind CSS, PostgreSQL via Prisma (`prisma/schema.prisma`), `docker-compose.yml`, and idempotent seed script (`prisma/seed.ts`).
- [x] **Authentication & RBAC** — `bcryptjs` password hashing, `jose` HS256 JWT session cookies, login/logout/me endpoints, and `ADMIN`/`OPERATOR` route guards (`src/lib/auth.ts`).
- [x] **Tally-grade double-entry engine** — Strict voucher balancing, automatic voucher numbering, batch journal synchronization, split cash/bank supplier payments, debtor receipts with bill allocation, operating expense vouchers, and contra transfers (`src/lib/accounting.ts`, `src/lib/calculations.ts`).
- [x] **Reporting & dashboard aggregations** — Ledger balances map, trial balance, profit & loss, enriched bills with aging/overdue status, and dashboard summary (`src/lib/accounting-reports.ts`).
- [x] **Bill discounting & commission workflows** — Batch management, per-bill commission rate overrides, bill handover tracking, overdue alerts, WhatsApp reminder links, and local disk bill attachment uploads (`src/lib/storage.ts`, `src/app/api/**`).
- [x] **UI pages & shared modals** — Dashboard, Login, Batches, Batch Detail, Bills, Overdue Alerts, Ledgers, Ledger Statement, Accounting, and Settings pages plus shared `AppShell`, `ui`, `AddBillModal`, `SplitPaymentModal`, and `AccountingModals` components.
- [x] **Shared types & cleanup audit** — Extracted `src/lib/types.ts`, `src/lib/accounting-reports.ts`, shared calculation helpers, and modal components (PR #3).
- [x] **Unit test foundation** — Vitest setup (`vitest.config.ts`) and baseline unit tests in `src/lib/calculations.test.ts`.
- [x] **Project rules & baseline docs** — `AGENTS.md` (PR #2, PR #4), `CHANGELOG.md`, `docs/ARCHITECTURE.md`, and `ROADMAP.md`.

## Phase 2: Testing & Reliability (Planned)

- [ ] Expand unit test coverage to `computeCreditExposure`, `sumBillBalances`, `computeSupplierPaidAmount`, and date helpers in `src/lib/format.ts`.
- [ ] Add integration tests for transactional voucher posting and batch journal sync (`src/lib/accounting.ts`).
- [ ] Add CI workflow running `tsc --noEmit`, `npm run lint`, and `npm test` on pull requests.

## Phase 3: Production Readiness (Planned)

- [ ] Implement cloud storage driver (`s3` / `gcs` / `r2`) behind `StorageAdapter` in `src/lib/storage.ts`.
- [ ] Require `SESSION_SECRET` in production without falling back to the dev secret.
- [ ] Add exportable PDF/CSV statements for Trial Balance, Profit & Loss, and Ledger Statements.
