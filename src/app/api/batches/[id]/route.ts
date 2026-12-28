import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin, requireApiAuth } from "@/lib/auth";
import { getEnrichedBills, syncBatchJournalVoucherTx } from "@/lib/accounting";
import { roundMoney, toISODateString } from "@/lib/format";

const updateBatchSchema = z.object({
  commissionRate: z.number().min(0).max(50).optional(),
  notes: z.string().max(500).optional().nullable(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const batch = await prisma.discountingBatch.findFirst({
    where: { id, companyId: auth.session.companyId },
    include: {
      supplier: true,
      vouchers: {
        include: { entries: { include: { ledger: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!batch) {
    return NextResponse.json({ error: "Batch not found" }, { status: 404 });
  }

  const allBills = await getEnrichedBills(auth.session.companyId);
  const bills = allBills.filter((b) => b.batchId === batch.id);

  const totalValue = roundMoney(bills.reduce((s, b) => s + b.amount, 0));
  const totalCommission = roundMoney(bills.reduce((s, b) => s + b.commissionAmount, 0));
  const netPayable = roundMoney(totalValue - totalCommission);

  let paidAmount = 0;
  for (const v of batch.vouchers) {
    if (v.type !== "PAYMENT") continue;
    for (const e of v.entries) {
      if (e.ledgerId === batch.supplierId && e.entryType === "DEBIT") {
        paidAmount = roundMoney(paidAmount + Number(e.amount));
      }
    }
  }
  const balanceDue = Math.max(0, roundMoney(netPayable - paidAmount));

  const journalVoucher =
    auth.session.role === "ADMIN"
      ? batch.vouchers.find((v) => v.id === batch.journalVoucherId) ?? null
      : null;

  return NextResponse.json({
    batch: {
      id: batch.id,
      batchNo: batch.batchNo,
      date: toISODateString(batch.date),
      supplierId: batch.supplierId,
      supplierName: batch.supplier.name,
      supplierPhone: batch.supplier.phoneNumber,
      commissionRate: Number(batch.commissionRate),
      notes: batch.notes,
      totalValue,
      totalCommission: auth.session.role === "ADMIN" ? totalCommission : null,
      netPayable,
      paidAmount,
      balanceDue,
    },
    bills,
    journalVoucher: journalVoucher
      ? {
          id: journalVoucher.id,
          voucherNo: journalVoucher.voucherNo,
          date: toISODateString(journalVoucher.date),
          narration: journalVoucher.narration,
          entries: journalVoucher.entries.map((e) => ({
            id: e.id,
            ledgerName: e.ledger.name,
            entryType: e.entryType,
            amount: Number(e.amount),
          })),
        }
      : null,
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json();
  const parsed = updateBatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.discountingBatch.findFirst({
      where: { id, companyId: auth.session.companyId },
    });
    if (!existing) throw new Error("NOT_FOUND");

    const res = await tx.discountingBatch.update({
      where: { id },
      data: {
        ...(parsed.data.commissionRate !== undefined ? { commissionRate: parsed.data.commissionRate } : {}),
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes?.trim() || null } : {}),
      },
    });
    await syncBatchJournalVoucherTx(tx, id);
    return res;
  }).catch((err) => {
    if (err.message === "NOT_FOUND") return null;
    throw err;
  });

  if (!updated) return NextResponse.json({ error: "Batch not found" }, { status: 404 });
  return NextResponse.json({ batch: updated });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  try {
    await prisma.$transaction(async (tx) => {
      const batch = await tx.discountingBatch.findFirst({
        where: { id, companyId: auth.session.companyId },
        include: {
          bills: { include: { allocations: true } },
          vouchers: true,
        },
      });
      if (!batch) throw new Error("NOT_FOUND");

      const hasReceipts = batch.bills.some((b) => b.allocations.length > 0);
      if (hasReceipts) {
        throw new Error("HAS_RECEIPTS");
      }
      const hasPayments = batch.vouchers.some((v) => v.type === "PAYMENT");
      if (hasPayments) {
        throw new Error("HAS_PAYMENTS");
      }

      if (batch.journalVoucherId) {
        await tx.voucher.delete({ where: { id: batch.journalVoucherId } });
      }
      await tx.discountingBatch.delete({ where: { id } });
    });
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "NOT_FOUND") return NextResponse.json({ error: "Batch not found" }, { status: 404 });
    if (msg === "HAS_RECEIPTS" || msg === "HAS_PAYMENTS") {
      return NextResponse.json(
        { error: "Cannot delete a batch that has linked payment or receipt vouchers." },
        { status: 400 }
      );
    }
    console.error("Delete batch error:", err);
    return NextResponse.json({ error: "Failed to delete batch" }, { status: 500 });
  }
}
