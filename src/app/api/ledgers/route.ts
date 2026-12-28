import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth";
import { getLedgerBalancesMap } from "@/lib/accounting";
import { normalizeIndianPhone } from "@/lib/format";

const createLedgerSchema = z.object({
  name: z.string().min(1).max(120),
  groupCode: z.enum(["SUNDRY_DEBTORS", "SUNDRY_CREDITORS"]),
  phoneNumber: z.string().optional().nullable(),
  debtorCategory: z.enum(["COMMON_FISH", "EXOTIC_SEAFOOD"]).optional().nullable(),
  creditLimit: z.number().nonnegative().optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const groupCode = req.nextUrl.searchParams.get("group");

  const [ledgers, balMap] = await Promise.all([
    prisma.accountLedger.findMany({
      where: {
        companyId: auth.session.companyId,
        ...(groupCode ? { group: { code: groupCode } } : {}),
      },
      include: { group: true },
      orderBy: [{ group: { code: "asc" } }, { name: "asc" }],
    }),
    getLedgerBalancesMap(auth.session.companyId),
  ]);

  const data = ledgers.map((l) => {
    const bal = balMap.get(l.id) ?? { debit: 0, credit: 0, netDr: 0, netCr: 0 };
    return {
      id: l.id,
      name: l.name,
      groupCode: l.group.code,
      groupName: l.group.name,
      nature: l.group.nature,
      phoneNumber: l.phoneNumber,
      debtorCategory: l.debtorCategory,
      creditLimit: l.creditLimit !== null ? Number(l.creditLimit) : null,
      isSystem: l.isSystem,
      notes: l.notes,
      debitTotal: bal.debit,
      creditTotal: bal.credit,
      netDr: bal.netDr,
      netCr: bal.netCr,
    };
  });

  return NextResponse.json({ ledgers: data });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = createLedgerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
    }

    const group = await prisma.accountGroup.findUnique({
      where: {
        companyId_code: {
          companyId: auth.session.companyId,
          code: parsed.data.groupCode,
        },
      },
    });
    if (!group) {
      return NextResponse.json({ error: "Account group not found" }, { status: 400 });
    }

    const created = await prisma.accountLedger.create({
      data: {
        companyId: auth.session.companyId,
        groupId: group.id,
        name: parsed.data.name.trim(),
        phoneNumber: normalizeIndianPhone(parsed.data.phoneNumber),
        debtorCategory:
          parsed.data.groupCode === "SUNDRY_DEBTORS" ? parsed.data.debtorCategory ?? null : null,
        creditLimit:
          parsed.data.groupCode === "SUNDRY_DEBTORS" && parsed.data.creditLimit != null
            ? parsed.data.creditLimit
            : null,
        notes: parsed.data.notes?.trim() || null,
      },
      include: { group: true },
    });

    return NextResponse.json({ ledger: created }, { status: 201 });
  } catch (err) {
    console.error("Create ledger error:", err);
    return NextResponse.json({ error: "Failed to create party ledger" }, { status: 500 });
  }
}
