"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu, Moon, Sun } from "lucide-react";
import {
  formatOverdueBadge,
  getMobileNavPartitions,
  getNavItemsForRole,
  isAnyMoreRouteActive,
  isNavPathActive,
  type AppUserRole,
} from "@/lib/navigation";
import { MobileMoreDrawer, NAV_ICONS } from "@/components/MobileMoreDrawer";

const MORE_DRAWER_ID = "mobile-more-nav-drawer";

export interface CurrentUser {
  userId: string;
  companyId: string;
  name: string;
  email: string;
  role: AppUserRole;
}

export interface CompanyInfo {
  id: string;
  name: string;
  overdueThresholdDays: number;
  workingCapitalPool: number;
}

interface AppShellProps {
  title: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  children: (ctx: {
    user: CurrentUser;
    company: CompanyInfo | null;
    overdueCount: number;
    refreshMe: () => void;
  }) => React.ReactNode;
}

export function AppShell({ title, subtitle, headerAction, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [company, setCompany] = useState<CompanyInfo | null>(null);
  const [overdueCount, setOverdueCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [isDark, setIsDark] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const closeMore = useCallback(() => setMoreOpen(false), []);

  const loadMe = async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await res.json();
      setUser(data.user);
      setCompany(data.company);
      setOverdueCount(data.overdueCount ?? 0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
    loadMe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("hb_theme", next ? "dark" : "light");
    } catch {
      // ignore storage errors
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[var(--muted)]">
        Loading HarborBooks...
      </div>
    );
  }

  const navItems = getNavItemsForRole(user.role);
  const { primary: mobilePrimaryItems, more: mobileMoreItems, showMoreButton } =
    getMobileNavPartitions(user.role);
  const overdueBadge = formatOverdueBadge(overdueCount);
  const moreActive = moreOpen || isAnyMoreRouteActive(pathname, mobileMoreItems);

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-64 shrink-0 bg-[var(--sidebar)] border-r border-[var(--border)] p-4 gap-5 sticky top-0 h-screen">
        <div className="flex items-center gap-2.5 px-1">
          <div className="w-9 h-9 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] flex items-center justify-center font-bold text-sm">
            HB
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm truncate">HarborBooks</div>
            <div className="text-xs text-[var(--muted)] truncate">
              {company?.name ?? "Fish Trading"}
            </div>
          </div>
        </div>

        <nav aria-label="Primary navigation" className="flex flex-col gap-1 text-sm flex-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = NAV_ICONS[item.id];
            const active = isNavPathActive(pathname, item.href);
            const badge = item.showOverdueBadge ? overdueBadge : null;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center justify-between px-3 py-2 rounded-lg transition ${
                  active
                    ? "bg-[var(--accent)] text-[var(--fg)] font-semibold"
                    : "text-[var(--muted)] hover:bg-[var(--accent)]/60 hover:text-[var(--fg)]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {badge ? (
                  <span className="text-xs px-1.5 py-0.5 rounded-full bg-red-600 text-white font-semibold tabular-nums">
                    {badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-[var(--border)] space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{user.name}</div>
              <div className="text-xs text-[var(--muted)] truncate">{user.role}</div>
            </div>
            <button
              onClick={toggleTheme}
              title="Toggle theme"
              className="p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--accent)]"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 text-xs font-medium py-2 rounded-lg border border-[var(--border)] hover:bg-[var(--accent)]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-8">
        <header className="sticky top-0 z-20 bg-[var(--card)] border-b border-[var(--border)] px-4 md:px-6 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="md:hidden w-8 h-8 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] flex items-center justify-center font-bold text-xs shrink-0">
              HB
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-semibold truncate">{title}</h1>
              {subtitle && (
                <p className="text-xs text-[var(--muted)] truncate">{subtitle}</p>
              )}
            </div>
          </div>

          {headerAction && (
            <div className="flex items-center gap-2 shrink-0">{headerAction}</div>
          )}
        </header>

        <main className="p-4 md:p-6 space-y-5 min-w-0">
          {children({ user, company, overdueCount, refreshMe: loadMe })}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--card)] border-t border-[var(--border)] grid grid-cols-5 px-1 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
      >
        {mobilePrimaryItems.map((item) => {
          const Icon = NAV_ICONS[item.id];
          const active = isNavPathActive(pathname, item.href);
          const badge = item.showOverdueBadge ? overdueBadge : null;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`min-h-[48px] min-w-0 flex flex-col items-center justify-center gap-0.5 px-1 text-[11px] leading-tight transition ${
                active ? "text-[var(--primary)] font-semibold" : "text-[var(--muted)]"
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="w-5 h-5" />
                {badge ? (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] leading-none flex items-center justify-center font-bold tabular-nums">
                    {badge}
                  </span>
                ) : null}
              </span>
              <span className="max-w-full truncate">{item.short}</span>
            </Link>
          );
        })}
        {showMoreButton && (
          <button
            ref={moreTriggerRef}
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            aria-expanded={moreOpen}
            aria-controls={MORE_DRAWER_ID}
            aria-haspopup="dialog"
            className={`min-h-[48px] min-w-0 flex flex-col items-center justify-center gap-0.5 px-1 text-[11px] leading-tight transition ${
              moreActive ? "text-[var(--primary)] font-semibold" : "text-[var(--muted)]"
            }`}
          >
            <Menu className="w-5 h-5" />
            <span className="max-w-full truncate">More</span>
          </button>
        )}
      </nav>

      <MobileMoreDrawer
        id={MORE_DRAWER_ID}
        open={moreOpen}
        pathname={pathname}
        items={mobileMoreItems}
        userName={user.name}
        userRole={user.role}
        companyName={company?.name}
        isDark={isDark}
        triggerRef={moreTriggerRef}
        onClose={closeMore}
        onToggleTheme={toggleTheme}
        onLogout={handleLogout}
      />
    </div>
  );
}
