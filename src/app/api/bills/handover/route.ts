import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth";
import { parseDateOnly, todayISTDateString } from "@/lib/format";

const bulkHandoverSchema = z.object({
  billIds: z.array(z.string().min(1)).min(1),
  presentedDate: z.string().min(8).optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const body = await req.json();
  const parsed = bulkHandoverSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const presentedDate = parseDateOnly(parsed.data.presentedDate || todayISTDateString());
  const result = await prisma.receivableBill.updateMany({
    where: {
      companyId: auth.session.companyId,
      id: { in: parsed.data.billIds },
    },
    data: { presentedDate },
  });

  return NextResponse.json({ updatedCount: result.count });
}
