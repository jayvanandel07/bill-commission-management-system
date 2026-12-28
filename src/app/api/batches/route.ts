import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth";
import { computeBillCommission } from "@/lib/calculations";
import { parseDateOnly, roundMoney, toISODateString, todayISTDateString } from "@/lib/format";

const createBatchSchema = z.object({
  supplierId: z.string().min(1),
  date: z.string().min(8).optional(),
  commissionRate: z.number().min(0).max(50),
  notes: z.string().max(500).optional().nullable(),
});

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const batches = await prisma.discountingBatch.findMany({
    where: { companyId: auth.session.companyId },
    include: {
      supplier: true,
      bills: true,
      vouchers: {
        where: { type: "PAYMENT" },
        include: { entries: true },
      },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });

  const data = batches.map((batch) => {
    let totalValue = 0;
    let totalCommission = 0;
    for (const bill of batch.bills) {
      const amt = Number(bill.amount);
      const { commissionAmount } = computeBillCommission(
        amt,
        Number(batch.commissionRate),
        bill.commissionRateOverride !== null ? Number(bill.commissionRateOverride) : null
      );
      totalValue = roundMoney(totalValue + amt);
      totalCommission = roundMoney(totalCommission + commissionAmount);
    }
    const netPayable = roundMoney(totalValue - totalCommission);

    let paidAmount = 0;
    for (const v of batch.vouchers) {
      for (const e of v.entries) {
        if (e.ledgerId === batch.supplierId && e.entryType === "DEBIT") {
          paidAmount = roundMoney(paidAmount + Number(e.amount));
        }
      }
    }
    const balanceDue = Math.max(0, roundMoney(netPayable - paidAmount));

    return {
      id: batch.id,
      batchNo: batch.batchNo,
      date: toISODateString(batch.date),
      supplierId: batch.supplierId,
      supplierName: batch.supplier.name,
      commissionRate: Number(batch.commissionRate),
      notes: batch.notes,
      billCount: batch.bills.length,
      totalValue,
      totalCommission: auth.session.role === "ADMIN" ? totalCommission : null,
      netPayable,
      paidAmount,
      balanceDue,
    };
  });

  return NextResponse.json({ batches: data });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = createBatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const supplier = await prisma.accountLedger.findFirst({
    where: {
      id: parsed.data.supplierId,
      companyId: auth.session.companyId,
      group: { code: "SUNDRY_CREDITORS" },
    },
  });
  if (!supplier) {
    return NextResponse.json({ error: "Selected supplier ledger not found." }, { status: 404 });
  }

  const dateStr = parsed.data.date || todayISTDateString();
  const ym = dateStr.replace(/-/g, "").slice(2, 6);
  const count = await prisma.discountingBatch.count({
    where: { companyId: auth.session.companyId },
  });
  let seq = count + 1;
  let batchNo = `DB-${ym}-${String(seq).padStart(3, "0")}`;
  while (
    await prisma.discountingBatch.findUnique({
      where: { companyId_batchNo: { companyId: auth.session.companyId, batchNo } },
    })
  ) {
    seq++;
    batchNo = `DB-${ym}-${String(seq).padStart(3, "0")}`;
  }

  const created = await prisma.discountingBatch.create({
    data: {
      companyId: auth.session.companyId,
      batchNo,
      date: parseDateOnly(dateStr),
      supplierId: supplier.id,
      commissionRate: parsed.data.commissionRate,
      notes: parsed.data.notes?.trim() || null,
      createdById: auth.session.userId,
    },
  });

  return NextResponse.json({ batch: created }, { status: 201 });
}
