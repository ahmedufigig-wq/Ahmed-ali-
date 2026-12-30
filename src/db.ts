import Dexie, { type Table } from "dexie";

/* ---------- Records ---------- */
export interface Product {
  id?: number;
  name: string;
  barcode: string;
  category: string;
  cost: number;   // تكلفة الوحدة (متوسط مرجح)
  price: number;  // سعر البيع شامل الضريبة
  stock: number;
  minStock: number;
  color: string;
}

export interface Customer {
  id?: number;
  name: string;
  phone: string;
  debt: number;
}

export interface Supplier {
  id?: number;
  name: string;
}

export interface SaleLine {
  productId: number;
  name: string;
  qty: number;
  price: number;
  cost: number;
}

export type PayMethod = "cash" | "card" | "credit";

export interface Sale {
  id?: number;
  no: string;
  createdAt: number;
  lines: SaleLine[];
  total: number;
  method: PayMethod;
  customerId?: number;
  received: number;
  change: number;
}

export interface PurchaseLine {
  productId: number;
  name: string;
  qty: number;
  cost: number;
}

export interface Purchase {
  id?: number;
  no: string;
  createdAt: number;
  supplierId: number;
  supplierName: string;
  lines: PurchaseLine[];
  total: number;
  paid: boolean;
}

export interface Expense {
  id?: number;
  createdAt: number;
  title: string;
  amount: number;
}

export interface DebtPayment {
  id?: number;
  createdAt: number;
  customerId: number;
  amount: number;
}

export interface Shift {
  id?: number;
  openedAt: number;
  closedAt?: number;
  opening: number;
  expected?: number;
  counted?: number;
}

export interface JournalLine {
  account: string;
  debit: number;
  credit: number;
}

export interface JournalEntry {
  id?: number;
  createdAt: number;
  memo: string;
  lines: JournalLine[];
}

export interface Meta {
  key: string;
  value: number | boolean;
}

/* ---------- Database ---------- */
class ShopDB extends Dexie {
  products!: Table<Product, number>;
  customers!: Table<Customer, number>;
  suppliers!: Table<Supplier, number>;
  sales!: Table<Sale, number>;
  purchases!: Table<Purchase, number>;
  expenses!: Table<Expense, number>;
  payments!: Table<DebtPayment, number>;
  shifts!: Table<Shift, number>;
  journal!: Table<JournalEntry, number>;
  meta!: Table<Meta, string>;

  constructor() {
    super("mahalat");
    this.version(1).stores({
      products: "++id, &barcode, name, category",
      customers: "++id, name",
      suppliers: "++id, name",
      sales: "++id, no, createdAt, customerId",
      purchases: "++id, no, createdAt, supplierId",
      expenses: "++id, createdAt",
      payments: "++id, customerId, createdAt",
      shifts: "++id, openedAt",
      journal: "++id, createdAt",
      meta: "key",
    });
  }
}

export const db = new ShopDB();

/** Sequential document numbers such as S-1001 and P-1001. */
export async function nextNo(prefix: "S" | "P"): Promise<string> {
  return db.transaction("rw", db.meta, async () => {
    const row = await db.meta.get(`seq-${prefix}`);
    const value = (typeof row?.value === "number" ? row.value : 1000) + 1;
    await db.meta.put({ key: `seq-${prefix}`, value });
    return `${prefix}-${value}`;
  });
}
