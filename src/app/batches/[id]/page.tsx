"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Modal, StatusBadge } from "@/components/ui";
import { Camera } from "lucide-react";
import { formatINR, todayISTDateString } from "@/lib/format";

interface BatchDetail {
  id: string;
  batchNo: string;
  date: string;
  supplierId: string;
  supplierName: string;
  commissionRate: number;
  notes: string | null;
  totalValue: number;
  totalCommission: number | null;
  netPayable: number;
  paidAmount: number;
  balanceDue: number;
}

interface BillItem {
  id: string;
  billRefNo: string;
  billNo: string;
  date: string;
  debtorName: string;
  amount: number;
  effectiveRate: number;
  commissionRateOverride: number | null;
  balance: number;
  status: string;
  isOverdue: boolean;
  photoUrl: string | null;
}

interface JournalVoucher {
  voucherNo: string;
  date: string;
  narration: string;
  entries: Array<{ id: string; ledgerName: string; entryType: string; amount: number }>;
}

interface DebtorLedger {
  id: string;
  name: string;
  creditLimit: number | null;
  netDr: number;
}

export default function BatchDetailPage() {
  const params = useParams<{ id: string }>();
  const batchId = params.id;

  const [batch, setBatch] = useState<BatchDetail | null>(null);
  const [bills, setBills] = useState<BillItem[]>([]);
  const [journal, setJournal] = useState<JournalVoucher | null>(null);
  const [debtors, setDebtors] = useState<DebtorLedger[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: "ok" | "warn" | "err"; text: string } | null>(null);

  const [openAddBill, setOpenAddBill] = useState(false);
  const [debtorId, setDebtorId] = useState("");
  const [billNo, setBillNo] = useState("");
  const [amount, setAmount] = useState("");
  const [rateOverride, setRateOverride] = useState("");
  const [presentedDate, setPresentedDate] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [savingBill, setSavingBill] = useState(false);

  const [openPay, setOpenPay] = useState(false);
  const [cashAmount, setCashAmount] = useState("0");
  const [bankAmount, setBankAmount] = useState("0");
  const [savingPay, setSavingPay] = useState(false);

  const load = async () => {
    setLoading(true);
    const [bRes, dRes] = await Promise.all([
      fetch(`/api/batches/${batchId}`, { cache: "no-store" }),
      fetch("/api/ledgers?group=SUNDRY_DEBTORS", { cache: "no-store" }),
    ]);
    if (bRes.ok) {
      const data = await bRes.json();
      setBatch(data.batch);
      setBills(data.bills || []);
      setJournal(data.journalVoucher || null);
    }
    if (dRes.ok) {
      const dData = await dRes.json();
      setDebtors(dData.ledgers || []);
      if (dData.ledgers?.[0]?.id && !debtorId) setDebtorId(dData.ledgers[0].id);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batchId]);

  const handleAddBill = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBill(true);
    setMessage(null);
    try {
      let photoUrl: string | null = null;
      if (photoFile) {
        const fd = new FormData();
        fd.append("file", photoFile);
        const upRes = await fetch("/api/upload", { method: "POST", body: fd });
        if (!upRes.ok) {
          const uErr = await upRes.json();
          setMessage({ type: "err", text: uErr.error || "Photo upload failed" });
          return;
        }
        photoUrl = (await upRes.json()).url;
      }

      const res = await fetch(`/api/batches/${batchId}/bills`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          debtorId,
          billNo,
          amount: Number(amount),
          commissionRateOverride: rateOverride.trim() !== "" ? Number(rateOverride) : null,
          presentedDate: presentedDate || null,
          photoUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Failed to add bill" });
        return;
      }
      setOpenAddBill(false);
      setBillNo("");
      setAmount("");
      setRateOverride("");
      setPresentedDate("");
      setPhotoFile(null);
      setMessage(
        data.warning
          ? { type: "warn", text: `Bill saved & JOURNAL synced. Credit warning: ${data.warning}` }
          : { type: "ok", text: `Bill ${data.bill.billRefNo} saved & Tally JOURNAL synced.` }
      );
      await load();
    } finally {
      setSavingBill(false);
    }
  };

  const handlePaySupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPay(true);
    setMessage(null);
    try {
      const res = await fetch("/api/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SUPPLIER_PAYMENT",
          batchId,
          date: todayISTDateString(),
          cashAmount: Number(cashAmount || 0),
          bankAmount: Number(bankAmount || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Failed to post payment" });
        return;
      }
      setOpenPay(false);
      setMessage({ type: "ok", text: `Posted PAYMENT voucher ${data.voucher.voucherNo}.` });
      await load();
    } finally {
      setSavingPay(false);
    }
  };

  const handleDeleteBill = async (billId: string) => {
    if (!confirm("Delete this Receivable Bill and re-sync the batch JOURNAL voucher?")) return;
    const res = await fetch(`/api/bills/${billId}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: data.error || "Delete failed" });
      return;
    }
    setMessage({ type: "ok", text: "Bill deleted and JOURNAL voucher re-balanced." });
    await load();
  };

  const selectedDebtor = debtors.find((d) => d.id === debtorId);
  const projectedExposure = (selectedDebtor?.netDr ?? 0) + Number(amount || 0);
  const showCreditWarning =
    selectedDebtor?.creditLimit != null && projectedExposure > selectedDebtor.creditLimit;

  return (
    <AppShell
      title={batch ? `Batch ${batch.batchNo}` : "Batch Detail"}
      subtitle={batch ? `${batch.supplierName} · ${batch.date}` : "Loading..."}
      headerAction={
        batch && (
          <button
            onClick={() => setOpenAddBill(true)}
            className="text-xs font-medium px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] hover:opacity-90"
          >
            + Add Bill
          </button>
        )
      }
    >
      {({ user }) =>
        loading || !batch ? (
          <div className="text-sm text-[var(--muted)]">Loading batch details...</div>
        ) : (
          <>
            <Link
              href="/batches"
              className="inline-block text-xs text-[var(--primary)] hover:underline font-medium"
            >
              ← Back to Batches
            </Link>

            {message && (
              <div
                className={`px-3 py-2 rounded-lg border text-xs font-medium ${
                  message.type === "ok"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    : message.type === "warn"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                    : "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400"
                }`}
              >
                {message.text}
              </div>
            )}

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-lg font-bold">{batch.supplierName}</div>
                  <div className="text-xs text-[var(--muted)]">
                    {batch.batchNo} · {batch.date} · Default Commission:{" "}
                    <strong>{batch.commissionRate}%</strong>
                  </div>
                </div>
                {batch.balanceDue > 0 ? (
                  <button
                    onClick={() => {
                      setCashAmount("0");
                      setBankAmount(String(batch.balanceDue));
                      setOpenPay(true);
                    }}
                    className="w-full sm:w-auto text-xs px-3 py-2.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium"
                  >
                    Pay Supplier ({formatINR(batch.balanceDue)})
                  </button>
                ) : (
                  <span className="text-xs px-3 py-1.5 rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 font-medium">
                    Supplier Settled
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[var(--border)] text-xs">
                <div>
                  <div className="text-[var(--muted)]">Total Batch Value</div>
                  <div className="text-base font-bold tabular-nums">
                    {formatINR(batch.totalValue)}
                  </div>
                </div>
                {user.role === "ADMIN" && (
                  <div>
                    <div className="text-[var(--muted)]">Commission Income</div>
                    <div className="text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatINR(batch.totalCommission)}
                    </div>
                  </div>
                )}
                <div>
                  <div className="text-[var(--muted)]">Net Payable</div>
                  <div className="text-base font-bold tabular-nums">
                    {formatINR(batch.netPayable)}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--muted)]">Balance Due</div>
                  <div
                    className={`text-base font-bold tabular-nums ${
                      batch.balanceDue > 0
                        ? "text-red-600 dark:text-red-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {formatINR(batch.balanceDue)}
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Bills ({bills.length})</h2>
                <span className="text-xs text-[var(--muted)]">Receivable Bills</span>
              </div>

              {/* Mobile Batch Bills Cards */}
              <div className="md:hidden divide-y divide-[var(--border)]">
                {bills.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-[var(--muted)]">
                    No bills added yet. Tap &ldquo;+ Add Bill&rdquo; to record one.
                  </div>
                ) : (
                  bills.map((b) => (
                    <div key={b.id} className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">{b.debtorName}</div>
                          <div className="text-[var(--muted)]">
                            {b.billRefNo} <span className="opacity-80">#{b.billNo}</span>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-[var(--accent)] font-medium tabular-nums shrink-0">
                          {b.effectiveRate}%{b.commissionRateOverride !== null ? " *" : ""}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="text-[var(--muted)]">Amount</div>
                          <div className="font-medium tabular-nums">{formatINR(b.amount)}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[var(--muted)]">Balance</div>
                          <div
                            className={`font-bold tabular-nums ${
                              b.balance > 0
                                ? "text-red-600 dark:text-red-400"
                                : "text-emerald-600 dark:text-emerald-400"
                            }`}
                          >
                            {formatINR(b.balance)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <StatusBadge status={b.status} isOverdue={b.isOverdue} />
                        <div className="flex items-center gap-3 shrink-0">
                          {b.photoUrl && (
                            <a
                              href={b.photoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[var(--primary)] hover:underline font-medium"
                            >
                              Photo
                            </a>
                          )}
                          {user.role === "ADMIN" && (
                            <button
                              onClick={() => handleDeleteBill(b.id)}
                              className="text-red-600 dark:text-red-400 hover:underline font-medium"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Desktop Batch Bills Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[var(--bg)] text-[var(--muted)]">
                    <tr>
                      <th className="px-4 py-2.5">Bill Ref</th>
                      <th className="px-4 py-2.5">Debtor (Merchant)</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-4 py-2.5 text-right">Rate</th>
                      <th className="px-4 py-2.5 text-right">Balance</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {bills.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-[var(--muted)]">
                          No bills added yet. Click &ldquo;+ Add Bill&rdquo; to record one.
                        </td>
                      </tr>
                    ) : (
                      bills.map((b) => (
                        <tr key={b.id}>
                          <td className="px-4 py-3 font-medium">
                            {b.billRefNo}{" "}
                            <span className="text-[var(--muted)]">#{b.billNo}</span>
                            {b.photoUrl && (
                              <a
                                href={b.photoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ml-2 text-[var(--primary)] hover:underline"
                              >
                                Photo
                              </a>
                            )}
                          </td>
                          <td className="px-4 py-3">{b.debtorName}</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatINR(b.amount)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {b.effectiveRate}%
                            {b.commissionRateOverride !== null ? " *" : ""}
                          </td>
                          <td
                            className={`px-4 py-3 text-right tabular-nums font-semibold ${
                              b.balance > 0
                                ? "text-red-600 dark:text-red-400"
                                : "text-emerald-600 dark:text-emerald-400"
                            }`}
                          >
                            {formatINR(b.balance)}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={b.status} isOverdue={b.isOverdue} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            {user.role === "ADMIN" && (
                              <button
                                onClick={() => handleDeleteBill(b.id)}
                                className="text-red-600 dark:text-red-400 hover:underline font-medium"
                              >
                                Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {user.role === "ADMIN" && journal && (
              <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold">
                    Journal Voucher ({journal.voucherNo})
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded-full border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 font-medium">
                    Balanced Dr === Cr
                  </span>
                </div>

                {/* Mobile Journal Rows */}
                <div className="md:hidden divide-y divide-[var(--border)] text-xs">
                  {journal.entries.map((e) => (
                    <div key={e.id} className="py-2 flex items-center justify-between gap-2">
                      <span className="truncate">
                        <span className="font-semibold text-[var(--muted)] mr-1.5">
                          {e.entryType === "DEBIT" ? "Dr" : "Cr"}
                        </span>
                        {e.ledgerName}
                      </span>
                      <span className="tabular-nums font-medium shrink-0">
                        {formatINR(e.amount)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Desktop Journal Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="text-[var(--muted)] border-b border-[var(--border)]">
                      <tr>
                        <th className="py-1.5 text-left">Ledger</th>
                        <th className="py-1.5 text-right">Debit</th>
                        <th className="py-1.5 text-right">Credit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {journal.entries.map((e) => (
                        <tr key={e.id}>
                          <td className="py-1.5">{e.ledgerName}</td>
                          <td className="py-1.5 text-right tabular-nums">
                            {e.entryType === "DEBIT" ? formatINR(e.amount) : "—"}
                          </td>
                          <td className="py-1.5 text-right tabular-nums">
                            {e.entryType === "CREDIT" ? formatINR(e.amount) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <Modal
              open={openAddBill}
              title="Add Bill"
              subtitle="Receivable Bill · Auto-syncs Tally JOURNAL"
              onClose={() => setOpenAddBill(false)}
              footer={
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenAddBill(false)}
                    className="px-4 py-2.5 text-xs rounded-lg border border-[var(--border)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    form="add-bill-form"
                    disabled={savingBill}
                    className="px-4 py-2.5 text-xs rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium disabled:opacity-60"
                  >
                    {savingBill ? "Saving..." : "Save & Sync Journal"}
                  </button>
                </div>
              }
            >
              <form id="add-bill-form" onSubmit={handleAddBill} className="space-y-3 text-xs">
                <label className="block space-y-1">
                  <span className="text-[var(--muted)] font-medium">Debtor (Merchant)</span>
                  <select
                    required
                    value={debtorId}
                    onChange={(e) => setDebtorId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                  >
                    {debtors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                        {d.creditLimit ? ` (Limit ${formatINR(d.creditLimit)})` : ""}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[var(--muted)] font-medium">Bill No</span>
                    <input
                      required
                      value={billNo}
                      onChange={(e) => setBillNo(e.target.value)}
                      placeholder="e.g. 1551"
                      className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[var(--muted)] font-medium">Amount (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[var(--muted)] font-medium">
                      Commission Override % (optional)
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="50"
                      placeholder={`Default ${batch.commissionRate}%`}
                      value={rateOverride}
                      onChange={(e) => setRateOverride(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[var(--muted)] font-medium">
                      Presented Date (optional)
                    </span>
                    <input
                      type="date"
                      value={presentedDate}
                      onChange={(e) => setPresentedDate(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                    />
                  </label>
                </div>

                <div className="space-y-1">
                  <span className="block text-[var(--muted)] font-medium">
                    Bill Photo (optional)
                  </span>
                  <label className="flex items-center justify-center gap-2 w-full px-3 py-3 rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--accent)]/60 cursor-pointer text-xs font-medium transition">
                    <Camera className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {photoFile ? photoFile.name : "Take Photo or Choose File"}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      capture="environment"
                      onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
                      className="sr-only"
                    />
                  </label>
                </div>

                {showCreditWarning && (
                  <div className="px-3 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400 font-medium">
                    Soft Warning: Projected exposure ({formatINR(projectedExposure)}) exceeds{" "}
                    {selectedDebtor?.name}&apos;s limit ({formatINR(selectedDebtor?.creditLimit)}).
                    You can still save.
                  </div>
                )}
              </form>
            </Modal>

            <Modal
              open={openPay}
              title="Pay Supplier"
              subtitle="PAYMENT Voucher"
              onClose={() => setOpenPay(false)}
              footer={
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenPay(false)}
                    className="px-4 py-2.5 text-xs rounded-lg border border-[var(--border)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    form="pay-supplier-form"
                    disabled={savingPay}
                    className="px-4 py-2.5 text-xs rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium disabled:opacity-60"
                  >
                    {savingPay ? "Posting..." : "Post PAYMENT Voucher"}
                  </button>
                </div>
              }
            >
              <form id="pay-supplier-form" onSubmit={handlePaySupplier} className="space-y-3 text-xs">
                <div className="text-[var(--muted)]">
                  {batch.supplierName} · Balance Due:{" "}
                  <strong className="text-[var(--fg)]">{formatINR(batch.balanceDue)}</strong>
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
            </Modal>
          </>
        )
      }
    </AppShell>
  );
}
