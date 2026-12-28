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
  amount: number;
  balance: number;
  ageDays: number;
  status: string;
  isOverdue: boolean;
}

const FILTERS = ["ALL", "PENDING", "PRESENTED", "PARTIALLY_SETTLED", "SETTLED"];

export default function BillsPage() {
  const [bills, setBills] = useState<BillRow[]>([]);
  const [filter, setFilter] = useState("ALL");
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState("");

  const [payBill, setPayBill] = useState<BillRow | null>(null);
  const [cashAmount, setCashAmount] = useState("0");
  const [bankAmount, setBankAmount] = useState("0");
  const [saving, setSaving] = useState(false);

  const load = async (status = filter) => {
    setLoading(true);
    const res = await fetch(`/api/bills?status=${status}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setBills(data.bills || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    load(filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const toggleSelect = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkPresent = async (refreshMe: () => void) => {
    if (!selected.length) return;
    const res = await fetch("/api/bills/handover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ billIds: selected, presentedDate: todayISTDateString() }),
    });
    if (res.ok) {
      const data = await res.json();
      setFeedback(`Marked ${data.updatedCount} bill(s) as PRESENTED.`);
      setSelected([]);
      await load(filter);
      refreshMe();
    }
  };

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
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || "Failed to post receipt");
        return;
      }
      setFeedback(`Posted RECEIPT voucher ${data.voucher.voucherNo}.`);
      setPayBill(null);
      await load(filter);
      refreshMe();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Receivable Bills"
      subtitle="Bill-wise collection tracker & bulk presentation"
    >
      {({ refreshMe }) => (
        <>
          {feedback && (
            <div className="px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
              {feedback}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap pb-1">
              {FILTERS.map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`text-xs px-3 py-1.5 rounded-full border transition ${
                    filter === f
                      ? "bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)] font-medium"
                      : "bg-[var(--card)] border-[var(--border)] text-[var(--muted)]"
                  }`}
                >
                  {f.replace("_", " ")}
                </button>
              ))}
            </div>
            {selected.length > 0 && (
              <button
                onClick={() => handleBulkPresent(refreshMe)}
                className="text-xs px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium"
              >
                Mark {selected.length} Presented
              </button>
            )}
          </div>

          <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[var(--bg)] text-[var(--muted)]">
                  <tr>
                    <th className="px-3 py-2.5 w-8"></th>
                    <th className="px-3 py-2.5">Bill Ref</th>
                    <th className="px-3 py-2.5">Debtor</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5 text-right">Balance</th>
                    <th className="px-3 py-2.5">Age</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-[var(--muted)]">
                        Loading bills...
                      </td>
                    </tr>
                  ) : bills.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-[var(--muted)]">
                        No bills found for this filter.
                      </td>
                    </tr>
                  ) : (
                    bills.map((b) => (
                      <tr key={b.id}>
                        <td className="px-3 py-3">
                          {b.status === "PENDING" && (
                            <input
                              type="checkbox"
                              checked={selected.includes(b.id)}
                              onChange={() => toggleSelect(b.id)}
                              className="accent-[var(--primary)]"
                            />
                          )}
                        </td>
                        <td className="px-3 py-3 font-medium">
                          {b.billRefNo}
                          <div className="text-[var(--muted)]">{b.date}</div>
                        </td>
                        <td className="px-3 py-3">{b.debtorName}</td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {formatINR(b.amount)}
                        </td>
                        <td
                          className={`px-3 py-3 text-right tabular-nums font-semibold ${
                            b.balance > 0
                              ? "text-red-600 dark:text-red-400"
                              : "text-emerald-600 dark:text-emerald-400"
                          }`}
                        >
                          {formatINR(b.balance)}
                        </td>
                        <td
                          className={`px-3 py-3 tabular-nums ${
                            b.isOverdue ? "text-red-600 dark:text-red-400 font-semibold" : ""
                          }`}
                        >
                          {b.ageDays}d
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge status={b.status} isOverdue={b.isOverdue} />
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap space-x-2">
                          {b.balance > 0 && (
                            <>
                              <button
                                onClick={() => {
                                  setPayBill(b);
                                  setCashAmount("0");
                                  setBankAmount(String(b.balance));
                                }}
                                className="text-[var(--primary)] hover:underline font-medium"
                              >
                                Receive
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
                                  isOverdue: b.isOverdue,
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                              >
                                WhatsApp
                              </a>
                            </>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <Modal
            open={!!payBill}
            title="Receive Payment (RECEIPT Voucher)"
            onClose={() => setPayBill(null)}
          >
            {payBill && (
              <form onSubmit={(e) => handleReceive(e, refreshMe)} className="space-y-3 text-xs">
                <div className="text-[var(--muted)]">
                  {payBill.debtorName} · {payBill.billRefNo} · Balance:{" "}
                  <strong className="text-[var(--fg)]">{formatINR(payBill.balance)}</strong>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[var(--muted)] font-medium">Cash-in-Hand (₹)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={cashAmount}
                      onChange={(e) => setCashAmount(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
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
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                    />
                  </label>
                </div>
                <div className="text-[var(--muted)]">
                  Partial payments automatically mark the bill PARTIALLY SETTLED.
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setPayBill(null)}
                    className="px-3 py-2 rounded-lg border border-[var(--border)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium disabled:opacity-60"
                  >
                    {saving ? "Posting..." : "Post RECEIPT Voucher"}
                  </button>
                </div>
              </form>
            )}
          </Modal>
        </>
      )}
    </AppShell>
  );
}
