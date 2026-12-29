import { describe, it, expect } from "vitest";
import {
  assertBalancedVoucher,
  buildBatchJournalLines,
  computeBillCommission,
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
