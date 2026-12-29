"use client";

import { Modal } from "@/components/ui";

interface ExpenseModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  description: string;
  onDescriptionChange: (value: string) => void;
  amount: string;
  onAmountChange: (value: string) => void;
  account: "CASH" | "BANK";
  onAccountChange: (value: "CASH" | "BANK") => void;
}

export function ExpenseModal({
  open,
  onClose,
  onSubmit,
  description,
  onDescriptionChange,
  amount,
  onAmountChange,
  account,
  onAccountChange,
}: ExpenseModalProps) {
  return (
    <Modal open={open} title="Log Operating Expense" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-3 text-xs">
        <label className="block space-y-1">
          <span className="text-[var(--muted)] font-medium">Narration</span>
          <input
            required
            value={description}
            onChange={(e) => onDescriptionChange(e.target.value)}
            placeholder="e.g. Daily fuel & crew wages"
            className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[var(--muted)] font-medium">Amount (₹)</span>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[var(--muted)] font-medium">Paid From</span>
            <select
              value={account}
              onChange={(e) => onAccountChange(e.target.value as "CASH" | "BANK")}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
            >
              <option value="CASH">Cash-in-Hand</option>
              <option value="BANK">Bank Account</option>
            </select>
          </label>
        </div>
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
            className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium"
          >
            Post Expense
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface ContraModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  direction: "CASH_TO_BANK" | "BANK_TO_CASH";
  onDirectionChange: (value: "CASH_TO_BANK" | "BANK_TO_CASH") => void;
  amount: string;
  onAmountChange: (value: string) => void;
}

export function ContraModal({
  open,
  onClose,
  onSubmit,
  direction,
  onDirectionChange,
  amount,
  onAmountChange,
}: ContraModalProps) {
  return (
    <Modal open={open} title="Cash ↔ Bank Transfer (CONTRA)" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[var(--muted)] font-medium">Direction</span>
            <select
              value={direction}
              onChange={(e) =>
                onDirectionChange(e.target.value as "CASH_TO_BANK" | "BANK_TO_CASH")
              }
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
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
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--border)] text-sm"
            />
          </label>
        </div>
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
            className="px-4 py-2 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] font-medium"
          >
            Post CONTRA Voucher
          </button>
        </div>
      </form>
    </Modal>
  );
}
