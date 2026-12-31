# Changelog

All notable changes to **HarborBooks (`bill-commission-management-system`)** are documented in this file.

## [Unreleased]

- **Auth hardening (`fix/auth-hardening`):** Pinned JWT verification to `HS256`, added `User.tokenVersion` revocation, derived cookie `secure` strictly from runtime config, added per-IP/email login rate limiting (`429` + `Retry-After`) in `src/lib/rate-limit.ts`, enforced `MAX_PASSWORD_LENGTH = 128` before `bcryptjs`, stripped `tokenVersion` from `/api/auth/me`, and removed hardcoded demo credentials from `/login` (#33).
- **Mobile bottom nav & `More` drawer (`fix/mobile-appshell-bottom-nav`):** Replaced `AppShell`'s truncated 5-slot mobile nav with a uniform 5-column bar (4 primary tabs + `More` dialog drawer with `>= 44px` tap targets, `Escape`/focus management, and safe-area padding), kept `ADMIN` routes strictly hidden from `OPERATOR`, clamped overdue badges at `99+`, and extracted testable helpers into `src/lib/navigation.ts` (#29).

- **Production `SESSION_SECRET` enforcement (`feat/require-session-secret-in-prod`):** Required a non-empty `SESSION_SECRET` of at least 32 bytes when `NODE_ENV === "production"` and moved secret lookup outside `verifySessionToken`'s `try/catch` so misconfiguration fails fast (#12).
- **Accounting module split (`refactor/split-accounting-module`):** Split `src/lib/accounting.ts` into `accounting-constants.ts`, `accounting-vouchers.ts`, and `accounting.ts`, and updated `accounting-reports.ts` to import `SYSTEM_LEDGERS` from `accounting-constants.ts` to eliminate the circular import (#18).
- **Build-time linting (`chore/remove-eslint-ignore-during-builds`):** Removed `eslint.ignoreDuringBuilds: true` from `next.config.ts` so `npm run build` enforces ESLint checks (#16).
- **Agile operating kit (`chore/agile-operating-kit`):** Added ESLint config, GitHub Actions CI (`tsc`, `lint`, `test`, `build`), Issue/PR templates, ADR template, `docs/WORKFLOW.md` playbook, and `*.tsbuildinfo` gitignore rule.
- **Baseline unit tests (`chore/baseline-unit-tests`):** Expanded Vitest coverage for `calculations.ts` and `format.ts`, and added unit test suites (`bill-metrics`, `auth`, `storage`, `accounting`, `accounting-vouchers`, `accounting-reports`) kept under 300 lines per file.

## [v0.1.0 - Baseline]

Baseline snapshot reflecting `main` through commit `f45c3d4` (PRs #2, #3, #4).

### Added
- **Initial HarborBooks v1 system** (`8bffa78`):
  - Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS web application with PostgreSQL via Prisma ORM (`prisma/schema.prisma`, `docker-compose.yml`).
  - Double-entry Tally-style accounting schema: `Company`, `User`, `AccountGroup`, `AccountLedger`, `DiscountingBatch`, `ReceivableBill`, `Voucher`, `VoucherEntry`, and `BillAllocation`.
  - Seed script (`prisma/seed.ts`) bootstrapping company settings, Admin/Operator accounts, standard account groups, system ledgers, and sample data.
  - Authentication and session management (`src/lib/auth.ts`) using `bcryptjs` password hashing, `jose` HS256 JWT cookies, and role guards (`ADMIN`, `OPERATOR`).
  - Core domain logic and utilities in `src/lib/`:
    - `calculations.ts`: voucher balance enforcement, bill commission computation, lifecycle/overdue status metrics, batch journal voucher builder, and aging buckets.
    - `accounting.ts`: atomic voucher numbering, system ledger lookups, batch journal voucher synchronization, split supplier payments, debtor receipts with bill allocation, operating expense vouchers, and contra transfers.
    - `format.ts`: INR formatting, Indian phone normalization, IST date helpers, money rounding, and WhatsApp reminder URL builder.
    - `storage.ts`: pluggable `StorageAdapter` with local disk implementation for bill attachment uploads (`./uploads`).
    - `prisma.ts`: shared Prisma client singleton.
  - REST API routes under `src/app/api/`:
    - Auth: `login`, `logout`, `me`.
    - Core workflows: `batches`, `batches/[id]`, `batches/[id]/bills`, `bills`, `bills/[id]`, `bills/handover`.
    - Accounting & reporting: `ledgers`, `ledgers/[id]`, `vouchers`, `vouchers/[id]`, `reports`, `dashboard`.
    - Admin & uploads: `settings`, `users`, `upload`, `uploads/[key]`.
  - App UI pages under `src/app/`: Dashboard (`/`), Login (`/login`), Batches (`/batches`, `/batches/[id]`), Bills (`/bills`), Overdue Alerts (`/alerts`), Ledgers (`/ledgers`, `/ledgers/[id]`), Accounting (`/accounting`), and Settings (`/settings`).
  - Shared UI primitives and shell in `src/components/AppShell.tsx` and `src/components/ui.tsx`.
  - Unit tests in `src/lib/calculations.test.ts` configured with Vitest (`vitest.config.ts`).
  - PWA manifest (`public/manifest.json`), environment template (`.env.example`), and uploads directory (`uploads/.gitkeep`).
- **Project rules** (`1ebf6c6`, PR #2): Added `AGENTS.md` defining architecture boundaries, code hygiene, git workflow, and verification rules.
- **Documentation & testing rules** (`c7ddee9`, PR #4): Updated `AGENTS.md` to require `CHANGELOG.md`, `docs/ARCHITECTURE.md`, unit tests, and PR check reporting for every change.

### Refactored
- **Cleanup audit** (`c52d171`, PR #3):
  - Extracted shared UI/domain types into `src/lib/types.ts`.
  - Extracted accounting report/query builders into `src/lib/accounting-reports.ts` (`getLedgerBalancesMap`, `getTrialBalance`, `getProfitAndLoss`, `getEnrichedBills`, `getDashboardSummary`) and re-exported them from `src/lib/accounting.ts`.
  - Added shared helpers in `src/lib/calculations.ts` (`computeCreditExposure`, `sumBillBalances`, `computeSupplierPaidAmount`).
  - Extracted reusable modal components into `src/components/AccountingModals.tsx`, `src/components/AddBillModal.tsx`, and `src/components/SplitPaymentModal.tsx`.
  - Simplified pages (`src/app/accounting/page.tsx`, `src/app/alerts/page.tsx`, `src/app/batches/[id]/page.tsx`, `src/app/bills/page.tsx`, `src/app/page.tsx`) and batch API routes (`src/app/api/batches/route.ts`, `src/app/api/batches/[id]/route.ts`) to reuse shared modules.
