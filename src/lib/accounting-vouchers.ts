import { prisma } from "./prisma";
import { assertBalancedVoucher } from "./calculations";
import { parseDateOnly, roundMoney } from "./format";
import { SYSTEM_LEDGERS } from "./accounting-constants";
import { getSystemLedger, nextVoucherNo } from "./accounting";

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
