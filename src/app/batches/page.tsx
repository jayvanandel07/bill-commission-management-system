"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Modal } from "@/components/ui";
import { formatINR, todayISTDateString } from "@/lib/format";

interface BatchRow {
  id: string;
  batchNo: string;
  date: string;
  supplierName: string;
  commissionRate: number;
  billCount: number;
  totalValue: number;
  totalCommission: number | null;
  netPayable: number;
  paidAmount: number;
  balanceDue: number;
}

interface SupplierLedger {
  id: string;
  name: string;
}

export default function BatchesPage() {
  const router = useRouter();
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierLedger[]>([]);
  const [loading, setLoading] = useState(true);
  const [openCreate, setOpenCreate] = useState(false);

  const [supplierId, setSupplierId] = useState("");
  const [date, setDate] = useState(todayISTDateString());
  const [commissionRate, setCommissionRate] = useState("2.0");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const [bRes, lRes] = await Promise.all([
      fetch("/api/batches", { cache: "no-store" }),
      fetch("/api/ledgers?group=SUNDRY_CREDITORS", { cache: "no-store" }),
    ]);
    if (bRes.ok) {
      const bData = await bRes.json();
      setBatches(bData.batches || []);
    }
    if (lRes.ok) {
      const lData = await lRes.json();
      setSuppliers(lData.ledgers || []);
      if (lData.ledgers?.[0]?.id && !supplierId) {
        setSupplierId(lData.ledgers[0].id);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const res = await fetch("/api/batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId,
          date,
          commissionRate: Number(commissionRate),
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create batch");
        return;
      }
      setOpenCreate(false);
      router.push(`/batches/${data.batch.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Batches"
      subtitle="Discounting Batches · Add supplier batches & bills"
      headerAction={
        <button
          onClick={() => setOpenCreate(true)}
          className="text-xs font-medium px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] hover:opacity-90 whitespace-nowrap"
        >
          + New Batch
        </button>
      }
    >
      {() => (
        <>
          {loading ? (
            <div className="text-sm text-[var(--muted)]">Loading batches...</div>
          ) : batches.length === 0 ? (
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-8 text-center text-sm text-[var(--muted)]">
              No discounting batches yet. Click &ldquo;+ New Batch&rdquo; to begin.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {batches.map((b) => (
                <Link
                  key={b.id}
                  href={`/batches/${b.id}`}
                  className="block bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 space-y-3 hover:border-[var(--primary)] transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{b.supplierName}</div>
                      <div className="text-xs text-[var(--muted)]">
                        {b.batchNo} · {b.date}
                      </div>
                    </div>
                    <span className="text-xs px-2 py-0.5 rounded bg-[var(--accent)] font-medium shrink-0 tabular-nums">
                      {b.commissionRate}%
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-[var(--border)]">
                    <div>
                      <div className="text-[var(--muted)]">Batch Value</div>
                      <div className="font-semibold tabular-nums">{formatINR(b.totalValue)}</div>
                    </div>
                    <div>
                      <div className="text-[var(--muted)]">Net Payable</div>
                      <div className="font-semibold tabular-nums">{formatINR(b.netPayable)}</div>
                    </div>
                    <div>
                      <div className="text-[var(--muted)]">Bills</div>
                      <div className="font-medium">{b.billCount} bill(s)</div>
                    </div>
                    <div>
                      <div className="text-[var(--muted)]">Balance Due</div>
                      <div
                        className={`font-bold tabular-nums ${
                          b.balanceDue > 0
                            ? "text-red-600 dark:text-red-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {b.balanceDue > 0 ? formatINR(b.balanceDue) : "Settled"}
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}

          <Modal
            open={openCreate}
            title="New Batch"
            subtitle="Create a supplier discounting batch"
            onClose={() => setOpenCreate(false)}
            footer={
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOpenCreate(false)}
                  className="px-4 py-2.5 text-xs rounded-lg border border-[var(--border)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="new-batch-form"
                  disabled={saving}
                  className="px-4 py-2.5 text-xs rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium disabled:opacity-60"
                >
                  {saving ? "Creating..." : "Create Batch"}
                </button>
              </div>
            }
          >
            <form id="new-batch-form" onSubmit={handleCreate} className="space-y-3 text-xs">
              {error && (
                <div className="p-2 rounded border border-red-500/40 bg-red-500/10 text-red-600">
                  {error}
                </div>
              )}
              <label className="block space-y-1">
                <span className="text-[var(--muted)] font-medium">
                  Supplier (Sundry Creditor)
                </span>
                <select
                  required
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                >
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[var(--muted)] font-medium">Date</span>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[var(--muted)] font-medium">Default Commission %</span>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="50"
                    required
                    value={commissionRate}
                    onChange={(e) => setCommissionRate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[var(--muted)] font-medium">Notes (optional)</span>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Morning squid & prawn auction"
                  className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                />
              </label>
            </form>
          </Modal>
        </>
      )}
    </AppShell>
  );
}
