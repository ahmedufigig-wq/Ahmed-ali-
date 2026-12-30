import { useEffect, useState, type ReactNode } from "react";
import type { Customer, PayMethod, Product, Shift, Supplier } from "./db";
import {
  addExpense,
  closeShift,
  collectDebt,
  completeSale,
  openShift,
  receiveStock,
  resetAll,
  saveCustomer,
  saveProduct,
  shiftExpectedCash,
} from "./actions";
import { cashDifference, cartTotal, changeDue, round2 } from "./calc";
import { CartPanel, resolveCart, type CartLine } from "./views";
import { errorText, fmt, Sheet, toast } from "./ui";
import { seedIfEmpty } from "./seed";

export type SheetState =
  | null
  | { k: "cart" }
  | { k: "pay" }
  | { k: "product"; id?: number }
  | { k: "customer" }
  | { k: "receive" }
  | { k: "debt"; id: number }
  | { k: "expense" }
  | { k: "openShift" }
  | { k: "closeShift" }
  | { k: "reset" };

export interface SheetData {
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  cart: CartLine[];
  setCart: (f: (prev: CartLine[]) => CartLine[]) => void;
  openShift: Shift | null;
}

interface Props extends SheetData {
  sheet: NonNullable<SheetState>;
  go: (s: SheetState) => void;
  close: () => void;
}

export function SheetHost(props: Props) {
  const { sheet, close } = props;
  const wrap = (title: string, body: ReactNode) => (
    <Sheet title={title} onClose={close}>
      {body}
    </Sheet>
  );

  switch (sheet.k) {
    case "cart":
      return wrap(
        "السلة",
        <CartPanel lines={resolveCart(props.cart, props.products)} setCart={props.setCart} go={props.go} />,
      );
    case "pay":
      return wrap("الدفع", <PaySheet {...props} />);
    case "product":
      return wrap(sheet.id ? "تعديل الصنف" : "صنف جديد", <ProductSheet {...props} id={sheet.id} />);
    case "customer":
      return wrap("عميل جديد", <CustomerSheet close={close} />);
    case "receive":
      return wrap("استلام بضاعة", <ReceiveSheet {...props} />);
    case "debt":
      return wrap("تسديد دين", <DebtSheet {...props} id={sheet.id} />);
    case "expense":
      return wrap("تسجيل مصروف", <ExpenseSheet close={close} />);
    case "openShift":
      return wrap("فتح وردية", <OpenShiftSheet close={close} />);
    case "closeShift":
      return wrap("إغلاق الوردية", <CloseShiftSheet close={close} shift={props.openShift} />);
    case "reset":
      return wrap("حذف كل البيانات", <ResetSheet close={close} />);
  }
}

function Err({ text }: { text: string | null }) {
  return text ? <div className="form-error">{text}</div> : null;
}

/* ---------- Payment ---------- */
function PaySheet({ cart, products, customers, setCart, close }: Props) {
  const lines = resolveCart(cart, products);
  const total = cartTotal(lines.map((l) => ({ price: l.product.price, qty: l.qty })));
  const [method, setMethod] = useState<PayMethod>("cash");
  const [received, setReceived] = useState(String(Math.ceil(total)));
  const [customerId, setCustomerId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const receivedNum = Number(received) || 0;
  const change = method === "cash" ? changeDue(receivedNum, total) : 0;
  const short = method === "cash" && receivedNum < total;

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const res = await completeSale({
        lines: cart.map((l) => ({ productId: l.productId, qty: l.qty })),
        method,
        customerId: customerId ? Number(customerId) : undefined,
        received: method === "cash" ? receivedNum : undefined,
      });
      setCart(() => []);
      close();
      toast(`تم تسجيل البيع ${res.no}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="bigamt num">{fmt(total)} ر.س</div>
      <div className="methods" role="group" aria-label="طريقة الدفع">
        {(["cash", "card", "credit"] as const).map((m) => (
          <button key={m} aria-pressed={method === m} onClick={() => setMethod(m)}>
            {m === "cash" ? "نقد" : m === "card" ? "بطاقة" : "آجل"}
          </button>
        ))}
      </div>

      {method === "cash" && (
        <>
          <div className="field">
            <span>المبلغ المستلم</span>
            <input className="num" inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} />
          </div>
          <div className="kv">
            <span>الباقي للعميل</span>
            <b className="num" style={{ color: short ? "var(--red)" : undefined }}>
              {fmt(change)}
            </b>
          </div>
        </>
      )}

      {method === "credit" && (
        <div className="field">
          <span>العميل (إلزامي للبيع الآجل)</span>
          <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">اختر عميلاً</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <Err text={error} />
      <button className="btn" style={{ marginTop: 14 }} disabled={busy || short || lines.length === 0} onClick={confirm}>
        {busy ? "جارٍ التسجيل..." : "تأكيد الدفع"}
      </button>
      {short && <p className="small" style={{ color: "var(--red)" }}>المبلغ المستلم أقل من الإجمالي</p>}
    </>
  );
}

/* ---------- Product ---------- */
function ProductSheet({ products, id, close }: Props & { id?: number }) {
  const existing = id ? products.find((p) => p.id === id) : undefined;
  const [name, setName] = useState(existing?.name ?? "");
  const [barcode, setBarcode] = useState(existing?.barcode ?? String(Date.now()).slice(-8));
  const [category, setCategory] = useState(existing?.category ?? "عام");
  const [cost, setCost] = useState(String(existing?.cost ?? ""));
  const [price, setPrice] = useState(String(existing?.price ?? ""));
  const [stock, setStock] = useState(String(existing?.stock ?? "0"));
  const [minStock, setMinStock] = useState(String(existing?.minStock ?? "5"));
  const [error, setError] = useState<string | null>(null);

  const p = Number(price) || 0;
  const c = Number(cost) || 0;
  const margin = p > 0 ? Math.round(((p - c) / p) * 100) : null;

  async function save() {
    setError(null);
    try {
      await saveProduct(
        {
          name,
          barcode,
          category,
          cost: c,
          price: p,
          stock: Number(stock) || 0,
          minStock: Number(minStock) || 0,
        },
        id,
      );
      close();
      toast("تم حفظ الصنف");
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <>
      <div className="field">
        <span>اسم الصنف</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field-row">
        <div className="field">
          <span>الباركود</span>
          <input className="num" value={barcode} onChange={(e) => setBarcode(e.target.value)} inputMode="numeric" />
        </div>
        <div className="field">
          <span>الفئة</span>
          <input value={category} onChange={(e) => setCategory(e.target.value)} />
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <span>سعر التكلفة</span>
          <input className="num" value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" />
        </div>
        <div className="field">
          <span>سعر البيع (شامل الضريبة)</span>
          <input className="num" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" />
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <span>الكمية الحالية</span>
          <input className="num" value={stock} onChange={(e) => setStock(e.target.value)} inputMode="numeric" />
        </div>
        <div className="field">
          <span>حد إعادة الطلب</span>
          <input className="num" value={minStock} onChange={(e) => setMinStock(e.target.value)} inputMode="numeric" />
        </div>
      </div>
      <div className="kv">
        <span>هامش الربح</span>
        <b className="num">{margin === null ? "-" : `${margin}%`}</b>
      </div>
      <Err text={error} />
      <button className="btn" style={{ marginTop: 14 }} onClick={save}>
        حفظ
      </button>
    </>
  );
}

/* ---------- Customer ---------- */
function CustomerSheet({ close }: { close: () => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setError(null);
    try {
      await saveCustomer(name, phone);
      close();
      toast("تمت إضافة العميل");
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <>
      <div className="field">
        <span>الاسم</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم العميل" />
      </div>
      <div className="field">
        <span>رقم الهاتف</span>
        <input className="num" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
      </div>
      <Err text={error} />
      <button className="btn" style={{ marginTop: 14 }} onClick={save}>
        حفظ العميل
      </button>
    </>
  );
}

/* ---------- Receive stock ---------- */
interface Row {
  productId: string;
  qty: string;
  cost: string;
}

function ReceiveSheet({ products, suppliers, close }: Props) {
  const [supplierId, setSupplierId] = useState(String(suppliers[0]?.id ?? ""));
  const [paid, setPaid] = useState(false);
  const [rows, setRows] = useState<Row[]>([{ productId: String(products[0]?.id ?? ""), qty: "1", cost: String(products[0]?.cost ?? 0) }]);
  const [error, setError] = useState<string | null>(null);

  const total = round2(rows.reduce((s, r) => s + (Number(r.qty) || 0) * (Number(r.cost) || 0), 0));

  function update(i: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }
  function pickProduct(i: number, productId: string) {
    const p = products.find((x) => x.id === Number(productId));
    update(i, { productId, cost: String(p?.cost ?? 0) });
  }

  async function save() {
    setError(null);
    try {
      await receiveStock({
        supplierId: Number(supplierId),
        paid,
        lines: rows.map((r) => ({ productId: Number(r.productId), qty: Number(r.qty) || 0, cost: Number(r.cost) || 0 })),
      });
      close();
      toast("تم استلام البضاعة وتحديث المخزون");
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <>
      <div className="field">
        <span>المورد</span>
        <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {rows.map((r, i) => (
        <div className="lines-form" key={i}>
          <select value={r.productId} onChange={(e) => pickProduct(i, e.target.value)} aria-label="الصنف">
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <input className="num" inputMode="numeric" value={r.qty} onChange={(e) => update(i, { qty: e.target.value })} aria-label="الكمية" />
          <input className="num" inputMode="decimal" value={r.cost} onChange={(e) => update(i, { cost: e.target.value })} aria-label="التكلفة" />
        </div>
      ))}
      <button className="btn ghost" onClick={() => setRows((prev) => [...prev, { productId: String(products[0]?.id ?? ""), qty: "1", cost: "0" }])}>
        + إضافة صنف
      </button>

      <div className="kv" style={{ marginTop: 12 }}>
        <span>إجمالي الفاتورة</span>
        <b className="num">{fmt(total)} ر.س</b>
      </div>
      <label className="kv" style={{ cursor: "pointer" }}>
        <span>مدفوعة الآن</span>
        <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
      </label>
      <Err text={error} />
      <button className="btn" style={{ marginTop: 14 }} onClick={save}>
        تسجيل الاستلام
      </button>
    </>
  );
}

/* ---------- Debt ---------- */
function DebtSheet({ customers, id, close }: Props & { id: number }) {
  const c = customers.find((x) => x.id === id);
  const [amount, setAmount] = useState(String(c?.debt ?? 0));
  const [error, setError] = useState<string | null>(null);
  if (!c) return <div className="empty">العميل غير موجود</div>;
  async function save() {
    setError(null);
    try {
      await collectDebt(c!.id!, Number(amount) || 0);
      close();
      toast("تم تسجيل التسديد");
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <>
      <div className="kv">
        <span>العميل</span>
        <b>{c.name}</b>
      </div>
      <div className="kv">
        <span>الدين الحالي</span>
        <b className="num" style={{ color: "var(--red)" }}>
          {fmt(c.debt)}
        </b>
      </div>
      <div className="field" style={{ marginTop: 12 }}>
        <span>المبلغ المسدَّد</span>
        <input className="num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <Err text={error} />
      <button className="btn" onClick={save}>
        تسجيل التسديد
      </button>
    </>
  );
}

/* ---------- Expense ---------- */
function ExpenseSheet({ close }: { close: () => void }) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setError(null);
    try {
      await addExpense(title, Number(amount) || 0);
      close();
      toast("تم تسجيل المصروف");
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <>
      <div className="field">
        <span>الوصف</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: كهرباء" />
      </div>
      <div className="field">
        <span>المبلغ (يُدفع من الصندوق)</span>
        <input className="num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <Err text={error} />
      <button className="btn" style={{ marginTop: 14 }} onClick={save}>
        حفظ المصروف
      </button>
    </>
  );
}

/* ---------- Shift ---------- */
function OpenShiftSheet({ close }: { close: () => void }) {
  const [opening, setOpening] = useState("0");
  const [error, setError] = useState<string | null>(null);
  async function save() {
    setError(null);
    try {
      await openShift(Number(opening) || 0);
      close();
      toast("تم فتح الوردية");
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <>
      <div className="field">
        <span>رصيد الصندوق عند الفتح</span>
        <input className="num" inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} />
      </div>
      <Err text={error} />
      <button className="btn" style={{ marginTop: 14 }} onClick={save}>
        فتح الوردية
      </button>
    </>
  );
}

function CloseShiftSheet({ shift, close }: { shift: Shift | null; close: () => void }) {
  const [expected, setExpected] = useState<number | null>(null);
  const [counted, setCounted] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!shift) return;
    shiftExpectedCash(shift).then((v) => {
      setExpected(v);
      setCounted(v.toFixed(2));
    });
  }, [shift]);

  if (!shift) return <div className="empty">لا توجد وردية مفتوحة</div>;
  const diff = expected === null ? 0 : cashDifference(Number(counted) || 0, expected);

  async function save() {
    setError(null);
    try {
      await closeShift(Number(counted) || 0);
      close();
      toast("تم إغلاق الوردية");
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <>
      <div className="kv">
        <span>النقد المتوقع في الدرج</span>
        <b className="num">{expected === null ? "..." : fmt(expected)} ر.س</b>
      </div>
      <div className="field" style={{ marginTop: 12 }}>
        <span>النقد المعدود فعلياً</span>
        <input className="num" inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} />
      </div>
      <div className="kv">
        <span>الفرق</span>
        <b className={`num ${Math.abs(diff) < 0.005 ? "pos" : "neg"}`}>
          {diff >= 0 ? "+" : "-"}
          {fmt(Math.abs(diff))}
        </b>
      </div>
      <p className="small muted">
        {Math.abs(diff) < 0.005 ? "الجرد مطابق." : diff < 0 ? "يوجد عجز في النقد، راجعه قبل الإغلاق." : "يوجد فائض في النقد، راجعه قبل الإغلاق."}
      </p>
      <Err text={error} />
      <button className="btn" style={{ marginTop: 12 }} onClick={save}>
        إغلاق الوردية
      </button>
    </>
  );
}

/* ---------- Reset ---------- */
function ResetSheet({ close }: { close: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function reset() {
    setError(null);
    try {
      await resetAll();
      await seedIfEmpty();
      close();
      toast("تم حذف البيانات وإعادة البيانات التجريبية");
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <>
      <p className="small">
        سيتم حذف كل الأصناف والعملاء والمبيعات والمشتريات والقيود نهائياً. لا يمكن التراجع عن هذا الإجراء.
      </p>
      <div className="field">
        <span>اكتب كلمة "حذف" للتأكيد</span>
        <input value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      <Err text={error} />
      <button className="btn danger" disabled={text.trim() !== "حذف"} onClick={reset}>
        حذف كل البيانات
      </button>
    </>
  );
}
