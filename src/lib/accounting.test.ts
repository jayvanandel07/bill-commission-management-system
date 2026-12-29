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
    update: vi.fn(),
  },
}));

vi.mock("./prisma", () => ({ prisma: {} }));

import {
  SYSTEM_GROUPS,
  SYSTEM_LEDGERS,
  getSystemLedger,
  nextVoucherNo,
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
  tx.voucher.create.mockImplementation(
    async ({ data }: { data: { entries: { create: Array<{ ledgerId: string; entryType: string; amount: number }> } } }) => ({
      id: "v-new",
      ...data,
      entries: data.entries.create.map((e, i) => ({ id: `ve-${i}`, ...e })),
    })
  );
  tx.voucher.update.mockImplementation(
    async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => ({
      id: where.id,
      ...data,
    })
  );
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
