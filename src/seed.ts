import { db } from "./db";

/**
 * Adds a few example products and customers the first time the app opens,
 * so the screens are not empty. Example data can be removed from the Reports screen.
 */
export async function seedIfEmpty(): Promise<void> {
  const flag = await db.meta.get("seeded");
  if (flag?.value === true) return;
  const count = await db.products.count();
  if (count > 0) {
    await db.meta.put({ key: "seeded", value: true });
    return;
  }
  await db.transaction("rw", [db.products, db.customers, db.suppliers, db.meta], async () => {
    await db.products.bulkAdd([
      { name: "ماء معدني 1.5 لتر", barcode: "6221001", category: "مشروبات", cost: 1.6, price: 2.5, stock: 48, minStock: 12, color: "#2b65d9" },
      { name: "شيبس بالملح الكبير", barcode: "6221002", category: "سناكس", cost: 2, price: 3, stock: 6, minStock: 10, color: "#d99a22" },
      { name: "حليب طويل الأجل 1 لتر", barcode: "6221003", category: "ألبان", cost: 4.8, price: 6.5, stock: 24, minStock: 8, color: "#2fb58c" },
      { name: "أرز بسمتي 5 كغ", barcode: "6221004", category: "مواد غذائية", cost: 29, price: 38, stock: 9, minStock: 5, color: "#8a6fd6" },
      { name: "صابون سائل 500 مل", barcode: "6221005", category: "منظفات", cost: 7.5, price: 12, stock: 0, minStock: 4, color: "#d24a4a" },
      { name: "بطاريات AA (4 حبات)", barcode: "6221006", category: "إلكترونيات", cost: 5.2, price: 9, stock: 15, minStock: 5, color: "#0f766e" },
      { name: "قهوة مطحونة 250 غ", barcode: "6221007", category: "مواد غذائية", cost: 15, price: 22, stock: 4, minStock: 6, color: "#8a6fd6" },
      { name: "عصير برتقال 1 لتر", barcode: "6221008", category: "مشروبات", cost: 4.5, price: 7, stock: 30, minStock: 10, color: "#2b65d9" },
    ]);
    await db.customers.bulkAdd([
      { name: "أبو سالم", phone: "777 000 111", debt: 0 },
      { name: "مريم الحكيمي", phone: "733 222 444", debt: 0 },
      { name: "متجر الحي الشرقي", phone: "711 555 909", debt: 0 },
    ]);
    await db.suppliers.bulkAdd([
      { name: "شركة الألبان الوطنية" },
      { name: "موزع المشروبات الحديث" },
      { name: "مستودع الغذاء بالجملة" },
    ]);
    await db.meta.put({ key: "seeded", value: true });
  });
}
