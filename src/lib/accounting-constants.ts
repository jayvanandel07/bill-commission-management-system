export const SYSTEM_GROUPS = [
  { code: "CASH_IN_HAND", name: "Cash-in-Hand", nature: "ASSET" as const },
  { code: "BANK_ACCOUNTS", name: "Bank Accounts", nature: "ASSET" as const },
  { code: "SUNDRY_DEBTORS", name: "Sundry Debtors", nature: "ASSET" as const },
  { code: "SUNDRY_CREDITORS", name: "Sundry Creditors", nature: "LIABILITY" as const },
  { code: "CAPITAL_ACCOUNT", name: "Capital Account", nature: "EQUITY" as const },
  { code: "DIRECT_INCOMES", name: "Direct Incomes", nature: "INCOME" as const },
  { code: "INDIRECT_EXPENSES", name: "Indirect Expenses", nature: "EXPENSE" as const },
];

export const SYSTEM_LEDGERS = {
  CASH: "CASH",
  BANK: "BANK",
  COMMISSION_INCOME: "COMMISSION_INCOME",
  OPERATING_EXPENSES: "OPERATING_EXPENSES",
  CAPITAL: "CAPITAL",
} as const;
