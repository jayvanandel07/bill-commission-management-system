"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { AddBillModal } from "@/components/AddBillModal";
import { SplitPaymentModal } from "@/components/SplitPaymentModal";
import { StatusBadge } from "@/components/ui";
import { formatINR, todayISTDateString } from "@/lib/format";
import type {
  BatchBillItem,
  BatchDetail,
  DebtorLedgerOption,
  JournalVoucherView,
} from "@/lib/types";

export default function BatchDetailPage() {
  const params = useParams<{ id: string }>();
  const batchId = params.id;

  const [batch, setBatch] = useState<BatchDetail | null>(null);
  const [bills, setBills] = useState<BatchBillItem[]>([]);
  const [journal, setJournal] = useState<JournalVoucherView | null>(null);
  const [debtors, setDebtors] = useState<DebtorLedgerOption[]>([]);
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
              ← Back to Discounting Batches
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
                    className="text-xs px-3 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium"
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
              <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
                <h2 className="text-sm font-semibold">Receivable Bills ({bills.length})</h2>
                <span className="text-xs text-[var(--muted)]">Parent-child enforced</span>
              </div>
              <div className="overflow-x-auto">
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
              <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold">
                    Auto-Posted Tally Journal Voucher ({journal.voucherNo})
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded-full border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 font-medium">
                    Balanced Dr === Cr
                  </span>
                </div>
                <div className="overflow-x-auto">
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

            <AddBillModal
              open={openAddBill}
              onClose={() => setOpenAddBill(false)}
              onSubmit={handleAddBill}
              saving={savingBill}
              batchCommissionRate={batch.commissionRate}
              debtors={debtors}
              debtorId={debtorId}
              onDebtorIdChange={setDebtorId}
              billNo={billNo}
              onBillNoChange={setBillNo}
              amount={amount}
              onAmountChange={setAmount}
              rateOverride={rateOverride}
              onRateOverrideChange={setRateOverride}
              presentedDate={presentedDate}
              onPresentedDateChange={setPresentedDate}
              onPhotoFileChange={setPhotoFile}
            />

            <SplitPaymentModal
              open={openPay}
              title="Pay Supplier (PAYMENT Voucher)"
              summary={`${batch.supplierName} · Balance Due:`}
              balanceAmount={batch.balanceDue}
              cashAmount={cashAmount}
              bankAmount={bankAmount}
              onCashChange={setCashAmount}
              onBankChange={setBankAmount}
              onClose={() => setOpenPay(false)}
              onSubmit={handlePaySupplier}
              saving={savingPay}
              submitLabel="Post PAYMENT Voucher"
            />
          </>
        )
      }
    </AppShell>
  );
}
