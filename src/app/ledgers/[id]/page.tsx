"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { VoucherBadge } from "@/components/ui";
import { formatINR } from "@/lib/format";

interface StatementLine {
  id: string;
  date: string;
  voucherNo: string;
  voucherType: string;
  narration: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

interface LedgerInfo {
  id: string;
  name: string;
  groupName: string;
  phoneNumber: string | null;
  creditLimit: number | null;
  closingBalance: number;
}

export default function LedgerStatementPage() {
  const params = useParams<{ id: string }>();
  const [ledger, setLedger] = useState<LedgerInfo | null>(null);
  const [statement, setStatement] = useState<StatementLine[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/ledgers/${params.id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setLedger(d.ledger || null);
        setStatement(d.statement || []);
      })
      .finally(() => setLoading(false));
  }, [params.id]);

  return (
    <AppShell
      title={ledger?.name || "Ledger Statement"}
      subtitle={ledger ? `${ledger.groupName} · ${ledger.phoneNumber || ""}` : "Loading..."}
    >
      {() => (
        <>
          <Link
            href="/ledgers"
            className="inline-block text-xs text-[var(--primary)] hover:underline font-medium"
          >
            ← Back to Ledgers
          </Link>

          {loading || !ledger ? (
            <div className="text-sm text-[var(--muted)]">Loading statement...</div>
          ) : (
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{ledger.name}</div>
                  <div className="text-xs text-[var(--muted)]">
                    {ledger.groupName}
                    {ledger.creditLimit ? ` · Credit Limit ${formatINR(ledger.creditLimit)}` : ""}
                  </div>
                </div>
                <div className="text-sm font-bold tabular-nums">
                  Closing: {formatINR(Math.abs(ledger.closingBalance))}{" "}
                  {ledger.closingBalance >= 0 ? "Dr" : "Cr"}
                </div>
              </div>

              {/* Mobile Statement Cards */}
              <div className="md:hidden divide-y divide-[var(--border)]">
                {statement.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-[var(--muted)]">
                    No vouchers posted yet.
                  </div>
                ) : (
                  statement.map((s) => (
                    <div key={s.id} className="p-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <VoucherBadge type={s.voucherType} />
                          <span className="font-semibold truncate">{s.voucherNo}</span>
                        </div>
                        <span className="text-[var(--muted)] shrink-0">{s.date}</span>
                      </div>
                      <div className="text-[var(--muted)]">{s.narration}</div>
                      <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-[var(--border)]/60">
                        <div>
                          <div className="text-[var(--muted)]">Dr</div>
                          <div className="tabular-nums font-medium">
                            {s.debit ? formatINR(s.debit) : "—"}
                          </div>
                        </div>
                        <div>
                          <div className="text-[var(--muted)]">Cr</div>
                          <div className="tabular-nums font-medium">
                            {s.credit ? formatINR(s.credit) : "—"}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[var(--muted)]">Balance</div>
                          <div className="tabular-nums font-semibold">
                            {formatINR(Math.abs(s.runningBalance))}{" "}
                            {s.runningBalance >= 0 ? "Dr" : "Cr"}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[var(--bg)] text-[var(--muted)]">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Voucher</th>
                      <th className="px-4 py-2.5">Particulars</th>
                      <th className="px-4 py-2.5 text-right">Dr</th>
                      <th className="px-4 py-2.5 text-right">Cr</th>
                      <th className="px-4 py-2.5 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {statement.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-[var(--muted)]">
                          No vouchers posted yet.
                        </td>
                      </tr>
                    ) : (
                      statement.map((s) => (
                        <tr key={s.id}>
                          <td className="px-4 py-2.5 whitespace-nowrap">{s.date}</td>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <VoucherBadge type={s.voucherType} />{" "}
                            <span className="ml-1 font-medium">{s.voucherNo}</span>
                          </td>
                          <td className="px-4 py-2.5">{s.narration}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {s.debit ? formatINR(s.debit) : "—"}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            {s.credit ? formatINR(s.credit) : "—"}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                            {formatINR(Math.abs(s.runningBalance))}{" "}
                            {s.runningBalance >= 0 ? "Dr" : "Cr"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
