"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Modal } from "@/components/ui";
import { formatINR } from "@/lib/format";

interface LedgerRow {
  id: string;
  name: string;
  groupCode: string;
  phoneNumber: string | null;
  creditLimit: number | null;
  debtorCategory: string | null;
  netDr: number;
  netCr: number;
}

export default function LedgersPage() {
  const [ledgers, setLedgers] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [openAdd, setOpenAdd] = useState(false);

  const [name, setName] = useState("");
  const [groupCode, setGroupCode] = useState<"SUNDRY_DEBTORS" | "SUNDRY_CREDITORS">("SUNDRY_DEBTORS");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [creditLimit, setCreditLimit] = useState("");
  const [debtorCategory, setDebtorCategory] = useState<"COMMON_FISH" | "EXOTIC_SEAFOOD">("COMMON_FISH");
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    const res = await fetch("/api/ledgers", { cache: "no-store" });
    if (res.ok) {
      setLedgers((await res.json()).ledgers || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/ledgers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        groupCode,
        phoneNumber: phoneNumber || null,
        creditLimit: groupCode === "SUNDRY_DEBTORS" && creditLimit ? Number(creditLimit) : null,
        debtorCategory: groupCode === "SUNDRY_DEBTORS" ? debtorCategory : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to create party ledger");
      return;
    }
    setOpenAdd(false);
    setName("");
    setPhoneNumber("");
    setCreditLimit("");
    load();
  };

  const debtors = ledgers.filter((l) => l.groupCode === "SUNDRY_DEBTORS");
  const creditors = ledgers.filter((l) => l.groupCode === "SUNDRY_CREDITORS");

  const renderSection = (title: string, items: LedgerRow[], isDebtor: boolean) => (
    <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--border)] font-semibold text-sm">
        {title} ({items.length})
      </div>
      <div className="divide-y divide-[var(--border)]">
        {items.map((l) => {
          const bal = isDebtor ? l.netDr : l.netCr;
          return (
            <Link
              key={l.id}
              href={`/ledgers/${l.id}`}
              className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-[var(--accent)]/50 transition"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">{l.name}</div>
                <div className="text-xs text-[var(--muted)]">
                  {l.phoneNumber || "No phone"}
                  {isDebtor && l.creditLimit ? ` · Limit ${formatINR(l.creditLimit)}` : ""}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div
                  className={`text-sm font-bold tabular-nums ${
                    bal > 0
                      ? isDebtor
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-red-600 dark:text-red-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {formatINR(Math.abs(bal))} {bal > 0 ? (isDebtor ? "Dr" : "Cr") : ""}
                </div>
                <div className="text-xs text-[var(--muted)]">Statement →</div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );

  return (
    <AppShell
      title="Ledgers"
      subtitle="Party Ledgers (Debtors & Creditors)"
      headerAction={
        <button
          onClick={() => setOpenAdd(true)}
          className="text-xs font-medium px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] hover:opacity-90 whitespace-nowrap"
        >
          + Add Party
        </button>
      }
    >
      {() => (
        <>
          {loading ? (
            <div className="text-sm text-[var(--muted)]">Loading party ledgers...</div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {renderSection("Debtors (Merchants / Buyers)", debtors, true)}
              {renderSection("Creditors (Suppliers / Fishermen)", creditors, false)}
            </div>
          )}

          <Modal
            open={openAdd}
            title="Add Party"
            subtitle="Create a debtor or creditor ledger"
            onClose={() => setOpenAdd(false)}
            footer={
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOpenAdd(false)}
                  className="px-4 py-2.5 text-xs rounded-lg border border-[var(--border)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="add-party-form"
                  className="px-4 py-2.5 text-xs rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium"
                >
                  Add Party
                </button>
              </div>
            }
          >
            <form id="add-party-form" onSubmit={handleCreate} className="space-y-3 text-xs">
              {error && (
                <div className="p-2 rounded border border-red-500/40 bg-red-500/10 text-red-600">
                  {error}
                </div>
              )}
              <label className="block space-y-1">
                <span className="text-[var(--muted)] font-medium">Party Name</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[var(--muted)] font-medium">Account Group</span>
                  <select
                    value={groupCode}
                    onChange={(e) =>
                      setGroupCode(e.target.value as "SUNDRY_DEBTORS" | "SUNDRY_CREDITORS")
                    }
                    className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                  >
                    <option value="SUNDRY_DEBTORS">Sundry Debtor (Merchant)</option>
                    <option value="SUNDRY_CREDITORS">Sundry Creditor (Supplier)</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[var(--muted)] font-medium">Phone Number</span>
                  <input
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                  />
                </label>
              </div>
              {groupCode === "SUNDRY_DEBTORS" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[var(--muted)] font-medium">Credit Limit (₹)</span>
                    <input
                      type="number"
                      min="0"
                      value={creditLimit}
                      onChange={(e) => setCreditLimit(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[var(--muted)] font-medium">Category</span>
                    <select
                      value={debtorCategory}
                      onChange={(e) =>
                        setDebtorCategory(e.target.value as "COMMON_FISH" | "EXOTIC_SEAFOOD")
                      }
                      className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
                    >
                      <option value="COMMON_FISH">Common Fish</option>
                      <option value="EXOTIC_SEAFOOD">Exotic Seafood</option>
                    </select>
                  </label>
                </div>
              )}
            </form>
          </Modal>
        </>
      )}
    </AppShell>
  );
}
