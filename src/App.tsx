import { useCallback, useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";
import { seedIfEmpty } from "./seed";
import { Icon } from "./ui";
import { Customers, Inventory, Pos, Purchases, Reports, cartCount, type CartLine } from "./views";
import { SheetHost, type SheetState } from "./sheets";

type TabId = "pos" | "inv" | "cust" | "buy" | "rep";

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: "pos", label: "البيع", icon: "pos" },
  { id: "inv", label: "المخزون", icon: "box" },
  { id: "cust", label: "العملاء", icon: "users" },
  { id: "buy", label: "المشتريات", icon: "truck" },
  { id: "rep", label: "التقارير", icon: "chart" },
];

export default function App() {
  const [tab, setTab] = useState<TabId>("pos");
  const [sheet, setSheet] = useState<SheetState>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    seedIfEmpty().catch(() => undefined);
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    const onToast = (e: Event) => {
      setMessage((e as CustomEvent<string>).detail);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(null), 2400);
    };
    window.addEventListener("toast", onToast);
    return () => {
      window.removeEventListener("toast", onToast);
      window.clearTimeout(timer);
    };
  }, []);

  const products = useLiveQuery(() => db.products.orderBy("name").toArray(), []) ?? [];
  const customers = useLiveQuery(() => db.customers.orderBy("name").toArray(), []) ?? [];
  const suppliers = useLiveQuery(() => db.suppliers.orderBy("name").toArray(), []) ?? [];
  const purchases = useLiveQuery(() => db.purchases.orderBy("createdAt").reverse().toArray(), []) ?? [];
  const sales = useLiveQuery(() => db.sales.orderBy("createdAt").reverse().toArray(), []) ?? [];
  const expenses = useLiveQuery(() => db.expenses.orderBy("createdAt").reverse().toArray(), []) ?? [];
  const journal = useLiveQuery(() => db.journal.orderBy("createdAt").reverse().toArray(), []) ?? [];
  const lastShift = useLiveQuery(() => db.shifts.orderBy("openedAt").reverse().first(), []);
  const openShift = lastShift && lastShift.closedAt === undefined ? lastShift : null;

  const close = useCallback(() => setSheet(null), []);

  // Drop cart lines for products that no longer exist.
  useEffect(() => {
    if (products.length === 0) return;
    setCart((prev) => prev.filter((l) => products.some((p) => p.id === l.productId)));
  }, [products]);

  const count = cartCount(cart);

  return (
    <div className="shell">
      <nav className="tabbar" aria-label="التنقل">
        <div className="brandrow">
          <span className="logo">م</span>
          محلات
        </div>
        {TABS.map((t) => (
          <button key={t.id} className="tab" aria-current={tab === t.id ? "page" : undefined} onClick={() => setTab(t.id)}>
            <span className="ico">
              <Icon name={t.icon} size={20} />
              {t.id === "pos" && count > 0 && <span className="badge-count num">{count}</span>}
            </span>
            {t.label}
          </button>
        ))}
      </nav>

      <main className="content" aria-live="polite">
        {tab === "pos" && (
          <Pos products={products} cart={cart} setCart={setCart} shiftOpen={!!openShift} go={setSheet} />
        )}
        {tab === "inv" && <Inventory products={products} go={setSheet} />}
        {tab === "cust" && <Customers customers={customers} go={setSheet} />}
        {tab === "buy" && <Purchases purchases={purchases} suppliers={suppliers} go={setSheet} />}
        {tab === "rep" && (
          <Reports
            sales={sales}
            expenses={expenses}
            journal={journal}
            openShift={openShift}
            go={setSheet}
          />
        )}
      </main>

      {sheet && (
        <SheetHost
          sheet={sheet}
          go={setSheet}
          close={close}
          products={products}
          customers={customers}
          suppliers={suppliers}
          cart={cart}
          setCart={setCart}
          openShift={openShift}
        />
      )}

      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </div>
  );
}
