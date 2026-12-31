import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getEnrichedBills } from "@/lib/accounting";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [company, bills] = await Promise.all([
    prisma.company.findUnique({
      where: { id: session.companyId },
      select: { id: true, name: true, overdueThresholdDays: true, workingCapitalPool: true },
    }),
    getEnrichedBills(session.companyId),
  ]);
  const overdueCount = bills.filter((b) => b.isOverdue).length;

  const { tokenVersion, ...publicUser } = session;
  void tokenVersion;

  return NextResponse.json({
    user: publicUser,
    company: company
      ? { ...company, workingCapitalPool: Number(company.workingCapitalPool) }
      : null,
    overdueCount,
  });
}
