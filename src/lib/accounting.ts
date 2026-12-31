import { Prisma, VoucherType } from "@prisma/client";
import { buildBatchJournalLines } from "./calculations";
import { SYSTEM_LEDGERS } from "./accounting-constants";

export { SYSTEM_GROUPS, SYSTEM_LEDGERS } from "./accounting-constants";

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

export {
  getLedgerBalancesMap,
  getTrialBalance,
  getProfitAndLoss,
  getEnrichedBills,
  getDashboardSummary,
} from "./accounting-reports";

