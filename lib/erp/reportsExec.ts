// Management reports for the executive (and admin): stores side by side, categories, the sales team,
// purchase orders and suppliers, and customer behaviour.

import { fmtMoney } from "../utils";
import type { Col, ReportDef, ReportResult } from "./reports";
import { recs, round2 } from "./ledger";
import { saleLines, type SaleLine } from "./trends";
import { stores } from "./stores";
import { categoryOf, categoryRule } from "./categories";
import { needsBuying, reorderRows } from "./reorder";
import { commissionRate } from "./clientOrders";
import { poOverdue, poValue } from "../perf";

const fm = (n: number) => fmtMoney(n);
const money = (key: string, label: string): Col => ({ key, label, type: "money" });
const num = (key: string, label: string): Col => ({ key, label, type: "number" });
const pct = (key: string, label: string): Col => ({ key, label, type: "percent" });
const C = { blue: "#9b8cf5", orange: "#f9b384", aqua: "#4fd1c5", yellow: "#f3cf6b" };

const days = (from: string, to: string) =>
  Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 864e5) + 1);
/** the same number of days just before from..to */
function before(from: string, to: string) {
  const n = days(from, to);
  const end = new Date(new Date(from).getTime() - 864e5);
  const start = new Date(end.getTime() - (n - 1) * 864e5);
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}
const chg = (a: number, b: number) => (b ? round2(((a - b) / Math.abs(b)) * 100) : null);
const inR = (l: { date: string }, from: string, to: string) => l.date >= from && l.date <= to;

function billsOf(ls: SaleLine[]) {
  const m = new Map<string, { amount: number; items: number; who: string }>();
  for (const l of ls) {
    const b = m.get(l.bill) ?? {
      amount: 0,
      items: 0,
      who: l.member ?? (l.customer !== "Walk-in Customer" ? l.customer : ""),
    };
    b.amount += l.amount;
    b.items += l.qty;
    m.set(l.bill, b);
  }
  return [...m.values()].filter((b) => b.amount > 0);
}

/* ---------- store performance ---------- */

const storePerformance: ReportDef = {
  key: "store-performance",
  label: "Store Performance",
  module: "Selling",
  roles: ["admin", "executive"],
  description:
    "Every store side by side: sales, bills, average bill, basket size, customers, margin and growth.",
  filters: ["from", "to"],
  run: (d, f): ReportResult => {
    const all = saleLines(d).filter((l) => l.storeId);
    const pr = before(f.from, f.to);
    const rows = stores(d).map((st) => {
      const mine = all.filter((l) => l.storeId === st.id);
      const cur = mine.filter((l) => inR(l, f.from, f.to));
      const prev = mine.filter((l) => inR(l, pr.from, pr.to));
      const bills = billsOf(cur);
      const sales = cur.reduce((s, l) => s + l.amount, 0);
      const cost = cur.reduce((s, l) => s + l.cost, 0);
      const prevSales = prev.reduce((s, l) => s + l.amount, 0);
      const custs = new Set(bills.map((b) => b.who).filter(Boolean));
      const repeat = [...custs].filter((c) => bills.filter((b) => b.who === c).length >= 2).length;
      return {
        store: st.storeName,
        city: st.city ?? "",
        sales: round2(sales),
        prevSales: round2(prevSales),
        change: chg(sales, prevSales),
        bills: bills.length,
        avgBill: bills.length ? round2(sales / bills.length) : 0,
        basket: bills.length ? round2(bills.reduce((s, b) => s + b.items, 0) / bills.length) : 0,
        customers: custs.size,
        repeat: custs.size ? round2((repeat / custs.size) * 100) : 0,
        margin: sales ? round2(((sales - cost) / sales) * 100) : 0,
        perDay: round2(sales / days(f.from, f.to)),
      };
    });
    rows.sort((a, b) => b.sales - a.sales);
    const total = rows.reduce((s, r) => s + r.sales, 0);
    const prevTotal = rows.reduce((s, r) => s + r.prevSales, 0);
    const best = rows[0];
    const growing = [...rows]
      .filter((r) => r.change !== null)
      .sort((a, b) => (b.change ?? 0) - (a.change ?? 0))[0];
    return {
      columns: [
        { key: "store", label: "Store", width: 210 },
        money("sales", "Sales"),
        money("prevSales", "Period before"),
        pct("change", "Change"),
        num("bills", "Bills"),
        money("avgBill", "Average bill"),
        num("basket", "Items per bill"),
        num("customers", "Known customers"),
        pct("repeat", "Repeat"),
        pct("margin", "Gross margin"),
        money("perDay", "Sales a day"),
      ],
      rows,
      chart: {
        kind: "bar",
        xKey: "store",
        money: true,
        data: rows.map((r) => ({ ...r, store: r.store.replace(" Store", "") })),
        series: [
          { key: "prevSales", label: "Period before", color: C.orange },
          { key: "sales", label: "This period", color: C.blue },
        ],
      },
      summary: [
        { label: "All stores", value: fm(total) },
        {
          label: "Change",
          value: prevTotal ? `${chg(total, prevTotal)}%` : "New",
          tone: total >= prevTotal ? "good" : "warn",
        },
        { label: "Top store", value: best ? `${best.store.replace(" Store", "")} · ${fm(best.sales)}` : "—" },
        {
          label: "Growing fastest",
          value: growing ? `${growing.store.replace(" Store", "")} · ${growing.change}%` : "—",
        },
      ],
      note: "Counter (POS) sales only; wholesale invoices are in Sales Analytics. Change compares the same number of days just before.",
    };
  },
};

/* ---------- category performance ---------- */

const categoryPerformance: ReportDef = {
  key: "category-performance",
  label: "Category Performance",
  module: "Stock",
  roles: ["admin", "executive"],
  description: "Sales, margin, stock on hand and days of cover for every category, with what needs buying.",
  filters: ["from", "to", "store"],
  run: (d, f): ReportResult => {
    const itemCat = new Map<string, string>();
    for (const it of recs(d, "item")) itemCat.set(it.name, categoryOf(it));
    const pr = before(f.from, f.to);
    const ls = saleLines(d).filter((l) => !f.store || l.storeId === f.store);
    const reorder = reorderRows(d);
    const m = new Map<string, any>();
    const row = (c: string) => {
      let x = m.get(c);
      if (!x) {
        const rule = categoryRule(d, c);
        x = {
          category: c,
          units: 0,
          sales: 0,
          cost: 0,
          prev: 0,
          stockValue: 0,
          stockUnits: 0,
          toBuy: 0,
          buyer: rule.buyer ?? "Central team",
          lead: rule.leadDays,
        };
        m.set(c, x);
      }
      return x;
    };
    for (const l of ls) {
      const c = itemCat.get(l.code) ?? "Uncategorised";
      if (inR(l, f.from, f.to)) {
        const x = row(c);
        x.units += l.qty;
        x.sales += l.amount;
        x.cost += l.cost;
      } else if (inR(l, pr.from, pr.to)) row(c).prev += l.amount;
    }
    for (const r of reorder) {
      const x = row(r.category);
      const it = recs(d, "item").find((i) => i.name === r.code);
      x.stockUnits += r.inWarehouse;
      x.stockValue += r.inWarehouse * Number(it?.valuationRate ?? 0);
      if (needsBuying(r)) x.toBuy++;
    }
    const n = days(f.from, f.to);
    const rows = [...m.values()]
      .map((x) => ({
        ...x,
        units: Math.round(x.units),
        sales: round2(x.sales),
        prev: round2(x.prev),
        change: chg(x.sales, x.prev),
        margin: x.sales ? round2(((x.sales - x.cost) / x.sales) * 100) : 0,
        stockValue: round2(x.stockValue),
        cover: x.units > 0 ? Math.round(x.stockUnits / (x.units / n)) : null,
      }))
      .sort((a, b) => b.sales - a.sales);
    const total = rows.reduce((s, r) => s + r.sales, 0);
    return {
      columns: [
        { key: "category", label: "Category", width: 170 },
        money("sales", "Sales"),
        pct("change", "Change"),
        num("units", "Units sold"),
        pct("margin", "Gross margin"),
        money("stockValue", "Stock value"),
        num("cover", "Days of cover"),
        num("toBuy", "Items to buy"),
        num("lead", "Lead days"),
        { key: "buyer", label: "Buyer", width: 150 },
      ],
      rows,
      chart: {
        kind: "bar",
        xKey: "category",
        money: true,
        data: rows.slice(0, 10),
        series: [
          { key: "sales", label: "Sales", color: C.blue },
          { key: "stockValue", label: "Stock value", color: C.aqua },
        ],
      },
      summary: [
        { label: "Sales", value: fm(total) },
        { label: "Categories", value: String(rows.length) },
        {
          label: "Top category",
          value: rows[0] ? `${rows[0].category} · ${Math.round((rows[0].sales / (total || 1)) * 100)}%` : "—",
        },
        {
          label: "Need buying",
          value: `${rows.filter((r) => r.toBuy).length} categories`,
          tone: rows.some((r) => r.toBuy) ? "warn" : "good",
        },
      ],
      note: "Days of cover = warehouse stock ÷ units sold a day in the period. Stock and items to buy are as of today.",
    };
  },
};

/* ---------- sales team ---------- */

const salesTeam: ReportDef = {
  key: "sales-team",
  label: "Sales Team & Commission",
  module: "Selling",
  roles: ["admin", "executive"],
  description: "Each salesperson's sales, orders, target achieved and commission earned.",
  filters: ["from", "to"],
  run: (d, f): ReportResult => {
    const months = Math.max(1, days(f.from, f.to) / 30.4);
    const rows = d.users
      .filter((u) => u.role === "rep")
      .map((u) => {
        const t = d.transactions.filter(
          (x) => x.type === "selling" && x.by === u.name && x.date >= f.from && x.date <= f.to,
        );
        const sales = t.reduce((s, x) => s + x.amount, 0);
        const target = u.monthlySalesTarget * months;
        const rate = commissionRate(u);
        return {
          rep: u.name,
          active: u.active ? "Yes" : "No",
          orders: t.length,
          sales: round2(sales),
          avgOrder: t.length ? round2(sales / t.length) : 0,
          target: round2(target),
          achieved: target ? round2((sales / target) * 100) : 0,
          rate: round2(rate * 100),
          commission: round2(sales * rate),
        };
      })
      .sort((a, b) => b.sales - a.sales);
    const total = rows.reduce((s, r) => s + r.sales, 0);
    const com = rows.reduce((s, r) => s + r.commission, 0);
    return {
      columns: [
        { key: "rep", label: "Salesperson", width: 180 },
        num("orders", "Orders"),
        money("sales", "Sales"),
        money("avgOrder", "Average order"),
        money("target", "Target (period)"),
        pct("achieved", "Achieved"),
        pct("rate", "Commission rate"),
        money("commission", "Commission"),
        { key: "active", label: "Active" },
      ],
      rows,
      chart: {
        kind: "bar",
        xKey: "rep",
        money: true,
        series: [
          { key: "target", label: "Target", color: C.orange },
          { key: "sales", label: "Sales", color: C.blue },
        ],
      },
      summary: [
        { label: "Team sales", value: fm(total) },
        { label: "Commission due", value: fm(com) },
        { label: "Top seller", value: rows[0] ? `${rows[0].rep} · ${fm(rows[0].sales)}` : "—" },
        {
          label: "On target",
          value: `${rows.filter((r) => r.achieved >= 100).length} of ${rows.length}`,
          tone: rows.every((r) => r.achieved >= 100) ? "good" : "warn",
        },
      ],
      note: "Targets are the monthly target scaled to the length of the period. Commission is on sales credited to the rep.",
    };
  },
};

/* ---------- purchase orders and suppliers ---------- */

const poTrackingReport: ReportDef = {
  key: "po-tracking",
  label: "Purchase Order Tracking",
  module: "Buying",
  roles: ["admin", "executive"],
  description:
    "Every purchase order and where it stands, store orders and approvals, and how reliable each supplier is.",
  filters: ["from", "to", "store", "groupBy"],
  groupByOptions: ["Order", "Supplier", "Status"],
  run: (d, f): ReportResult => {
    const LABEL: Record<string, string> = {
      pending: "Awaiting approval",
      rejected: "Rejected",
      draft: "Draft",
      sent: "Ordered",
      partial: "Part delivered",
      received: "Delivered",
      cancelled: "Cancelled",
    };
    const list = d.purchaseOrders.filter(
      (p) => p.createdOn >= f.from && p.createdOn <= f.to && (!f.store || p.storeId === f.store),
    );
    const sup = (id: string) => d.suppliers.find((s) => s.id === id)?.name ?? "—";
    const storeName = (id?: string) =>
      id ? (stores(d).find((s) => s.id === id)?.storeName ?? "Store") : "Warehouse";
    const late = (p: (typeof list)[number]) =>
      p.status === "received" && p.receivedOn
        ? Math.max(
            0,
            Math.round((new Date(p.receivedOn).getTime() - new Date(p.expectedOn).getTime()) / 864e5),
          )
        : poOverdue(p)
          ? Math.round((Date.now() - new Date(p.expectedOn).getTime()) / 864e5)
          : 0;
    const summary = [
      { label: "Orders", value: String(list.length) },
      {
        label: "Value",
        value: fm(
          list
            .filter((p) => p.status !== "cancelled" && p.status !== "rejected")
            .reduce((s, p) => s + poValue(p), 0),
        ),
      },
      {
        label: "Awaiting approval",
        value: String(list.filter((p) => p.status === "pending").length),
        tone: "warn" as const,
      },
      {
        label: "Overdue",
        value: String(list.filter(poOverdue).length),
        tone: list.some(poOverdue) ? ("danger" as const) : ("good" as const),
      },
    ];
    if (f.groupBy === "Supplier") {
      const m = new Map<string, any>();
      for (const p of list) {
        const x = m.get(p.supplierId) ?? {
          supplier: sup(p.supplierId),
          orders: 0,
          value: 0,
          delivered: 0,
          onTime: 0,
          lateDays: 0,
          open: 0,
        };
        x.orders++;
        if (p.status !== "cancelled" && p.status !== "rejected") x.value += poValue(p);
        if (p.status === "received") {
          x.delivered++;
          if (late(p) === 0) x.onTime++;
          x.lateDays += late(p);
        }
        if (["sent", "partial", "pending"].includes(p.status)) x.open++;
        m.set(p.supplierId, x);
      }
      const rows = [...m.values()]
        .map((x) => ({
          ...x,
          value: round2(x.value),
          onTimePct: x.delivered ? round2((x.onTime / x.delivered) * 100) : null,
          avgLate: x.delivered ? round2(x.lateDays / x.delivered) : null,
        }))
        .sort((a, b) => b.value - a.value);
      return {
        columns: [
          { key: "supplier", label: "Supplier", width: 230 },
          num("orders", "Orders"),
          money("value", "Value"),
          num("open", "Open"),
          num("delivered", "Delivered"),
          pct("onTimePct", "On time"),
          num("avgLate", "Days late (avg)"),
        ],
        rows,
        chart: {
          kind: "bar",
          xKey: "supplier",
          money: true,
          series: [{ key: "value", label: "Ordered", color: C.blue }],
        },
        summary,
      };
    }
    if (f.groupBy === "Status") {
      const rows = Object.entries(LABEL)
        .map(([k, label]) => {
          const xs = list.filter((p) => p.status === k);
          return { status: label, orders: xs.length, value: round2(xs.reduce((s, p) => s + poValue(p), 0)) };
        })
        .filter((r) => r.orders);
      return {
        columns: [
          { key: "status", label: "Status", width: 200 },
          num("orders", "Orders"),
          money("value", "Value"),
        ],
        rows,
        chart: {
          kind: "bar",
          xKey: "status",
          money: true,
          series: [{ key: "value", label: "Value", color: C.blue }],
        },
        summary,
      };
    }
    const rows = [...list]
      .sort((a, b) => b.createdOn.localeCompare(a.createdOn))
      .map((p) => ({
        date: p.createdOn,
        poNo: p.poNo,
        supplier: sup(p.supplierId),
        for: storeName(p.storeId),
        status: LABEL[p.status] ?? p.status,
        expected: p.expectedOn,
        delivered: p.receivedOn ?? "",
        late: late(p) || "",
        value: round2(poValue(p)),
        decided: p.decidedBy ? `${p.decidedBy}${p.rejectReason ? ` · ${p.rejectReason}` : ""}` : "",
      }));
    return {
      columns: [
        { key: "date", label: "Ordered", type: "date" },
        { key: "poNo", label: "PO" },
        { key: "supplier", label: "Supplier", width: 210 },
        { key: "for", label: "For", width: 170 },
        { key: "status", label: "Status", width: 140 },
        { key: "expected", label: "Expected", type: "date" },
        { key: "delivered", label: "Delivered", type: "date" },
        num("late", "Days late"),
        money("value", "Value"),
        { key: "decided", label: "Approved / rejected by", width: 220 },
      ],
      rows,
      summary,
    };
  },
};

/* ---------- customer behaviour ---------- */

const customerBehaviourReport: ReportDef = {
  key: "customer-behaviour",
  label: "Customer Behaviour",
  module: "Selling",
  roles: ["admin", "executive"],
  description:
    "Who buys, how often and how much: visits, spend, average bill, days between visits, new or returning.",
  filters: ["from", "to", "store"],
  run: (d, f): ReportResult => {
    const all = saleLines(d).filter((l) => !f.store || l.storeId === f.store);
    const key = (l: SaleLine) =>
      l.member ? `m:${l.member}` : l.customer && l.customer !== "Walk-in Customer" ? `c:${l.customer}` : "";
    const first = new Map<string, string>();
    for (const l of all) {
      const k = key(l);
      if (k && (!first.has(k) || l.date < first.get(k)!)) first.set(k, l.date);
    }
    const cur = all.filter((l) => inR(l, f.from, f.to));
    const m = new Map<string, any>();
    for (const l of cur) {
      const k = key(l);
      if (!k) continue;
      const x =
        m.get(k) ??
        ({
          customer: k.startsWith("m:")
            ? (d.loyalty?.members.find((x) => x.id === l.member)?.name ?? "Member")
            : l.customer,
          type: k.startsWith("m:") ? "Loyalty member" : "Account customer",
          bills: new Set<string>(),
          dates: new Set<string>(),
          spend: 0,
          items: 0,
          storesSet: new Set<string>(),
        } as any);
      x.bills.add(l.bill);
      x.dates.add(l.date);
      x.spend += l.amount;
      x.items += l.qty;
      if (l.storeId) x.storesSet.add(stores(d).find((s) => s.id === l.storeId)?.storeName ?? "");
      m.set(k, x);
    }
    const rows = [...m.entries()]
      .map(([k, x]) => {
        const ds = [...x.dates].sort() as string[];
        const gaps = ds.slice(1).map((dd, i) => (new Date(dd).getTime() - new Date(ds[i]).getTime()) / 864e5);
        return {
          customer: x.customer,
          type: x.type,
          status: (first.get(k) ?? "") >= f.from ? "New" : "Returning",
          bills: x.bills.size,
          spend: round2(x.spend),
          avgBill: round2(x.spend / Math.max(1, x.bills.size)),
          items: Math.round(x.items),
          between: gaps.length ? round2(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null,
          firstSeen: first.get(k) ?? "",
          lastVisit: ds[ds.length - 1] ?? "",
          stores: [...x.storesSet]
            .filter(Boolean)
            .map((s: string) => s.replace(" Store", ""))
            .join(", "),
        };
      })
      .sort((a, b) => b.spend - a.spend);
    const bills = billsOf(cur);
    const known = bills.filter((b) => b.who).length;
    const newC = rows.filter((r) => r.status === "New").length;
    const repeat = rows.filter((r) => r.bills >= 2).length;
    const segs = [
      { seg: "1 visit", n: rows.filter((r) => r.bills === 1).length },
      { seg: "2–3 visits", n: rows.filter((r) => r.bills >= 2 && r.bills <= 3).length },
      { seg: "4–6 visits", n: rows.filter((r) => r.bills >= 4 && r.bills <= 6).length },
      { seg: "7+ visits", n: rows.filter((r) => r.bills >= 7).length },
    ];
    return {
      columns: [
        { key: "customer", label: "Customer", width: 200 },
        { key: "type", label: "Type", width: 140 },
        { key: "status", label: "New / returning" },
        num("bills", "Visits"),
        money("spend", "Spend"),
        money("avgBill", "Average bill"),
        num("items", "Items"),
        num("between", "Days between visits"),
        { key: "firstSeen", label: "First purchase", type: "date" },
        { key: "lastVisit", label: "Last visit", type: "date" },
        { key: "stores", label: "Stores", width: 180 },
      ],
      rows,
      chart: {
        kind: "bar",
        xKey: "seg",
        data: segs,
        series: [{ key: "n", label: "Customers", color: C.blue }],
      },
      summary: [
        { label: "Customers", value: `${rows.length} · ${newC} new` },
        {
          label: "Repeat customers",
          value: rows.length ? `${Math.round((repeat / rows.length) * 100)}%` : "—",
        },
        {
          label: "Bills with a known customer",
          value: bills.length ? `${Math.round((known / bills.length) * 100)}%` : "—",
        },
        { label: "Top customer", value: rows[0] ? `${rows[0].customer} · ${fm(rows[0].spend)}` : "—" },
      ],
      note: "Customers are loyalty members on counter bills and account customers on invoices. Walk-in bills without a member are not counted as customers.",
    };
  },
};

export const EXEC_REPORTS: ReportDef[] = [
  storePerformance,
  categoryPerformance,
  salesTeam,
  poTrackingReport,
  customerBehaviourReport,
];
