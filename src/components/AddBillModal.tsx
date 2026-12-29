"use client";

import { Modal } from "@/components/ui";
import { computeCreditExposure } from "@/lib/calculations";
import { formatINR } from "@/lib/format";
import type { DebtorLedgerOption } from "@/lib/types";

interface AddBillModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  saving: boolean;
  batchCommissionRate: number;
  debtors: DebtorLedgerOption[];
  debtorId: string;
  onDebtorIdChange: (value: string) => void;
  billNo: string;
  onBillNoChange: (value: string) => void;
  amount: string;
  onAmountChange: (value: string) => void;
  rateOverride: string;
  onRateOverrideChange: (value: string) => void;
  presentedDate: string;
  onPresentedDateChange: (value: string) => void;
  onPhotoFileChange: (file: File | null) => void;
}

export function AddBillModal({
  open,
  onClose,
  onSubmit,
  saving,
  batchCommissionRate,
  debtors,
  debtorId,
  onDebtorIdChange,
  billNo,
  onBillNoChange,
  amount,
  onAmountChange,
  rateOverride,
  onRateOverrideChange,
  presentedDate,
  onPresentedDateChange,
  onPhotoFileChange,
}: AddBillModalProps) {
  const selectedDebtor = debtors.find((d) => d.id === debtorId);
  const { projectedExposure, isExceeded: showCreditWarning } = computeCreditExposure({
    currentExposure: selectedDebtor?.netDr ?? 0,
    additionalAmount: Number(amount || 0),
    creditLimit: selectedDebtor?.creditLimit,
  });

  return (
    <Modal open={open} title="Add Receivable Bill" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-3 text-xs">
        <label className="block space-y-1">
          <span className="text-[var(--muted)] font-medium">Debtor (Merchant)</span>
          <select
            required
            value={debtorId}
            onChange={(e) => onDebtorIdChange(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
          >
            {debtors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
                {d.creditLimit ? ` (Limit ${formatINR(d.creditLimit)})` : ""}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[var(--muted)] font-medium">Bill No</span>
            <input
              required
              value={billNo}
              onChange={(e) => onBillNoChange(e.target.value)}
              placeholder="e.g. 1551"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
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
              onChange={(e) => onAmountChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[var(--muted)] font-medium">
              Commission Override % (optional)
            </span>
            <input
              type="number"
              step="0.05"
              min="0"
              max="50"
              placeholder={`Default ${batchCommissionRate}%`}
              value={rateOverride}
              onChange={(e) => onRateOverrideChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[var(--muted)] font-medium">
              Presented Date (optional)
            </span>
            <input
              type="date"
              value={presentedDate}
              onChange={(e) => onPresentedDateChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-[var(--muted)] font-medium">
            Bill Photo (optional JPG/PNG/WebP/PDF)
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => onPhotoFileChange(e.target.files?.[0] ?? null)}
            className="w-full text-xs"
          />
        </label>

        {showCreditWarning && (
          <div className="px-3 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400 font-medium">
            Soft Warning: Projected exposure ({formatINR(projectedExposure)}) exceeds{" "}
            {selectedDebtor?.name}&apos;s limit ({formatINR(selectedDebtor?.creditLimit)}).
            You can still save.
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-lg border border-[var(--border)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save & Sync Journal"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
