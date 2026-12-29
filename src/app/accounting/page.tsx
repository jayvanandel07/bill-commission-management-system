"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Modal, VoucherBadge } from "@/components/ui";
import { formatINR, todayISTDateString } from "@/lib/format";

interface VoucherRow {
  id: string;
  voucherNo: string;
  date: string;
  type: string;
  narration: string;
  totalAmount: number;
  entries: Array<{ id: string; ledgerName: string; entryType: string; amount: number }>;
}

interface TrialBalanceData {
  rows: Array<{
    ledgerId: string;
    name: string;
    groupName: string;
    debitBalance: number;
    creditBalance: number;
  }>;
  totalDebit: number;
  totalCredit: number;
  balanced: boolean;
}

interface PnlData {
  incomes: Array<{ ledgerId: string; name: string; amount: number }>;
  expenses: Array<{ ledgerId: string; name: string; amount: number }>;
  totalIncome: number;
  totalExpenses: number;
  netProfit: number;
}

function AccountingContent({ role }: { role: "ADMIN" | "OPERATOR" }) {
  const router = useRouter();
  const [tab, setTab] = useState<"DAYBOOK" | "TRIAL" | "PNL">("DAYBOOK");
  const [vouchers, setVouchers] = useState<VoucherRow[]>([]);
  const [trial, setTrial] = useState<TrialBalanceData | null>(null);
  const [pnl, setPnl] = useState<PnlData | null>(null);
  const [feedback, setFeedback] = useState("");

  const [openExpense, setOpenExpense] = useState(false);
  const [expDesc, setExpDesc] = useState("");
  const [expAmt, setExpAmt] = useState("");
  const [expAcct, setExpAcct] = useState<"CASH" | "BANK">("CASH");

  const [openContra, setOpenContra] = useState(false);
  const [contraDir, setContraDir] = useState<"CASH_TO_BANK" | "BANK_TO_CASH">("CASH_TO_BANK");
  const [contraAmt, setContraAmt] = useState("");

  const load = async () => {
    const [vRes, rRes] = await Promise.all([
      fetch("/api/vouchers", { cache: "no-store" }),
      fetch("/api/reports", { cache: "no-store" }),
    ]);
    if (vRes.ok) setVouchers((await vRes.json()).vouchers || []);
    if (rRes.ok) {
      const rData = await rRes.json();
      setTrial(rData.trialBalance);
      setPnl(rData.profitAndLoss);
    }
  };

  useEffect(() => {
    if (role !== "ADMIN") {
      router.replace("/batches");
      return;
    }
    load();
  }, [role, router]);

  if (role !== "ADMIN") return null;

  const handleExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/vouchers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "EXPENSE",
        date: todayISTDateString(),
        amount: Number(expAmt),
        account: expAcct,
        narration: expDesc,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setOpenExpense(false);
      setExpDesc("");
      setExpAmt("");
      setFeedback(`Posted expense voucher ${data.voucher.voucherNo}.`);
      load();
    } else {
      setFeedback(data.error || "Failed to log expense");
    }
  };

  const handleContra = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/vouchers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CONTRA",
        date: todayISTDateString(),
        amount: Number(contraAmt),
        direction: contraDir,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setOpenContra(false);
      setContraAmt("");
      setFeedback(`Posted CONTRA voucher ${data.voucher.voucherNo}.`);
      load();
    } else {
      setFeedback(data.error || "Failed to post contra");
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div className="px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
          {feedback}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(
            [
              ["DAYBOOK", "Day Book"],
              ["TRIAL", "Trial Balance"],
              ["PNL", "Profit & Loss"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`text-xs px-3 py-1.5 rounded-full border transition ${
                tab === id
                  ? "bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)] font-medium"
                  : "bg-[var(--card)] border-[var(--border)] text-[var(--muted)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setOpenExpense(true)}
            className="text-xs px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--accent)] font-medium"
          >
            + Log Expense
          </button>
          <button
            onClick={() => setOpenContra(true)}
            className="text-xs px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium"
          >
            + Cash/Bank Contra
          </button>
        </div>
      </div>

      {tab === "DAYBOOK" && (
        <div className="space-y-3">
          {vouchers.map((v) => (
            <div
              key={v.id}
              className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <VoucherBadge type={v.type} />
                  <span className="font-semibold text-sm">{v.voucherNo}</span>
                  <span className="text-xs text-[var(--muted)]">{v.date}</span>
                </div>
                <span className="text-sm font-bold tabular-nums">
                  {formatINR(v.totalAmount)}
                </span>
              </div>
              <div className="text-xs text-[var(--muted)]">{v.narration}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 pt-2 border-t border-[var(--border)] text-xs">
                {v.entries.map((e) => (
                  <div key={e.id} className="flex justify-between gap-2">
                    <span className="truncate">
                      {e.entryType === "DEBIT" ? "Dr" : "Cr"} · {e.ledgerName}
                    </span>
                    <span className="tabular-nums font-medium">{formatINR(e.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "TRIAL" && trial && (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
            <h2 className="text-sm font-semibold">Trial Balance</h2>
            <span
              className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${
                trial.balanced
                  ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                  : "border-red-500/40 text-red-600"
              }`}
            >
              {trial.balanced ? "Balanced (Dr === Cr)" : "Out of Balance"}
            </span>
          </div>
          {/* Mobile Trial Balance Cards */}
          <div className="md:hidden divide-y divide-[var(--border)]">
            {trial.rows.map((r) => (
              <div key={r.ledgerId} className="p-4 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">{r.name}</div>
                    <div className="text-[var(--muted)]">{r.groupName}</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <div className="text-[var(--muted)]">Debit (Dr)</div>
                    <div className="tabular-nums font-medium">
                      {r.debitBalance ? formatINR(r.debitBalance) : "—"}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[var(--muted)]">Credit (Cr)</div>
                    <div className="tabular-nums font-medium">
                      {r.creditBalance ? formatINR(r.creditBalance) : "—"}
                    </div>
                  </div>
                </div>
              </div>
            ))}
            <div className="p-4 bg-[var(--bg)] grid grid-cols-2 gap-2 text-xs font-bold">
              <div>
                <div className="text-[var(--muted)] font-medium">Total Debit</div>
                <div className="tabular-nums text-sm">{formatINR(trial.totalDebit)}</div>
              </div>
              <div className="text-right">
                <div className="text-[var(--muted)] font-medium">Total Credit</div>
                <div className="tabular-nums text-sm">{formatINR(trial.totalCredit)}</div>
              </div>
            </div>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[var(--bg)] text-[var(--muted)]">
                <tr>
                  <th className="px-4 py-2.5">Ledger Account</th>
                  <th className="px-4 py-2.5">Group</th>
                  <th className="px-4 py-2.5 text-right">Debit (Dr)</th>
                  <th className="px-4 py-2.5 text-right">Credit (Cr)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {trial.rows.map((r) => (
                  <tr key={r.ledgerId}>
                    <td className="px-4 py-2.5 font-medium">{r.name}</td>
                    <td className="px-4 py-2.5 text-[var(--muted)]">{r.groupName}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {r.debitBalance ? formatINR(r.debitBalance) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {r.creditBalance ? formatINR(r.creditBalance) : "—"}
                    </td>
                  </tr>
                ))}
                <tr className="bg-[var(--bg)] font-bold">
                  <td colSpan={2} className="px-4 py-2.5">
                    Total
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {formatINR(trial.totalDebit)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {formatINR(trial.totalCredit)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "PNL" && pnl && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-semibold">Income (Direct Incomes)</h2>
              {pnl.incomes.map((x) => (
                <div key={x.ledgerId} className="flex justify-between text-sm">
                  <span>{x.name}</span>
                  <strong className="tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatINR(x.amount)}
                  </strong>
                </div>
              ))}
            </div>
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-3">
              <h2 className="text-sm font-semibold">Expenses (Indirect Expenses)</h2>
              {pnl.expenses.map((x) => (
                <div key={x.ledgerId} className="flex justify-between text-sm">
                  <span>{x.name}</span>
                  <strong className="tabular-nums text-red-600 dark:text-red-400">
                    {formatINR(x.amount)}
                  </strong>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 flex items-center justify-between">
            <span className="text-sm font-semibold">Net Profit</span>
            <span className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatINR(pnl.netProfit)}
            </span>
          </div>
        </div>
      )}

      <Modal
        open={openExpense}
        title="Log Expense"
        subtitle="Operating Expense Voucher"
        onClose={() => setOpenExpense(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpenExpense(false)}
              className="px-4 py-2.5 text-xs rounded-lg border border-[var(--border)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="expense-form"
              className="px-4 py-2.5 text-xs rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium"
            >
              Post Expense
            </button>
          </div>
        }
      >
        <form id="expense-form" onSubmit={handleExpense} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-[var(--muted)] font-medium">Narration</span>
            <input
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="e.g. Daily fuel & crew wages"
              className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[var(--muted)] font-medium">Amount (₹)</span>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={expAmt}
                onChange={(e) => setExpAmt(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[var(--muted)] font-medium">Paid From</span>
              <select
                value={expAcct}
                onChange={(e) => setExpAcct(e.target.value as "CASH" | "BANK")}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
              >
                <option value="CASH">Cash-in-Hand</option>
                <option value="BANK">Bank Account</option>
              </select>
            </label>
          </div>
        </form>
      </Modal>

      <Modal
        open={openContra}
        title="Cash ↔ Bank Transfer"
        subtitle="CONTRA Voucher"
        onClose={() => setOpenContra(false)}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpenContra(false)}
              className="px-4 py-2.5 text-xs rounded-lg border border-[var(--border)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="contra-form"
              className="px-4 py-2.5 text-xs rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium"
            >
              Post CONTRA Voucher
            </button>
          </div>
        }
      >
        <form id="contra-form" onSubmit={handleContra} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[var(--muted)] font-medium">Direction</span>
              <select
                value={contraDir}
                onChange={(e) =>
                  setContraDir(e.target.value as "CASH_TO_BANK" | "BANK_TO_CASH")
                }
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
              >
                <option value="CASH_TO_BANK">Cash → Bank Deposit</option>
                <option value="BANK_TO_CASH">Bank → Cash Withdrawal</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[var(--muted)] font-medium">Amount (₹)</span>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={contraAmt}
                onChange={(e) => setContraAmt(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
              />
            </label>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function AccountingPage() {
  return (
    <AppShell title="Accounting" subtitle="Tally Books · Day Book, Trial Balance & P&L">
      {({ user }) => <AccountingContent role={user.role} />}
    </AppShell>
  );
}
