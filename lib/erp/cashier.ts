// Cashier portal: a till-side role tied to one store. Cashiers look customers up by phone,
// add new ones, update their details, and ring up sales at their store's counter.

import type { ErpData, User } from "@/lib/types";

/** pages a cashier may open (inside /cashier) */
export function cashierAllowed(path: string) {
  return path === "" || path === "/" || path === "/pos";
}

/** the demo cashier, at the Downtown Toronto store */
export const DEMO_CASHIER: User = {
  id: "u-cashier1",
  name: "Emma Wilson",
  email: "cashier@erp.com",
  password: "cashier123",
  role: "cashier",
  active: true,
  sections: ["grocery", "bright-idea", "raw-material"],
  monthlySalesTarget: 0,
  weeklyTaskTarget: 0,
  storeId: "store-s01",
};

/** adds the demo cashier if there isn't one yet (and the email is free) */
export function ensureDemoCashier(d: ErpData) {
  if (d.users.some((u) => u.role === "cashier" || u.email.toLowerCase() === DEMO_CASHIER.email)) return;
  const storeId = d.erp.records.store?.some((s) => s.id === DEMO_CASHIER.storeId)
    ? DEMO_CASHIER.storeId
    : (d.erp.records.store?.[0]?.id as string | undefined);
  d.users.push({ ...DEMO_CASHIER, sections: [...DEMO_CASHIER.sections], storeId });
}

/** "Today", "Tomorrow", "in 12 days" */
export const whenLabel = (days: number) =>
  days === 0 ? "Today" : days === 1 ? "Tomorrow" : `in ${days} days`;
