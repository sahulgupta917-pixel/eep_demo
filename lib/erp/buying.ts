// Buying analytics for the warehouse / wholesale dashboard: buying trends, purchase order tracking,
// and seasonal buying and pricing patterns.

import type { ErpData, PurchaseOrder } from "../types";
import { isoDate } from "../utils";
import { poOverdue, poValue } from "../perf";
import { monthBook } from "./trends";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const key = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, "0")}`;

/** the last 12 months: stock bought (cost of goods) and purchase orders raised */
export function buyingTrend(d: ErpData, now = new Date()) {
  const book = monthBook(d);
  return Array.from({ length: 12 }, (_, i) => {
    const t = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    const k = key(t.getFullYear(), t.getMonth());
    const pos = d.purchaseOrders.filter((p) => p.createdOn.startsWith(k) && p.status !== "cancelled");
    return {
      key: k,
      month: `${MONTHS[t.getMonth()]} ${String(t.getFullYear()).slice(2)}${i === 11 ? " (so far)" : ""}`,
      buying: Math.round(book.month(k).cost),
      poValue: Math.round(pos.reduce((s, p) => s + poValue(p), 0)),
      pos: pos.length,
    };
  });
}

/**
 * Each calendar month against the average month over the last three full years:
 * how much is bought (index 100 = an average month) and the gross margin (pricing).
 */
export function seasonality(d: ErpData, now = new Date()) {
  const book = monthBook(d);
  const years = [1, 2, 3].map((n) => now.getFullYear() - n);
  const rows = MONTHS.map((label, m) => {
    let cost = 0,
      sales = 0,
      orders = 0;
    for (const y of years) {
      const x = book.month(key(y, m));
      cost += x.cost;
      sales += x.sales;
      orders += x.orders;
    }
    return {
      label,
      m,
      cost: cost / years.length,
      sales: sales / years.length,
      bill: orders ? sales / orders : 0,
    };
  });
  const avgCost = rows.reduce((s, r) => s + r.cost, 0) / 12 || 1;
  const avgBill = rows.reduce((s, r) => s + r.bill, 0) / 12 || 1;
  const out = rows.map((r) => ({
    month: r.label,
    buyingIndex: Math.round((r.cost / avgCost) * 100),
    margin: r.sales ? Math.round(((r.sales - r.cost) / r.sales) * 1000) / 10 : 0,
    /** average bill value against an average month: how prices and basket value move with the season */
    priceIndex: Math.round((r.bill / avgBill) * 100),
    avgBuying: Math.round(r.cost),
  }));
  const peaks = [...out].sort((a, b) => b.buyingIndex - a.buyingIndex).slice(0, 3);
  const quiet = [...out].sort((a, b) => a.buyingIndex - b.buyingIndex).slice(0, 2);
  // stock for a busy month should be ordered the month before
  const buyAhead = peaks.map((p) => MONTHS[(MONTHS.indexOf(p.month) + 11) % 12]);
  return { rows: out, peaks, quiet, buyAhead, years };
}

/** purchase order tracking: where every open order stands */
export function poTracking(d: ErpData) {
  const by = (s: PurchaseOrder["status"]) => d.purchaseOrders.filter((p) => p.status === s);
  const open = d.purchaseOrders.filter((p) => p.status === "sent" || p.status === "partial");
  const today = isoDate();
  return {
    pending: by("pending"),
    draft: by("draft"),
    ordered: by("sent"),
    partial: by("partial"),
    overdue: open.filter(poOverdue),
    dueThisWeek: open.filter(
      (p) => !poOverdue(p) && p.expectedOn <= isoDate(new Date(Date.now() + 7 * 864e5)),
    ),
    openValue: open.reduce((s, p) => s + poValue(p), 0),
    next: [...open, ...by("pending")]
      .sort(
        (a, b) =>
          Number(poOverdue(b)) - Number(poOverdue(a)) ||
          (a.status === "pending" ? today : a.expectedOn).localeCompare(
            b.status === "pending" ? today : b.expectedOn,
          ),
      )
      .slice(0, 6),
  };
}
