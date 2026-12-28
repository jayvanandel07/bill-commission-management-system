import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin } from "@/lib/auth";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const voucher = await prisma.voucher.findFirst({
    where: { id, companyId: auth.session.companyId },
  });
  if (!voucher) {
    return NextResponse.json({ error: "Voucher not found" }, { status: 404 });
  }

  const linkedBatch = await prisma.discountingBatch.findFirst({
    where: { journalVoucherId: id },
  });
  if (linkedBatch) {
    return NextResponse.json(
      { error: "Batch JOURNAL vouchers are auto-managed. Edit or delete the bills inside the batch instead." },
      { status: 400 }
    );
  }

  await prisma.voucher.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
