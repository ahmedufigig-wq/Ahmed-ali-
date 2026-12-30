/**
 * Business operations. Each one runs inside a single database transaction,
 * so stock, debts, documents and journal entries are always updated together.
 */
import { db, nextNo, type Product, type PurchaseLine, type SaleLine, type PayMethod } from "./db";
import {
  averageCost,
  canPayCash,
  changeDue,
  cartTotal,
  debtPaymentEntry,
  expectedCash,
  expenseEntry,
  purchaseEntry,
  round2,
  saleEntry,
} from "./calc";

export interface SaleRequest {
  lines: { productId: number; qty: number }[];
  method: PayMethod;
  customerId?: number;
  received?: number;
}

export async function completeSale(req: SaleRequest): Promise<{ no: string; total: number; change: number }> {
  if (req.lines.length === 0) throw new Error("السلة فارغة");
  if (req.method === "credit" && !req.customerId) throw new Error("اختر العميل للبيع الآجل");
  const no = await nextNo("S");

  return db.transaction("rw", [db.products, db.customers, db.sales, db.journal], async () => {
    const saleLines: SaleLine[] = [];
    for (const req_ of req.lines) {
      if (req_.qty <= 0) throw new Error("الكمية يجب أن تكون أكبر من صفر");
      const p = await db.products.get(req_.productId);
      if (!p) throw new Error("صنف غير موجود");
      if (p.stock < req_.qty) throw new Error(`المتوفر من ${p.name} هو ${p.stock} فقط`);
      await db.products.update(p.id!, { stock: round2(p.stock - req_.qty) });
      saleLines.push({ productId: p.id!, name: p.name, qty: req_.qty, price: p.price, cost: p.cost });
    }

    const total = cartTotal(saleLines);
    const cost = round2(saleLines.reduce((s, l) => s + l.cost * l.qty, 0));
    let received = total;
    let change = 0;

    if (req.method === "cash") {
      received = req.received ?? total;
      if (!canPayCash(received, total)) throw new Error("المبلغ المستلم أقل من الإجمالي");
      change = changeDue(received, total);
    }

    if (req.method === "credit") {
      const c = await db.customers.get(req.customerId!);
      if (!c) throw new Error("العميل غير موجود");
      await db.customers.update(c.id!, { debt: round2(c.debt + total) });
    }

    const createdAt = Date.now();
    await db.sales.add({
      no,
      createdAt,
      lines: saleLines,
      total,
      method: req.method,
      customerId: req.customerId,
      received,
      change,
    });
    await db.journal.add({ createdAt, memo: `بيع ${no}`, lines: saleEntry(total, cost, req.method) });
    return { no, total, change };
  });
}

export interface ReceiveRequest {
  supplierId: number;
  lines: { productId: number; qty: number; cost: number }[];
  paid: boolean;
}

export async function receiveStock(req: ReceiveRequest): Promise<void> {
  if (req.lines.length === 0) throw new Error("أضف صنفاً واحداً على الأقل");
  const no = await nextNo("P");

  await db.transaction("rw", [db.products, db.suppliers, db.purchases, db.journal], async () => {
    const sup = await db.suppliers.get(req.supplierId);
    if (!sup) throw new Error("المورد غير موجود");

    const lines: PurchaseLine[] = [];
    for (const l of req.lines) {
      if (l.qty <= 0) throw new Error("الكمية يجب أن تكون أكبر من صفر");
      if (l.cost < 0) throw new Error("سعر التكلفة لا يمكن أن يكون سالباً");
      const p = await db.products.get(l.productId);
      if (!p) throw new Error("صنف غير موجود");
      const newCost = averageCost(p.stock, p.cost, l.qty, l.cost);
      await db.products.update(p.id!, { stock: round2(p.stock + l.qty), cost: newCost });
      lines.push({ productId: p.id!, name: p.name, qty: l.qty, cost: l.cost });
    }

    const total = round2(lines.reduce((s, l) => s + l.qty * l.cost, 0));
    const createdAt = Date.now();
    await db.purchases.add({
      no,
      createdAt,
      supplierId: sup.id!,
      supplierName: sup.name,
      lines,
      total,
      paid: req.paid,
    });
    await db.journal.add({ createdAt, memo: `شراء ${no}`, lines: purchaseEntry(total, req.paid) });
  });
}

export interface ProductInput {
  name: string;
  barcode: string;
  category: string;
  cost: number;
  price: number;
  stock: number;
  minStock: number;
}

const PALETTE = ["#2b65d9", "#d99a22", "#2fb58c", "#8a6fd6", "#d24a4a", "#0f766e", "#c2410c"];

export async function saveProduct(input: ProductInput, id?: number): Promise<void> {
  if (!input.name.trim()) throw new Error("اكتب اسم الصنف");
  if (input.price < 0 || input.cost < 0) throw new Error("الأسعار لا يمكن أن تكون سالبة");
  if (input.stock < 0) throw new Error("الكمية لا يمكن أن تكون سالبة");
  const data = {
    name: input.name.trim(),
    barcode: input.barcode.trim(),
    category: input.category.trim() || "عام",
    cost: round2(input.cost),
    price: round2(input.price),
    stock: round2(input.stock),
    minStock: Math.max(0, input.minStock),
  };
  if (!data.barcode) throw new Error("أدخل الباركود أو أنشئ رقماً فريداً");
  try {
    if (id) {
      await db.products.update(id, data);
    } else {
      const count = await db.products.count();
      const color: string = PALETTE[count % PALETTE.length];
      await db.products.add({ ...data, color } as Product);
    }
  } catch (e) {
    if (e instanceof Error && e.name === "ConstraintError") throw new Error("هذا الباركود مستخدم لصنف آخر");
    throw e;
  }
}

export async function saveCustomer(name: string, phone: string): Promise<void> {
  if (!name.trim()) throw new Error("اكتب اسم العميل");
  await db.customers.add({ name: name.trim(), phone: phone.trim() || "-", debt: 0 });
}

export async function collectDebt(customerId: number, amount: number): Promise<void> {
  if (amount <= 0) throw new Error("أدخل مبلغاً صحيحاً");
  await db.transaction("rw", [db.customers, db.payments, db.journal], async () => {
    const c = await db.customers.get(customerId);
    if (!c) throw new Error("العميل غير موجود");
    const paid = Math.min(round2(amount), c.debt);
    if (paid <= 0) throw new Error("لا يوجد دين لتسديده");
    await db.customers.update(c.id!, { debt: round2(c.debt - paid) });
    const createdAt = Date.now();
    await db.payments.add({ createdAt, customerId: c.id!, amount: paid });
    await db.journal.add({ createdAt, memo: `تسديد دين ${c.name}`, lines: debtPaymentEntry(paid) });
  });
}

export async function addExpense(title: string, amount: number): Promise<void> {
  if (!title.trim()) throw new Error("اكتب وصف المصروف");
  if (amount <= 0) throw new Error("أدخل مبلغاً صحيحاً");
  await db.transaction("rw", [db.expenses, db.journal], async () => {
    const createdAt = Date.now();
    const value = round2(amount);
    await db.expenses.add({ createdAt, title: title.trim(), amount: value });
    await db.journal.add({ createdAt, memo: `مصروف: ${title.trim()}`, lines: expenseEntry(value) });
  });
}

export async function openShift(opening: number): Promise<void> {
  if (opening < 0) throw new Error("الرصيد الافتتاحي لا يمكن أن يكون سالباً");
  await db.transaction("rw", db.shifts, async () => {
    const open = await db.shifts.filter((s) => s.closedAt === undefined).first();
    if (open) throw new Error("توجد وردية مفتوحة بالفعل");
    await db.shifts.add({ openedAt: Date.now(), opening: round2(opening) });
  });
}

/** Expected cash in the drawer for the open shift, from its opening balance, cash sales and expenses. */
export async function shiftExpectedCash(shift: { openedAt: number; opening: number }): Promise<number> {
  const sales = await db.sales.where("createdAt").aboveOrEqual(shift.openedAt).toArray();
  const expenses = await db.expenses.where("createdAt").aboveOrEqual(shift.openedAt).toArray();
  const cashSales = sales.filter((s) => s.method === "cash").reduce((a, s) => a + s.total, 0);
  const cashExpenses = expenses.reduce((a, e) => a + e.amount, 0);
  return expectedCash(shift.opening, cashSales, cashExpenses);
}

export async function closeShift(counted: number): Promise<void> {
  await db.transaction("rw", db.shifts, async () => {
    const open = await db.shifts.filter((s) => s.closedAt === undefined).first();
    if (!open) throw new Error("لا توجد وردية مفتوحة");
    const expected = await shiftExpectedCash(open);
    await db.shifts.update(open.id!, { closedAt: Date.now(), expected, counted: round2(counted) });
  });
}

/** Deletes every record. Used to reset the app for a fresh start. */
export async function resetAll(): Promise<void> {
  await db.transaction("rw", db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
}
