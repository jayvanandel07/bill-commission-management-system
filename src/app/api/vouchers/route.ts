import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin, requireApiAuth } from "@/lib/auth";
import {
  postContraVoucher,
  postDebtorReceipt,
  postExpenseVoucher,
  postSplitPaymentToSupplier,
} from "@/lib/accounting-vouchers";
import { toISODateString, todayISTDateString } from "@/lib/format";

const voucherActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("SUPPLIER_PAYMENT"),
    batchId: z.string().min(1),
    date: z.string().optional(),
    cashAmount: z.number().min(0),
    bankAmount: z.number().min(0),
    narration: z.string().max(400).optional(),
  }),
  z.object({
    action: z.literal("DEBTOR_RECEIPT"),
    billId: z.string().min(1),
    date: z.string().optional(),
    cashAmount: z.number().min(0),
    bankAmount: z.number().min(0),
    narration: z.string().max(400).optional(),
  }),
  z.object({
    action: z.literal("EXPENSE"),
    date: z.string().optional(),
    amount: z.number().positive(),
    account: z.enum(["CASH", "BANK"]),
    narration: z.string().min(1).max(400),
  }),
  z.object({
    action: z.literal("CONTRA"),
    date: z.string().optional(),
    amount: z.number().positive(),
    direction: z.enum(["CASH_TO_BANK", "BANK_TO_CASH"]),
    narration: z.string().max(400).optional(),
  }),
]);

export async function GET(req: NextRequest) {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const typeFilter = req.nextUrl.searchParams.get("type");
  const vouchers = await prisma.voucher.findMany({
    where: {
      companyId: auth.session.companyId,
      ...(typeFilter && typeFilter !== "ALL" ? { type: typeFilter as "JOURNAL" | "PAYMENT" | "RECEIPT" | "CONTRA" } : {}),
    },
    include: {
      entries: { include: { ledger: true } },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 200,
  });

  return NextResponse.json({
    vouchers: vouchers.map((v) => ({
      id: v.id,
      voucherNo: v.voucherNo,
      date: toISODateString(v.date),
      type: v.type,
      narration: v.narration,
      referenceBatchId: v.referenceBatchId,
      entries: v.entries.map((e) => ({
        id: e.id,
        ledgerId: e.ledgerId,
        ledgerName: e.ledger.name,
        entryType: e.entryType,
        amount: Number(e.amount),
      })),
      totalAmount: v.entries
        .filter((e) => e.entryType === "DEBIT")
        .reduce((s, e) => s + Number(e.amount), 0),
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = voucherActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const data = parsed.data;
  const date = data.date || todayISTDateString();

  try {
    let voucher;
    if (data.action === "SUPPLIER_PAYMENT") {
      voucher = await postSplitPaymentToSupplier({
        companyId: auth.session.companyId,
        batchId: data.batchId,
        date,
        cashAmount: data.cashAmount,
        bankAmount: data.bankAmount,
        narration: data.narration,
        createdById: auth.session.userId,
      });
    } else if (data.action === "DEBTOR_RECEIPT") {
      voucher = await postDebtorReceipt({
        companyId: auth.session.companyId,
        billId: data.billId,
        date,
        cashAmount: data.cashAmount,
        bankAmount: data.bankAmount,
        narration: data.narration,
        createdById: auth.session.userId,
      });
    } else if (data.action === "EXPENSE") {
      voucher = await postExpenseVoucher({
        companyId: auth.session.companyId,
        date,
        amount: data.amount,
        account: data.account,
        narration: data.narration,
        createdById: auth.session.userId,
      });
    } else {
      if (auth.session.role !== "ADMIN") {
        return NextResponse.json({ error: "Forbidden: Admin privileges required for Contra vouchers" }, { status: 403 });
      }
      voucher = await postContraVoucher({
        companyId: auth.session.companyId,
        date,
        amount: data.amount,
        direction: data.direction,
        narration: data.narration,
        createdById: auth.session.userId,
      });
    }

    return NextResponse.json({ voucher }, { status: 201 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to post voucher";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
