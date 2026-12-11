// Salespeople take client orders. Placing one makes the sales invoice and the warehouse picking list
// in one go, and credits the sale to the salesperson for targets and commission.

import type { ErpData, User } from "../types";
import { isoDate } from "../utils";
import type { Rec, Row } from "./types";
import { DOCTYPES, fillItemRow, newRec, priceOf, saveRec, submitRec } from "./doctypes";
import { getRec, legacyQty, recs, round2, warehousesFor } from "./ledger";
import { creditRows } from "./credit";
import { monthStart } from "../perf";

/** commission paid on a rep's sales when none is set on their login */
export const DEFAULT_COMMISSION = 0.03;

export const commissionRate = (u: User) => u.commissionRate ?? DEFAULT_COMMISSION;

/** what each item has free to sell in the warehouse, and its selling price */
export function availability(d: ErpData) {
  // promised to stores but not yet sent, and already on open picking lists
  const held = new Map<string, number>();
  for (const t of recs(d, "store-transfer"))
    if (t.docstatus === 1 && (t.stage === "Approved" || t.stage === "Packed"))
      for (const r of t.rows ?? [])
        held.set(r.itemCode, (held.get(r.itemCode) ?? 0) + (Number(r.pickedQty ?? r.approvedQty) || 0));
  for (const p of recs(d, "pick-list"))
    if (p.docstatus === 0 && p.purpose === "Delivery")
      for (const r of p.rows ?? []) held.set(r.itemCode, (held.get(r.itemCode) ?? 0) + (Number(r.qty) || 0));
  return recs(d, "item")
    .filter((it) => !it.disabled)
    .map((it) => {
      const inWh = warehousesFor(it.section).reduce((s, w) => s + legacyQty(d, it, w), 0);
      const free = Math.max(0, round2(inWh - (held.get(it.name) ?? 0)));
      return {
        code: it.name as string,
        name: it.itemName as string,
        section: it.section as string,
        group: (it.itemGroup as string) || "",
        uom: it.uom as string,
        free,
        price: round2(priceOf(d, "Standard Selling", it.name, "selling")),
        status: free <= 0 ? ("Out" as const) : free < 10 ? ("Low" as const) : ("In stock" as const),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
export type Availability = ReturnType<typeof availability>[number];

/** credit left for each customer (limit − what they owe) */
export function creditLeft(d: ErpData) {
  return creditRows(d).map((r) => ({
    name: r.name,
    limit: r.limit,
    due: r.due,
    overdue: r.overdue,
    left: r.limit > 0 ? round2(r.limit - r.due) : null,
    status: r.status,
  }));
}

/** a rep's commission this month (and last month) on sales credited to them */
export function repCommission(d: ErpData, u: User, now = new Date()) {
  const ms = isoDate(monthStart(now));
  const lm = isoDate(monthStart(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
  const mine = d.transactions.filter((t) => t.type === "selling" && t.by === u.name);
  const month = mine.filter((t) => t.date >= ms).reduce((s, t) => s + t.amount, 0);
  const last = mine.filter((t) => t.date >= lm && t.date < ms).reduce((s, t) => s + t.amount, 0);
  const rate = commissionRate(u);
  return { rate, sales: round2(month), earned: round2(month * rate), lastMonth: round2(last * rate) };
}

export interface OrderLine {
  itemCode: string;
  qty: number;
}

/** places a client order: a submitted sales invoice plus a picking list for the warehouse */
export function placeClientOrder(
  d: ErpData,
  u: User,
  o: { customer: string; lines: OrderLine[]; note?: string; deliverOn?: string },
): { invoice: string; pickList: string; total: number } | { error: string } {
  const lines = o.lines.filter((l) => l.qty > 0);
  if (!o.customer || !getRec(d, "customer", o.customer)) return { error: "Pick the client" };
  if (!lines.length) return { error: "Add at least one item with a quantity" };
  const stock = new Map(availability(d).map((a) => [a.code, a]));
  for (const l of lines) {
    const a = stock.get(l.itemCode);
    if (!a) return { error: `Item ${l.itemCode} not found` };
    if (l.qty > a.free) return { error: `Only ${a.free} ${a.uom} of ${a.name} free in the warehouse` };
  }

  // 1. the invoice
  const inv = DOCTYPES["sales-invoice"];
  const r: Rec = newRec(d, inv, u, {
    customer: o.customer,
    remarks: [`Order taken by ${u.name}`, o.note].filter(Boolean).join(" · "),
  });
  r.rows = lines.map((l) => {
    const row: Row = { itemCode: l.itemCode, qty: l.qty };
    fillItemRow(d, inv, r, row);
    return row;
  });
  let e = saveRec(d, inv, r);
  if (e) return { error: e };
  e = submitRec(d, inv, r.id, u);
  if (e) return { error: e };
  // credit the sale to the rep (targets and commission)
  for (const t of d.transactions) if (t.docRef === r.name) t.by = u.name;

  // 2. the picking list for the warehouse floor
  const pl = DOCTYPES["pick-list"];
  const p: Rec = newRec(d, pl, u, {
    purpose: "Delivery",
    against: r.name,
    assignedTo: "",
    postingDate: o.deliverOn || isoDate(),
  });
  p.rows = lines.map((l) => {
    const it = getRec(d, "item", l.itemCode)!;
    return {
      itemCode: l.itemCode,
      itemName: it.itemName,
      warehouse: it.defaultWarehouse,
      qty: l.qty,
      pickedQty: 0,
    };
  });
  e = saveRec(d, pl, p);
  if (e) return { error: e };
  return { invoice: r.name, pickList: p.name, total: round2(r.grandTotal ?? 0) };
}
