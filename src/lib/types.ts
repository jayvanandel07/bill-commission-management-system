export interface VoucherEntryView {
  id: string;
  ledgerName: string;
  entryType: string;
  amount: number;
}

export interface JournalVoucherView {
  voucherNo: string;
  date: string;
  narration: string;
  entries: VoucherEntryView[];
}

export interface VoucherRow {
  id: string;
  voucherNo: string;
  date: string;
  type: string;
  narration: string;
  totalAmount: number;
  entries: VoucherEntryView[];
}

export interface BillRow {
  id: string;
  billRefNo: string;
  billNo: string;
  date: string;
  debtorName: string;
  debtorPhone: string | null;
  amount: number;
  balance: number;
  ageDays: number;
  status: string;
  isOverdue: boolean;
}

export interface BatchDetail {
  id: string;
  batchNo: string;
  date: string;
  supplierId: string;
  supplierName: string;
  commissionRate: number;
  notes: string | null;
  totalValue: number;
  totalCommission: number | null;
  netPayable: number;
  paidAmount: number;
  balanceDue: number;
}

export interface BatchBillItem {
  id: string;
  billRefNo: string;
  billNo: string;
  date: string;
  debtorName: string;
  amount: number;
  effectiveRate: number;
  commissionRateOverride: number | null;
  balance: number;
  status: string;
  isOverdue: boolean;
  photoUrl: string | null;
}

export interface DebtorLedgerOption {
  id: string;
  name: string;
  creditLimit: number | null;
  netDr: number;
}
