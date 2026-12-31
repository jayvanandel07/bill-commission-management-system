import { describe, expect, it } from "vitest";
import {
  formatOverdueBadge,
  getMobileNavPartitions,
  getNavItemsForRole,
  isAnyMoreRouteActive,
  isNavPathActive,
} from "./navigation";

describe("getNavItemsForRole", () => {
  it("returns all 7 routes in order for ADMIN", () => {
    const items = getNavItemsForRole("ADMIN");
    expect(items.map((item) => item.href)).toEqual([
      "/",
      "/batches",
      "/bills",
      "/alerts",
      "/accounting",
      "/ledgers",
      "/settings",
    ]);
  });

  it("returns only the 4 operational routes for OPERATOR and hides ADMIN routes", () => {
    const items = getNavItemsForRole("OPERATOR");
    const hrefs = items.map((item) => item.href);
    expect(hrefs).toEqual(["/batches", "/bills", "/alerts", "/ledgers"]);
    expect(hrefs).not.toContain("/");
    expect(hrefs).not.toContain("/accounting");
    expect(hrefs).not.toContain("/settings");
  });
});

describe("getMobileNavPartitions", () => {
  it("splits ADMIN routes into 4 primary tabs plus 3 overflow routes in More", () => {
    const partitions = getMobileNavPartitions("ADMIN");
    expect(partitions.showMoreButton).toBe(true);
    expect(partitions.primary.map((item) => item.short)).toEqual([
      "Home",
      "Batches",
      "Bills",
      "Alerts",
    ]);
    expect(partitions.more.map((item) => item.label)).toEqual([
      "Accounting",
      "Party Ledgers",
      "Settings",
    ]);
  });

  it("keeps OPERATOR on a uniform 5-slot bar without exposing Home or ADMIN routes", () => {
    const partitions = getMobileNavPartitions("OPERATOR");
    expect(partitions.showMoreButton).toBe(true);
    expect(partitions.primary.map((item) => item.short)).toEqual([
      "Batches",
      "Bills",
      "Alerts",
      "Parties",
    ]);
    expect(partitions.primary.map((item) => item.href)).not.toContain("/");
    expect(partitions.more).toEqual([]);
  });
});

describe("isNavPathActive", () => {
  it("matches exact root path only", () => {
    expect(isNavPathActive("/", "/")).toBe(true);
    expect(isNavPathActive("/batches", "/")).toBe(false);
  });

  it("matches exact and nested routes without matching sibling prefixes", () => {
    expect(isNavPathActive("/batches", "/batches")).toBe(true);
    expect(isNavPathActive("/batches/batch-123", "/batches")).toBe(true);
    expect(isNavPathActive("/ledgers/led-1", "/ledgers")).toBe(true);
    expect(isNavPathActive("/bills-export", "/bills")).toBe(false);
    expect(isNavPathActive("/alerts", "/bills")).toBe(false);
  });
});

describe("isAnyMoreRouteActive", () => {
  const { more: adminMore } = getMobileNavPartitions("ADMIN");

  it("returns true when the current path belongs to an overflow route", () => {
    expect(isAnyMoreRouteActive("/accounting", adminMore)).toBe(true);
    expect(isAnyMoreRouteActive("/ledgers", adminMore)).toBe(true);
    expect(isAnyMoreRouteActive("/ledgers/party-42", adminMore)).toBe(true);
    expect(isAnyMoreRouteActive("/settings", adminMore)).toBe(true);
  });

  it("returns false for primary routes or empty overflow lists", () => {
    expect(isAnyMoreRouteActive("/", adminMore)).toBe(false);
    expect(isAnyMoreRouteActive("/batches", adminMore)).toBe(false);
    expect(isAnyMoreRouteActive("/alerts", adminMore)).toBe(false);
    expect(isAnyMoreRouteActive("/ledgers", [])).toBe(false);
  });
});

describe("formatOverdueBadge", () => {
  it("returns null for non-positive, fractional below 1, or non-finite values", () => {
    expect(formatOverdueBadge(0)).toBeNull();
    expect(formatOverdueBadge(-1)).toBeNull();
    expect(formatOverdueBadge(-25)).toBeNull();
    expect(formatOverdueBadge(0.5)).toBeNull();
    expect(formatOverdueBadge(Number.NaN)).toBeNull();
    expect(formatOverdueBadge(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("formats integers from 1 to 99 and clamps values above 99 to 99+", () => {
    expect(formatOverdueBadge(1)).toBe("1");
    expect(formatOverdueBadge(13)).toBe("13");
    expect(formatOverdueBadge(99)).toBe("99");
    expect(formatOverdueBadge(100)).toBe("99+");
    expect(formatOverdueBadge(1250)).toBe("99+");
    expect(formatOverdueBadge(4.9)).toBe("4");
  });
});
