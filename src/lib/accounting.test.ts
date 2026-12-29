import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Prisma } from "@prisma/client";

const tx = vi.hoisted(() => ({
  voucher: {
    count: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  voucherEntry: {
    deleteMany: vi.fn(),
  },
  accountLedger: {
    findUnique: vi.fn(),
  },
  discountingBatch: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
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
  SYSTEM_GROUPS,
  SYSTEM_LEDGERS,
  getSystemLedger,
  nextVoucherNo,
  postContraVoucher,
  postDebtorReceipt,
  postExpenseVoucher,
  postSplitPaymentToSupplier,
  syncBatchJournalVoucherTx,
} from "./accounting";

const asTx = () => tx as unknown as Prisma.TransactionClient;

const LEDGER_MAP: Record<string, { id: string; name: string; systemCode: string }> = {
  CASH: { id: "led-cash", name: "Cash", systemCode: "CASH" },
  BANK: { id: "led-bank", name: "Bank", systemCode: "BANK" },
  COMMISSION_INCOME: { id: "led-comm", name: "Commission Income", systemCode: "COMMISSION_INCOME" },
  OPERATING_EXPENSES: { id: "led-exp", name: "Operating Expenses", systemCode: "OPERATING_EXPENSES" },
};

beforeEach(() => {
  vi.clearAllMocks();
  tx.accountLedger.findUnique.mockImplementation(
    async ({ where }: { where: { id?: string; companyId_systemCode?: { systemCode: string } } }) => {
      if (where.companyId_systemCode) {
        return LEDGER_MAP[where.companyId_systemCode.systemCode] ?? null;
      }
      if (where.id === "sup-1") return { id: "sup-1", name: "Alpha Seafood" };
      return null;
    }
  );
  tx.voucher.count.mockResolvedValue(0);
  tx.voucher.findUnique.mockResolvedValue(null);
  tx.voucher.create.mockImplementation(async ({ data }: { data: { entries: { create: Array<{ ledgerId: string; entryType: string; amount: number }> } } }) => ({
    id: "v-new",
    ...data,
    entries: data.entries.create.map((e, i) => ({ id: `ve-${i}`, ...e })),
  }));
  tx.voucher.update.mockImplementation(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => ({
    id: where.id,
    ...data,
  }));
});

describe("constants, nextVoucherNo, and getSystemLedger", () => {
  it("exposes expected system groups and ledger codes", () => {
    expect(SYSTEM_GROUPS.map((g) => g.code)).toEqual([
      "CASH_IN_HAND",
      "BANK_ACCOUNTS",
      "SUNDRY_DEBTORS",
      "SUNDRY_CREDITORS",
      "CAPITAL_ACCOUNT",
      "DIRECT_INCOMES",
      "INDIRECT_EXPENSES",
    ]);
    expect(Object.keys(SYSTEM_LEDGERS)).toEqual([
      "CASH",
      "BANK",
      "COMMISSION_INCOME",
      "OPERATING_EXPENSES",
      "CAPITAL",
    ]);
  });

  it("generates prefixed 4-digit voucher numbers and skips collisions", async () => {
    tx.voucher.count.mockResolvedValueOnce(0);
    expect(await nextVoucherNo(asTx(), "c1", "JOURNAL")).toBe("JV-0001");
    expect(await nextVoucherNo(asTx(), "c1", "PAYMENT")).toBe("PY-0001");
    expect(await nextVoucherNo(asTx(), "c1", "RECEIPT")).toBe("RC-0001");

    tx.voucher.count.mockResolvedValueOnce(4);
    tx.voucher.findUnique
      .mockResolvedValueOnce({ id: "existing-5" })
      .mockResolvedValueOnce({ id: "existing-6" })
      .mockResolvedValueOnce(null);
    expect(await nextVoucherNo(asTx(), "c1", "CONTRA")).toBe("CN-0007");
  });

  it("returns system ledger or throws when missing", async () => {
    expect(await getSystemLedger(asTx(), "c1", "CASH")).toEqual(LEDGER_MAP.CASH);
    await expect(getSystemLedger(asTx(), "c1", "UNKNOWN")).rejects.toThrow(
      /System ledger UNKNOWN not found for company c1/
    );
  });
});

describe("syncBatchJournalVoucherTx", () => {
  const baseBatch = {
    id: "batch-1",
    companyId: "c1",
    batchNo: "B-001",
    date: new Date("2026-12-20T00:00:00Z"),
    supplierId: "sup-1",
    commissionRate: 2,
    journalVoucherId: null as string | null,
    createdById: "u1",
    bills: [
      { debtorId: "deb-1", amount: 10000, commissionRateOverride: null },
      { debtorId: "deb-2", amount: 5000, commissionRateOverride: 3 },
    ],
  };

  it("throws when batch does not exist", async () => {
    tx.discountingBatch.findUnique.mockResolvedValueOnce(null);
    await expect(syncBatchJournalVoucherTx(asTx(), "missing")).rejects.toThrow(
      "Discounting batch not found"
    );
  });

  it("creates and links a new balanced JOURNAL voucher", async () => {
    tx.discountingBatch.findUnique.mockResolvedValueOnce(baseBatch);
    const created = await syncBatchJournalVoucherTx(asTx(), "batch-1");

    expect(created?.id).toBe("v-new");
    expect(tx.voucher.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          voucherNo: "JV-0001",
          type: "JOURNAL",
          narration: "Bill discounting batch B-001 (Alpha Seafood)",
          entries: {
            create: [
              { ledgerId: "deb-1", entryType: "DEBIT", amount: 10000 },
              { ledgerId: "deb-2", entryType: "DEBIT", amount: 5000 },
              { ledgerId: "sup-1", entryType: "CREDIT", amount: 14650 },
              { ledgerId: "led-comm", entryType: "CREDIT", amount: 350 },
            ],
          },
        }),
      })
    );
    expect(tx.discountingBatch.update).toHaveBeenCalledWith({
      where: { id: "batch-1" },
      data: { journalVoucherId: "v-new" },
    });
  });

  it("updates an existing JOURNAL voucher by replacing its entries", async () => {
    tx.discountingBatch.findUnique.mockResolvedValueOnce({
      ...baseBatch,
      journalVoucherId: "jv-existing",
    });
    const updated = await syncBatchJournalVoucherTx(asTx(), "batch-1");

    expect(updated?.id).toBe("jv-existing");
    expect(tx.voucherEntry.deleteMany).toHaveBeenCalledWith({
      where: { voucherId: "jv-existing" },
    });
    expect(tx.voucher.update).toHaveBeenCalled();
    expect(tx.voucher.create).not.toHaveBeenCalled();
  });

  it("deletes linked voucher or returns null when batch has no positive bills", async () => {
    tx.discountingBatch.findUnique.mockResolvedValueOnce({
      ...baseBatch,
      journalVoucherId: "jv-old",
      bills: [],
    });
    expect(await syncBatchJournalVoucherTx(asTx(), "batch-1")).toBeNull();
    expect(tx.voucher.delete).toHaveBeenCalledWith({ where: { id: "jv-old" } });
    expect(tx.discountingBatch.update).toHaveBeenCalledWith({
      where: { id: "batch-1" },
      data: { journalVoucherId: null },
    });

    vi.clearAllMocks();
    tx.discountingBatch.findUnique.mockResolvedValueOnce({
      ...baseBatch,
      journalVoucherId: null,
      bills: [{ debtorId: "deb-1", amount: 0, commissionRateOverride: null }],
    });
    expect(await syncBatchJournalVoucherTx(asTx(), "batch-1")).toBeNull();
    expect(tx.voucher.delete).not.toHaveBeenCalled();
  });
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

    await postSplitPaymentToSupplier({ ...base, cashAmount: 400.1, bankAmount: 599.9, narration: "  Custom pay  " });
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
