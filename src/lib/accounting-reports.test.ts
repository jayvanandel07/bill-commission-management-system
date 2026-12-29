import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const db = vi.hoisted(() => ({
  voucherEntry: { findMany: vi.fn() },
  accountLedger: { findMany: vi.fn() },
  company: { findUnique: vi.fn() },
  receivableBill: { findMany: vi.fn() },
  voucher: { count: vi.fn() },
}));

vi.mock("./prisma", () => ({ prisma: db }));

import {
  getDashboardSummary,
  getEnrichedBills,
  getLedgerBalancesMap,
  getProfitAndLoss,
  getTrialBalance,
} from "./accounting-reports";

beforeEach(() => {
  vi.clearAllMocks();
  db.voucherEntry.findMany.mockResolvedValue([]);
  db.accountLedger.findMany.mockResolvedValue([]);
  db.company.findUnique.mockResolvedValue(null);
  db.receivableBill.findMany.mockResolvedValue([]);
  db.voucher.count.mockResolvedValue(0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("getLedgerBalancesMap", () => {
  it("returns empty map when no entries exist and aggregates net Dr/Cr with rounding", async () => {
    expect((await getLedgerBalancesMap("c1")).size).toBe(0);

    db.voucherEntry.findMany.mockResolvedValueOnce([
      { ledgerId: "L1", entryType: "DEBIT", amount: 100.1 },
      { ledgerId: "L1", entryType: "DEBIT", amount: 0.2 },
      { ledgerId: "L1", entryType: "CREDIT", amount: 40 },
      { ledgerId: "L2", entryType: "CREDIT", amount: "200.5" },
    ]);

    const map = await getLedgerBalancesMap("c1");
    expect(map.get("L1")).toEqual({ debit: 100.3, credit: 40, netDr: 60.3, netCr: -60.3 });
    expect(map.get("L2")).toEqual({ debit: 0, credit: 200.5, netDr: -200.5, netCr: 200.5 });
  });
});

describe("getTrialBalance", () => {
  it("filters out zero-balance ledgers and checks balancing within 0.01 tolerance", async () => {
    db.accountLedger.findMany.mockResolvedValueOnce([
      { id: "L1", name: "Cash", group: { code: "CASH", name: "Cash-in-Hand", nature: "ASSET" } },
      { id: "L2", name: "Capital", group: { code: "CAP", name: "Capital", nature: "EQUITY" } },
      { id: "L3", name: "Unused", group: { code: "EXP", name: "Expenses", nature: "EXPENSE" } },
    ]);
    db.voucherEntry.findMany.mockResolvedValueOnce([
      { ledgerId: "L1", entryType: "DEBIT", amount: 1000.01 },
      { ledgerId: "L2", entryType: "CREDIT", amount: 1000 },
    ]);

    const tb = await getTrialBalance("c1");
    expect(tb.rows).toHaveLength(2);
    expect(tb.totalDebit).toBe(1000.01);
    expect(tb.totalCredit).toBe(1000);
    expect(tb.balanced).toBe(true);

    // Imbalance > 0.01 flagged unbalanced
    db.accountLedger.findMany.mockResolvedValueOnce([
      { id: "L1", name: "Cash", group: { code: "CASH", name: "Cash-in-Hand", nature: "ASSET" } },
      { id: "L2", name: "Capital", group: { code: "CAP", name: "Capital", nature: "EQUITY" } },
    ]);
    db.voucherEntry.findMany.mockResolvedValueOnce([
      { ledgerId: "L1", entryType: "DEBIT", amount: 100 },
      { ledgerId: "L2", entryType: "CREDIT", amount: 90 },
    ]);
    const unbalanced = await getTrialBalance("c1");
    expect(unbalanced.balanced).toBe(false);
  });
});

describe("getProfitAndLoss", () => {
  it("computes empty P&L, net profit, and net loss clamping contra-nature balances to zero", async () => {
    expect(await getProfitAndLoss("c1")).toEqual({
      incomes: [],
      expenses: [],
      totalIncome: 0,
      totalExpenses: 0,
      netProfit: 0,
    });

    db.accountLedger.findMany.mockResolvedValueOnce([
      { id: "INC1", name: "Commission", group: { name: "Direct Incomes", nature: "INCOME" } },
      { id: "INC2", name: "Reversed Income", group: { name: "Direct Incomes", nature: "INCOME" } },
      { id: "EXP1", name: "Office Rent", group: { name: "Indirect Expenses", nature: "EXPENSE" } },
    ]);
    db.voucherEntry.findMany.mockResolvedValueOnce([
      { ledgerId: "INC1", entryType: "CREDIT", amount: 500 },
      { ledgerId: "INC2", entryType: "DEBIT", amount: 200 },
      { ledgerId: "EXP1", entryType: "DEBIT", amount: 800 },
    ]);

    const pnl = await getProfitAndLoss("c1");
    expect(pnl.incomes[1].amount).toBe(0);
    expect(pnl.totalIncome).toBe(500);
    expect(pnl.totalExpenses).toBe(800);
    expect(pnl.netProfit).toBe(-300);
  });
});

describe("getEnrichedBills", () => {
  it("returns empty list when no bills exist", async () => {
    expect(await getEnrichedBills("c1")).toEqual([]);
  });

  it("enriches bills with aggregated allocations, latest receipt date, and default threshold 13", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-28T06:00:00Z"));

    db.company.findUnique.mockResolvedValueOnce(null);
    db.receivableBill.findMany.mockResolvedValueOnce([
      {
        id: "bill-1",
        billRefNo: "RB-1",
        billNo: "101",
        batchId: "b1",
        date: new Date("2026-12-10T00:00:00Z"),
        debtorId: "deb-1",
        amount: "10000",
        commissionRateOverride: 3,
        presentedDate: new Date("2026-12-11T00:00:00Z"),
        photoUrl: "/api/uploads/a.jpg",
        notes: "urgent",
        batch: { batchNo: "B-001", commissionRate: 2, supplier: { name: "Alpha" } },
        debtor: { name: "SJM", phoneNumber: "+91 98401 11223", creditLimit: "50000" },
        allocations: [
          { amount: 4000, voucherEntry: { voucher: { date: new Date("2026-12-12T00:00:00Z") } } },
          { amount: 6000, voucherEntry: { voucher: { date: new Date("2026-12-15T00:00:00Z") } } },
        ],
      },
      {
        id: "bill-2",
        billRefNo: "RB-2",
        billNo: "102",
        batchId: "b1",
        date: new Date("2026-12-15T00:00:00Z"),
        debtorId: "deb-2",
        amount: 5000,
        commissionRateOverride: null,
        presentedDate: null,
        photoUrl: null,
        notes: null,
        batch: { batchNo: "B-001", commissionRate: 2, supplier: { name: "Alpha" } },
        debtor: { name: "KKR", phoneNumber: null, creditLimit: null },
        allocations: [],
      },
    ]);

    const [settled, pending] = await getEnrichedBills("c1");
    expect(settled.status).toBe("SETTLED");
    expect(settled.ageDays).toBe(5);
    expect(settled.effectiveRate).toBe(3);
    expect(settled.debtorCreditLimit).toBe(50000);
    expect(settled.presentedDate).toBe("2026-12-11");

    expect(pending.status).toBe("PENDING");
    expect(pending.ageDays).toBe(13);
    expect(pending.isOverdue).toBe(true);
    expect(pending.effectiveRate).toBe(2);
    expect(pending.debtorCreditLimit).toBeNull();
    expect(pending.presentedDate).toBeNull();
  });
});

describe("getDashboardSummary", () => {
  it("handles empty database safely with fallback defaults and zero division guards", async () => {
    const summary = await getDashboardSummary("c1");
    expect(summary.companyName).toBe("HarborBooks");
    expect(summary.overdueThresholdDays).toBe(13);
    expect(summary.workingCapitalPool).toBe(6500000);
    expect(summary.avgDaysToSettle).toBe(0);
    expect(summary.poolUtilizationPct).toBe(0);
    expect(summary.totalLiquidity).toBe(0);
    expect(summary.topRiskDebtors).toEqual([]);
    expect(summary.trialBalanceBalanced).toBe(true);
  });

  it("aggregates liquidity, AP/AR, status counts, pool utilization=0 guard, and caps topRiskDebtors at 6", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-28T06:00:00Z"));

    db.company.findUnique.mockResolvedValue({
      name: "Test Co",
      overdueThresholdDays: 10,
      workingCapitalPool: 0,
    });
    db.accountLedger.findMany.mockResolvedValue([
      { id: "cash", systemCode: "CASH", name: "Cash", group: { code: "CASH_IN_HAND", name: "Cash", nature: "ASSET" } },
      { id: "bank", systemCode: "BANK", name: "Bank", group: { code: "BANK_ACCOUNTS", name: "Bank", nature: "ASSET" } },
      { id: "sup", systemCode: null, name: "Supplier", group: { code: "SUNDRY_CREDITORS", name: "Creditors", nature: "LIABILITY" } },
    ]);
    db.voucherEntry.findMany.mockResolvedValue([
      { ledgerId: "cash", entryType: "DEBIT", amount: 1000 },
      { ledgerId: "bank", entryType: "DEBIT", amount: 4000 },
      { ledgerId: "sup", entryType: "CREDIT", amount: 5000 },
    ]);
    db.voucher.count.mockResolvedValue(3);

    const debtors = Array.from({ length: 7 }, (_, i) => ({
      id: `b-${i}`,
      billRefNo: `RB-${i}`,
      billNo: `${i}`,
      batchId: "batch-1",
      date: new Date("2026-12-10T00:00:00Z"),
      debtorId: `d-${i}`,
      amount: (i + 1) * 100,
      commissionRateOverride: null,
      presentedDate: i === 0 ? new Date("2026-12-11T00:00:00Z") : null,
      photoUrl: null,
      notes: null,
      batch: { batchNo: "B1", commissionRate: 2, supplier: { name: "Supplier" } },
      debtor: { name: `Debtor ${i}`, phoneNumber: null, creditLimit: 1000 },
      allocations:
        i === 1
          ? [{ amount: 50, voucherEntry: { voucher: { date: new Date("2026-12-12T00:00:00Z") } } }]
          : [],
    }));
    db.receivableBill.findMany.mockResolvedValueOnce(debtors);

    const summary = await getDashboardSummary("c1");
    expect(summary.companyName).toBe("Test Co");
    expect(summary.totalLiquidity).toBe(5000);
    expect(summary.accountsPayable).toBe(5000);
    expect(summary.poolUtilizationPct).toBe(0);
    expect(summary.accountsReceivable).toBe(2750);
    expect(summary.totalTurnover).toBe(2800);
    expect(summary.activeBillsCount).toBe(7);
    expect(summary.presentedBillsCount).toBe(1);
    expect(summary.partialBillsCount).toBe(1);
    expect(summary.pendingBillsCount).toBe(5);
    expect(summary.overdueCount).toBe(7);
    expect(summary.voucherCount).toBe(3);
    expect(summary.topRiskDebtors).toHaveLength(6);
    expect(summary.topRiskDebtors[0].name).toBe("Debtor 6");
    expect(summary.topRiskDebtors[0].amount).toBe(700);
    expect(summary.trialBalanceBalanced).toBe(true);
  });
});
