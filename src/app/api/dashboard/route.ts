import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth";
import { getDashboardSummary } from "@/lib/accounting";

export async function GET() {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const summary = await getDashboardSummary(auth.session.companyId);
  return NextResponse.json(summary);
}
