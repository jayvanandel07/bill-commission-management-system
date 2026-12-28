import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin, requireApiAuth } from "@/lib/auth";
import { normalizeIndianPhone, roundMoney, toISODateString } from "@/lib/format";

const updateLedgerSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  phoneNumber: z.string().optional().nullable(),
  debtorCategory: z.enum(["COMMON_FISH", "EXOTIC_SEAFOOD"]).optional().nullable(),
  creditLimit: z.number().nonnegative().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const ledger = await prisma.accountLedger.findFirst({
    where: { id, companyId: auth.session.companyId },
    include: { group: true },
  });
  if (!ledger) {
    return NextResponse.json({ error: "Ledger not found" }, { status: 404 });
  }

  const entries = await prisma.voucherEntry.findMany({
    where: { ledgerId: ledger.id, voucher: { companyId: auth.session.companyId } },
    include: { voucher: true },
    orderBy: [{ voucher: { date: "asc" } }, { voucher: { createdAt: "asc" } }],
  });

  let running = 0;
  const statement = entries.map((e) => {
    const amt = Number(e.amount);
    running = roundMoney(running + (e.entryType === "DEBIT" ? amt : -amt));
    return {
      id: e.id,
      date: toISODateString(e.voucher.date),
      voucherId: e.voucher.id,
      voucherNo: e.voucher.voucherNo,
      voucherType: e.voucher.type,
      narration: e.voucher.narration,
      debit: e.entryType === "DEBIT" ? amt : 0,
      credit: e.entryType === "CREDIT" ? amt : 0,
      runningBalance: running,
    };
  });

  return NextResponse.json({
    ledger: {
      id: ledger.id,
      name: ledger.name,
      groupCode: ledger.group.code,
      groupName: ledger.group.name,
      nature: ledger.group.nature,
      phoneNumber: ledger.phoneNumber,
      debtorCategory: ledger.debtorCategory,
      creditLimit: ledger.creditLimit !== null ? Number(ledger.creditLimit) : null,
      isSystem: ledger.isSystem,
      notes: ledger.notes,
      closingBalance: running,
    },
    statement,
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const existing = await prisma.accountLedger.findFirst({
    where: { id, companyId: auth.session.companyId },
    include: { group: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Ledger not found" }, { status: 404 });
  }

  const body = await req.json();
  const parsed = updateLedgerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const updated = await prisma.accountLedger.update({
    where: { id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name.trim() } : {}),
      ...(parsed.data.phoneNumber !== undefined
        ? { phoneNumber: normalizeIndianPhone(parsed.data.phoneNumber) }
        : {}),
      ...(parsed.data.debtorCategory !== undefined && existing.group.code === "SUNDRY_DEBTORS"
        ? { debtorCategory: parsed.data.debtorCategory }
        : {}),
      ...(parsed.data.creditLimit !== undefined && existing.group.code === "SUNDRY_DEBTORS"
        ? { creditLimit: parsed.data.creditLimit }
        : {}),
      ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes?.trim() || null } : {}),
    },
  });

  return NextResponse.json({ ledger: updated });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const ledger = await prisma.accountLedger.findFirst({
    where: { id, companyId: auth.session.companyId },
    include: { _count: { select: { entries: true, batches: true, bills: true } } },
  });
  if (!ledger) {
    return NextResponse.json({ error: "Ledger not found" }, { status: 404 });
  }
  if (ledger.isSystem) {
    return NextResponse.json({ error: "System ledgers cannot be deleted." }, { status: 400 });
  }
  if (ledger._count.entries > 0 || ledger._count.batches > 0 || ledger._count.bills > 0) {
    return NextResponse.json(
      { error: "Cannot delete a party ledger that has linked batches, bills, or vouchers." },
      { status: 400 }
    );
  }

  await prisma.accountLedger.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
