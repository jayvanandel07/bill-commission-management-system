import { Prisma, VoucherType } from "@prisma/client";
import { prisma } from "./prisma";
import {
  assertBalancedVoucher,
  buildBatchJournalLines,
} from "./calculations";
import { parseDateOnly, roundMoney } from "./format";

export const SYSTEM_GROUPS = [
  { code: "CASH_IN_HAND", name: "Cash-in-Hand", nature: "ASSET" as const },
  { code: "BANK_ACCOUNTS", name: "Bank Accounts", nature: "ASSET" as const },
  { code: "SUNDRY_DEBTORS", name: "Sundry Debtors", nature: "ASSET" as const },
  { code: "SUNDRY_CREDITORS", name: "Sundry Creditors", nature: "LIABILITY" as const },
  { code: "CAPITAL_ACCOUNT", name: "Capital Account", nature: "EQUITY" as const },
  { code: "DIRECT_INCOMES", name: "Direct Incomes", nature: "INCOME" as const },
  { code: "INDIRECT_EXPENSES", name: "Indirect Expenses", nature: "EXPENSE" as const },
];

export const SYSTEM_LEDGERS = {
  CASH: "CASH",
  BANK: "BANK",
  COMMISSION_INCOME: "COMMISSION_INCOME",
  OPERATING_EXPENSES: "OPERATING_EXPENSES",
  CAPITAL: "CAPITAL",
} as const;

type TxClient = Prisma.TransactionClient;

export async function nextVoucherNo(
  tx: TxClient,
  companyId: string,
  type: VoucherType
): Promise<string> {
  const prefixMap: Record<VoucherType, string> = {
    JOURNAL: "JV",
    PAYMENT: "PY",
    RECEIPT: "RC",
    CONTRA: "CN",
  };
  const prefix = prefixMap[type];
  const count = await tx.voucher.count({ where: { companyId, type } });
  let seq = count + 1;
  while (true) {
    const candidate = `${prefix}-${String(seq).padStart(4, "0")}`;
    const existing = await tx.voucher.findUnique({
      where: { companyId_voucherNo: { companyId, voucherNo: candidate } },
      select: { id: true },
    });
    if (!existing) return candidate;
    seq++;
  }
}

export async function getSystemLedger(tx: TxClient, companyId: string, systemCode: string) {
  const ledger = await tx.accountLedger.findUnique({
    where: { companyId_systemCode: { companyId, systemCode } },
  });
  if (!ledger) {
    throw new Error(`System ledger ${systemCode} not found for company ${companyId}`);
  }
  return ledger;
}

/**
 * Rebuilds a DiscountingBatch's linked Tally JOURNAL voucher atomically so
 * Dr (Debtors) === Cr (Supplier Net Payable) + Cr (Commission Income).
 */
export async function syncBatchJournalVoucherTx(tx: TxClient, batchId: string) {
  const batch = await tx.discountingBatch.findUnique({
    where: { id: batchId },
    include: {
      bills: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!batch) throw new Error("Discounting batch not found");

  const commLedger = await getSystemLedger(tx, batch.companyId, SYSTEM_LEDGERS.COMMISSION_INCOME);
  const supplier = await tx.accountLedger.findUnique({ where: { id: batch.supplierId } });

  const { entries } = buildBatchJournalLines({
    supplierLedgerId: batch.supplierId,
    commissionLedgerId: commLedger.id,
    batchCommissionRate: Number(batch.commissionRate),
    bills: batch.bills.map((b) => ({
      debtorId: b.debtorId,
      amount: Number(b.amount),
      commissionRateOverride:
        b.commissionRateOverride !== null ? Number(b.commissionRateOverride) : null,
    })),
  });

  if (entries.length === 0) {
    if (batch.journalVoucherId) {
      await tx.voucher.delete({ where: { id: batch.journalVoucherId } });
      await tx.discountingBatch.update({
        where: { id: batch.id },
        data: { journalVoucherId: null },
      });
    }
    return null;
  }

  const narration = `Bill discounting batch ${batch.batchNo} (${supplier?.name ?? "Supplier"})`;

  if (batch.journalVoucherId) {
    await tx.voucherEntry.deleteMany({ where: { voucherId: batch.journalVoucherId } });
    return tx.voucher.update({
      where: { id: batch.journalVoucherId },
      data: {
        date: batch.date,
        narration,
        entries: {
          create: entries.map((e) => ({
            ledgerId: e.ledgerId,
            entryType: e.entryType,
            amount: e.amount,
          })),
        },
      },
      include: { entries: { include: { ledger: true } } },
    });
  }

  const voucherNo = await nextVoucherNo(tx, batch.companyId, "JOURNAL");
  const created = await tx.voucher.create({
    data: {
      companyId: batch.companyId,
      voucherNo,
      date: batch.date,
      type: "JOURNAL",
      narration,
      referenceBatchId: batch.id,
      createdById: batch.createdById,
      entries: {
        create: entries.map((e) => ({
          ledgerId: e.ledgerId,
          entryType: e.entryType,
          amount: e.amount,
        })),
      },
    },
    include: { entries: { include: { ledger: true } } },
  });

  await tx.discountingBatch.update({
    where: { id: batch.id },
    data: { journalVoucherId: created.id },
  });

  return created;
}

export async function postSplitPaymentToSupplier(params: {
  companyId: string;
  batchId: string;
  date: string;
  cashAmount: number;
  bankAmount: number;
  narration?: string;
  createdById: string;
}) {
  const cash = roundMoney(Math.max(0, params.cashAmount));
  const bank = roundMoney(Math.max(0, params.bankAmount));
  const total = roundMoney(cash + bank);
  if (total <= 0) throw new Error("Payment amount must be greater than 0");

  return prisma.$transaction(async (tx) => {
    const batch = await tx.discountingBatch.findFirst({
      where: { id: params.batchId, companyId: params.companyId },
      include: { supplier: true },
    });
    if (!batch) throw new Error("Batch not found");

    const entries: Array<{ ledgerId: string; entryType: "DEBIT" | "CREDIT"; amount: number }> = [
      { ledgerId: batch.supplierId, entryType: "DEBIT", amount: total },
    ];
    if (cash > 0) {
      const cashLedger = await getSystemLedger(tx, params.companyId, SYSTEM_LEDGERS.CASH);
      entries.push({ ledgerId: cashLedger.id, entryType: "CREDIT", amount: cash });
    }
    if (bank > 0) {
      const bankLedger = await getSystemLedger(tx, params.companyId, SYSTEM_LEDGERS.BANK);
      entries.push({ ledgerId: bankLedger.id, entryType: "CREDIT", amount: bank });
    }

    assertBalancedVoucher(entries);
    const voucherNo = await nextVoucherNo(tx, params.companyId, "PAYMENT");

    return tx.voucher.create({
      data: {
        companyId: params.companyId,
        voucherNo,
        date: parseDateOnly(params.date),
        type: "PAYMENT",
        referenceBatchId: batch.id,
        narration:
          params.narration?.trim() ||
          `Settlement payout to ${batch.supplier.name} (${batch.batchNo})`,
        createdById: params.createdById,
        entries: { create: entries },
      },
      include: { entries: { include: { ledger: true } } },
    });
  });
}

export async function postDebtorReceipt(params: {
  companyId: string;
  billId: string;
  date: string;
  cashAmount: number;
  bankAmount: number;
  narration?: string;
  createdById: string;
}) {
  const cash = roundMoney(Math.max(0, params.cashAmount));
  const bank = roundMoney(Math.max(0, params.bankAmount));
  const total = roundMoney(cash + bank);
  if (total <= 0) throw new Error("Receipt amount must be greater than 0");

  return prisma.$transaction(async (tx) => {
    const bill = await tx.receivableBill.findFirst({
      where: { id: params.billId, companyId: params.companyId },
      include: { debtor: true },
    });
    if (!bill) throw new Error("Receivable bill not found");

    const entries: Array<{ ledgerId: string; entryType: "DEBIT" | "CREDIT"; amount: number }> = [];
    if (cash > 0) {
      const cashLedger = await getSystemLedger(tx, params.companyId, SYSTEM_LEDGERS.CASH);
      entries.push({ ledgerId: cashLedger.id, entryType: "DEBIT", amount: cash });
    }
    if (bank > 0) {
      const bankLedger = await getSystemLedger(tx, params.companyId, SYSTEM_LEDGERS.BANK);
      entries.push({ ledgerId: bankLedger.id, entryType: "DEBIT", amount: bank });
    }
    entries.push({ ledgerId: bill.debtorId, entryType: "CREDIT", amount: total });

    assertBalancedVoucher(entries);
    const voucherNo = await nextVoucherNo(tx, params.companyId, "RECEIPT");

    const voucher = await tx.voucher.create({
      data: {
        companyId: params.companyId,
        voucherNo,
        date: parseDateOnly(params.date),
        type: "RECEIPT",
        referenceBatchId: bill.batchId,
        narration:
          params.narration?.trim() ||
          `Receipt from ${bill.debtor.name} agst ${bill.billRefNo} (#${bill.billNo})`,
        createdById: params.createdById,
        entries: { create: entries },
      },
      include: { entries: { include: { ledger: true } } },
    });

    const debtorCreditEntry = voucher.entries.find(
      (e) => e.ledgerId === bill.debtorId && e.entryType === "CREDIT"
    );
    if (debtorCreditEntry) {
      await tx.billAllocation.create({
        data: {
          voucherEntryId: debtorCreditEntry.id,
          receivableBillId: bill.id,
          amount: total,
        },
      });
    }

    return voucher;
  });
}

export async function postExpenseVoucher(params: {
  companyId: string;
  date: string;
  amount: number;
  account: "CASH" | "BANK";
  narration: string;
  createdById: string;
}) {
  const amt = roundMoney(params.amount);
  if (amt <= 0) throw new Error("Expense amount must be greater than 0");

  return prisma.$transaction(async (tx) => {
    const expLedger = await getSystemLedger(tx, params.companyId, SYSTEM_LEDGERS.OPERATING_EXPENSES);
    const payLedger = await getSystemLedger(tx, params.companyId, params.account);

    const entries = [
      { ledgerId: expLedger.id, entryType: "DEBIT" as const, amount: amt },
      { ledgerId: payLedger.id, entryType: "CREDIT" as const, amount: amt },
    ];
    assertBalancedVoucher(entries);
    const voucherNo = await nextVoucherNo(tx, params.companyId, "PAYMENT");

    return tx.voucher.create({
      data: {
        companyId: params.companyId,
        voucherNo,
        date: parseDateOnly(params.date),
        type: "PAYMENT",
        narration: params.narration.trim() || "Operating expense",
        createdById: params.createdById,
        entries: { create: entries },
      },
      include: { entries: { include: { ledger: true } } },
    });
  });
}

export async function postContraVoucher(params: {
  companyId: string;
  date: string;
  amount: number;
  direction: "CASH_TO_BANK" | "BANK_TO_CASH";
  narration?: string;
  createdById: string;
}) {
  const amt = roundMoney(params.amount);
  if (amt <= 0) throw new Error("Transfer amount must be greater than 0");

  return prisma.$transaction(async (tx) => {
    const cashLedger = await getSystemLedger(tx, params.companyId, SYSTEM_LEDGERS.CASH);
    const bankLedger = await getSystemLedger(tx, params.companyId, SYSTEM_LEDGERS.BANK);

    const debitLedger = params.direction === "CASH_TO_BANK" ? bankLedger : cashLedger;
    const creditLedger = params.direction === "CASH_TO_BANK" ? cashLedger : bankLedger;

    const entries = [
      { ledgerId: debitLedger.id, entryType: "DEBIT" as const, amount: amt },
      { ledgerId: creditLedger.id, entryType: "CREDIT" as const, amount: amt },
    ];
    assertBalancedVoucher(entries);
    const voucherNo = await nextVoucherNo(tx, params.companyId, "CONTRA");

    return tx.voucher.create({
      data: {
        companyId: params.companyId,
        voucherNo,
        date: parseDateOnly(params.date),
        type: "CONTRA",
        narration:
          params.narration?.trim() ||
          (params.direction === "CASH_TO_BANK"
            ? "Cash deposit into Bank Account"
            : "Cash withdrawal from Bank Account"),
        createdById: params.createdById,
        entries: { create: entries },
      },
      include: { entries: { include: { ledger: true } } },
    });
  });
}

export {
  getLedgerBalancesMap,
  getTrialBalance,
  getProfitAndLoss,
  getEnrichedBills,
  getDashboardSummary,
} from "./accounting-reports";

