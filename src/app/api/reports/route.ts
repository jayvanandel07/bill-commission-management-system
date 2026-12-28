import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth";
import { getProfitAndLoss, getTrialBalance } from "@/lib/accounting";

export async function GET() {
  const auth = await requireApiAdmin();
  if (auth.error) return auth.error;

  const [trialBalance, profitAndLoss] = await Promise.all([
    getTrialBalance(auth.session.companyId),
    getProfitAndLoss(auth.session.companyId),
  ]);

  return NextResponse.json({ trialBalance, profitAndLoss });
}
