import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import {
  SYSTEM_GROUPS,
  SYSTEM_LEDGERS,
  syncBatchJournalVoucherTx,
  nextVoucherNo,
  getSystemLedger,
} from "../src/lib/accounting";
import { parseDateOnly } from "../src/lib/format";

const prisma = new PrismaClient();

async function main() {
  const existingCompany = await prisma.company.findFirst();
  if (existingCompany) {
    console.log("Database already seeded. Skipping duplicate seed.");
    return;
  }

  console.log("Seeding HarborBooks database...");

  const company = await prisma.company.create({
    data: {
      name: "Sahaya & Son Fish Trading",
      overdueThresholdDays: 13,
      workingCapitalPool: 6500000,
    },
  });

  // Create Admin and Operator users
  const adminHash = await bcrypt.hash("admin123", 10);
  const operatorHash = await bcrypt.hash("staff123", 10);

  const admin = await prisma.user.create({
    data: {
      companyId: company.id,
      name: "Jay (Owner)",
      email: "admin@harborbooks.in",
      passwordHash: adminHash,
      role: "ADMIN",
    },
  });

  await prisma.user.create({
    data: {
      companyId: company.id,
      name: "Karthik (Dock Staff)",
      email: "staff@harborbooks.in",
      passwordHash: operatorHash,
      role: "OPERATOR",
    },
  });

  // Create standard Tally Account Groups
  const groups = new Map<string, string>();
  for (const g of SYSTEM_GROUPS) {
    const created = await prisma.accountGroup.create({
      data: { companyId: company.id, code: g.code, name: g.name, nature: g.nature },
    });
    groups.set(g.code, created.id);
  }

  // Create System Ledgers
  const cashLedger = await prisma.accountLedger.create({
    data: {
      companyId: company.id,
      groupId: groups.get("CASH_IN_HAND")!,
      systemCode: SYSTEM_LEDGERS.CASH,
      name: "Cash-in-Hand",
      isSystem: true,
    },
  });
  const bankLedger = await prisma.accountLedger.create({
    data: {
      companyId: company.id,
      groupId: groups.get("BANK_ACCOUNTS")!,
      systemCode: SYSTEM_LEDGERS.BANK,
      name: "Bank Account (HDFC)",
      isSystem: true,
    },
  });
  const capitalLedger = await prisma.accountLedger.create({
    data: {
      companyId: company.id,
      groupId: groups.get("CAPITAL_ACCOUNT")!,
      systemCode: SYSTEM_LEDGERS.CAPITAL,
      name: "Capital Account",
      isSystem: true,
    },
  });
  await prisma.accountLedger.create({
    data: {
      companyId: company.id,
      groupId: groups.get("DIRECT_INCOMES")!,
      systemCode: SYSTEM_LEDGERS.COMMISSION_INCOME,
      name: "Commission Income",
      isSystem: true,
    },
  });
  const expenseLedger = await prisma.accountLedger.create({
    data: {
      companyId: company.id,
      groupId: groups.get("INDIRECT_EXPENSES")!,
      systemCode: SYSTEM_LEDGERS.OPERATING_EXPENSES,
      name: "Operating Expenses",
      isSystem: true,
    },
  });

  // Create Suppliers (Sundry Creditors)
  const supAbraham = await prisma.accountLedger.create({
    data: {
      companyId: company.id,
      groupId: groups.get("SUNDRY_CREDITORS")!,
      name: "Abraham (St. Mary Boat)",
      phoneNumber: "+91 98401 11223",
    },
  });
  const supAlpha = await prisma.accountLedger.create({
    data: {
      companyId: company.id,
      groupId: groups.get("SUNDRY_CREDITORS")!,
      name: "Alpha Fisheries",
      phoneNumber: "+91 98401 44556",
    },
  });
  const supPrasanna = await prisma.accountLedger.create({
    data: {
      companyId: company.id,
      groupId: groups.get("SUNDRY_CREDITORS")!,
      name: "Prasannam Vessel",
      phoneNumber: "+91 98401 77889",
    },
  });

  // Create Debtors (Sundry Debtors / Merchants)
  const debSjm = await prisma.accountLedger.create({
    data: {
      companyId: company.id,
      groupId: groups.get("SUNDRY_DEBTORS")!,
      name: "SJM Seafood Exports",
      phoneNumber: "+91 98402 10001",
      debtorCategory: "EXOTIC_SEAFOOD",
      creditLimit: 250000,
    },
  });
  const debAlex = await prisma.accountLedger.create({
    data: {
      companyId: company.id,
      groupId: groups.get("SUNDRY_DEBTORS")!,
      name: "Alex Fish Traders",
      phoneNumber: "+91 98402 10002",
      debtorCategory: "COMMON_FISH",
      creditLimit: 150000,
    },
  });
  const debAmf = await prisma.accountLedger.create({
    data: {
      companyId: company.id,
      groupId: groups.get("SUNDRY_DEBTORS")!,
      name: "AMF Cold Storage",
      phoneNumber: "+91 98402 10003",
      debtorCategory: "EXOTIC_SEAFOOD",
      creditLimit: 300000,
    },
  });
  const debAnand = await prisma.accountLedger.create({
    data: {
      companyId: company.id,
      groupId: groups.get("SUNDRY_DEBTORS")!,
      name: "Anand Marine",
      phoneNumber: "+91 98402 10004",
      debtorCategory: "COMMON_FISH",
      creditLimit: 120000,
    },
  });

  await prisma.$transaction(async (tx) => {
    // 1. Opening Working Capital Journal (Dr Cash 4.5L + Dr Bank 18.5L = Cr Capital 23L)
    const jvOpen = await nextVoucherNo(tx, company.id, "JOURNAL");
    await tx.voucher.create({
      data: {
        companyId: company.id,
        voucherNo: jvOpen,
        date: parseDateOnly("2026-12-01"),
        type: "JOURNAL",
        narration: "Opening working capital allocation (Cash & Bank)",
        createdById: admin.id,
        entries: {
          create: [
            { ledgerId: cashLedger.id, entryType: "DEBIT", amount: 450000 },
            { ledgerId: bankLedger.id, entryType: "DEBIT", amount: 1850000 },
            { ledgerId: capitalLedger.id, entryType: "CREDIT", amount: 2300000 },
          ],
        },
      },
    });

    // 2. Batch 1 — Abraham (includes overdue bills)
    const bat1 = await tx.discountingBatch.create({
      data: {
        companyId: company.id,
        batchNo: "DB-2612-001",
        date: parseDateOnly("2026-12-10"),
        supplierId: supAbraham.id,
        commissionRate: 2.0,
        notes: "Morning squid & prawn auction",
        createdById: admin.id,
      },
    });

    const bill1 = await tx.receivableBill.create({
      data: {
        companyId: company.id,
        batchId: bat1.id,
        billRefNo: "RB-1521",
        billNo: "1521",
        date: parseDateOnly("2026-12-10"),
        debtorId: debSjm.id,
        amount: 180000,
        presentedDate: parseDateOnly("2026-12-12"),
      },
    });
    const bill2 = await tx.receivableBill.create({
      data: {
        companyId: company.id,
        batchId: bat1.id,
        billRefNo: "RB-1522",
        billNo: "1522",
        date: parseDateOnly("2026-12-10"),
        debtorId: debAlex.id,
        amount: 65000,
        presentedDate: parseDateOnly("2026-12-11"),
      },
    });
    await tx.receivableBill.create({
      data: {
        companyId: company.id,
        batchId: bat1.id,
        billRefNo: "RB-1505",
        billNo: "1505",
        date: parseDateOnly("2026-12-08"),
        debtorId: debAnand.id,
        amount: 45000,
        presentedDate: parseDateOnly("2026-12-09"),
      },
    });
    await syncBatchJournalVoucherTx(tx, bat1.id);

    // Split settlement payout to Abraham (2,90,000 - 2% = 2,84,200)
    const py1 = await nextVoucherNo(tx, company.id, "PAYMENT");
    await tx.voucher.create({
      data: {
        companyId: company.id,
        voucherNo: py1,
        date: parseDateOnly("2026-12-10"),
        type: "PAYMENT",
        referenceBatchId: bat1.id,
        narration: "Split settlement to Abraham (DB-2612-001)",
        createdById: admin.id,
        entries: {
          create: [
            { ledgerId: supAbraham.id, entryType: "DEBIT", amount: 284200 },
            { ledgerId: cashLedger.id, entryType: "CREDIT", amount: 100000 },
            { ledgerId: bankLedger.id, entryType: "CREDIT", amount: 184200 },
          ],
        },
      },
    });

    // Full Receipt from Alex agst RB-1522
    const rc1No = await nextVoucherNo(tx, company.id, "RECEIPT");
    const rc1 = await tx.voucher.create({
      data: {
        companyId: company.id,
        voucherNo: rc1No,
        date: parseDateOnly("2026-12-14"),
        type: "RECEIPT",
        referenceBatchId: bat1.id,
        narration: "Full collection from Alex Fish Traders agst RB-1522",
        createdById: admin.id,
        entries: {
          create: [
            { ledgerId: bankLedger.id, entryType: "DEBIT", amount: 65000 },
            { ledgerId: debAlex.id, entryType: "CREDIT", amount: 65000 },
          ],
        },
      },
      include: { entries: true },
    });
    await tx.billAllocation.create({
      data: {
        voucherEntryId: rc1.entries.find((e) => e.ledgerId === debAlex.id)!.id,
        receivableBillId: bill2.id,
        amount: 65000,
      },
    });

    // Partial split Receipt from SJM agst RB-1521 (₹80,000)
    const rc2No = await nextVoucherNo(tx, company.id, "RECEIPT");
    const rc2 = await tx.voucher.create({
      data: {
        companyId: company.id,
        voucherNo: rc2No,
        date: parseDateOnly("2026-12-19"),
        type: "RECEIPT",
        referenceBatchId: bat1.id,
        narration: "Partial collection from SJM Seafood Exports agst RB-1521",
        createdById: admin.id,
        entries: {
          create: [
            { ledgerId: cashLedger.id, entryType: "DEBIT", amount: 30000 },
            { ledgerId: bankLedger.id, entryType: "DEBIT", amount: 50000 },
            { ledgerId: debSjm.id, entryType: "CREDIT", amount: 80000 },
          ],
        },
      },
      include: { entries: true },
    });
    await tx.billAllocation.create({
      data: {
        voucherEntryId: rc2.entries.find((e) => e.ledgerId === debSjm.id)!.id,
        receivableBillId: bill1.id,
        amount: 80000,
      },
    });

    // 3. Batch 2 — Alpha Fisheries (includes per-bill commission override 3%)
    const bat2 = await tx.discountingBatch.create({
      data: {
        companyId: company.id,
        batchNo: "DB-2612-002",
        date: parseDateOnly("2026-12-21"),
        supplierId: supAlpha.id,
        commissionRate: 2.5,
        notes: "Evening harbor landing",
        createdById: admin.id,
      },
    });
    await tx.receivableBill.create({
      data: {
        companyId: company.id,
        batchId: bat2.id,
        billRefNo: "RB-1530",
        billNo: "1530",
        date: parseDateOnly("2026-12-21"),
        debtorId: debAmf.id,
        amount: 210000,
        commissionRateOverride: 3.0,
        presentedDate: parseDateOnly("2026-12-22"),
      },
    });
    await tx.receivableBill.create({
      data: {
        companyId: company.id,
        batchId: bat2.id,
        billRefNo: "RB-1531",
        billNo: "1531",
        date: parseDateOnly("2026-12-21"),
        debtorId: debAnand.id,
        amount: 90000,
      },
    });
    await syncBatchJournalVoucherTx(tx, bat2.id);

    const py2 = await nextVoucherNo(tx, company.id, "PAYMENT");
    await tx.voucher.create({
      data: {
        companyId: company.id,
        voucherNo: py2,
        date: parseDateOnly("2026-12-21"),
        type: "PAYMENT",
        referenceBatchId: bat2.id,
        narration: "Advance payout to Alpha Fisheries (DB-2612-002)",
        createdById: admin.id,
        entries: {
          create: [
            { ledgerId: supAlpha.id, entryType: "DEBIT", amount: 200000 },
            { ledgerId: bankLedger.id, entryType: "CREDIT", amount: 200000 },
          ],
        },
      },
    });

    // 4. Batch 3 — Prasannam Vessel (recent, pending presentation)
    const bat3 = await tx.discountingBatch.create({
      data: {
        companyId: company.id,
        batchNo: "DB-2612-003",
        date: parseDateOnly("2026-12-27"),
        supplierId: supPrasanna.id,
        commissionRate: 2.0,
        notes: "Mixed catch — urgent fuel payout",
        createdById: admin.id,
      },
    });
    await tx.receivableBill.create({
      data: {
        companyId: company.id,
        batchId: bat3.id,
        billRefNo: "RB-1542",
        billNo: "1542",
        date: parseDateOnly("2026-12-27"),
        debtorId: debSjm.id,
        amount: 110000,
      },
    });
    await syncBatchJournalVoucherTx(tx, bat3.id);

    // 5. Operating Expense Voucher
    const expNo = await nextVoucherNo(tx, company.id, "PAYMENT");
    const cLedger = await getSystemLedger(tx, company.id, SYSTEM_LEDGERS.CASH);
    await tx.voucher.create({
      data: {
        companyId: company.id,
        voucherNo: expNo,
        date: parseDateOnly("2026-12-26"),
        type: "PAYMENT",
        narration: "Daily harbor fuel & staff wages",
        createdById: admin.id,
        entries: {
          create: [
            { ledgerId: expenseLedger.id, entryType: "DEBIT", amount: 2450 },
            { ledgerId: cLedger.id, entryType: "CREDIT", amount: 2450 },
          ],
        },
      },
    });

    // 6. Contra Voucher (Cash -> Bank deposit)
    const cnNo = await nextVoucherNo(tx, company.id, "CONTRA");
    await tx.voucher.create({
      data: {
        companyId: company.id,
        voucherNo: cnNo,
        date: parseDateOnly("2026-12-23"),
        type: "CONTRA",
        narration: "Cash deposit into HDFC Bank Account",
        createdById: admin.id,
        entries: {
          create: [
            { ledgerId: bankLedger.id, entryType: "DEBIT", amount: 50000 },
            { ledgerId: cashLedger.id, entryType: "CREDIT", amount: 50000 },
          ],
        },
      },
    });
  });

  console.log("Seed completed!");
  console.log("  Admin login:    admin@harborbooks.in / admin123");
  console.log("  Operator login: staff@harborbooks.in / staff123");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
