import { describe, expect, it } from "vitest";
import {
  averageCost,
  cartTotal,
  cashDifference,
  canPayCash,
  changeDue,
  debtPaymentEntry,
  expectedCash,
  expenseEntry,
  isBalanced,
  purchaseEntry,
  round2,
  saleEntry,
  splitVat,
  stockStatus,
  trialBalance,
} from "./calc";

describe("VAT", () => {
  it("splits a VAT-inclusive price into net and VAT", () => {
    expect(splitVat(115)).toEqual({ net: 100, vat: 15 });
  });

  it("keeps net + VAT equal to the gross amount on awkward numbers", () => {
    const { net, vat } = splitVat(10);
    expect(round2(net + vat)).toBe(10);
  });
});

describe("cart and cash", () => {
  it("totals a cart with quantities", () => {
    expect(cartTotal([{ price: 2.5, qty: 4 }, { price: 6.5, qty: 1 }])).toBe(16.5);
  });

  it("computes change and rejects short payments", () => {
    expect(changeDue(20, 16.5)).toBe(3.5);
    expect(changeDue(10, 16.5)).toBe(0);
    expect(canPayCash(16.5, 16.5)).toBe(true);
    expect(canPayCash(16, 16.5)).toBe(false);
  });
});

describe("inventory", () => {
  it("uses weighted average cost when goods are received", () => {
    // 10 units at 4 and 10 units at 6 give an average of 5.
    expect(averageCost(10, 4, 10, 6)).toBe(5);
  });

  it("takes the new cost when there is no stock on hand", () => {
    expect(averageCost(0, 0, 5, 7)).toBe(7);
  });

  it("classifies stock levels", () => {
    expect(stockStatus(0, 5)).toBe("out");
    expect(stockStatus(5, 5)).toBe("low");
    expect(stockStatus(6, 5)).toBe("ok");
  });
});

describe("shift close", () => {
  it("expects opening cash plus cash sales minus cash expenses", () => {
    expect(expectedCash(500, 300, 120)).toBe(680);
  });

  it("reports the difference between counted and expected cash", () => {
    expect(cashDifference(670, 680)).toBe(-10);
    expect(cashDifference(680, 680)).toBe(0);
  });
});

describe("journal entries", () => {
  it("balances a cash sale with its cost of goods", () => {
    expect(isBalanced(saleEntry(115, 60, "cash"))).toBe(true);
  });

  it("balances a credit sale", () => {
    expect(isBalanced(saleEntry(46, 20, "credit"))).toBe(true);
  });

  it("debits receivables for a credit sale", () => {
    const lines = saleEntry(115, 60, "credit");
    expect(lines[0].account).toMatch(/العملاء/);
    expect(lines[0].debit).toBe(115);
  });

  it("balances purchases, expenses and debt payments", () => {
    expect(isBalanced(purchaseEntry(480, true))).toBe(true);
    expect(isBalanced(purchaseEntry(265, false))).toBe(true);
    expect(isBalanced(expenseEntry(45))).toBe(true);
    expect(isBalanced(debtPaymentEntry(30))).toBe(true);
  });

  it("detects an unbalanced entry", () => {
    expect(isBalanced([{ account: "x", debit: 10, credit: 0 }])).toBe(false);
  });

  it("sums a trial balance that stays balanced across many entries", () => {
    const all = [
      ...saleEntry(115, 60, "cash"),
      ...saleEntry(46, 20, "credit"),
      ...purchaseEntry(480, true),
      ...expenseEntry(45),
      ...debtPaymentEntry(30),
    ];
    const rows = trialBalance(all);
    const d = round2(rows.reduce((s, r) => s + r.debit, 0));
    const c = round2(rows.reduce((s, r) => s + r.credit, 0));
    expect(d).toBe(c);
  });
});
