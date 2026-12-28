import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin, requireApiAuth } from "@/lib/auth";
import { syncBatchJournalVoucherTx } from "@/lib/accounting";
import { parseDateOnly, roundMoney } from "@/lib/format";

const updateBillSchema = z.object({
  billNo: z.string().min(1).max(40).optional(),
  amount: z.number().positive().optional(),
  commissionRateOverride: z.number().min(0).max(50).optional().nullable(),
  presentedDate: z.string().min(8).optional().nullable(),
  photoUrl: z.string().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json();
  const parsed = updateBillSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.receivableBill.findFirst({
        where: { id, companyId: auth.session.companyId },
      });
      if (!existing) throw new Error("NOT_FOUND");

      const res = await tx.receivableBill.update({
        where: { id },
        data: {
          ...(parsed.data.billNo !== undefined ? { billNo: parsed.data.billNo.trim() } : {}),
          ...(parsed.data.amount !== undefined ? { amount: roundMoney(parsed.data.amount) } : {}),
          ...(parsed.data.commissionRateOverride !== undefined
            ? { commissionRateOverride: parsed.data.commissionRateOverride }
            : {}),
          ...(parsed.data.presentedDate !== undefined
            ? { presentedDate: parsed.data.presentedDate ? parseDateOnly(parsed.data.presentedDate) : null }
            : {}),
          ...(parsed.data.photoUrl !== undefined ? { photoUrl: parsed.data.photoUrl } : {}),
          ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes?.trim() || null } : {}),
        },
      });
      await syncBatchJournalVoucherTx(tx, existing.batchId);
      return res;
    });
    return NextResponse.json({ bill: updated });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Bill not found" }, { status: 404 });
    }
    console.error("Update bill error:", err);
    return NextResponse.json({ error: "Failed to update bill" }, { status: 500 });
  }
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
      const bill = await tx.receivableBill.findFirst({
        where: { id, companyId: auth.session.companyId },
        include: { allocations: true },
      });
      if (!bill) throw new Error("NOT_FOUND");
      if (bill.allocations.length > 0) throw new Error("HAS_RECEIPTS");

      await tx.receivableBill.delete({ where: { id } });
      await syncBatchJournalVoucherTx(tx, bill.batchId);
    });
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "NOT_FOUND") return NextResponse.json({ error: "Bill not found" }, { status: 404 });
    if (msg === "HAS_RECEIPTS") {
      return NextResponse.json(
        { error: "Cannot delete a bill that has linked receipt vouchers." },
        { status: 400 }
      );
    }
    console.error("Delete bill error:", err);
    return NextResponse.json({ error: "Failed to delete bill" }, { status: 500 });
  }
}
