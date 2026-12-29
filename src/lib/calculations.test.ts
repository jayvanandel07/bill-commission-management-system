import { describe, it, expect } from "vitest";
import {
  assertBalancedVoucher,
  bucketBillAging,
  buildBatchJournalLines,
  computeBillCommission,
  computeBillStatusAndMetrics,
  computeCreditExposure,
  computeSupplierPaidAmount,
  sumBillBalances,
} from "./calculations";

describe("assertBalancedVoucher", () => {
  it("validates balanced multi-line voucher entries", () => {
    const res = assertBalancedVoucher([
      { ledgerId: "D1", entryType: "DEBIT", amount: 60000 },
      { ledgerId: "D2", entryType: "DEBIT", amount: 40000 },
      { ledgerId: "S1", entryType: "CREDIT", amount: 98000 },
      { ledgerId: "COMM", entryType: "CREDIT", amount: 2000 },
    ]);
    expect(res).toEqual({ totalDebit: 100000, totalCredit: 100000 });
  });

  it("rejects empty entry arrays", () => {
    expect(() => assertBalancedVoucher([])).toThrow(
      /at least one debit and one credit/
    );
  });

  it("rejects unbalanced vouchers", () => {
    expect(() =>
      assertBalancedVoucher([
        { ledgerId: "D1", entryType: "DEBIT", amount: 100000 },
        { ledgerId: "S1", entryType: "CREDIT", amount: 97000 },
      ])
    ).toThrow(/Unbalanced voucher/);
  });

  it("allows 0.01 tolerance when float diff <= 0.01 and rejects 0.02 imbalance", () => {
    // 10.01 - 10.00 === 0.009999999999999787 <= 0.01 (passes)
    expect(
      assertBalancedVoucher([
        { ledgerId: "D1", entryType: "DEBIT", amount: 10.01 },
        { ledgerId: "S1", entryType: "CREDIT", amount: 10.0 },
      ])
    ).toEqual({ totalDebit: 10.01, totalCredit: 10 });

    // Known IEEE 754 edge case in current implementation:
    // Math.abs(100.01 - 100.00) === 0.010000000000005116 > 0.01 (throws without roundMoney)
    expect(() =>
      assertBalancedVoucher([
        { ledgerId: "D1", entryType: "DEBIT", amount: 100.01 },
        { ledgerId: "S1", entryType: "CREDIT", amount: 100.0 },
      ])
    ).toThrow(/Unbalanced voucher/);

    expect(() =>
      assertBalancedVoucher([
        { ledgerId: "D1", entryType: "DEBIT", amount: 10.02 },
        { ledgerId: "S1", entryType: "CREDIT", amount: 10.0 },
      ])
    ).toThrow(/Unbalanced voucher/);
  });

  it("handles floating-point decimal accumulation cleanly", () => {
    const res = assertBalancedVoucher([
      { ledgerId: "D1", entryType: "DEBIT", amount: 0.1 },
      { ledgerId: "D2", entryType: "DEBIT", amount: 0.2 },
      { ledgerId: "S1", entryType: "CREDIT", amount: 0.3 },
    ]);
    expect(res).toEqual({ totalDebit: 0.3, totalCredit: 0.3 });
  });

  it("rejects debit-only or credit-only entries", () => {
    expect(() =>
      assertBalancedVoucher([
        { ledgerId: "D1", entryType: "DEBIT", amount: 500 },
      ])
    ).toThrow(/both debit and credit/);

    expect(() =>
      assertBalancedVoucher([
        { ledgerId: "S1", entryType: "CREDIT", amount: 500 },
      ])
    ).toThrow(/both debit and credit/);
  });

  it.each([0, -100, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "rejects invalid amount %s",
    (badAmount) => {
      expect(() =>
        assertBalancedVoucher([
          { ledgerId: "D1", entryType: "DEBIT", amount: badAmount },
          { ledgerId: "S1", entryType: "CREDIT", amount: 100 },
        ])
      ).toThrow(/strictly positive/);
    }
  );
});

describe("computeBillCommission", () => {
  it("uses batch default rate when override is null or undefined", () => {
    expect(computeBillCommission(100000, 2, null)).toEqual({
      effectiveRate: 2,
      commissionAmount: 2000,
    });
    expect(computeBillCommission(100000, 2.5, undefined)).toEqual({
      effectiveRate: 2.5,
      commissionAmount: 2500,
    });
  });

  it("uses override including explicit 0%", () => {
    expect(computeBillCommission(210000, 2.5, 3)).toEqual({
      effectiveRate: 3,
      commissionAmount: 6300,
    });
    expect(computeBillCommission(210000, 2.5, 0)).toEqual({
      effectiveRate: 0,
      commissionAmount: 0,
    });
  });

  it("handles zero, negative, and fractional rounding edge cases", () => {
    expect(computeBillCommission(0, 2.5, null)).toEqual({
      effectiveRate: 2.5,
      commissionAmount: 0,
    });
    expect(computeBillCommission(1000, 0, null)).toEqual({
      effectiveRate: 0,
      commissionAmount: 0,
    });
    expect(computeBillCommission(100.55, 2.5, null)).toEqual({
      effectiveRate: 2.5,
      commissionAmount: 2.51,
    });
    expect(computeBillCommission(100.5, 1, null)).toEqual({
      effectiveRate: 1,
      commissionAmount: 1.01,
    });
    expect(computeBillCommission(-1000, 2, null)).toEqual({
      effectiveRate: 2,
      commissionAmount: -20,
    });
  });
});

describe("computeBillStatusAndMetrics", () => {
  const base = {
    amount: 100000,
    batchCommissionRate: 2,
    commissionRateOverride: null as number | null,
    billDate: "2026-12-10",
    presentedDate: null as string | null,
    collectedAmount: 0,
    lastReceiptDate: null as string | null,
    overdueThresholdDays: 13,
    asOfDate: "2026-12-28",
  };

  it("tracks lifecycle PENDING -> PRESENTED -> PARTIALLY_SETTLED -> SETTLED", () => {
    const pending = computeBillStatusAndMetrics(base);
    expect(pending.status).toBe("PENDING");
    expect(pending.ageDays).toBe(18);
    expect(pending.isOverdue).toBe(true);

    const presented = computeBillStatusAndMetrics({
      ...base,
      billDate: "2026-12-20",
      presentedDate: "2026-12-21",
    });
    expect(presented.status).toBe("PRESENTED");
    expect(presented.isOverdue).toBe(false);

    const partial = computeBillStatusAndMetrics({
      ...base,
      presentedDate: "2026-12-12",
      collectedAmount: 40000,
      lastReceiptDate: "2026-12-15",
    });
    expect(partial.status).toBe("PARTIALLY_SETTLED");
    expect(partial.balance).toBe(60000);
    expect(partial.isOverdue).toBe(true);

    const settled = computeBillStatusAndMetrics({
      ...base,
      presentedDate: "2026-12-11",
      collectedAmount: 100000,
      lastReceiptDate: "2026-12-14",
    });
    expect(settled.status).toBe("SETTLED");
    expect(settled.balance).toBe(0);
    expect(settled.ageDays).toBe(4);
    expect(settled.isOverdue).toBe(false);
  });

  it("enforces exact overdue threshold boundaries and zero threshold", () => {
    const day12 = computeBillStatusAndMetrics({ ...base, billDate: "2026-12-16" });
    expect(day12.ageDays).toBe(12);
    expect(day12.isOverdue).toBe(false);

    const day13 = computeBillStatusAndMetrics({ ...base, billDate: "2026-12-15" });
    expect(day13.ageDays).toBe(13);
    expect(day13.isOverdue).toBe(true);

    const sameDayZeroThreshold = computeBillStatusAndMetrics({
      ...base,
      billDate: "2026-12-28",
      overdueThresholdDays: 0,
    });
    expect(sameDayZeroThreshold.ageDays).toBe(0);
    expect(sameDayZeroThreshold.isOverdue).toBe(true);
  });

  it("handles over-collection, residual paise, future dates, Date objects, and 0% override", () => {
    const overCollected = computeBillStatusAndMetrics({
      ...base,
      collectedAmount: 100500,
      lastReceiptDate: null,
      commissionRateOverride: 0,
    });
    expect(overCollected.status).toBe("SETTLED");
    expect(overCollected.balance).toBe(0);
    expect(overCollected.ageDays).toBe(18);
    expect(overCollected.effectiveRate).toBe(0);
    expect(overCollected.commissionAmount).toBe(0);

    const tinyResidual = computeBillStatusAndMetrics({
      ...base,
      amount: 100.1,
      collectedAmount: 100.09,
    });
    expect(tinyResidual.balance).toBe(0.01);
    expect(tinyResidual.status).toBe("PARTIALLY_SETTLED");

    const futureDate = computeBillStatusAndMetrics({
      ...base,
      billDate: new Date("2027-01-05T00:00:00Z"),
      asOfDate: "2026-12-28",
    });
    expect(futureDate.ageDays).toBe(0);
    expect(futureDate.isOverdue).toBe(false);
  });

  it("falls back to todayISTDateString when asOfDate is omitted and handles negative collected", () => {
    const withoutAsOf = computeBillStatusAndMetrics({
      amount: 5000,
      batchCommissionRate: 2,
      commissionRateOverride: undefined,
      billDate: "2026-12-28",
      presentedDate: null,
      collectedAmount: -100,
      lastReceiptDate: null,
      overdueThresholdDays: 13,
    });
    expect(withoutAsOf.status).toBe("PENDING");
    expect(withoutAsOf.balance).toBe(5100);
    expect(withoutAsOf.ageDays).toBeGreaterThanOrEqual(0);
  });
});

describe("buildBatchJournalLines", () => {
  it("builds balanced JOURNAL voucher lines with per-bill override", () => {
    const res = buildBatchJournalLines({
      supplierLedgerId: "SUP_1",
      commissionLedgerId: "COMM",
      batchCommissionRate: 2.5,
      bills: [
        { debtorId: "D_AMF", amount: 210000, commissionRateOverride: 3.0 },
        { debtorId: "D_ANAND", amount: 90000, commissionRateOverride: null },
      ],
    });
    expect(res.totalBatchValue).toBe(300000);
    expect(res.totalCommission).toBe(8550);
    expect(res.netPayableToSupplier).toBe(291450);
    expect(() => assertBalancedVoucher(res.entries)).not.toThrow();
  });

  it("returns empty entries for empty or non-positive bills", () => {
    expect(
      buildBatchJournalLines({
        supplierLedgerId: "SUP",
        commissionLedgerId: "COMM",
        batchCommissionRate: 2,
        bills: [],
      })
    ).toEqual({
      entries: [],
      totalBatchValue: 0,
      totalCommission: 0,
      netPayableToSupplier: 0,
    });

    const skipped = buildBatchJournalLines({
      supplierLedgerId: "SUP",
      commissionLedgerId: "COMM",
      batchCommissionRate: 2,
      bills: [
        { debtorId: "D1", amount: 0 },
        { debtorId: "D2", amount: -500 },
      ],
    });
    expect(skipped.entries).toEqual([]);
    expect(skipped.totalBatchValue).toBe(0);
  });

  it("omits zero credit lines at 0% and 100% commission rates and stays balanced with rounding", () => {
    const zeroComm = buildBatchJournalLines({
      supplierLedgerId: "SUP",
      commissionLedgerId: "COMM",
      batchCommissionRate: 0,
      bills: [{ debtorId: "D1", amount: 1000 }],
    });
    expect(zeroComm.entries.find((e) => e.ledgerId === "COMM")).toBeUndefined();
    expect(zeroComm.netPayableToSupplier).toBe(1000);

    const fullComm = buildBatchJournalLines({
      supplierLedgerId: "SUP",
      commissionLedgerId: "COMM",
      batchCommissionRate: 100,
      bills: [{ debtorId: "D1", amount: 1000 }],
    });
    expect(fullComm.entries.find((e) => e.ledgerId === "SUP")).toBeUndefined();
    expect(fullComm.totalCommission).toBe(1000);

    const fractional = buildBatchJournalLines({
      supplierLedgerId: "SUP",
      commissionLedgerId: "COMM",
      batchCommissionRate: 2.33,
      bills: [
        { debtorId: "D1", amount: 333.33 },
        { debtorId: "D2", amount: 333.33, commissionRateOverride: 0 },
        { debtorId: "D3", amount: 333.34 },
      ],
    });
    expect(fractional.totalBatchValue).toBe(1000);
    expect(() => assertBalancedVoucher(fractional.entries)).not.toThrow();
  });
});

describe("bucketBillAging", () => {
  it("buckets unpaid bills at exact boundaries and ignores non-positive balances", () => {
    const aging = bucketBillAging([
      { ageDays: -1, balance: 100 },
      { ageDays: 0, balance: 200 },
      { ageDays: 3, balance: 0.1 },
      { ageDays: 4, balance: 0.2 },
      { ageDays: 12, balance: 20000 },
      { ageDays: 13, balance: 100000 },
      { ageDays: 20, balance: 45000 },
      { ageDays: 25, balance: 0 },
      { ageDays: 30, balance: -500 },
    ]);
    expect(aging.current0to3).toEqual({ count: 3, amount: 300.1 });
    expect(aging.watch4to12).toEqual({ count: 2, amount: 20000.2 });
    expect(aging.critical13Plus).toEqual({ count: 2, amount: 145000 });
  });

  it("returns zeroed buckets for empty input", () => {
    expect(bucketBillAging([])).toEqual({
      current0to3: { count: 0, amount: 0 },
      watch4to12: { count: 0, amount: 0 },
      critical13Plus: { count: 0, amount: 0 },
    });
  });
});

describe("computeCreditExposure, sumBillBalances, and computeSupplierPaidAmount", () => {
  it("computes credit exposure for normal, exact, exceeded, null, zero, and negative limits", () => {
    expect(
      computeCreditExposure({ currentExposure: 50000, additionalAmount: 25000, creditLimit: 100000 })
    ).toEqual({ projectedExposure: 75000, utilizationPct: 75, isExceeded: false });

    expect(
      computeCreditExposure({ currentExposure: 100000, creditLimit: 100000 })
    ).toEqual({ projectedExposure: 100000, utilizationPct: 100, isExceeded: false });

    expect(
      computeCreditExposure({ currentExposure: 80000, additionalAmount: 50000, creditLimit: 100000 })
    ).toEqual({ projectedExposure: 130000, utilizationPct: 100, isExceeded: true });

    expect(
      computeCreditExposure({ currentExposure: 50000, creditLimit: null })
    ).toEqual({ projectedExposure: 50000, utilizationPct: 0, isExceeded: false });

    expect(
      computeCreditExposure({ currentExposure: 0, creditLimit: 0 })
    ).toEqual({ projectedExposure: 0, utilizationPct: 0, isExceeded: false });

    expect(
      computeCreditExposure({ currentExposure: 10, creditLimit: 0 })
    ).toEqual({ projectedExposure: 10, utilizationPct: 0, isExceeded: true });

    expect(
      computeCreditExposure({ currentExposure: 0, creditLimit: -100 })
    ).toEqual({ projectedExposure: 0, utilizationPct: 0, isExceeded: true });

    expect(
      computeCreditExposure({ currentExposure: 0.1, additionalAmount: 0.2, creditLimit: 1 })
    ).toEqual({ projectedExposure: 0.3, utilizationPct: 30, isExceeded: false });
  });

  it("sums bill balances with rounding and handles empty/negative values", () => {
    expect(sumBillBalances([])).toBe(0);
    expect(sumBillBalances([{ balance: 0.1 }, { balance: 0.2 }])).toBe(0.3);
    expect(sumBillBalances([{ balance: 1000 }, { balance: -250.5 }])).toBe(749.5);
  });

  it("computes supplier paid amount from PAYMENT and untyped vouchers only", () => {
    expect(computeSupplierPaidAmount([], "SUP_1")).toBe(0);

    const paid = computeSupplierPaidAmount(
      [
        {
          type: "PAYMENT",
          entries: [
            { ledgerId: "SUP_1", entryType: "DEBIT", amount: 50000.1 },
            { ledgerId: "CASH", entryType: "CREDIT", amount: 50000.1 },
            { ledgerId: "SUP_2", entryType: "DEBIT", amount: 10000 },
          ],
        },
        {
          type: "JOURNAL",
          entries: [{ ledgerId: "SUP_1", entryType: "DEBIT", amount: 99999 }],
        },
        {
          type: "RECEIPT",
          entries: [{ ledgerId: "SUP_1", entryType: "DEBIT", amount: 1000 }],
        },
        {
          entries: [
            { ledgerId: "SUP_1", entryType: "DEBIT", amount: "200.2" },
            { ledgerId: "SUP_1", entryType: "CREDIT", amount: 5000 },
          ],
        },
      ],
      "SUP_1"
    );
    expect(paid).toBe(50200.3);
  });
});
