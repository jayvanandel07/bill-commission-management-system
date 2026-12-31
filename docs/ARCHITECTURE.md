# Architecture

Overview of **HarborBooks (`bill-commission-management-system`)**, a Tally-grade double-entry bill discounting and commission management system built with Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, and PostgreSQL (via Prisma).

## High-Level Structure

```text
├── .github/                 # CI workflows, Issue templates, and PR template
├── docs/                    # Architecture notes, WORKFLOW.md playbook, and ADRs (decisions/)
├── prisma/                  # Database schema and seed script
├── public/                  # Static assets (PWA manifest)
├── src/
│   ├── app/
│   │   ├── api/             # REST API route handlers
│   │   └── */page.tsx       # Next.js App Router UI pages
│   ├── components/          # Shared shell, UI primitives, and modals
│   └── lib/                 # Domain logic, accounting engine, auth, formatting, types, tests
├── uploads/                 # Local disk storage for uploaded bill attachments
├── docker-compose.yml       # Local PostgreSQL 16 service definition
└── vitest.config.ts         # Unit test configuration
```

## Database & Persistence (`prisma/`)

- **`prisma/schema.prisma`**: PostgreSQL schema with enums (`UserRole`, `AccountNature`, `DebtorCategory`, `VoucherType`, `EntryType`) and models:
  - `Company`: tenant configuration (`overdueThresholdDays`, `workingCapitalPool`).
  - `User`: authenticated users with `ADMIN` / `OPERATOR` roles, active status, and `tokenVersion` for JWT revocation.
  - `AccountGroup`: chart-of-accounts groupings (`ASSET`, `LIABILITY`, `INCOME`, `EXPENSE`, `EQUITY`).
  - `AccountLedger`: cash, bank, capital, commission income, expense, debtor, and supplier ledgers (with optional `debtorCategory`, `creditLimit`, `phoneNumber`, `isSystem`).
  - `DiscountingBatch`: supplier bill-discounting batches with default `commissionRate` and linked `journalVoucherId`.
  - `ReceivableBill`: individual bills in a batch with optional `commissionRateOverride`, `presentedDate`, and `photoUrl`.
  - `Voucher` & `VoucherEntry`: double-entry journal, payment, receipt, and contra vouchers.
  - `BillAllocation`: links debtor credit voucher entries to specific receivable bills.
- **`prisma/seed.ts`**: Idempotent database seed creating the initial company, admin/operator accounts, standard Tally `SYSTEM_GROUPS`, system ledgers (`CASH`, `BANK`, `CAPITAL`, `COMMISSION_INCOME`, `OPERATING_EXPENSES`), and sample records.

## Domain & Library Modules (`src/lib/`)

| Module | Responsibility | Key Exports / Business Logic |
| --- | --- | --- |
| `src/lib/types.ts` | Shared TypeScript interfaces used across pages, modals, and API responses. | `VoucherEntryView`, `JournalVoucherView`, `VoucherRow`, `BillRow`, `BatchDetail`, `BatchBillItem`, `DebtorLedgerOption` |
| `src/lib/calculations.ts` | Pure, testable double-entry and bill-metric calculation logic (no DB dependency). | `BillStatus`, `VoucherLineInput`, `assertBalancedVoucher`, `computeBillCommission`, `computeBillStatusAndMetrics`, `buildBatchJournalLines`, `bucketBillAging`, `computeCreditExposure`, `sumBillBalances`, `computeSupplierPaidAmount` |
| `src/lib/accounting-constants.ts` | System chart-of-accounts group and ledger code constants (zero internal imports). | `SYSTEM_GROUPS`, `SYSTEM_LEDGERS` |
| `src/lib/accounting.ts` | Transactional voucher numbering, system ledger lookups, and batch journal sync. Re-exports constants from `accounting-constants.ts` and reporting helpers from `accounting-reports.ts`. | `nextVoucherNo`, `getSystemLedger`, `syncBatchJournalVoucherTx` |
| `src/lib/accounting-vouchers.ts` | Transactional double-entry voucher posting commands. | `postSplitPaymentToSupplier`, `postDebtorReceipt`, `postExpenseVoucher`, `postContraVoucher` |
| `src/lib/accounting-reports.ts` | Read-side aggregation queries for financial reports and dashboards. | `getLedgerBalancesMap`, `getTrialBalance`, `getProfitAndLoss`, `getEnrichedBills`, `getDashboardSummary` |
| `src/lib/auth.ts` | Password hashing (`MAX_PASSWORD_LENGTH = 128`), `HS256`-pinned JWT session cookies with `tokenVersion` revocation, runtime-derived `secure` cookie flag (`shouldUseSecureCookie`), and API authorization guards. | `SESSION_COOKIE_NAME`, `MAX_PASSWORD_LENGTH`, `SessionPayload`, `shouldUseSecureCookie`, `hashPassword`, `verifyPassword`, `signSessionToken`, `verifySessionToken`, `getSession`, `setSessionCookie`, `clearSessionCookie`, `requireApiAuth`, `requireApiAdmin` |
| `src/lib/rate-limit.ts` | In-memory fixed-window rate limiter with expiry pruning and client IP extraction for auth endpoints (single-instance scope). | `LOGIN_IP_EMAIL_MAX`, `LOGIN_IP_MAX`, `LOGIN_WINDOW_MS`, `RateLimitResult`, `checkRateLimit`, `resetRateLimit`, `clearAllRateLimits`, `getClientIp` |
| `src/lib/format.ts` | Currency, phone, date, rounding, and WhatsApp reminder formatting helpers. | `formatINR`, `normalizeIndianPhone`, `toISODateString`, `todayISTDateString`, `parseDateOnly`, `daysBetweenDates`, `roundMoney`, `buildWhatsAppReminderUrl` |
| `src/lib/navigation.ts` | Pure role-scoped navigation config, mobile 5-slot partitioning, active route matching, and overdue badge clamping helpers. | `AppUserRole`, `NavRouteId`, `NavItemConfig`, `MobileNavPartitions`, `ALL_NAV_ITEMS`, `getNavItemsForRole`, `getMobileNavPartitions`, `isNavPathActive`, `isAnyMoreRouteActive`, `formatOverdueBadge` |
| `src/lib/storage.ts` | Pluggable file upload storage interface with local disk adapter (`UPLOAD_DIR` / `./uploads`). | `StorageAdapter`, `getStorageAdapter` |
| `src/lib/prisma.ts` | Global Prisma client singleton to avoid exhausting connections in dev. | `prisma` |
| `src/lib/calculations.test.ts` | Vitest unit tests for core voucher balancing, commission overrides, and batch journal line generation in `calculations.ts`. | Test suites for `calculations.ts` (journal/commission) |
| `src/lib/bill-metrics.test.ts` | Vitest unit tests for bill lifecycle/overdue boundaries, aging buckets, credit exposure, balance sums, and supplier paid totals in `calculations.ts`. | Test suites for `calculations.ts` (metrics/exposure) |
| `src/lib/format.test.ts` | Vitest unit tests for INR formatting, Indian phone normalization, date helpers (`todayISTDateString`, `parseDateOnly`, `daysBetweenDates`, `toISODateString`), money rounding, and WhatsApp reminder URLs. | Test suites for `format.ts` |
| `src/lib/auth.test.ts` | Vitest unit tests for password hashing/bounds, `HS256`-pinned JWT signing/verification, `tokenVersion` revocation, production `SESSION_SECRET` validation, runtime cookie flags, `getSession`, and API auth/admin guards (mocking `next/headers` and Prisma). | Test suites for `auth.ts` |
| `src/lib/rate-limit.test.ts` | Vitest unit tests for fixed-window rate limiting, window reset, key isolation, and client IP extraction. | Test suites for `rate-limit.ts` |
| `src/lib/storage.test.ts` | Vitest unit tests for `LocalDiskStorageAdapter` using isolated temp directories (MIME mapping, nested directory creation, missing files, path traversal protection). | Test suites for `storage.ts` |
| `src/lib/accounting.test.ts` | Vitest unit tests for system constants, voucher numbering, system ledger lookups, and batch journal sync (mocking Prisma). | Test suites for `accounting.ts` (sync/numbering) |
| `src/lib/accounting-vouchers.test.ts` | Vitest unit tests for split supplier payments, debtor receipts with bill allocation, operating expense vouchers, and contra transfers (mocking Prisma). | Test suites for `accounting-vouchers.ts` |
| `src/lib/accounting-reports.test.ts` | Vitest unit tests for ledger balance maps, trial balance, profit & loss, enriched bills, and dashboard summary aggregations (mocking Prisma). | Test suites for `accounting-reports.ts` |
| `src/lib/navigation.test.ts` | Vitest unit tests for role-filtered navigation, mobile 5-slot partitioning, `OPERATOR` RBAC isolation, active path matching, and overdue badge clamping. | Test suites for `navigation.ts` |

## UI Components (`src/components/`)

| Component | Responsibility |
| --- | --- |
| `src/components/AppShell.tsx` | Authenticated application shell, desktop sidebar, mobile 5-slot bottom nav (4 primary tabs + `More` trigger with clamped overdue badge and safe-area padding), header, and user/company context (`AppShell`, `CurrentUser`, `CompanyInfo`). |
| `src/components/MobileMoreDrawer.tsx` | Accessible mobile bottom-sheet drawer (`role="dialog"`, `aria-modal="true"`, `Escape` close, focus trap/restore, scroll lock) housing overflow routes, theme toggle, and sign out with `>= 44px` tap targets (`MobileMoreDrawer`, `NAV_ICONS`). |
| `src/components/ui.tsx` | Reusable UI primitives: `Modal`, `StatusBadge`, `VoucherBadge`. |
| `src/components/AddBillModal.tsx` | Modal form for adding a receivable bill to a batch with live commission and debtor exposure preview (`AddBillModal`). |
| `src/components/SplitPaymentModal.tsx` | Modal form for recording cash/bank split supplier payments or debtor receipts (`SplitPaymentModal`). |
| `src/components/AccountingModals.tsx` | Modals for recording operating expense vouchers and cash/bank contra transfers (`ExpenseModal`, `ContraModal`). |

## App Router Pages (`src/app/`)

| Route / File | Responsibility |
| --- | --- |
| `src/app/layout.tsx`, `src/app/globals.css` | Root HTML layout, metadata, viewport config, and Tailwind global styles. |
| `src/app/login/page.tsx` | User sign-in page. |
| `src/app/page.tsx` | Executive dashboard: liquidity, receivables/payables, working capital utilization, aging buckets, P&L summary, and top-risk debtors. |
| `src/app/batches/page.tsx` | List and creation of discounting batches. |
| `src/app/batches/[id]/page.tsx` | Batch detail view: bills list, linked journal voucher, add-bill modal, and split supplier payment modal. |
| `src/app/bills/page.tsx` | Receivable bills ledger with status/overdue filters, handover actions, receipt posting, and WhatsApp reminders. |
| `src/app/alerts/page.tsx` | Overdue bills and follow-up alerts view with WhatsApp reminder links. |
| `src/app/ledgers/page.tsx` | Chart of accounts / ledger directory and creation. |
| `src/app/ledgers/[id]/page.tsx` | Individual ledger statement view. |
| `src/app/accounting/page.tsx` | Daybook / voucher register, trial balance, profit & loss, expense modal, and contra transfer modal. |
| `src/app/settings/page.tsx` | Company settings (overdue threshold, working capital pool) and user management. |

## API Route Handlers (`src/app/api/`)

| Endpoint | Methods | Responsibility |
| --- | --- | --- |
| `/api/auth/login` | `POST` | Authenticates user credentials and sets session cookie. |
| `/api/auth/logout` | `POST` | Clears session cookie. |
| `/api/auth/me` | `GET` | Returns current authenticated session and company info. |
| `/api/dashboard` | `GET` | Returns dashboard summary metrics (`getDashboardSummary`). |
| `/api/reports` | `GET` | Returns trial balance and profit & loss reports. |
| `/api/batches` | `GET`, `POST` | Lists discounting batches or creates a new batch. |
| `/api/batches/[id]` | `GET`, `PATCH`, `DELETE` | Fetches batch detail (with paid/due totals and journal voucher), updates, or deletes a batch. |
| `/api/batches/[id]/bills` | `POST` | Adds a bill to a batch and atomically rebuilds its journal voucher. |
| `/api/bills` | `GET` | Lists enriched receivable bills (`getEnrichedBills`). |
| `/api/bills/[id]` | `PATCH`, `DELETE` | Updates or deletes a bill and syncs its batch journal voucher. |
| `/api/bills/handover` | `POST` | Marks bills as presented (`presentedDate`). |
| `/api/ledgers` | `GET`, `POST` | Lists account ledgers with balances or creates a new ledger. |
| `/api/ledgers/[id]` | `GET`, `PATCH`, `DELETE` | Fetches ledger statement, updates ledger details, or deletes non-system ledgers. |
| `/api/vouchers` | `GET`, `POST` | Lists vouchers or posts payment/receipt/expense/contra vouchers. |
| `/api/vouchers/[id]` | `DELETE` | Deletes a voucher. |
| `/api/settings` | `GET`, `PATCH` | Reads or updates company configuration. |
| `/api/users` | `GET`, `POST` | Lists or creates company users (Admin). |
| `/api/upload` | `POST` | Saves uploaded bill attachment via `getStorageAdapter()`. |
| `/api/uploads/[key]` | `GET` | Streams a stored bill attachment by key. |

## Core Business Rules

- **Double-entry invariant:** Every voucher must have strictly positive entries and balanced debits and credits (`|Dr - Cr| <= 0.01`), enforced by `assertBalancedVoucher`.
- **Batch journal sync:** Adding, modifying, or removing bills in a batch atomically rebuilds the batch's `JOURNAL` voucher (`Dr Debtors === Cr Supplier Net Payable + Cr Commission Income`).
- **Commission override:** Each bill uses `commissionRateOverride` when provided, otherwise falls back to the batch's `commissionRate`.
- **Bill lifecycle & aging:** Status progresses `PENDING` → `PRESENTED` → `PARTIALLY_SETTLED` → `SETTLED`. All unpaid bills aged `>= overdueThresholdDays` (default `13` days, IST) are flagged overdue and bucketed into `0–3`, `4–12`, and `13+` days.
