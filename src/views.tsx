import { useMemo, useState, type KeyboardEvent } from "react";
import type { Customer, JournalEntry, Expense, Product, Purchase, Sale, Shift, Supplier } from "./db";
import { cartTotal, isBalanced, stockStatus, trialBalance, round2, splitVat } from "./calc";
import { fmt, Icon, toast } from "./ui";
import type { SheetState } from "./sheets";

export interface CartLine {
  productId: number;
  qty: number;
}

export function resolveCart(cart: CartLine[], products: Product[]) {
  return cart.flatMap((l) => {
    const product = products.find((p) => p.id === l.productId);
    return product ? [{ product, qty: l.qty }] : [];
  });
}

export function cartCount(cart: CartLine[]): number {
  return cart.reduce((s, l) => s + l.qty, 0);
}

type Go = (s: SheetState) => void;

/* ---------- Point of sale ---------- */
export function Pos({
  products,
  cart,
  setCart,
  shiftOpen,
  go,
}: {
  products: Product[];
  cart: CartLine[];
  setCart: (f: (prev: CartLine[]) => CartLine[]) => void;
  shiftOpen: boolean;
  go: Go;
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("الكل");
  const cats = ["الكل", ...Array.from(new Set(products.map((p) => p.category)))];
  const list = products.filter(
    (p) => (cat === "الكل" || p.category === cat) && (p.name.includes(q) || p.barcode.includes(q)),
  );
  const lines = resolveCart(cart, products);

  function addOne(p: Product) {
    const have = cart.find((l) => l.productId === p.id)?.qty ?? 0;
    if (have + 1 > p.stock) return toast("لا يوجد مخزون كافٍ لهذا الصنف");
    setCart((prev) =>
      prev.some((l) => l.productId === p.id)
        ? prev.map((l) => (l.productId === p.id ? { ...l, qty: l.qty + 1 } : l))
        : [...prev, { productId: p.id!, qty: 1 }],
    );
  }

  function onSearchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    const exact = products.find((p) => p.barcode === q.trim());
    if (exact) {
      addOne(exact);
      setQ("");
    }
  }

  return (
    <>
      <header className="top">
        <div>
          <div className="hi">نقطة البيع</div>
          <h1>البيع</h1>
        </div>
        <div className="row-actions">
          {shiftOpen ? (
            <span className="shiftchip">الوردية مفتوحة</span>
          ) : (
            <button className="pill-btn" onClick={() => go({ k: "openShift" })}>
              <Icon name="clock" size={16} /> فتح وردية
            </button>
          )}
        </div>
      </header>

      <label className="search">
        <Icon name="search" />
        <input
          type="search"
          placeholder="ابحث بالاسم أو امسح الباركود ثم Enter"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onSearchKey}
          aria-label="بحث"
        />
      </label>

      <div className="chips" role="group" aria-label="الفئات">
        {cats.map((c) => (
          <button key={c} className="chip" aria-pressed={c === cat} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>

      <div className="pos-grid">
        <div>
          {list.length === 0 ? (
            <div className="empty card">لا توجد أصناف مطابقة</div>
          ) : (
            <div className="products">
              {list.map((p) => {
                const inCart = cart.find((l) => l.productId === p.id)?.qty ?? 0;
                const out = p.stock <= 0;
                return (
                  <button
                    key={p.id}
                    className={`pcard ${out ? "out" : ""}`}
                    disabled={out}
                    onClick={() => addOne(p)}
                    aria-label={`إضافة ${p.name}`}
                  >
                    {inCart > 0 && <span className="qty num">{inCart}</span>}
                    <span className="sw" style={{ background: p.color }}>
                      {p.name.slice(0, 1)}
                    </span>
                    <b>{p.name}</b>
                    <span className="pr">
                      <span className="num">{fmt(p.price)}</span>
                      <span className="stock">{out ? "نفد" : `المتوفر ${p.stock}`}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <aside className="cart side">
          <CartPanel lines={lines} setCart={setCart} go={go} />
        </aside>
      </div>

      {lines.length > 0 && (
        <div className="cartbar mobile-only">
          <span>
            <span className="num">{cartCount(cart)}</span> قطعة
          </span>
          <button className="cartbar-open" onClick={() => go({ k: "cart" })}>
            عرض السلة <span className="num">{fmt(cartTotal(lines.map((l) => ({ price: l.product.price, qty: l.qty }))))}</span>
          </button>
        </div>
      )}
    </>
  );
}

export function CartPanel({
  lines,
  setCart,
  go,
}: {
  lines: { product: Product; qty: number }[];
  setCart: (f: (prev: CartLine[]) => CartLine[]) => void;
  go: Go;
}) {
  if (lines.length === 0) {
    return (
      <>
        <h3>السلة</h3>
        <div className="empty">اضغط على صنف لإضافته، أو امسح الباركود.</div>
      </>
    );
  }
  const total = cartTotal(lines.map((l) => ({ price: l.product.price, qty: l.qty })));
  const vat = splitVat(total).vat;

  function change(productId: number, delta: number, stock: number) {
    if (delta > 0 && stock < 1) return toast("لا يوجد مخزون كافٍ");
    setCart((prev) =>
      prev
        .map((l) => (l.productId === productId ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0),
    );
  }

  return (
    <>
      <h3>
        السلة <span className="tag t-blue">{lines.reduce((s, l) => s + l.qty, 0)} قطعة</span>
      </h3>
      {lines.map((l) => (
        <div className="cline" key={l.product.id}>
          <b>{l.product.name}</b>
          <span className="p num">{fmt(l.product.price * l.qty)}</span>
          <div className="qtyctl">
            <button onClick={() => change(l.product.id!, -1, 0)} aria-label="إنقاص">
              −
            </button>
            <span className="num">{l.qty}</span>
            <button
              onClick={() => change(l.product.id!, 1, l.product.stock - l.qty)}
              aria-label="زيادة"
            >
              +
            </button>
          </div>
          <span className="small muted num">
            {fmt(l.product.price)} × {l.qty}
          </span>
        </div>
      ))}
      <div className="sum">
        <div>
          <span>الضريبة 15% (مضمنة)</span>
          <b className="num">{fmt(vat)}</b>
        </div>
        <div className="grand">
          <span>الإجمالي</span>
          <span className="num">{fmt(total)} ر.س</span>
        </div>
      </div>
      <button className="btn" style={{ marginTop: 12 }} onClick={() => go({ k: "pay" })}>
        الدفع
      </button>
      <button className="btn ghost" style={{ marginTop: 8 }} onClick={() => setCart(() => [])}>
        تفريغ السلة
      </button>
    </>
  );
}

/* ---------- Inventory ---------- */
export function Inventory({ products, go }: { products: Product[]; go: Go }) {
  const [filter, setFilter] = useState<"الكل" | "منخفض" | "نفد">("الكل");
  const [q, setQ] = useState("");
  const low = products.filter((p) => stockStatus(p.stock, p.minStock) === "low").length;
  const out = products.filter((p) => p.stock <= 0).length;
  const value = round2(products.reduce((s, p) => s + p.stock * p.cost, 0));
  const list = products.filter((p) => {
    const st = stockStatus(p.stock, p.minStock);
    const byFilter = filter === "الكل" || (filter === "منخفض" ? st === "low" : st === "out");
    return byFilter && (p.name.includes(q) || p.barcode.includes(q));
  });

  return (
    <>
      <header className="top">
        <div>
          <div className="hi">إدارة الأصناف</div>
          <h1>المخزون</h1>
        </div>
        <button className="pill-btn primary" onClick={() => go({ k: "product" })}>
          <Icon name="plus" size={16} /> صنف جديد
        </button>
      </header>

      <div className="grid-kpi">
        <div className="card kpi">
          <div className="lbl">عدد الأصناف</div>
          <div className="val num">{products.length}</div>
        </div>
        <div className="card kpi">
          <div className="lbl">قيمة المخزون بالتكلفة</div>
          <div className="val num">
            {fmt(value)} <small>ر.س</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="lbl">منخفض</div>
          <div className="val num" style={{ color: "var(--gold)" }}>
            {low}
          </div>
        </div>
        <div className="card kpi">
          <div className="lbl">نفد</div>
          <div className="val num" style={{ color: "var(--red)" }}>
            {out}
          </div>
        </div>
      </div>

      {low + out > 0 && (
        <div className="banner">
          <Icon name="clock" size={18} /> {low + out} أصناف تحتاج إعادة طلب
        </div>
      )}

      <label className="search">
        <Icon name="search" />
        <input type="search" placeholder="ابحث بالاسم أو الباركود" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث" />
      </label>
      <div className="chips" role="group" aria-label="الفلتر">
        {(["الكل", "منخفض", "نفد"] as const).map((f) => (
          <button key={f} className="chip" aria-pressed={f === filter} onClick={() => setFilter(f)}>
            {f}
          </button>
        ))}
      </div>

      <div className="list">
        {list.length === 0 && <div className="empty">لا توجد أصناف</div>}
        {list.map((p) => {
          const st = stockStatus(p.stock, p.minStock);
          const label = st === "out" ? "نفد" : st === "low" ? "منخفض" : "متوفر";
          const cls = st === "out" ? "t-bad" : st === "low" ? "t-warn" : "t-ok";
          return (
            <button key={p.id} className="item" onClick={() => go({ k: "product", id: p.id })}>
              <span className="badge num" style={{ background: p.color }}>
                {p.name.slice(0, 1)}
              </span>
              <span className="t">
                <b>{p.name}</b>
                <span className="num">
                  {p.barcode} · {p.category}
                </span>
                <br />
                <span className={`tag ${cls}`}>{label}</span>{" "}
                <span className="small muted">الحد الأدنى {p.minStock}</span>
              </span>
              <span className="v num">
                {p.stock}
                <small>بسعر {fmt(p.price)}</small>
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/* ---------- Customers ---------- */
export function Customers({ customers, go }: { customers: Customer[]; go: Go }) {
  const [q, setQ] = useState("");
  const list = customers.filter((c) => c.name.includes(q) || c.phone.includes(q));
  const total = round2(customers.reduce((s, c) => s + c.debt, 0));
  return (
    <>
      <header className="top">
        <div>
          <div className="hi">الديون والعملاء</div>
          <h1>العملاء</h1>
        </div>
        <button className="pill-btn primary" onClick={() => go({ k: "customer" })}>
          <Icon name="plus" size={16} /> عميل جديد
        </button>
      </header>
      <div className="grid-kpi">
        <div className="card kpi">
          <div className="lbl">إجمالي الديون عند العملاء</div>
          <div className="val num" style={{ color: "var(--red)" }}>
            {fmt(total)} <small>ر.س</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="lbl">العملاء المدينون</div>
          <div className="val num">{customers.filter((c) => c.debt > 0).length}</div>
        </div>
      </div>
      <label className="search" style={{ marginTop: 14 }}>
        <Icon name="search" />
        <input type="search" placeholder="ابحث بالاسم أو الهاتف" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث العملاء" />
      </label>
      <div className="list">
        {list.length === 0 && <div className="empty">لا يوجد عملاء</div>}
        {list.map((c) => (
          <div className="item" key={c.id}>
            <span className="badge" style={{ background: "var(--violet)" }}>
              {c.name.slice(0, 1)}
            </span>
            <span className="t">
              <b>{c.name}</b>
              <span className="num">{c.phone}</span>
            </span>
            <span className={`v num ${c.debt > 0 ? "neg" : "pos"}`}>
              {c.debt > 0 ? fmt(c.debt) : "صفر"}
              <small>{c.debt > 0 ? "عليه دين" : "لا دين"}</small>
            </span>
            {c.debt > 0 && (
              <button className="pill-btn" style={{ marginInlineStart: 6 }} onClick={() => go({ k: "debt", id: c.id! })}>
                تسديد
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------- Purchases ---------- */
export function Purchases({ purchases, suppliers, go }: { purchases: Purchase[]; suppliers: Supplier[]; go: Go }) {
  const unpaid = round2(purchases.filter((p) => !p.paid).reduce((s, p) => s + p.total, 0));
  const total = round2(purchases.reduce((s, p) => s + p.total, 0));
  return (
    <>
      <header className="top">
        <div>
          <div className="hi">الموردون والمستودع</div>
          <h1>المشتريات</h1>
        </div>
        <button className="pill-btn primary" onClick={() => go({ k: "receive" })} disabled={suppliers.length === 0}>
          <Icon name="plus" size={16} /> استلام بضاعة
        </button>
      </header>
      <div className="grid-kpi">
        <div className="card kpi">
          <div className="lbl">إجمالي المشتريات</div>
          <div className="val num">
            {fmt(total)} <small>ر.س</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="lbl">مستحق للموردين</div>
          <div className="val num" style={{ color: "var(--gold)" }}>
            {fmt(unpaid)} <small>ر.س</small>
          </div>
        </div>
      </div>
      <div className="sec">
        <h2>فواتير الشراء</h2>
      </div>
      <div className="list">
        {purchases.length === 0 && <div className="empty">لا توجد مشتريات بعد</div>}
        {purchases.map((p) => (
          <div className="item" key={p.id}>
            <span className="badge" style={{ background: "var(--blue)" }}>
              {p.no.slice(-2)}
            </span>
            <span className="t">
              <b>{p.supplierName}</b>
              <span className="num">
                {p.no} · {new Date(p.createdAt).toLocaleDateString("ar")}
              </span>
            </span>
            <span className="v num">
              {fmt(p.total)}
              <small>
                <span className={`tag ${p.paid ? "t-ok" : "t-warn"}`}>{p.paid ? "مدفوعة" : "مستحقة"}</span>
              </small>
            </span>
          </div>
        ))}
      </div>
      <p className="small muted" style={{ marginTop: 10 }}>
        عند الاستلام تُضاف الكميات للمخزون، ويُحدَّث متوسط التكلفة تلقائياً.
      </p>
    </>
  );
}

/* ---------- Reports ---------- */
export function Reports({
  sales,
  expenses,
  journal,
  openShift,
  go,
}: {
  sales: Sale[];
  expenses: Expense[];
  journal: JournalEntry[];
  openShift: Shift | null;
  go: Go;
}) {
  const todayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, []);

  const todaySales = sales.filter((s) => s.createdAt >= todayStart);
  const todayTotal = round2(todaySales.reduce((s, x) => s + x.total, 0));
  const todayCash = round2(todaySales.filter((s) => s.method === "cash").reduce((s, x) => s + x.total, 0));
  const todayCost = round2(todaySales.reduce((s, x) => s + x.lines.reduce((a, l) => a + l.cost * l.qty, 0), 0));
  const todayExpenses = round2(expenses.filter((e) => e.createdAt >= todayStart).reduce((s, e) => s + e.amount, 0));

  const week = Array.from({ length: 7 }, (_, i) => {
    const start = new Date(todayStart);
    start.setDate(start.getDate() - (6 - i));
    const end = start.getTime() + 86400000;
    const total = round2(sales.filter((s) => s.createdAt >= start.getTime() && s.createdAt < end).reduce((a, s) => a + s.total, 0));
    return { label: start.toLocaleDateString("ar", { weekday: "short" }), total };
  });
  const maxWeek = Math.max(...week.map((d) => d.total), 1);

  const soldByProduct = new Map<number, { name: string; qty: number }>();
  for (const s of sales) for (const l of s.lines) {
    const row = soldByProduct.get(l.productId) ?? { name: l.name, qty: 0 };
    row.qty += l.qty;
    soldByProduct.set(l.productId, row);
  }
  const top = [...soldByProduct.values()].sort((a, b) => b.qty - a.qty).slice(0, 5);
  const maxTop = Math.max(...top.map((t) => t.qty), 1);

  const tb = trialBalance(journal.flatMap((e) => e.lines));
  const tbDebit = round2(tb.reduce((s, r) => s + r.debit, 0));
  const tbCredit = round2(tb.reduce((s, r) => s + r.credit, 0));
  const balanced = isBalanced(journal.flatMap((e) => e.lines));

  return (
    <>
      <header className="top">
        <div>
          <div className="hi">{new Date().toLocaleDateString("ar", { dateStyle: "full" })}</div>
          <h1>التقارير</h1>
        </div>
      </header>

      <div className="grid-kpi">
        <div className="card kpi">
          <div className="lbl">مبيعات اليوم</div>
          <div className="val num">
            {fmt(todayTotal)} <small>ر.س</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="lbl">فواتير اليوم</div>
          <div className="val num">{todaySales.length}</div>
        </div>
        <div className="card kpi">
          <div className="lbl">ربح اليوم الإجمالي</div>
          <div className="val num pos">
            {fmt(round2(todayTotal - todayCost))} <small>ر.س</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="lbl">صافي بعد المصروفات</div>
          <div className="val num">
            {fmt(round2(todayTotal - todayCost - todayExpenses))} <small>ر.س</small>
          </div>
        </div>
      </div>

      <div className="sec">
        <h2>مبيعات آخر 7 أيام</h2>
      </div>
      <div className="card">
        <div className="bars">
          {week.map((d, i) => (
            <div key={i} className={i === 6 ? "today" : ""}>
              <span className="num small">{d.total ? fmt(d.total) : ""}</span>
              <i style={{ height: d.total ? (d.total / maxWeek) * 120 : 3, background: d.total ? undefined : "var(--line)" }} />
              {d.label}
            </div>
          ))}
        </div>
      </div>

      <div className="sec">
        <h2>الأكثر مبيعاً</h2>
      </div>
      <div className="card rank">
        {top.length === 0 && <div className="muted">لا توجد مبيعات بعد</div>}
        {top.map((t) => (
          <div key={t.name}>
            <span>{t.name}</span>
            <b>{t.qty} قطعة</b>
            <span className="track">
              <i style={{ width: `${(t.qty / maxTop) * 100}%` }} />
            </span>
          </div>
        ))}
      </div>

      <div className="sec">
        <h2>الوردية</h2>
      </div>
      <div className="card shiftcard">
        {openShift ? (
          <>
            <div className="kv">
              <span>رصيد أول الوردية</span>
              <b className="num">{fmt(openShift.opening)}</b>
            </div>
            <div className="kv">
              <span>مبيعات نقدية اليوم</span>
              <b className="num">{fmt(todayCash)}</b>
            </div>
            <button className="btn" style={{ marginTop: 12 }} onClick={() => go({ k: "closeShift" })}>
              جرد النقد وإغلاق الوردية
            </button>
          </>
        ) : (
          <>
            <div className="small">لا توجد وردية مفتوحة</div>
            <button className="btn" style={{ marginTop: 10 }} onClick={() => go({ k: "openShift" })}>
              فتح وردية جديدة
            </button>
          </>
        )}
      </div>

      <button className="btn ghost" style={{ marginTop: 12 }} onClick={() => go({ k: "expense" })}>
        تسجيل مصروف
      </button>

      <div className="sec">
        <h2>ميزان المراجعة</h2>
        <span className={`tag ${balanced ? "t-ok" : "t-bad"}`}>{balanced ? "متوازن" : "غير متوازن"}</span>
      </div>
      <div className="list">
        {tb.length === 0 && <div className="empty">لا توجد قيود بعد</div>}
        {tb.map((r) => (
          <div className="item" key={r.account}>
            <span className="t">
              <b>{r.account}</b>
            </span>
            <span className="v num">
              {r.debit ? fmt(r.debit) : "-"} / {r.credit ? fmt(r.credit) : "-"}
            </span>
          </div>
        ))}
        {tb.length > 0 && (
          <div className="item" style={{ fontWeight: 800 }}>
            <span className="t">الإجمالي (مدين / دائن)</span>
            <span className="v num">
              {fmt(tbDebit)} / {fmt(tbCredit)}
            </span>
          </div>
        )}
      </div>

      <div className="sec">
        <h2>آخر القيود</h2>
      </div>
      <div className="list">
        {journal.length === 0 && <div className="empty">لا توجد قيود</div>}
        {journal.slice(0, 6).map((e) => (
          <div className="item" key={e.id}>
            <span className="t">
              <b>{e.memo}</b>
              <span>{new Date(e.createdAt).toLocaleString("ar", { dateStyle: "short", timeStyle: "short" })}</span>
            </span>
            <span className="v num">{fmt(round2(e.lines.reduce((s, l) => s + l.debit, 0)))}</span>
          </div>
        ))}
      </div>

      <div style={{ marginTop: 24 }}>
        <button className="btn danger" onClick={() => go({ k: "reset" })}>
          <Icon name="trash" size={18} /> حذف كل البيانات
        </button>
      </div>
    </>
  );
}
