"use client";

import React from "react";
import { X } from "lucide-react";

export function formatStatusLabel(status: string): string {
  return status
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/50"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92vh] sm:max-h-[90vh] flex flex-col bg-[var(--card)] border-t sm:border border-[var(--border)] rounded-t-2xl sm:rounded-xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <span className="w-10 h-1 rounded-full bg-[var(--border)]" />
        </div>
        <div className="flex items-start justify-between gap-3 px-5 pt-2 sm:pt-4 pb-3 border-b border-[var(--border)] shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-semibold leading-snug">{title}</h3>
            {subtitle && (
              <p className="text-xs text-[var(--muted)] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-1.5 -mt-1 rounded-lg hover:bg-[var(--accent)] shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4 space-y-4 flex-1 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5">
          {children}
        </div>
        {footer && (
          <div className="border-t border-[var(--border)] px-5 py-3 bg-[var(--card)] shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3">
            {footer}
          </div>
        )}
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
        {formatStatusLabel(status)}
      </span>
      {isOverdue && (
        <span className="inline-flex px-1.5 py-0.5 rounded-full text-xs font-semibold border border-red-500/50 text-red-600 dark:text-red-400 bg-red-500/10">
          Overdue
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
