import { describe, it, expect } from "vitest";
import {
  assertBalancedVoucher,
  bucketBillAging,
  buildBatchJournalLines,
  computeBillCommission,
  computeBillStatusAndMetrics,
} from "./calculations";
import { buildWhatsAppReminderUrl, formatINR, normalizeIndianPhone } from "./format";

describe("Tally Double-Entry Accounting Engine", () => {
  it("validates balanced voucher entries", () => {
    const res = assertBalancedVoucher([
      { ledgerId: "D1", entryType: "DEBIT", amount: 60000 },
      { ledgerId: "D2", entryType: "DEBIT", amount: 40000 },
      { ledgerId: "S1", entryType: "CREDIT", amount: 98000 },
      { ledgerId: "COMM", entryType: "CREDIT", amount: 2000 },
    ]);
    expect(res.totalDebit).toBe(100000);
    expect(res.totalCredit).toBe(100000);
  });

  it("rejects unbalanced vouchers", () => {
    expect(() =>
      assertBalancedVoucher([
        { ledgerId: "D1", entryType: "DEBIT", amount: 100000 },
        { ledgerId: "S1", entryType: "CREDIT", amount: 97000 },
      ])
    ).toThrow(/Unbalanced voucher/);
  });

  it("rejects non-positive voucher entry amounts", () => {
    expect(() =>
      assertBalancedVoucher([
        { ledgerId: "D1", entryType: "DEBIT", amount: -100 },
        { ledgerId: "S1", entryType: "CREDIT", amount: -100 },
      ])
    ).toThrow(/strictly positive/);
  });

  it("computes bill commission using batch default and per-bill override", () => {
    expect(computeBillCommission(100000, 2, null)).toEqual({
      effectiveRate: 2,
      commissionAmount: 2000,
    });
    expect(computeBillCommission(210000, 2.5, 3)).toEqual({
      effectiveRate: 3,
      commissionAmount: 6300,
    });
  });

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
    expect(res.totalCommission).toBe(8550); // 6300 + 2250
    expect(res.netPayableToSupplier).toBe(291450);
    expect(() => assertBalancedVoucher(res.entries)).not.toThrow();
  });

  it("tracks bill lifecycle PENDING -> PRESENTED -> PARTIALLY_SETTLED -> SETTLED", () => {
    const pending = computeBillStatusAndMetrics({
      amount: 100000,
      batchCommissionRate: 2,
      commissionRateOverride: null,
      billDate: "2026-12-10",
      presentedDate: null,
      collectedAmount: 0,
      lastReceiptDate: null,
      overdueThresholdDays: 13,
      asOfDate: "2026-12-28",
    });
    expect(pending.status).toBe("PENDING");
    expect(pending.ageDays).toBe(18);
    expect(pending.isOverdue).toBe(true); // All unpaid >= 13d are overdue

    const presented = computeBillStatusAndMetrics({
      amount: 100000,
      batchCommissionRate: 2,
      commissionRateOverride: null,
      billDate: "2026-12-20",
      presentedDate: "2026-12-21",
      collectedAmount: 0,
      lastReceiptDate: null,
      overdueThresholdDays: 13,
      asOfDate: "2026-12-28",
    });
    expect(presented.status).toBe("PRESENTED");
    expect(presented.isOverdue).toBe(false);

    const partial = computeBillStatusAndMetrics({
      amount: 100000,
      batchCommissionRate: 2,
      commissionRateOverride: null,
      billDate: "2026-12-10",
      presentedDate: "2026-12-12",
      collectedAmount: 40000,
      lastReceiptDate: "2026-12-15",
      overdueThresholdDays: 13,
      asOfDate: "2026-12-28",
    });
    expect(partial.status).toBe("PARTIALLY_SETTLED");
    expect(partial.balance).toBe(60000);
    expect(partial.isOverdue).toBe(true);

    const settled = computeBillStatusAndMetrics({
      amount: 100000,
      batchCommissionRate: 2,
      commissionRateOverride: null,
      billDate: "2026-12-10",
      presentedDate: "2026-12-11",
      collectedAmount: 100000,
      lastReceiptDate: "2026-12-14",
      overdueThresholdDays: 13,
      asOfDate: "2026-12-28",
    });
    expect(settled.status).toBe("SETTLED");
    expect(settled.balance).toBe(0);
    expect(settled.ageDays).toBe(4);
    expect(settled.isOverdue).toBe(false);
  });

  it("buckets unpaid bills into 0-3, 4-12, and 13+ days aging", () => {
    const aging = bucketBillAging([
      { ageDays: 1, balance: 50000 },
      { ageDays: 7, balance: 80000 },
      { ageDays: 12, balance: 20000 },
      { ageDays: 13, balance: 100000 },
      { ageDays: 20, balance: 45000 },
      { ageDays: 25, balance: 0 }, // ignored
    ]);
    expect(aging.current0to3).toEqual({ count: 1, amount: 50000 });
    expect(aging.watch4to12).toEqual({ count: 2, amount: 100000 });
    expect(aging.critical13Plus).toEqual({ count: 2, amount: 145000 });
  });
});

describe("Formatting Helpers", () => {
  it("formats INR in Indian numbering system", () => {
    expect(formatINR(6500000)).toBe("₹65,00,000");
    expect(formatINR(125000.5)).toBe("₹1,25,000.50");
  });

  it("normalizes Indian phone numbers to +91 XXXXX XXXXX", () => {
    expect(normalizeIndianPhone("9840111223")).toBe("+91 98401 11223");
    expect(normalizeIndianPhone("+91 98401-11223")).toBe("+91 98401 11223");
    expect(normalizeIndianPhone("(98401) 11223")).toBe("+91 98401 11223");
  });

  it("builds WhatsApp reminder URL", () => {
    const url = buildWhatsAppReminderUrl({
      phone: "+91 98402 10001",
      debtorName: "SJM Seafood",
      billRefNo: "RB-1521",
      billNo: "1521",
      billDate: "2026-12-10",
      balance: 100000,
      ageDays: 18,
      isOverdue: true,
    });
    expect(url).toContain("https://wa.me/919840210001?text=");
    expect(decodeURIComponent(url)).toContain("RB-1521");
    expect(decodeURIComponent(url)).toContain("₹1,00,000");
  });
});
