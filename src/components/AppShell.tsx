"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Layers,
  ReceiptText,
  AlertTriangle,
  Scale,
  Users,
  Settings,
  LogOut,
  Moon,
  Sun,
  MoreHorizontal,
  ChevronRight,
} from "lucide-react";
import { Modal } from "@/components/ui";

export interface CurrentUser {
  userId: string;
  companyId: string;
  name: string;
  email: string;
  role: "ADMIN" | "OPERATOR";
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
    setMoreOpen(false);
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

  const allNavItems = [
    { href: "/", label: "Dashboard", icon: LayoutDashboard, adminOnly: true },
    { href: "/batches", label: "Batches", icon: Layers },
    { href: "/bills", label: "Bills", icon: ReceiptText },
    {
      href: "/alerts",
      label: "Alerts",
      icon: AlertTriangle,
      badge: overdueCount,
    },
    { href: "/ledgers", label: "Ledgers", icon: Users },
    { href: "/accounting", label: "Accounting", icon: Scale, adminOnly: true },
    { href: "/settings", label: "Settings", icon: Settings, adminOnly: true },
  ];

  const navItems = allNavItems.filter((i) => !i.adminOnly || user.role === "ADMIN");

  const primaryHrefs =
    user.role === "ADMIN"
      ? ["/", "/batches", "/bills", "/alerts"]
      : ["/batches", "/bills", "/alerts", "/ledgers"];

  const mobilePrimaryItems = primaryHrefs
    .map((href) => navItems.find((item) => item.href === href))
    .filter((item): item is (typeof navItems)[number] => Boolean(item));

  const mobileMoreItems = navItems.filter((item) => !primaryHrefs.includes(item.href));

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");

  const isMoreActive = mobileMoreItems.some((item) => isActive(item.href));

  const badgeLabel = (count: number) => (count > 9 ? "9+" : String(count));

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

        <nav className="flex flex-col gap-1 text-sm flex-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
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
                {item.badge ? (
                  <span className="text-xs px-1.5 py-0.5 rounded-full bg-red-600 text-white font-semibold tabular-nums">
                    {badgeLabel(item.badge)}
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
      <div className="flex-1 min-w-0 flex flex-col pb-24 md:pb-8">
        <header className="sticky top-0 z-20 bg-[var(--card)] border-b border-[var(--border)] px-4 md:px-6 py-3 flex items-center justify-between gap-3">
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

          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </header>

        <main className="p-4 md:p-6 space-y-5 min-w-0">
          {children({ user, company, overdueCount, refreshMe: loadMe })}
        </main>
      </div>

      {/* Mobile Bottom Nav: 4 primary tabs + More */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--card)] border-t border-[var(--border)] grid grid-cols-5 px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
        {mobilePrimaryItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center py-1 gap-0.5 text-[11px] leading-tight min-h-[44px] ${
                active ? "text-[var(--primary)] font-semibold" : "text-[var(--muted)]"
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="w-5 h-5" />
                {item.badge ? (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] leading-none flex items-center justify-center font-bold tabular-nums">
                    {badgeLabel(item.badge)}
                  </span>
                ) : null}
              </span>
              <span className="truncate max-w-full">{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={`flex flex-col items-center justify-center py-1 gap-0.5 text-[11px] leading-tight min-h-[44px] ${
            isMoreActive || moreOpen
              ? "text-[var(--primary)] font-semibold"
              : "text-[var(--muted)]"
          }`}
        >
          <MoreHorizontal className="w-5 h-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Sheet */}
      <Modal
        open={moreOpen}
        title={company?.name ?? "HarborBooks"}
        subtitle={`${user.name} · ${user.role}`}
        onClose={() => setMoreOpen(false)}
      >
        <div className="space-y-4">
          {mobileMoreItems.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[var(--muted)] px-1">Navigation</div>
              <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] overflow-hidden">
                {mobileMoreItems.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMoreOpen(false)}
                      className={`flex items-center justify-between px-4 py-3 text-sm transition ${
                        active
                          ? "bg-[var(--accent)] text-[var(--fg)] font-semibold"
                          : "bg-[var(--card)] hover:bg-[var(--accent)]/60"
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-[var(--muted)]" />
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[var(--muted)] px-1">Preferences</div>
            <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] overflow-hidden">
              <button
                type="button"
                onClick={toggleTheme}
                className="w-full flex items-center justify-between px-4 py-3 text-sm bg-[var(--card)] hover:bg-[var(--accent)]/60"
              >
                <span className="flex items-center gap-3">
                  {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  <span>{isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-between px-4 py-3 text-sm text-red-600 dark:text-red-400 bg-[var(--card)] hover:bg-[var(--accent)]/60 font-medium"
              >
                <span className="flex items-center gap-3">
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </span>
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
