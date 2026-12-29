"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Modal, StatusBadge } from "@/components/ui";
import { buildWhatsAppReminderUrl, formatINR, todayISTDateString } from "@/lib/format";

interface BillRow {
  id: string;
  billRefNo: string;
  billNo: string;
  date: string;
  debtorName: string;
  debtorPhone: string | null;
  balance: number;
  ageDays: number;
  status: string;
  isOverdue: boolean;
}

export default function AlertsPage() {
  const [bills, setBills] = useState<BillRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [payBill, setPayBill] = useState<BillRow | null>(null);
  const [cashAmount, setCashAmount] = useState("0");
  const [bankAmount, setBankAmount] = useState("0");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const res = await fetch("/api/bills?overdue=true", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setBills(data.bills || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const totalOverdue = bills.reduce((s, b) => s + b.balance, 0);

  const handleReceive = async (e: React.FormEvent, refreshMe: () => void) => {
    e.preventDefault();
    if (!payBill) return;
    setSaving(true);
    try {
      const res = await fetch("/api/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DEBTOR_RECEIPT",
          billId: payBill.id,
          date: todayISTDateString(),
          cashAmount: Number(cashAmount || 0),
          bankAmount: Number(bankAmount || 0),
        }),
      });
      if (res.ok) {
        setPayBill(null);
        await load();
        refreshMe();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Alerts"
      subtitle="Overdue Bills · Past your threshold"
    >
      {({ company, refreshMe }) => (
        <>
          <div className="bg-[var(--card)] border border-red-500/40 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-sm text-red-600 dark:text-red-400">
                {bills.length} Overdue Bill(s) (≥ {company?.overdueThresholdDays ?? 13} Days)
              </div>
              <div className="text-xs text-[var(--muted)]">
                Includes Pending, Presented, and Partially Settled unpaid bills.
              </div>
            </div>
            <div className="text-xl font-bold tabular-nums text-red-600 dark:text-red-400">
              {formatINR(totalOverdue)}
            </div>
          </div>

          {loading ? (
            <div className="text-sm text-[var(--muted)]">Checking overdue accounts...</div>
          ) : bills.length === 0 ? (
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-8 text-center text-sm text-[var(--muted)]">
              No overdue bills right now. Everything is within threshold.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {bills.map((b) => (
                <div
                  key={b.id}
                  className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{b.debtorName}</div>
                      <div className="text-xs text-[var(--muted)]">
                        {b.billRefNo} (#{b.billNo}) · Issued {b.date}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold border border-red-500/50 text-red-600 dark:text-red-400 tabular-nums shrink-0">
                      {b.ageDays}d
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <StatusBadge status={b.status} />
                    <div className="text-base font-bold tabular-nums text-red-600 dark:text-red-400">
                      {formatINR(b.balance)}
                    </div>
                  </div>
                  <div className="flex gap-2 pt-2 border-t border-[var(--border)]">
                    <button
                      onClick={() => {
                        setPayBill(b);
                        setCashAmount("0");
                        setBankAmount(String(b.balance));
                      }}
                      className="flex-1 text-xs py-2.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium"
                    >
                      Receive Payment
                    </button>
                    <a
                      href={buildWhatsAppReminderUrl({
                        phone: b.debtorPhone,
                        debtorName: b.debtorName,
                        billRefNo: b.billRefNo,
                        billNo: b.billNo,
                        billDate: b.date,
                        balance: b.balance,
                        ageDays: b.ageDays,
                        isOverdue: true,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 text-center text-xs py-2.5 rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 font-medium hover:bg-emerald-500/10"
                    >
                      WhatsApp
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}

          <Modal
            open={!!payBill}
            title="Receive Payment"
            subtitle="RECEIPT Voucher"
            onClose={() => setPayBill(null)}
            footer={
              payBill ? (
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPayBill(null)}
                    className="px-4 py-2.5 text-xs rounded-lg border border-[var(--border)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    form="alert-receive-form"
                    disabled={saving}
                    className="px-4 py-2.5 text-xs rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium disabled:opacity-60"
                  >
                    {saving ? "Posting..." : "Post RECEIPT Voucher"}
                  </button>
                </div>
              ) : null
            }
          >
            {payBill && (
              <form
                id="alert-receive-form"
                onSubmit={(e) => handleReceive(e, refreshMe)}
                className="space-y-3 text-xs"
              >
                <div className="text-[var(--muted)]">
                  {payBill.debtorName} · {payBill.billRefNo} · Balance:{" "}
                  <strong className="text-[var(--fg)]">{formatINR(payBill.balance)}</strong>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[var(--muted)] font-medium">Cash-in-Hand (₹)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={cashAmount}
                      onChange={(e) => setCashAmount(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[var(--muted)] font-medium">Bank Account (₹)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={bankAmount}
                      onChange={(e) => setBankAmount(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                    />
                  </label>
                </div>
              </form>
            )}
          </Modal>
        </>
      )}
    </AppShell>
  );
}
