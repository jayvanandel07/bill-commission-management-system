"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { computeCreditExposure } from "@/lib/calculations";
import { formatINR } from "@/lib/format";

interface DashboardData {
  companyName: string;
  overdueThresholdDays: number;
  workingCapitalPool: number;
  cashInHand: number;
  bankBalance: number;
  totalLiquidity: number;
  accountsReceivable: number;
  accountsPayable: number;
  totalTurnover: number;
  avgDaysToSettle: number;
  poolUtilizationPct: number;
  overdueCount: number;
  activeBillsCount: number;
  presentedBillsCount: number;
  pendingBillsCount: number;
  partialBillsCount: number;
  aging: {
    current0to3: { count: number; amount: number };
    watch4to12: { count: number; amount: number };
    critical13Plus: { count: number; amount: number };
  };
  pnl: { totalIncome: number; totalExpenses: number; netProfit: number };
  topRiskDebtors: Array<{ id: string; name: string; amount: number; creditLimit: number | null }>;
  voucherCount: number;
  trialBalanceBalanced: boolean;
}

function DashboardContent({ role }: { role: "ADMIN" | "OPERATOR" }) {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (role !== "ADMIN") {
      router.replace("/batches");
      return;
    }
    fetch("/api/dashboard", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load dashboard");
        return res.json();
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [role, router]);

  if (role !== "ADMIN") return null;
  if (error) {
    return (
      <div className="p-4 rounded-xl border border-red-500/40 text-red-600 text-sm">
        {error}
      </div>
    );
  }
  if (!data) {
    return <div className="text-sm text-[var(--muted)]">Loading executive metrics...</div>;
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-1">
          <div className="text-xs text-[var(--muted)]">Total Liquidity</div>
          <div className="text-xl font-bold tabular-nums">{formatINR(data.totalLiquidity)}</div>
          <div className="text-xs text-[var(--muted)]">
            Cash {formatINR(data.cashInHand)} · Bank {formatINR(data.bankBalance)}
          </div>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-1">
          <div className="text-xs text-[var(--muted)]">Accounts Receivable</div>
          <div className="text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {formatINR(data.accountsReceivable)}
          </div>
          <div className="text-xs text-[var(--muted)]">
            {data.activeBillsCount} active · {data.overdueCount} overdue
          </div>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-1">
          <div className="text-xs text-[var(--muted)]">Accounts Payable</div>
          <div className="text-xl font-bold tabular-nums">{formatINR(data.accountsPayable)}</div>
          <div className="text-xs text-[var(--muted)]">Owed to Sundry Creditors</div>
        </div>
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-1">
          <div className="text-xs text-[var(--muted)]">Net Profit (P&amp;L)</div>
          <div className="text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatINR(data.pnl.netProfit)}
          </div>
          <div className="text-xs text-[var(--muted)]">
            Comm {formatINR(data.pnl.totalIncome)} − Exp {formatINR(data.pnl.totalExpenses)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Bills Receivable Aging Watch</h2>
            <span className="text-xs text-[var(--muted)]">
              Pool Utilization:{" "}
              <strong className="text-[var(--fg)]">{data.poolUtilizationPct}%</strong> · Avg
              Settle: <strong className="text-[var(--fg)]">{data.avgDaysToSettle}d</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] space-y-1">
              <div className="text-xs text-[var(--muted)]">0–3 Days (Current)</div>
              <div className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatINR(data.aging.current0to3.amount)}
              </div>
              <div className="text-xs text-[var(--muted)]">
                {data.aging.current0to3.count} bill(s)
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] space-y-1">
              <div className="text-xs text-[var(--muted)]">4–12 Days (Watch)</div>
              <div className="text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {formatINR(data.aging.watch4to12.amount)}
              </div>
              <div className="text-xs text-[var(--muted)]">
                {data.aging.watch4to12.count} bill(s)
              </div>
            </div>
            <Link
              href="/alerts"
              className="p-3 rounded-lg border border-red-500/40 bg-red-500/5 space-y-1 hover:border-red-500 transition block"
            >
              <div className="text-xs text-red-600 dark:text-red-400 font-semibold">
                {data.overdueThresholdDays}+ Days (Critical)
              </div>
              <div className="text-lg font-bold tabular-nums text-red-600 dark:text-red-400">
                {formatINR(data.aging.critical13Plus.amount)}
              </div>
              <div className="text-xs text-[var(--muted)]">
                {data.aging.critical13Plus.count} bill(s) · View Alerts →
              </div>
            </Link>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-[var(--muted)]">
              <span>Working Capital Pool ({formatINR(data.workingCapitalPool)})</span>
              <span className="tabular-nums font-medium text-[var(--fg)]">
                {data.poolUtilizationPct}% used
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[var(--bg)] border border-[var(--border)] overflow-hidden">
              <div
                className="h-full bg-[var(--primary)]"
                style={{ width: `${Math.min(100, data.poolUtilizationPct)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-semibold">Top Risk Debtors</h2>
          <div className="space-y-3">
            {data.topRiskDebtors.length === 0 ? (
              <div className="text-xs text-[var(--muted)]">No open debtor exposure.</div>
            ) : (
              data.topRiskDebtors.map((d) => {
                const { utilizationPct: pct, isExceeded: over } = computeCreditExposure({
                  currentExposure: d.amount,
                  creditLimit: d.creditLimit,
                });
                return (
                  <Link
                    key={d.id}
                    href={`/ledgers/${d.id}`}
                    className="block space-y-1 hover:opacity-85 transition"
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium truncate">{d.name}</span>
                      <span
                        className={`tabular-nums font-semibold ${
                          over ? "text-red-600 dark:text-red-400" : ""
                        }`}
                      >
                        {formatINR(d.amount)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[var(--bg)] overflow-hidden">
                      <div
                        className={`h-full ${over ? "bg-red-600" : "bg-[var(--primary)]"}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="text-xs text-[var(--muted)]">
                      {d.creditLimit ? `Limit ${formatINR(d.creditLimit)}` : "No limit set"}
                      {over ? " · Exceeded!" : ""}
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>
      </div>

      <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 text-xs">
          <div className="font-semibold text-sm">Tally Books Health Check</div>
          <div className="text-[var(--muted)]">
            Turnover: <strong className="text-[var(--fg)]">{formatINR(data.totalTurnover)}</strong>{" "}
            · Vouchers Posted: <strong className="text-[var(--fg)]">{data.voucherCount}</strong>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${
              data.trialBalanceBalanced
                ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10"
                : "border-red-500/40 text-red-600 bg-red-500/10"
            }`}
          >
            {data.trialBalanceBalanced ? "Trial Balance: Dr === Cr" : "Trial Balance Out of Sync!"}
          </span>
          <Link
            href="/accounting"
            className="text-xs px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--accent)] font-medium"
          >
            Open Books →
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppShell
      title="Executive Dashboard"
      subtitle="Tally-backed overview · INR · IST"
      headerAction={
        <Link
          href="/batches"
          className="text-xs font-medium px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] hover:opacity-90"
        >
          + Discounting Batch
        </Link>
      }
    >
      {({ user }) => <DashboardContent role={user.role} />}
    </AppShell>
  );
}
