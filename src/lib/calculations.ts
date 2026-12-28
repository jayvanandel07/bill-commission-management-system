import { EntryType } from "@prisma/client";
import { daysBetweenDates, roundMoney, todayISTDateString } from "./format";

export type BillStatus = "PENDING" | "PRESENTED" | "PARTIALLY_SETTLED" | "SETTLED";

export interface VoucherLineInput {
  ledgerId: string;
  entryType: EntryType;
  amount: number;
}

/**
 * Strictly enforces Tally double-entry invariant: total DEBIT === total CREDIT.
 */
export function assertBalancedVoucher(entries: VoucherLineInput[]): {
  totalDebit: number;
  totalCredit: number;
} {
  if (!entries.length) {
    throw new Error("Voucher must have at least one debit and one credit entry.");
  }

  let totalDebit = 0;
  let totalCredit = 0;

  for (const line of entries) {
    const amt = roundMoney(Number(line.amount));
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new Error("Voucher entry amount must be strictly positive.");
    }
    if (line.entryType === "DEBIT") {
      totalDebit = roundMoney(totalDebit + amt);
    } else {
      totalCredit = roundMoney(totalCredit + amt);
    }
  }

  if (totalDebit <= 0 || totalCredit <= 0) {
    throw new Error("Voucher must contain both debit and credit entries.");
  }

  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    throw new Error(
      `Unbalanced voucher: Total Debit (${totalDebit.toFixed(2)}) !== Total Credit (${totalCredit.toFixed(2)})`
    );
  }

  return { totalDebit, totalCredit };
}

export function computeBillCommission(
  amount: number,
  batchCommissionRate: number,
  commissionRateOverride: number | null | undefined
): { effectiveRate: number; commissionAmount: number } {
  const effectiveRate =
    commissionRateOverride !== null && commissionRateOverride !== undefined
      ? Number(commissionRateOverride)
      : Number(batchCommissionRate);
  const commissionAmount = roundMoney((Number(amount) * effectiveRate) / 100);
  return { effectiveRate, commissionAmount };
}

export function computeBillStatusAndMetrics(params: {
  amount: number;
  batchCommissionRate: number;
  commissionRateOverride: number | null | undefined;
  billDate: Date | string;
  presentedDate: Date | string | null;
  collectedAmount: number;
  lastReceiptDate: Date | string | null;
  overdueThresholdDays: number;
  asOfDate?: string;
}): {
  effectiveRate: number;
  commissionAmount: number;
  collected: number;
  balance: number;
  status: BillStatus;
  ageDays: number;
  isOverdue: boolean;
} {
  const { effectiveRate, commissionAmount } = computeBillCommission(
    params.amount,
    params.batchCommissionRate,
    params.commissionRateOverride
  );
  const collected = roundMoney(Number(params.collectedAmount));
  const balance = Math.max(0, roundMoney(Number(params.amount) - collected));

  let status: BillStatus = "PENDING";
  if (balance <= 0) {
    status = "SETTLED";
  } else if (collected > 0) {
    status = "PARTIALLY_SETTLED";
  } else if (params.presentedDate) {
    status = "PRESENTED";
  }

  const referenceDate =
    status === "SETTLED" && params.lastReceiptDate
      ? params.lastReceiptDate
      : params.asOfDate ?? todayISTDateString();

  const ageDays = daysBetweenDates(params.billDate, referenceDate);
  // Per agreed rule: ALL unpaid bills >= overdueThresholdDays are flagged overdue
  const isOverdue = status !== "SETTLED" && ageDays >= params.overdueThresholdDays;

  return {
    effectiveRate,
    commissionAmount,
    collected,
    balance,
    status,
    ageDays,
    isOverdue,
  };
}

export function buildBatchJournalLines(params: {
  supplierLedgerId: string;
  commissionLedgerId: string;
  batchCommissionRate: number;
  bills: Array<{
    debtorId: string;
    amount: number;
    commissionRateOverride?: number | null;
  }>;
}): {
  entries: VoucherLineInput[];
  totalBatchValue: number;
  totalCommission: number;
  netPayableToSupplier: number;
} {
  let totalBatchValue = 0;
  let totalCommission = 0;
  const entries: VoucherLineInput[] = [];

  for (const bill of params.bills) {
    const amt = roundMoney(Number(bill.amount));
    if (amt <= 0) continue;
    const { commissionAmount } = computeBillCommission(
      amt,
      params.batchCommissionRate,
      bill.commissionRateOverride
    );
    totalBatchValue = roundMoney(totalBatchValue + amt);
    totalCommission = roundMoney(totalCommission + commissionAmount);
    entries.push({
      ledgerId: bill.debtorId,
      entryType: "DEBIT",
      amount: amt,
    });
  }

  const netPayableToSupplier = roundMoney(totalBatchValue - totalCommission);

  if (netPayableToSupplier > 0) {
    entries.push({
      ledgerId: params.supplierLedgerId,
      entryType: "CREDIT",
      amount: netPayableToSupplier,
    });
  }
  if (totalCommission > 0) {
    entries.push({
      ledgerId: params.commissionLedgerId,
      entryType: "CREDIT",
      amount: totalCommission,
    });
  }

  if (entries.length > 0) {
    assertBalancedVoucher(entries);
  }

  return {
    entries,
    totalBatchValue,
    totalCommission,
    netPayableToSupplier,
  };
}

export function bucketBillAging(
  unpaidBills: Array<{ ageDays: number; balance: number }>
): {
  current0to3: { count: number; amount: number };
  watch4to12: { count: number; amount: number };
  critical13Plus: { count: number; amount: number };
} {
  const current0to3 = { count: 0, amount: 0 };
  const watch4to12 = { count: 0, amount: 0 };
  const critical13Plus = { count: 0, amount: 0 };

  for (const bill of unpaidBills) {
    if (bill.balance <= 0) continue;
    if (bill.ageDays <= 3) {
      current0to3.count++;
      current0to3.amount = roundMoney(current0to3.amount + bill.balance);
    } else if (bill.ageDays <= 12) {
      watch4to12.count++;
      watch4to12.amount = roundMoney(watch4to12.amount + bill.balance);
    } else {
      critical13Plus.count++;
      critical13Plus.amount = roundMoney(critical13Plus.amount + bill.balance);
    }
  }

  return { current0to3, watch4to12, critical13Plus };
}
