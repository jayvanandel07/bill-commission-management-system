import { describe, it, expect, vi, afterEach } from "vitest";
import {
  buildWhatsAppReminderUrl,
  daysBetweenDates,
  formatINR,
  normalizeIndianPhone,
  parseDateOnly,
  roundMoney,
  toISODateString,
  todayISTDateString,
} from "./format";

afterEach(() => {
  vi.useRealTimers();
});

describe("formatINR", () => {
  it("formats INR in Indian numbering system", () => {
    expect(formatINR(6500000)).toBe("₹65,00,000");
    expect(formatINR(12345678)).toBe("₹1,23,45,678");
    expect(formatINR(125000.5)).toBe("₹1,25,000.50");
    expect(formatINR(999)).toBe("₹999");
  });

  it("handles zero, negatives, numeric strings, and decimal rounding", () => {
    expect(formatINR(0)).toBe("₹0");
    expect(formatINR(-1000)).toBe("₹-1,000");
    expect(formatINR(-123456.78)).toBe("₹-1,23,456.78");
    expect(formatINR("1234567")).toBe("₹12,34,567");
    expect(formatINR("1234.5")).toBe("₹1,234.50");
    expect(formatINR(12.346)).toBe("₹12.35");
  });

  it("returns ₹0 for null, undefined, empty string, and non-finite inputs", () => {
    expect(formatINR(null)).toBe("₹0");
    expect(formatINR(undefined)).toBe("₹0");
    expect(formatINR("")).toBe("₹0");
    expect(formatINR("abc")).toBe("₹0");
    expect(formatINR(Number.NaN)).toBe("₹0");
    expect(formatINR(Number.POSITIVE_INFINITY)).toBe("₹0");
    expect(formatINR(Number.NEGATIVE_INFINITY)).toBe("₹0");
  });
});

describe("normalizeIndianPhone", () => {
  it("normalizes 10-digit and 91-prefixed numbers to +91 XXXXX XXXXX", () => {
    expect(normalizeIndianPhone("9840111223")).toBe("+91 98401 11223");
    expect(normalizeIndianPhone("+91 98401-11223")).toBe("+91 98401 11223");
    expect(normalizeIndianPhone("(98401) 11223")).toBe("+91 98401 11223");
    expect(normalizeIndianPhone("919840111223")).toBe("+91 98401 11223");
  });

  it("returns null for empty or missing input", () => {
    expect(normalizeIndianPhone(null)).toBeNull();
    expect(normalizeIndianPhone(undefined)).toBeNull();
    expect(normalizeIndianPhone("")).toBeNull();
    expect(normalizeIndianPhone("   ")).toBeNull();
  });

  it("returns trimmed value for non-standard lengths or non-Indian prefixes", () => {
    expect(normalizeIndianPhone(" 984011122 ")).toBe("984011122");
    expect(normalizeIndianPhone("09840111223")).toBe("09840111223");
    expect(normalizeIndianPhone("449840111223")).toBe("449840111223");
    expect(normalizeIndianPhone(" +1 555-123-4567 ")).toBe("+1 555-123-4567");
  });
});

describe("date and money helpers", () => {
  it("converts Date and string inputs with toISODateString", () => {
    expect(toISODateString(new Date("2026-12-28T23:59:59.000Z"))).toBe("2026-12-28");
    expect(toISODateString("2026-12-28T10:15:00.000Z")).toBe("2026-12-28");
    expect(toISODateString("2026-12-28")).toBe("2026-12-28");
  });

  it("formats todayISTDateString across IST midnight rollover", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-28T18:29:59.000Z"));
    expect(todayISTDateString()).toBe("2026-12-28");

    vi.setSystemTime(new Date("2026-12-28T18:30:00.000Z"));
    expect(todayISTDateString()).toBe("2026-12-29");
  });

  it("parses date-only strings into UTC midnight Dates", () => {
    expect(parseDateOnly("2026-01-01").toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(parseDateOnly("2026-12-31T22:45:00Z").toISOString()).toBe("2026-12-31T00:00:00.000Z");
    expect(parseDateOnly("2024-02-29").toISOString()).toBe("2024-02-29T00:00:00.000Z");
  });

  it("calculates daysBetweenDates with strings, Dates, reversed ranges, and leap years", () => {
    expect(daysBetweenDates("2026-12-10", "2026-12-10")).toBe(0);
    expect(daysBetweenDates("2026-12-10", "2026-12-28")).toBe(18);
    expect(daysBetweenDates("2026-12-28", "2026-12-10")).toBe(0);
    expect(
      daysBetweenDates(
        new Date("2026-12-10T23:59:59Z"),
        new Date("2026-12-11T00:00:01Z")
      )
    ).toBe(1);
    expect(daysBetweenDates(new Date("2026-12-10T01:00:00Z"), "2026-12-15")).toBe(5);
    expect(daysBetweenDates("2024-02-28", "2024-03-01")).toBe(2);
  });

  it("rounds monetary values accurately", () => {
    expect(roundMoney(0)).toBe(0);
    expect(roundMoney(100)).toBe(100);
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(-12.346)).toBe(-12.35);
    expect(roundMoney(9999999.994)).toBe(9999999.99);
  });
});

describe("buildWhatsAppReminderUrl", () => {
  it("builds overdue WhatsApp reminder URL with formatted balance", () => {
    const url = buildWhatsAppReminderUrl({
      phone: "+91 98402 10001",
      debtorName: "SJM Seafood",
      billRefNo: "RB-1521",
      billNo: "1521",
      billDate: "2026-12-10",
      balance: 100000,
      ageDays: 18,
      isOverdue: true,
    });
    expect(url).toContain("https://wa.me/919840210001?text=");
    const decoded = decodeURIComponent(url);
    expect(decoded).toContain("overdue (18 days)");
    expect(decoded).toContain("RB-1521");
    expect(decoded).toContain("₹1,00,000");
  });

  it("handles gentle reminders, 10-digit phones, missing phones, and URL encoding", () => {
    const gentle = buildWhatsAppReminderUrl({
      phone: "9840210001",
      debtorName: "A & B Foods",
      billRefNo: "RB/100?1",
      billNo: "100",
      billDate: "2026-12-20",
      balance: 1250.5,
      ageDays: 5,
      isOverdue: false,
    });
    expect(gentle.startsWith("https://wa.me/919840210001?text=")).toBe(true);
    expect(gentle).toContain(encodeURIComponent("A & B Foods"));
    expect(gentle).toContain(encodeURIComponent("RB/100?1"));
    expect(decodeURIComponent(gentle)).toContain("Gentle payment reminder (5 days)");
    expect(decodeURIComponent(gentle)).toContain("₹1,250.50");

    const missingPhone = buildWhatsAppReminderUrl({
      phone: null,
      debtorName: "Test",
      billRefNo: "RB-1",
      billNo: "1",
      billDate: "2026-12-28",
      balance: 0,
      ageDays: 0,
      isOverdue: false,
    });
    expect(missingPhone.startsWith("https://wa.me/?text=")).toBe(true);
  });
});
