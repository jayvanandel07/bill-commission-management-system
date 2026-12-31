"use client";

import { useEffect, useId, useRef } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Layers,
  LayoutDashboard,
  LogOut,
  Moon,
  ReceiptText,
  Scale,
  Settings,
  Sun,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  isNavPathActive,
  type AppUserRole,
  type NavItemConfig,
  type NavRouteId,
} from "@/lib/navigation";

export const NAV_ICONS: Record<NavRouteId, LucideIcon> = {
  dashboard: LayoutDashboard,
  batches: Layers,
  bills: ReceiptText,
  alerts: AlertTriangle,
  accounting: Scale,
  ledgers: Users,
  settings: Settings,
};

interface MobileMoreDrawerProps {
  id: string;
  open: boolean;
  pathname: string;
  items: readonly NavItemConfig[];
  userName: string;
  userRole: AppUserRole;
  companyName?: string;
  isDark: boolean;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onToggleTheme: () => void;
  onLogout: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function MobileMoreDrawer({
  id,
  open,
  pathname,
  items,
  userName,
  userRole,
  companyName,
  isDark,
  triggerRef,
  onClose,
  onToggleTheme,
  onLogout,
}: MobileMoreDrawerProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        triggerRef.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const mediaQuery = window.matchMedia("(min-width: 768px)");
    const handleMediaChange = (event: MediaQueryListEvent) => {
      if (event.matches) onClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    mediaQuery.addEventListener("change", handleMediaChange);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      mediaQuery.removeEventListener("change", handleMediaChange);
    };
  }, [open, onClose, triggerRef]);

  if (!open) return null;

  return (
    <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end">
      <div
        className="absolute inset-0 bg-black/50"
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        ref={dialogRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-h-[85vh] overflow-y-auto bg-[var(--card)] border-t border-[var(--border)] rounded-t-2xl shadow-xl px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border)]">
          <div className="min-w-0">
            <h2 id={titleId} className="text-sm font-semibold truncate">
              More
            </h2>
            <p className="text-xs text-[var(--muted)] truncate">
              {userName} · {userRole}
              {companyName ? ` · ${companyName}` : ""}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 inline-flex items-center justify-center rounded-lg hover:bg-[var(--accent)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {items.length > 0 && (
          <nav aria-label="Additional navigation" className="flex flex-col gap-1">
            {items.map((item) => {
              const Icon = NAV_ICONS[item.id];
              const active = isNavPathActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onClose}
                  aria-current={active ? "page" : undefined}
                  className={`min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition ${
                    active
                      ? "bg-[var(--accent)] text-[var(--fg)] font-semibold"
                      : "text-[var(--fg)] hover:bg-[var(--accent)]/60"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        )}

        <div
          className={`${
            items.length > 0 ? "pt-3 border-t border-[var(--border)]" : ""
          } flex flex-col gap-2`}
        >
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[44px] w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border border-[var(--border)] text-sm font-medium hover:bg-[var(--accent)]"
          >
            {isDark ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />}
            <span>{isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="min-h-[44px] w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border border-[var(--border)] text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
