import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin } from "@/lib/auth";

const settingsSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  overdueThresholdDays: z.number().int().min(1).max(365).optional(),
  workingCapitalPool: z.number().positive().optional(),
});

export async function GET() {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const company = await prisma.company.findUnique({ where: { id: auth.session.companyId } });
  if (!company) return NextResponse.json({ error: "Company not found" }, { status: 404 });

  return NextResponse.json({
    company: {
      id: company.id,
      name: company.name,
      overdueThresholdDays: company.overdueThresholdDays,
      workingCapitalPool: Number(company.workingCapitalPool),
    },
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const company = await prisma.company.update({
    where: { id: auth.session.companyId },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name.trim() } : {}),
      ...(parsed.data.overdueThresholdDays !== undefined
        ? { overdueThresholdDays: parsed.data.overdueThresholdDays }
        : {}),
      ...(parsed.data.workingCapitalPool !== undefined
        ? { workingCapitalPool: parsed.data.workingCapitalPool }
        : {}),
    },
  });

  return NextResponse.json({
    company: {
      id: company.id,
      name: company.name,
      overdueThresholdDays: company.overdueThresholdDays,
      workingCapitalPool: Number(company.workingCapitalPool),
    },
  });
}
