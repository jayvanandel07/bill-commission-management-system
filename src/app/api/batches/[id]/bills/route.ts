import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth";
import { getLedgerBalancesMap, syncBatchJournalVoucherTx } from "@/lib/accounting";
import { formatINR, parseDateOnly, roundMoney, toISODateString } from "@/lib/format";

const createBillSchema = z.object({
  debtorId: z.string().min(1),
  billNo: z.string().min(1).max(40),
  date: z.string().min(8).optional(),
  amount: z.number().positive(),
  commissionRateOverride: z.number().min(0).max(50).optional().nullable(),
  presentedDate: z.string().min(8).optional().nullable(),
  photoUrl: z.string().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

/**
 * Parent-child guardrail: ReceivableBills can ONLY be created inside a DiscountingBatch.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id: batchId } = await context.params;
  const body = await req.json();
  const parsed = createBillSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const batch = await tx.discountingBatch.findFirst({
        where: { id: batchId, companyId: auth.session.companyId },
      });
      if (!batch) throw new Error("BATCH_NOT_FOUND");

      const debtor = await tx.accountLedger.findFirst({
        where: {
          id: parsed.data.debtorId,
          companyId: auth.session.companyId,
          group: { code: "SUNDRY_DEBTORS" },
        },
      });
      if (!debtor) throw new Error("DEBTOR_NOT_FOUND");

      const billNo = parsed.data.billNo.trim();
      let billRefNo = `RB-${billNo}`;
      let suffix = 1;
      while (
        await tx.receivableBill.findUnique({
          where: { companyId_billRefNo: { companyId: auth.session.companyId, billRefNo } },
        })
      ) {
        suffix++;
        billRefNo = `RB-${billNo}-${suffix}`;
      }

      const bill = await tx.receivableBill.create({
        data: {
          companyId: auth.session.companyId,
          batchId: batch.id,
          billRefNo,
          billNo,
          date: parsed.data.date ? parseDateOnly(parsed.data.date) : batch.date,
          debtorId: debtor.id,
          amount: roundMoney(parsed.data.amount),
          commissionRateOverride:
            parsed.data.commissionRateOverride !== undefined
              ? parsed.data.commissionRateOverride
              : null,
          presentedDate: parsed.data.presentedDate ? parseDateOnly(parsed.data.presentedDate) : null,
          photoUrl: parsed.data.photoUrl || null,
          notes: parsed.data.notes?.trim() || null,
        },
      });

      await syncBatchJournalVoucherTx(tx, batch.id);
      return { bill, debtor };
    });

    // Soft credit-limit warning (non-blocking)
    let warning: string | null = null;
    if (result.debtor.creditLimit !== null) {
      const balMap = await getLedgerBalancesMap(auth.session.companyId);
      const currentExposure = balMap.get(result.debtor.id)?.netDr ?? 0;
      const limit = Number(result.debtor.creditLimit);
      if (currentExposure > limit) {
        warning = `${result.debtor.name}'s total exposure (${formatINR(currentExposure)}) exceeds credit limit (${formatINR(limit)}).`;
      }
    }

    return NextResponse.json(
      {
        bill: {
          ...result.bill,
          amount: Number(result.bill.amount),
          date: toISODateString(result.bill.date),
        },
        warning,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "BATCH_NOT_FOUND") return NextResponse.json({ error: "Batch not found" }, { status: 404 });
    if (msg === "DEBTOR_NOT_FOUND") return NextResponse.json({ error: "Debtor ledger not found" }, { status: 404 });
    console.error("Create bill error:", err);
    return NextResponse.json({ error: "Failed to add receivable bill" }, { status: 500 });
  }
}
