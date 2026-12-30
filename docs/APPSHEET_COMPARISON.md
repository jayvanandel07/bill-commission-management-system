# AppSheet vs HarborBooks — Comparison & Improvement Plan

This document compares the live **Harbour Management** AppSheet app (`FishCommissionAgent-902401965`, v`1.100241`, inspected read-only) against **HarborBooks** (`bill-commission-management-system`, Next.js 15 / Prisma / PostgreSQL) and defines the agreed, phased implementation plan for HarborBooks.

> **Status:** Plan only — no application code has been changed yet.

---

## 1. Side-by-Side Comparison

| Area | AppSheet (`Harbour Management`) | HarborBooks (Current Repo) | Verdict / Gap |
| --- | --- | --- | --- |
| **Accounting Engine** | Single-entry `Ledger Log` (`INFLOW`/`OUTFLOW`) + manual categories | Double-entry Tally-style `Voucher` + `VoucherEntry` + `BillAllocation` with strict balance invariant (`assertBalancedVoucher`) | **HarborBooks ahead** — audit-grade accounting |
| **Bill Lifecycle & Partial Payments** | `PENDING COLLECTION` → `HANDED OVER` → `SETTLED`; row cards hide `Amount Due` while group pills sum it | `PENDING` → `PRESENTED` → `PARTIALLY_SETTLED` → `SETTLED`; `/bills` shows both `Amount` and `Balance` columns side by side | **HarborBooks ahead** — add grouping, search, sorting & thumbnails |
| **Destructive Action Safety** | 1-click `Delete` on nearly every row card; styled as green primary button on `Visit_Detail` | `DELETE` API routes enforce `requireApiAdmin()` and block deleting bills with receipts or auto-managed batch journals | **HarborBooks ahead** — keep delete controls gated/confirmed in UI |
| **Daily Cash/Bank Audit Log** | Tracks `₹500`–`₹10` note counts, actual bank balance, bill counts, and remarks (no expected/variance comparison) | **Missing** — no physical audit model, API, or UI | **Gap → Phase 1 (In Scope)** |
| **Receipt Photos on Bills** | Inline thumbnails on `Active Bills` / `All Bills` (blank gaps when missing) | Upload & storage exist (`src/lib/storage.ts`, `/api/upload`), but `/bills` table lacks inline thumbnail preview | **Gap → Phase 2 (In Scope)** |
| **Grouping, Search & Sorting** | `Active Bills` groups by `Date` and `Merchant` (though `All Bills` and `Merchant → Bills` sort oldest-first) | `/bills` has status filter chips and bulk handover, but no search bar, grouping toggle, or sort selector | **Gap → Phase 2 (In Scope)** |
| **Date Formatting & Labels** | Mixes `DD/MM/YYYY` and `MM/DD/YYYY`; leaks raw schema names (`Entity_Name`, `User_Type`, `Report_Link`) and typos (`"Recieved"`) | Centralizes helpers in `src/lib/format.ts` (`toISODateString`, `todayISTDateString`), currently rendering ISO dates in tables | **Gap → Phase 2 (In Scope)** |
| **Overdue Aging & Follow-up** | `Days to Settle` counter on bill cards | `ageDays`, `isOverdue`, configurable `overdueThresholdDays`, aging buckets (`0–3`, `4–12`, `13+`), and WhatsApp reminder links (`/alerts`, `/bills`) | **HarborBooks ahead** |
| **Dashboard KPIs** | Cash, Bank, Net Funds, Turnover, Revenue, Outstanding, Capital Deployed, raw Looker Studio link | Liquidity, receivables/payables, working capital utilization, aging buckets, P&L summary, top-risk debtors (`/`) | **HarborBooks ahead** |
| **Loans Module** | Dedicated `Loans` view with `INFLOW`/`OUTFLOW` repayments (unclear `Balance Payable` vs `Amount Due`) | Generic `AccountLedger` + `Voucher` only | **Out of Scope** (deferred) |
| **Multi-Entity Switcher & 4-Tier RBAC** | `Manage Entities` + 4 roles (`Super Admin`, `Admin`, `Operator`, `Viewer`) | `Company` tenant model + 2 roles (`ADMIN`, `OPERATOR`) | **Out of Scope** (deferred) |
| **AppSheet Historical Migration** | Data stored in Google Sheets / AppSheet | Seed script (`prisma/seed.ts`) | **Out of Scope** (deferred) |

---

## 2. Agreed Scope

### In Scope
1. **Daily Cash/Bank Audit Log (one audit per date, upsert)**
   - Denomination counts: `₹500`, `₹200`, `₹100`, `₹50`, `₹20`, `₹10`.
   - Actual bank balance (`Decimal(14, 2)`).
   - Actual bill count: bills `In Hand` (`PENDING`).
   - Auto-computed **System Expected** values at audit date (expected cash from `CASH` ledger, expected bank from `BANK` ledger, expected `PENDING` bill count).
   - Auto-computed **Variance** (`Actual - Expected`) for cash, bank, and in-hand bill count — highlighted clearly when non-zero.
   - Optional remarks field.
   - Upsert semantics enforced by `@@unique([companyId, auditDate])`.
2. **Bills & Ledger UX Improvements**
   - Optional **Merchant (Debtor)** and **Date** grouping on `/bills` with **matching `Balance` subtotals** (never mixing `Bill Amount` rows with `Amount Due` group headers).
   - **Receipt thumbnail & lightbox preview** on `/bills` (with a clean placeholder icon when `photoUrl` is missing or fails to load).
   - **Search box & column sorting** on `/bills` (newest first by default, oldest first, highest balance, oldest due/age).
   - **Friendly display labels & consistent `DD/MM/YYYY` IST date formatting** via `src/lib/format.ts` across bills and ledger views.

### Explicitly Out of Scope
- Dedicated Loans module (borrower advances / repayment schedule).
- Multi-entity UI switcher (`CCSF`, `Bethel Boat`).
- Expanding RBAC beyond `ADMIN` / `OPERATOR` (`VIEWER`, `SUPER_ADMIN`).
- Historical CSV/Google Sheets migration scripts from AppSheet.

---

## 3. Phased Implementation Plan

Follows [`AGENTS.md`](../AGENTS.md): business logic stays in `src/lib/`, shared types in `src/lib/types.ts`, files kept roughly under 250–300 lines, and every calculation/helper paired with unit tests.

### Phase 1: Daily Cash/Bank Audit Log

#### 1.1 Database Schema (`prisma/schema.prisma`)
Add `DailyAudit` model linked to `Company` and `User`:
- `id` (`String @id @default(cuid())`)
- `companyId` (`String`, relation to `Company` with `onDelete: Cascade`)
- `auditDate` (`DateTime @db.Date`)
- `note500`, `note200`, `note100`, `note50`, `note20`, `note10` (`Int @default(0)`)
- `actualBankBalance` (`Decimal @db.Decimal(14, 2)`)
- `actualBillsInHand` (`Int @default(0)`)
- `remarks` (`String?`)
- `createdById` (`String?`, relation to `User` with `onDelete: SetNull`)
- `createdAt`, `updatedAt`
- Constraint: `@@unique([companyId, auditDate])` and `@@index([companyId, auditDate])`

#### 1.2 Pure Domain Logic & Shared Types
- **`src/lib/audit-calculations.ts`** *(new, pure, no DB dependency)*:
  - `computeDenominationTotal(counts)` — sums `500×n500 + 200×n200 + 100×n100 + 50×n50 + 20×n20 + 10×n10` with `roundMoney` and rejects negative counts.
  - `computeAuditVariance(actual, expected)` — returns `{ cashVariance, bankVariance, billsInHandVariance, isBalanced }`.
- **`src/lib/types.ts`** *(modify)*:
  - Add `NoteDenominationCounts`, `DailyAuditExpected`, `DailyAuditVariance`, and `DailyAuditRow`.
- **`src/lib/audit-calculations.test.ts`** *(new)*:
  - Unit tests covering zero counts, mixed denominations, negative/invalid inputs, exact match variance (`isBalanced: true`), surplus/shortage variance, and decimal rounding on bank balances.

#### 1.3 API Route Handlers
- **`src/app/api/audits/route.ts`** *(new)*:
  - `GET`: lists audits sorted **newest-first** (`auditDate DESC`) with server-computed expected values & variance (from `getLedgerBalancesMap` / bill counts as of `auditDate`), plus an optional `?date=YYYY-MM-DD` lookup returning expected figures to prefill the form.
  - `POST`: validates with `zod` (non-negative integers for note/bill counts, finite bank balance), upserts by `(companyId, auditDate)`, and returns the saved audit with live expected + variance.
- **`src/app/api/audits/[id]/route.ts`** *(new)*:
  - `DELETE`: guarded by `requireApiAdmin()`.
- **`src/lib/audit-queries.ts`** *(new, server-side helper)*:
  - `getSystemExpectedForDate(companyId, auditDate)` — computes expected `CASH` ledger balance, `BANK` ledger balance, and `PENDING` (in-hand) bill count.
  - Unit tests in `src/lib/audit-queries.test.ts` (mocking Prisma, matching existing `accounting-reports.test.ts` convention).

#### 1.4 UI Page & Navigation
- **`src/app/audits/page.tsx`** *(new)*:
  - Responsive layout avoiding AppSheet's 12-column horizontal overflow:
    - Top summary/form card for creating or updating the selected date's audit with live **Actual Cash**, **System Expected**, and **Variance** readouts (green when `₹0.00` / balanced, red/amber when mismatched).
    - Compact history table showing `Date (DD/MM/YYYY)`, `Cash Actual / Expected / Var`, `Bank Actual / Expected / Var`, `Bills In Hand (Actual / Expected / Var)`, `Remarks`, and expandable denomination breakdown.
- **`src/components/AppShell.tsx`** *(modify)*:
  - Add `Daily Audit` navigation link.

---

### Phase 2: Bills & Ledger UX Improvements

#### 2.1 Pure Formatting, Grouping & Sorting Helpers
- **`src/lib/format.ts`** *(modify)*:
  - Add `formatDateDMY(dateStr)` — formats `YYYY-MM-DD` consistently as `DD/MM/YYYY` (returns `""` or `"—"` gracefully for null/invalid values).
- **`src/lib/bill-grouping.ts`** *(new, pure, under 200 lines)*:
  - `filterBillsByQuery(bills, query)` — case-insensitive match on `billRefNo`, `billNo`, and `debtorName`.
  - `sortBills(bills, sortKey)` — supports `DATE_DESC` (default), `DATE_ASC`, `BALANCE_DESC`, `AGE_DESC`.
  - `groupBills(bills, groupBy)` — supports `NONE`, `DEBTOR`, `DATE`; each group header computes `totalAmount`, `totalBalance` (**matching the row `Balance` column**), and `billCount`.
- **`src/lib/types.ts`** *(modify)*:
  - Add `BillSortKey`, `BillGroupMode`, `BillGroup`.
- **`src/lib/bill-grouping.test.ts`** *(new)* + **`src/lib/format.test.ts`** *(update)*:
  - Test `formatDateDMY` (valid, null, empty, leap year).
  - Test filtering, all sort modes (including tie-breakers), and group subtotal accuracy (including partial settlements and empty lists).

#### 2.2 Modular UI Components (Keeping `/bills` Under 250–300 Lines)
- **`src/components/BillControlsBar.tsx`** *(new)*:
  - Status filter chips, search input, group toggle (`None` / `Debtor` / `Date`), sort dropdown, and bulk `Mark Presented` button.
- **`src/components/ReceiptLightbox.tsx`** *(new)*:
  - Click-to-expand modal displaying the bill's receipt image with fallback state if missing or broken.
- **`src/app/bills/page.tsx`** *(modify)*:
  - Wire up `BillControlsBar` and `ReceiptLightbox`.
  - Render compact receipt thumbnail per row (clean icon placeholder when `photoUrl` is null).
  - When grouped, show group header pills displaying `count`, `Amount`, and **`Balance Due`** clearly labeled so subtotals always match the rows underneath.
  - Use `formatDateDMY` for bill dates.
- **Consistent `DD/MM/YYYY` Dates & Friendly Labels** *(incremental edits)*:
  - Apply `formatDateDMY` and friendly status/label wording across `src/app/alerts/page.tsx`, `src/app/batches/page.tsx`, `src/app/batches/[id]/page.tsx`, and `src/app/ledgers/[id]/page.tsx`.

---

## 4. Verification & Documentation Checklist (Per PR)

Per [`AGENTS.md`](../AGENTS.md), each implementation PR will include:
- [ ] Prefixed branch (`feat/daily-audit-log`, `feat/bills-ux-improvements`) — never push directly to `main`.
- [ ] Updated `CHANGELOG.md` under `## [Unreleased]` with a 1-line summary.
- [ ] Updated `docs/ARCHITECTURE.md` documenting any added modules, routes, and schema models.
- [ ] Unit tests for all new/modified pure functions and query helpers.
- [ ] Passing checks reported in the PR description:
  - `npx tsc --noEmit`
  - `npm test`
  - `npm run lint` (if configured)
