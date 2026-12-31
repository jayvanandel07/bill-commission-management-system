import { describe, it, expect, vi, beforeEach } from "vitest";

const tx = vi.hoisted(() => ({
  voucher: {
    count: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  accountLedger: {
    findUnique: vi.fn(),
  },
  discountingBatch: {
    findFirst: vi.fn(),
  },
  receivableBill: {
    findFirst: vi.fn(),
  },
  billAllocation: {
    create: vi.fn(),
  },
}));

vi.mock("./prisma", () => ({
  prisma: {
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  },
}));

import {
  postContraVoucher,
  postDebtorReceipt,
  postExpenseVoucher,
  postSplitPaymentToSupplier,
} from "./accounting-vouchers";

const LEDGER_MAP: Record<string, { id: string; name: string; systemCode: string }> = {
  CASH: { id: "led-cash", name: "Cash", systemCode: "CASH" },
  BANK: { id: "led-bank", name: "Bank", systemCode: "BANK" },
  OPERATING_EXPENSES: { id: "led-exp", name: "Operating Expenses", systemCode: "OPERATING_EXPENSES" },
};

beforeEach(() => {
  vi.clearAllMocks();
  tx.accountLedger.findUnique.mockImplementation(
    async ({ where }: { where: { companyId_systemCode?: { systemCode: string } } }) =>
      where.companyId_systemCode ? LEDGER_MAP[where.companyId_systemCode.systemCode] ?? null : null
  );
  tx.voucher.count.mockResolvedValue(0);
  tx.voucher.findUnique.mockResolvedValue(null);
  tx.voucher.create.mockImplementation(
    async ({ data }: { data: { entries: { create: Array<{ ledgerId: string; entryType: string; amount: number }> } } }) => ({
      id: "v-new",
      ...data,
      entries: data.entries.create.map((e, i) => ({ id: `ve-${i}`, ...e })),
    })
  );
});

describe("voucher posting helpers", () => {
  it("postSplitPaymentToSupplier validates total, batch, splits, negative clamping, and narration", async () => {
    const base = { companyId: "c1", batchId: "b1", date: "2026-12-28", createdById: "u1" };

    await expect(
      postSplitPaymentToSupplier({ ...base, cashAmount: 0, bankAmount: 0 })
    ).rejects.toThrow("Payment amount must be greater than 0");
    await expect(
      postSplitPaymentToSupplier({ ...base, cashAmount: -50, bankAmount: -10 })
    ).rejects.toThrow("Payment amount must be greater than 0");

    tx.discountingBatch.findFirst.mockResolvedValueOnce(null);
    await expect(
      postSplitPaymentToSupplier({ ...base, cashAmount: 100, bankAmount: 0 })
    ).rejects.toThrow("Batch not found");

    tx.discountingBatch.findFirst.mockResolvedValue({
      id: "b1",
      batchNo: "B-001",
      supplierId: "sup-1",
      supplier: { name: "Alpha Seafood" },
    });

    await postSplitPaymentToSupplier({
      ...base,
      cashAmount: 400.1,
      bankAmount: 599.9,
      narration: "  Custom pay  ",
    });
    expect(tx.voucher.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: "PAYMENT",
          narration: "Custom pay",
          entries: {
            create: [
              { ledgerId: "sup-1", entryType: "DEBIT", amount: 1000 },
              { ledgerId: "led-cash", entryType: "CREDIT", amount: 400.1 },
              { ledgerId: "led-bank", entryType: "CREDIT", amount: 599.9 },
            ],
          },
        }),
      })
    );

    // Negative cash leg clamped to 0 when bank leg is positive
    await postSplitPaymentToSupplier({ ...base, cashAmount: -500, bankAmount: 300 });
    expect(tx.voucher.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          narration: "Settlement payout to Alpha Seafood (B-001)",
          entries: {
            create: [
              { ledgerId: "sup-1", entryType: "DEBIT", amount: 300 },
              { ledgerId: "led-bank", entryType: "CREDIT", amount: 300 },
            ],
          },
        }),
      })
    );
  });

  it("postDebtorReceipt validates input, posts split receipt, and creates BillAllocation", async () => {
    const base = { companyId: "c1", billId: "bill-1", date: "2026-12-28", createdById: "u1" };

    await expect(
      postDebtorReceipt({ ...base, cashAmount: 0, bankAmount: -10 })
    ).rejects.toThrow("Receipt amount must be greater than 0");

    tx.receivableBill.findFirst.mockResolvedValueOnce(null);
    await expect(
      postDebtorReceipt({ ...base, cashAmount: 200, bankAmount: 0 })
    ).rejects.toThrow("Receivable bill not found");

    tx.receivableBill.findFirst.mockResolvedValueOnce({
      id: "bill-1",
      batchId: "b1",
      billRefNo: "RB-1",
      billNo: "101",
      debtorId: "deb-1",
      debtor: { name: "SJM Seafood" },
    });

    await postDebtorReceipt({ ...base, cashAmount: 250, bankAmount: 750 });
    expect(tx.voucher.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: "RECEIPT",
          narration: "Receipt from SJM Seafood agst RB-1 (#101)",
          entries: {
            create: [
              { ledgerId: "led-cash", entryType: "DEBIT", amount: 250 },
              { ledgerId: "led-bank", entryType: "DEBIT", amount: 750 },
              { ledgerId: "deb-1", entryType: "CREDIT", amount: 1000 },
            ],
          },
        }),
      })
    );
    expect(tx.billAllocation.create).toHaveBeenCalledWith({
      data: {
        voucherEntryId: "ve-2",
        receivableBillId: "bill-1",
        amount: 1000,
      },
    });
  });

  it("postExpenseVoucher validates amount, handles CASH/BANK, rounding, and default narration", async () => {
    const base = { companyId: "c1", date: "2026-12-28", createdById: "u1" };

    await expect(
      postExpenseVoucher({ ...base, amount: 0, account: "CASH", narration: "Tea" })
    ).rejects.toThrow("Expense amount must be greater than 0");
    await expect(
      postExpenseVoucher({ ...base, amount: -50, account: "BANK", narration: "Rent" })
    ).rejects.toThrow("Expense amount must be greater than 0");

    await postExpenseVoucher({ ...base, amount: 125.456, account: "BANK", narration: "   " });
    expect(tx.voucher.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: "PAYMENT",
          narration: "Operating expense",
          entries: {
            create: [
              { ledgerId: "led-exp", entryType: "DEBIT", amount: 125.46 },
              { ledgerId: "led-bank", entryType: "CREDIT", amount: 125.46 },
            ],
          },
        }),
      })
    );
  });

  it("postContraVoucher validates amount and maps debit/credit for both directions", async () => {
    const base = { companyId: "c1", date: "2026-12-28", createdById: "u1" };

    await expect(
      postContraVoucher({ ...base, amount: 0, direction: "CASH_TO_BANK" })
    ).rejects.toThrow("Transfer amount must be greater than 0");

    await postContraVoucher({ ...base, amount: 5000, direction: "CASH_TO_BANK" });
    expect(tx.voucher.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: "CONTRA",
          narration: "Cash deposit into Bank Account",
          entries: {
            create: [
              { ledgerId: "led-bank", entryType: "DEBIT", amount: 5000 },
              { ledgerId: "led-cash", entryType: "CREDIT", amount: 5000 },
            ],
          },
        }),
      })
    );

    await postContraVoucher({
      ...base,
      amount: 2000,
      direction: "BANK_TO_CASH",
      narration: "  ATM withdrawal  ",
    });
    expect(tx.voucher.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          narration: "ATM withdrawal",
          entries: {
            create: [
              { ledgerId: "led-cash", entryType: "DEBIT", amount: 2000 },
              { ledgerId: "led-bank", entryType: "CREDIT", amount: 2000 },
            ],
          },
        }),
      })
    );
  });
});
