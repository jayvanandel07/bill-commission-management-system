import { prisma } from "./prisma";
import { bucketBillAging, computeBillStatusAndMetrics } from "./calculations";
import { roundMoney, toISODateString, todayISTDateString } from "./format";
import { SYSTEM_LEDGERS } from "./accounting-constants";

export async function getLedgerBalancesMap(companyId: string) {
  const entries = await prisma.voucherEntry.findMany({
    where: { voucher: { companyId } },
    select: { ledgerId: true, entryType: true, amount: true },
  });

  const map = new Map<string, { debit: number; credit: number; netDr: number; netCr: number }>();
  for (const e of entries) {
    const cur = map.get(e.ledgerId) ?? { debit: 0, credit: 0, netDr: 0, netCr: 0 };
    const amt = Number(e.amount);
    if (e.entryType === "DEBIT") cur.debit = roundMoney(cur.debit + amt);
    else cur.credit = roundMoney(cur.credit + amt);
    cur.netDr = roundMoney(cur.debit - cur.credit);
    cur.netCr = roundMoney(cur.credit - cur.debit);
    map.set(e.ledgerId, cur);
  }
  return map;
}

export async function getTrialBalance(companyId: string) {
  const [ledgers, balMap] = await Promise.all([
    prisma.accountLedger.findMany({
      where: { companyId },
      include: { group: true },
      orderBy: [{ group: { code: "asc" } }, { name: "asc" }],
    }),
    getLedgerBalancesMap(companyId),
  ]);

  let totalDebit = 0;
  let totalCredit = 0;

  const rows = ledgers
    .map((l) => {
      const b = balMap.get(l.id) ?? { debit: 0, credit: 0, netDr: 0, netCr: 0 };
      const debitBalance = b.netDr > 0 ? b.netDr : 0;
      const creditBalance = b.netCr > 0 ? b.netCr : 0;
      totalDebit = roundMoney(totalDebit + debitBalance);
      totalCredit = roundMoney(totalCredit + creditBalance);
      return {
        ledgerId: l.id,
        name: l.name,
        groupCode: l.group.code,
        groupName: l.group.name,
        nature: l.group.nature,
        debitBalance,
        creditBalance,
      };
    })
    .filter((r) => r.debitBalance > 0 || r.creditBalance > 0);

  return {
    rows,
    totalDebit,
    totalCredit,
    balanced: Math.abs(totalDebit - totalCredit) <= 0.01,
  };
}

export async function getProfitAndLoss(companyId: string) {
  const [ledgers, balMap] = await Promise.all([
    prisma.accountLedger.findMany({
      where: { companyId, group: { nature: { in: ["INCOME", "EXPENSE"] } } },
      include: { group: true },
      orderBy: { name: "asc" },
    }),
    getLedgerBalancesMap(companyId),
  ]);

  const incomes = ledgers
    .filter((l) => l.group.nature === "INCOME")
    .map((l) => ({
      ledgerId: l.id,
      name: l.name,
      groupName: l.group.name,
      amount: Math.max(0, balMap.get(l.id)?.netCr ?? 0),
    }));

  const expenses = ledgers
    .filter((l) => l.group.nature === "EXPENSE")
    .map((l) => ({
      ledgerId: l.id,
      name: l.name,
      groupName: l.group.name,
      amount: Math.max(0, balMap.get(l.id)?.netDr ?? 0),
    }));

  const totalIncome = roundMoney(incomes.reduce((s, x) => s + x.amount, 0));
  const totalExpenses = roundMoney(expenses.reduce((s, x) => s + x.amount, 0));
  const netProfit = roundMoney(totalIncome - totalExpenses);

  return { incomes, expenses, totalIncome, totalExpenses, netProfit };
}

export async function getEnrichedBills(companyId: string) {
  const company = await prisma.company.findUnique({ where: { id: companyId } });
  const threshold = company?.overdueThresholdDays ?? 13;
  const asOfDate = todayISTDateString();

  const bills = await prisma.receivableBill.findMany({
    where: { companyId },
    include: {
      batch: { include: { supplier: true } },
      debtor: true,
      allocations: {
        include: {
          voucherEntry: { include: { voucher: true } },
        },
      },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });

  return bills.map((bill) => {
    let collectedAmount = 0;
    let lastReceiptDate: Date | null = null;
    for (const alloc of bill.allocations) {
      collectedAmount = roundMoney(collectedAmount + Number(alloc.amount));
      const vDate = alloc.voucherEntry.voucher.date;
      if (!lastReceiptDate || vDate > lastReceiptDate) {
        lastReceiptDate = vDate;
      }
    }

    const metrics = computeBillStatusAndMetrics({
      amount: Number(bill.amount),
      batchCommissionRate: Number(bill.batch.commissionRate),
      commissionRateOverride:
        bill.commissionRateOverride !== null ? Number(bill.commissionRateOverride) : null,
      billDate: bill.date,
      presentedDate: bill.presentedDate,
      collectedAmount,
      lastReceiptDate,
      overdueThresholdDays: threshold,
      asOfDate,
    });

    return {
      id: bill.id,
      billRefNo: bill.billRefNo,
      billNo: bill.billNo,
      batchId: bill.batchId,
      batchNo: bill.batch.batchNo,
      supplierName: bill.batch.supplier.name,
      date: toISODateString(bill.date),
      debtorId: bill.debtorId,
      debtorName: bill.debtor.name,
      debtorPhone: bill.debtor.phoneNumber,
      debtorCreditLimit: bill.debtor.creditLimit ? Number(bill.debtor.creditLimit) : null,
      amount: Number(bill.amount),
      commissionRateOverride:
        bill.commissionRateOverride !== null ? Number(bill.commissionRateOverride) : null,
      presentedDate: bill.presentedDate ? toISODateString(bill.presentedDate) : null,
      photoUrl: bill.photoUrl,
      notes: bill.notes,
      ...metrics,
    };
  });
}

export async function getDashboardSummary(companyId: string) {
  const [company, balMap, pnl, enrichedBills, ledgers, voucherCount] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId } }),
    getLedgerBalancesMap(companyId),
    getProfitAndLoss(companyId),
    getEnrichedBills(companyId),
    prisma.accountLedger.findMany({ where: { companyId }, include: { group: true } }),
    prisma.voucher.count({ where: { companyId } }),
  ]);

  const cashLedger = ledgers.find((l) => l.systemCode === SYSTEM_LEDGERS.CASH);
  const bankLedger = ledgers.find((l) => l.systemCode === SYSTEM_LEDGERS.BANK);
  const cashInHand = cashLedger ? balMap.get(cashLedger.id)?.netDr ?? 0 : 0;
  const bankBalance = bankLedger ? balMap.get(bankLedger.id)?.netDr ?? 0 : 0;
  const totalLiquidity = roundMoney(cashInHand + bankBalance);

  const unpaidBills = enrichedBills.filter((b) => b.status !== "SETTLED");
  const settledBills = enrichedBills.filter((b) => b.status === "SETTLED");

  const accountsReceivable = roundMoney(unpaidBills.reduce((s, b) => s + b.balance, 0));
  const totalTurnover = roundMoney(enrichedBills.reduce((s, b) => s + b.amount, 0));
  const avgDaysToSettle =
    settledBills.length > 0
      ? roundMoney(settledBills.reduce((s, b) => s + b.ageDays, 0) / settledBills.length)
      : 0;

  const workingCapitalPool = Number(company?.workingCapitalPool ?? 6500000);
  const poolUtilizationPct =
    workingCapitalPool > 0 ? roundMoney((accountsReceivable / workingCapitalPool) * 100) : 0;

  const accountsPayable = roundMoney(
    ledgers
      .filter((l) => l.group.code === "SUNDRY_CREDITORS")
      .reduce((s, l) => s + Math.max(0, balMap.get(l.id)?.netCr ?? 0), 0)
  );

  const aging = bucketBillAging(unpaidBills);
  const overdueCount = unpaidBills.filter((b) => b.isOverdue).length;

  const debtorExposure = new Map<
    string,
    { id: string; name: string; amount: number; creditLimit: number | null }
  >();
  for (const bill of unpaidBills) {
    const existing = debtorExposure.get(bill.debtorId) ?? {
      id: bill.debtorId,
      name: bill.debtorName,
      amount: 0,
      creditLimit: bill.debtorCreditLimit,
    };
    existing.amount = roundMoney(existing.amount + bill.balance);
    debtorExposure.set(bill.debtorId, existing);
  }
  const topRiskDebtors = Array.from(debtorExposure.values())
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6);

  const trialBalance = await getTrialBalance(companyId);

  return {
    companyName: company?.name ?? "HarborBooks",
    overdueThresholdDays: company?.overdueThresholdDays ?? 13,
    workingCapitalPool,
    cashInHand,
    bankBalance,
    totalLiquidity,
    accountsReceivable,
    accountsPayable,
    totalTurnover,
    avgDaysToSettle,
    poolUtilizationPct,
    overdueCount,
    activeBillsCount: unpaidBills.length,
    presentedBillsCount: unpaidBills.filter((b) => b.status === "PRESENTED").length,
    pendingBillsCount: unpaidBills.filter((b) => b.status === "PENDING").length,
    partialBillsCount: unpaidBills.filter((b) => b.status === "PARTIALLY_SETTLED").length,
    aging,
    pnl,
    topRiskDebtors,
    voucherCount,
    trialBalanceBalanced: trialBalance.balanced,
  };
}
