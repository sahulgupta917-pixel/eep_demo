import { isoDate } from "@/lib/utils";
// what the warehouse is running out of, and turning that into purchase orders
import type { ErpData, POStatus, Section, User } from "../types";
import type { Rec } from "./types";
import { storeStock } from "./stores";
import { getRec, isoAdd, recs, round2, totalItemQty, warehousesFor, legacyQty } from "./ledger";
import { DEMAND_DAYS, categoryOf, categoryRule, demandByItem, dynamicLevels } from "./categories";

const uid = () => Math.random().toString(36).slice(2, 10);
const today = () => isoDate();

export type ReorderStatus = "Out" | "Short for stores" | "Low" | "On order" | "OK";

/** the supplier we usually buy an item from */
export function usualSupplier(d: ErpData, code: string): string {
  const it = getRec(d, "item", code);
  if (!it) return "";
  let name = "";
  if (it.section === "grocery") name = d.grocery.find((g) => g.id === it.refId)?.supplier ?? "";
  else if (it.section === "bright-idea") name = d.bright.find((b) => b.id === it.refId)?.supplierName ?? "";
  else
    name =
      [...d.imports]
        .filter((x) => x.product === it.refId && x.supplier && x.supplier !== "Stock entry")
        .sort((a, b) => b.arrivalDate.localeCompare(a.arrivalDate))[0]?.supplier ?? "";
  const sup =
    d.suppliers.find((s) => s.name === name) ??
    d.suppliers.find((s) => s.sections.includes(it.section as Section));
  return sup?.id ?? "";
}

/** last price paid for an item (purchase orders first, then the item's cost) */
export function lastPrice(d: ErpData, code: string, supplierId?: string): number {
  const it = getRec(d, "item", code);
  if (!it) return 0;
  const lines = d.purchaseOrders
    .filter((p) => p.status !== "cancelled" && (!supplierId || p.supplierId === supplierId))
    .sort((a, b) => b.createdOn.localeCompare(a.createdOn))
    .flatMap((p) => p.lines);
  return lines.find((l) => l.refId === it.refId)?.unitPrice ?? round2(it.valuationRate ?? 0);
}

const roundUp = (n: number, uom: string) => {
  const step = /kg/i.test(uom) ? 50 : n > 40 ? 10 : 5;
  return Math.ceil(n / step) * step;
};

export function reorderRows(d: ErpData) {
  // what sold over the last few weeks sets the reorder points (not a fixed level)
  const sold = demandByItem(d, DEMAND_DAYS);
  // stock promised to stores but not yet sent
  const reserved = new Map<string, number>();
  const asked = new Map<string, number>();
  for (const t of recs(d, "store-transfer")) {
    if (t.docstatus !== 1) continue;
    for (const r of t.rows ?? []) {
      if (t.stage === "Requested")
        asked.set(r.itemCode, (asked.get(r.itemCode) ?? 0) + (Number(r.requestedQty) || 0));
      if (t.stage === "Approved" || t.stage === "Packed")
        reserved.set(
          r.itemCode,
          (reserved.get(r.itemCode) ?? 0) + (Number(r.pickedQty ?? r.approvedQty) || 0),
        );
    }
  }
  // already ordered from suppliers
  const onOrder = new Map<string, { qty: number; pos: string[] }>();
  for (const p of d.purchaseOrders) {
    // store orders waiting for approval count too, so the same stock isn't ordered twice
    if (!["pending", "draft", "sent", "partial"].includes(p.status)) continue;
    for (const l of p.lines) {
      const left = l.qty - l.receivedQty;
      if (left <= 0) continue;
      const x = onOrder.get(l.refId) ?? { qty: 0, pos: [] };
      x.qty += left;
      if (!x.pos.includes(p.poNo)) x.pos.push(p.poNo);
      onOrder.set(l.refId, x);
    }
  }

  return recs(d, "item")
    .filter((it) => !it.disabled)
    .map((it) => {
      const whs = warehousesFor(it.section);
      const inWh = whs.reduce((s, w) => s + legacyQty(d, it, w), 0);
      // stores are only supplied from the first one (the grocery store room), so empty there = out
      const room = legacyQty(d, it, whs[0]);
      const res = reserved.get(it.name) ?? 0;
      const ask = asked.get(it.name) ?? 0;
      const ord = onOrder.get(it.refId) ?? { qty: 0, pos: [] };
      const category = categoryOf(it);
      const rule = categoryRule(d, category);
      const perDay = Math.max(0, (sold.get(it.name) ?? 0) / DEMAND_DAYS);
      const lv = dynamicLevels(perDay, rule, Number(it.reorderLevel) || 0);
      const level = lv.reorderPoint;
      const free = inWh - res;
      const need = Math.max(0, lv.target + ask - free - ord.qty);
      let status: ReorderStatus = "OK";
      if (inWh <= 0 || room <= 0) status = "Out";
      else if (free < ask) status = "Short for stores";
      else if (inWh <= level) status = "Low";
      if (status !== "OK" && need <= 0) status = "On order";
      const supplierId = usualSupplier(d, it.name);
      return {
        code: it.name as string,
        refId: it.refId as string,
        name: it.itemName as string,
        section: it.section as Section,
        uom: it.uom as string,
        inWarehouse: round2(inWh),
        storeRoom: round2(room),
        empty: inWh <= 0 || room <= 0,
        reserved: round2(res),
        asked: round2(ask),
        onOrder: round2(ord.qty),
        pos: ord.pos,
        reorderLevel: level,
        /** where the reorder point came from: recent sales, or the item's fixed level */
        basis: lv.basis,
        category,
        perDay: Math.round(perDay * 10) / 10,
        /** days the free stock lasts at the current rate of sale */
        daysLeft: perDay > 0 ? Math.max(0, Math.floor(free / perDay)) : null,
        leadDays: rule.leadDays,
        inStores: round2(totalItemQty(d, it) - inWh),
        status,
        suggest: need > 0 ? roundUp(need, it.uom) : 0,
        supplierId,
        price: lastPrice(d, it.name, supplierId),
      };
    });
}
export type ReorderRow = ReturnType<typeof reorderRows>[number];

/** one purchase order per supplier (and section); returns the PO numbers */
export function createPurchaseOrders(
  d: ErpData,
  u: User,
  lines: { itemCode: string; qty: number; supplierId: string; unitPrice: number }[],
  opts: { send: boolean; expectedOn?: string; note?: string; status?: POStatus; storeId?: string },
): { made: string[] } | { error: string } {
  const good = lines.filter((l) => l.qty > 0);
  if (!good.length) return { error: "Pick at least one item with a quantity" };
  const groups = new Map<string, { supplierId: string; section: Section; lines: typeof good }>();
  for (const l of good) {
    const it = getRec(d, "item", l.itemCode);
    if (!it) return { error: `Item ${l.itemCode} not found` };
    if (!l.supplierId || !d.suppliers.some((s) => s.id === l.supplierId))
      return { error: `Pick a supplier for ${it.itemName}` };
    if (!(l.unitPrice > 0)) return { error: `Enter a price for ${it.itemName}` };
    const k = `${l.supplierId}|${it.section}`;
    const g = groups.get(k) ?? {
      supplierId: l.supplierId,
      section: it.section as Section,
      lines: [] as typeof good,
    };
    g.lines.push(l);
    groups.set(k, g);
  }
  const made: string[] = [];
  for (const g of groups.values()) {
    const sup = d.suppliers.find((s) => s.id === g.supplierId)!;
    const n = Math.max(3000, ...d.purchaseOrders.map((p) => Number(p.poNo.split("-")[1]) || 0)) + 1;
    d.purchaseOrders.unshift({
      id: uid(),
      poNo: `PO-${n}`,
      supplierId: sup.id,
      section: g.section,
      createdOn: today(),
      createdBy: u.name,
      expectedOn:
        opts.expectedOn ||
        isoAdd(today(), Math.min(7, Math.max(2, Math.round(sup.paymentTermsDays / 10) || 3))),
      status: opts.status ?? (opts.send ? "sent" : "draft"),
      notes: opts.note || "From reorder list",
      ...(opts.storeId ? { storeId: opts.storeId } : {}),
      lines: g.lines.map((l) => {
        const it = getRec(d, "item", l.itemCode)!;
        return {
          refId: it.refId,
          name: it.itemName,
          qty: l.qty,
          unitPrice: round2(l.unitPrice),
          receivedQty: 0,
        };
      }),
    });
    made.push(`PO-${n}`);
  }
  return { made };
}

export const needsBuying = (r: ReorderRow) =>
  r.status === "Out" || r.status === "Short for stores" || r.status === "Low";

/* ---------- store purchase orders (central approval) ---------- */

/** what a store should order, from its own counter sales over the last few weeks */
export function storeOrderRows(d: ErpData, st: Rec) {
  const sold = demandByItem(d, DEMAND_DAYS, st.id);
  const stock = new Map(storeStock(d, st).map((x) => [x.code, x]));
  // already ordered for this store and not yet delivered
  const ordered = new Map<string, number>();
  for (const p of d.purchaseOrders) {
    if (p.storeId !== st.id || !["pending", "sent", "partial"].includes(p.status)) continue;
    for (const l of p.lines) ordered.set(l.refId, (ordered.get(l.refId) ?? 0) + l.qty - l.receivedQty);
  }
  return recs(d, "item")
    .filter((it) => !it.disabled && (sold.has(it.name) || stock.has(it.name)))
    .map((it) => {
      const category = categoryOf(it);
      const rule = categoryRule(d, category);
      const perDay = Math.max(0, (sold.get(it.name) ?? 0) / DEMAND_DAYS);
      const s = stock.get(it.name);
      const qty = s?.qty ?? 0;
      const incoming = (s?.incoming ?? 0) + (ordered.get(it.refId) ?? 0);
      const lv = dynamicLevels(perDay, rule, s?.low ?? 0);
      const need = Math.max(0, lv.target - qty - incoming);
      const supplierId = usualSupplier(d, it.name);
      return {
        code: it.name as string,
        refId: it.refId as string,
        name: it.itemName as string,
        section: it.section as Section,
        uom: it.uom as string,
        category,
        needsApproval: rule.storeApproval,
        perDay: Math.round(perDay * 10) / 10,
        inStore: round2(qty),
        incoming: round2(incoming),
        reorderPoint: lv.reorderPoint,
        low: qty + incoming <= lv.reorderPoint,
        suggest: need > 0 && qty + incoming <= lv.reorderPoint ? roundUp(need, it.uom) : 0,
        supplierId,
        price: lastPrice(d, it.name, supplierId),
      };
    })
    .sort((a, b) => Number(b.low) - Number(a.low) || b.perDay - a.perDay);
}
export type StoreOrderRow = ReturnType<typeof storeOrderRows>[number];

/** a store manager's order: lines in categories that need it go to central purchasing for approval */
export function createStorePOs(
  d: ErpData,
  u: User,
  st: Rec,
  lines: { itemCode: string; qty: number; supplierId: string; unitPrice: number }[],
  note?: string,
): { made: string[]; pending: string[] } | { error: string } {
  const good = lines.filter((l) => l.qty > 0);
  if (!good.length) return { error: "Pick at least one item with a quantity" };
  const approval = (code: string) => categoryRule(d, categoryOf(getRec(d, "item", code))).storeApproval;
  const out = { made: [] as string[], pending: [] as string[] };
  for (const needs of [true, false]) {
    const part = good.filter((l) => approval(l.itemCode) === needs);
    if (!part.length) continue;
    const r = createPurchaseOrders(d, u, part, {
      send: !needs,
      status: needs ? "pending" : "sent",
      storeId: st.id,
      note: `Store order for ${st.storeName}${note ? ` · ${note}` : ""}`,
    });
    if ("error" in r) return r;
    out.made.push(...r.made);
    if (needs) out.pending.push(...r.made);
  }
  return out;
}

/** central purchasing approves (sends to the supplier) or rejects a store's order */
export function decideStorePO(d: ErpData, u: User, id: string, ok: boolean, reason?: string): string | null {
  const p = d.purchaseOrders.find((x) => x.id === id);
  if (!p) return "Order not found";
  if (p.status !== "pending") return `${p.poNo} is no longer waiting for approval`;
  if (!ok && !reason?.trim()) return "Say why it is rejected, so the store knows";
  p.status = ok ? "sent" : "rejected";
  p.decidedBy = u.name;
  p.decidedOn = isoDate();
  if (!ok) p.rejectReason = reason!.trim();
  return null;
}

export const pendingStorePOs = (d: ErpData) => d.purchaseOrders.filter((p) => p.status === "pending");

/** demo data: two store managers' orders waiting for central approval (once, for older saved data too) */
export function ensureDemoStoreOrders(d: ErpData) {
  if (d.purchaseOrders.some((p) => p.storeId)) return;
  const managers = d.users.filter((u) => u.role === "store" && u.active && u.storeId);
  for (const u of managers.slice(0, 2)) {
    const st = recs(d, "store").find((s) => s.id === u.storeId);
    if (!st) continue;
    const lines = storeOrderRows(d, st)
      .filter((r) => r.supplierId && r.price > 0)
      .slice(0, 4)
      .map((r) => ({
        itemCode: r.code,
        qty: r.suggest || Math.max(6, Math.ceil(r.perDay * 14)),
        supplierId: r.supplierId,
        unitPrice: r.price,
      }));
    if (!lines.length) continue;
    const r = createStorePOs(d, u, st, lines, "Weekend promotion coming up");
    if ("error" in r) continue;
    // keep the demo orders pending even where a category skips approval
    for (const no of r.made) {
      const p = d.purchaseOrders.find((x) => x.poNo === no);
      if (p) p.status = "pending";
    }
  }
}
