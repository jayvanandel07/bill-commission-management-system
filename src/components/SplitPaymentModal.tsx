"use client";

import { Modal } from "@/components/ui";
import { formatINR } from "@/lib/format";

interface SplitPaymentModalProps {
  open: boolean;
  title: string;
  summary: string;
  balanceAmount: number;
  cashAmount: string;
  bankAmount: string;
  onCashChange: (value: string) => void;
  onBankChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  saving: boolean;
  submitLabel: string;
  helperText?: string;
}

export function SplitPaymentModal({
  open,
  title,
  summary,
  balanceAmount,
  cashAmount,
  bankAmount,
  onCashChange,
  onBankChange,
  onClose,
  onSubmit,
  saving,
  submitLabel,
  helperText,
}: SplitPaymentModalProps) {
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-3 text-xs">
        <div className="text-[var(--muted)]">
          {summary}{" "}
          <strong className="text-[var(--fg)]">{formatINR(balanceAmount)}</strong>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[var(--muted)] font-medium">Cash-in-Hand (₹)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={cashAmount}
              onChange={(e) => onCashChange(e.target.value)}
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
              onChange={(e) => onBankChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
            />
          </label>
        </div>
        {helperText && <div className="text-[var(--muted)]">{helperText}</div>}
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
            {saving ? "Posting..." : submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
