import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getEnrichedBills } from "@/lib/accounting";

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const statusFilter = req.nextUrl.searchParams.get("status");
  const overdueOnly = req.nextUrl.searchParams.get("overdue") === "true";

  let bills = await getEnrichedBills(auth.session.companyId);
  if (statusFilter && statusFilter !== "ALL") {
    bills = bills.filter((b) => b.status === statusFilter);
  }
  if (overdueOnly) {
    bills = bills.filter((b) => b.isOverdue).sort((a, b) => b.ageDays - a.ageDays);
  }

  return NextResponse.json({ bills });
}
