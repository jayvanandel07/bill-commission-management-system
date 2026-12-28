export function formatINR(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "₹0";
  return (
    "₹" +
    num.toLocaleString("en-IN", {
      minimumFractionDigits: num % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })
  );
}

export function normalizeIndianPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    const local = digits.slice(2);
    return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
  }
  return trimmed;
}

export function toISODateString(date: Date | string): string {
  if (typeof date === "string") {
    return date.slice(0, 10);
  }
  return date.toISOString().slice(0, 10);
}

export function todayISTDateString(): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

export function parseDateOnly(dateStr: string): Date {
  const clean = dateStr.slice(0, 10);
  const [y, m, d] = clean.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function daysBetweenDates(from: Date | string, to: Date | string): number {
  const a = typeof from === "string" ? parseDateOnly(from) : new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const b = typeof to === "string" ? parseDateOnly(to) : new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()));
  return Math.max(0, Math.floor((b.getTime() - a.getTime()) / 86_400_000));
}

export function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function buildWhatsAppReminderUrl(params: {
  phone: string | null | undefined;
  debtorName: string;
  billRefNo: string;
  billNo: string;
  billDate: string;
  balance: number;
  ageDays: number;
  isOverdue: boolean;
}): string {
  const digits = (params.phone ?? "").replace(/\D/g, "");
  const phone = digits.length === 10 ? `91${digits}` : digits;
  const urgency = params.isOverdue
    ? `This bill is overdue (${params.ageDays} days).`
    : `Gentle payment reminder (${params.ageDays} days).`;
  const text = `Hello ${params.debtorName}, ${urgency} Bill Ref: ${params.billRefNo} (#${params.billNo}) dated ${params.billDate}. Pending balance: ${formatINR(params.balance)}. Thank you.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
