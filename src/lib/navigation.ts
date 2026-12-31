export type AppUserRole = "ADMIN" | "OPERATOR";

export type NavRouteId =
  | "dashboard"
  | "batches"
  | "bills"
  | "alerts"
  | "accounting"
  | "ledgers"
  | "settings";

export interface NavItemConfig {
  id: NavRouteId;
  href: string;
  label: string;
  short: string;
  adminOnly: boolean;
  showOverdueBadge?: boolean;
}

export interface MobileNavPartitions {
  primary: NavItemConfig[];
  more: NavItemConfig[];
  showMoreButton: boolean;
}

export const ALL_NAV_ITEMS: readonly NavItemConfig[] = [
  { id: "dashboard", href: "/", label: "Dashboard", short: "Home", adminOnly: true },
  { id: "batches", href: "/batches", label: "Discounting Batches", short: "Batches", adminOnly: false },
  { id: "bills", href: "/bills", label: "Receivable Bills", short: "Bills", adminOnly: false },
  {
    id: "alerts",
    href: "/alerts",
    label: "Overdue Alerts",
    short: "Alerts",
    adminOnly: false,
    showOverdueBadge: true,
  },
  { id: "accounting", href: "/accounting", label: "Accounting", short: "Books", adminOnly: true },
  { id: "ledgers", href: "/ledgers", label: "Party Ledgers", short: "Parties", adminOnly: false },
  { id: "settings", href: "/settings", label: "Settings", short: "Setup", adminOnly: true },
];

export function getNavItemsForRole(role: AppUserRole): NavItemConfig[] {
  return ALL_NAV_ITEMS.filter((item) => !item.adminOnly || role === "ADMIN");
}

export function getMobileNavPartitions(role: AppUserRole): MobileNavPartitions {
  const items = getNavItemsForRole(role);
  return {
    primary: items.slice(0, 4),
    more: items.slice(4),
    showMoreButton: true,
  };
}

export function isNavPathActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

export function isAnyMoreRouteActive(
  pathname: string,
  moreItems: readonly NavItemConfig[]
): boolean {
  return moreItems.some((item) => isNavPathActive(pathname, item.href));
}

export function formatOverdueBadge(count: number): string | null {
  if (!Number.isFinite(count)) return null;
  const normalized = Math.floor(count);
  if (normalized <= 0) return null;
  return normalized > 99 ? "99+" : String(normalized);
}
