/**
 * Pure business rules. No database or UI access here, so every rule can be tested.
 * Amounts are in the store's currency and rounded to 2 decimals.
 */

export const VAT_RATE = 0.15;

export const ACCOUNTS = {
  cash: "1110 الصندوق",
  bank: "1120 البنك",
  receivable: "1130 ذمم العملاء",
  inventory: "1140 المخزون",
  payable: "2100 ذمم الموردين",
  vat: "2200 ضريبة القيمة المضافة",
  sales: "4100 إيرادات المبيعات",
  cogs: "5000 تكلفة البضاعة المباعة",
  expenses: "5100 المصروفات",
} as const;

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Prices already include VAT, so split the gross amount into net and VAT. */
export function splitVat(gross: number): { net: number; vat: number } {
  const net = round2(gross / (1 + VAT_RATE));
  return { net, vat: round2(gross - net) };
}

export function lineTotal(price: number, qty: number): number {
  return round2(price * qty);
}

export function cartTotal(lines: { price: number; qty: number }[]): number {
  return round2(lines.reduce((sum, l) => sum + l.price * l.qty, 0));
}

export function changeDue(received: number, total: number): number {
  return round2(Math.max(received - total, 0));
}

export function canPayCash(received: number, total: number): boolean {
  return round2(received) >= round2(total);
}

/** Weighted average cost after receiving goods. */
export function averageCost(oldQty: number, oldCost: number, addQty: number, addCost: number): number {
  const total = oldQty + addQty;
  if (total <= 0) return round2(addCost);
  return round2((oldQty * oldCost + addQty * addCost) / total);
}

export type StockStatus = "out" | "low" | "ok";

export function stockStatus(stock: number, minStock: number): StockStatus {
  if (stock <= 0) return "out";
  if (stock <= minStock) return "low";
  return "ok";
}

/** Cash that should be in the drawer at shift close. */
export function expectedCash(opening: number, cashSales: number, cashExpenses: number): number {
  return round2(opening + cashSales - cashExpenses);
}

export function cashDifference(counted: number, expected: number): number {
  return round2(counted - expected);
}

export interface JournalLineInput {
  account: string;
  debit: number;
  credit: number;
}

export function isBalanced(lines: JournalLineInput[]): boolean {
  const debit = round2(lines.reduce((s, l) => s + l.debit, 0));
  const credit = round2(lines.reduce((s, l) => s + l.credit, 0));
  return debit === credit;
}

export function saleEntry(total: number, cost: number, method: "cash" | "card" | "credit"): JournalLineInput[] {
  const { net, vat } = splitVat(total);
  const debitAccount = method === "cash" ? ACCOUNTS.cash : method === "card" ? ACCOUNTS.bank : ACCOUNTS.receivable;
  return [
    { account: debitAccount, debit: total, credit: 0 },
    { account: ACCOUNTS.sales, debit: 0, credit: net },
    { account: ACCOUNTS.vat, debit: 0, credit: vat },
    { account: ACCOUNTS.cogs, debit: round2(cost), credit: 0 },
    { account: ACCOUNTS.inventory, debit: 0, credit: round2(cost) },
  ];
}

export function purchaseEntry(total: number, paid: boolean): JournalLineInput[] {
  return [
    { account: ACCOUNTS.inventory, debit: total, credit: 0 },
    { account: paid ? ACCOUNTS.cash : ACCOUNTS.payable, debit: 0, credit: total },
  ];
}

export function expenseEntry(amount: number): JournalLineInput[] {
  return [
    { account: ACCOUNTS.expenses, debit: amount, credit: 0 },
    { account: ACCOUNTS.cash, debit: 0, credit: amount },
  ];
}

export function debtPaymentEntry(amount: number): JournalLineInput[] {
  return [
    { account: ACCOUNTS.cash, debit: amount, credit: 0 },
    { account: ACCOUNTS.receivable, debit: 0, credit: amount },
  ];
}

export interface TrialRow {
  account: string;
  debit: number;
  credit: number;
}

/** Sums each account's debit and credit across all journal lines. */
export function trialBalance(lines: JournalLineInput[]): TrialRow[] {
  const map = new Map<string, TrialRow>();
  for (const l of lines) {
    const row = map.get(l.account) ?? { account: l.account, debit: 0, credit: 0 };
    row.debit = round2(row.debit + l.debit);
    row.credit = round2(row.credit + l.credit);
    map.set(l.account, row);
  }
  return [...map.values()].sort((a, b) => a.account.localeCompare(b.account, "ar"));
}
