"use client";

import React from "react";
import { X } from "lucide-react";

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
          <h3 className="text-base font-semibold">{title}</h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--accent)]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function StatusBadge({
  status,
  isOverdue,
}: {
  status: string;
  isOverdue?: boolean;
}) {
  const styles: Record<string, string> = {
    PENDING: "border-[var(--border)] bg-[var(--accent)] text-[var(--fg)]",
    PRESENTED: "border-blue-500/40 text-blue-600 dark:text-blue-400 bg-blue-500/10",
    PARTIALLY_SETTLED:
      "border-amber-500/40 text-amber-700 dark:text-amber-400 bg-amber-500/10",
    SETTLED:
      "border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10",
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span
        className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${
          styles[status] || ""
        }`}
      >
        {status.replace("_", " ")}
      </span>
      {isOverdue && (
        <span className="inline-flex px-1.5 py-0.5 rounded-full text-xs font-semibold border border-red-500/50 text-red-600 dark:text-red-400 bg-red-500/10">
          OVERDUE
        </span>
      )}
    </span>
  );
}

export function VoucherBadge({ type }: { type: string }) {
  const styles: Record<string, string> = {
    JOURNAL: "border-[var(--border)] text-[var(--muted)]",
    PAYMENT: "border-red-500/40 text-red-600 dark:text-red-400 bg-red-500/10",
    RECEIPT: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10",
    CONTRA: "border-blue-500/40 text-blue-600 dark:text-blue-400 bg-blue-500/10",
  };
  return (
    <span
      className={`inline-flex px-2 py-0.5 rounded text-xs font-semibold border ${
        styles[type] || ""
      }`}
    >
      {type}
    </span>
  );
}
