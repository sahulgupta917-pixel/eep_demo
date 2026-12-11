"use client";

// Salespeople enter a client's order here. Placing it makes the sales invoice and the warehouse
// picking list automatically, checks the client's credit limit and what's free in the warehouse,
// and counts the sale towards the rep's target and commission.

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  FileText,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { availability, creditLeft, placeClientOrder } from "@/lib/erp/clientOrders";
import { docHref } from "@/lib/erp/doctypes";
import { recs } from "@/lib/erp/ledger";
import { fmtMoney } from "@/lib/utils";
import { Badge, Card, NoAccess, PageHeader } from "@/components/ui";

interface Line {
  code: string;
  qty: number;
}
interface Placed {
  invoice: string;
  pickList: string;
  total: number;
  customer: string;
}

const TAX = 0.05;

export default function ClientOrderPage() {
  const { data, user, run } = useStore();
  const [customer, setCustomer] = useState("");
  const [q, setQ] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const stock = useMemo(() => availability(data), [data]);
  const credit = useMemo(() => new Map(creditLeft(data).map((c) => [c.name, c])), [data]);
  const customers = useMemo(
    () =>
      recs(data, "customer")
        .map((c) => c.name as string)
        .sort(),
    [data],
  );
  if (user!.role !== "rep" && user!.role !== "admin") return <NoAccess />;

  const byCode = new Map(stock.map((s) => [s.code, s]));
  const term = q.trim().toLowerCase();
  const found = term
    ? stock
        .filter(
          (s) =>
            s.name.toLowerCase().includes(term) ||
            s.code.toLowerCase().includes(term) ||
            s.group.toLowerCase().includes(term),
        )
        .slice(0, 8)
    : [];
  const subtotal = lines.reduce((s, l) => s + l.qty * (byCode.get(l.code)?.price ?? 0), 0);
  const total = subtotal * (1 + TAX);
  const c = customer ? credit.get(customer) : undefined;
  const overCredit = c?.left !== null && c?.left !== undefined && total > c.left;

  const add = (code: string) => {
    setLines((ls) => (ls.some((l) => l.code === code) ? ls : [...ls, { code, qty: 1 }]));
    setQ("");
  };
  const setQty = (code: string, qty: number) =>
    setLines((ls) => ls.map((l) => (l.code === code ? { ...l, qty: Math.max(0, qty) } : l)));

  const place = () => {
    let out: Placed | null = null;
    const e = run((d) => {
      const r = placeClientOrder(d, user!, {
        customer,
        lines: lines.map((l) => ({ itemCode: l.code, qty: l.qty })),
        note: note.trim() || undefined,
      });
      if ("error" in r) return r.error;
      out = { ...r, customer };
    });
    if (e) return setErr(e);
    setErr(null);
    setPlaced(out);
    setLines([]);
    setNote("");
  };

  if (placed) {
    const inv = docHref(data, user!.role, placed.invoice);
    const pick = docHref(data, user!.role, placed.pickList);
    return (
      <div className="mx-auto max-w-xl space-y-6">
        <div className="card text-center">
          <CheckCircle2 size={44} className="mx-auto text-emerald-500" />
          <h1 className="mt-3 text-2xl font-semibold text-slate-900">Order placed for {placed.customer}</h1>
          <p className="mt-1 text-slate-600">{fmtMoney(placed.total)} including tax</p>
          <div className="mt-6 grid gap-3 text-left sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <FileText size={14} /> Invoice
              </p>
              <p className="mt-1 text-lg font-semibold text-slate-900">{placed.invoice}</p>
              {inv && (
                <Link href={inv} className="text-sm text-violet-700 hover:underline">
                  Open invoice
                </Link>
              )}
            </div>
            <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <ClipboardList size={14} /> Picking list
              </p>
              <p className="mt-1 text-lg font-semibold text-slate-900">{placed.pickList}</p>
              {pick && (
                <Link href={pick} className="text-sm text-violet-700 hover:underline">
                  Open picking list
                </Link>
              )}
            </div>
          </div>
          <p className="mt-4 text-sm text-slate-500">
            The warehouse team sees the picking list straight away. The sale counts towards your target and
            commission.
          </p>
          <button
            type="button"
            className="btn-primary mt-5 w-full py-3"
            onClick={() => {
              setPlaced(null);
              setCustomer("");
            }}
          >
            <Plus size={16} /> New order
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="New client order"
        subtitle="Pick the client and items. Placing the order makes the invoice and the warehouse picking list automatically."
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card title="Client">
            <select
              className="input"
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              aria-label="Client"
            >
              <option value="">Pick a client</option>
              {customers.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            {c && (
              <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Credit limit</p>
                  <p className="font-semibold tabular-nums">{c.limit ? fmtMoney(c.limit) : "No limit"}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">They owe</p>
                  <p className="font-semibold tabular-nums">{fmtMoney(c.due)}</p>
                  {c.overdue > 0 && <p className="text-xs text-red-700">{fmtMoney(c.overdue)} overdue</p>}
                </div>
                <div>
                  <p className="text-xs text-slate-500">Credit left</p>
                  <p
                    className={`font-semibold tabular-nums ${c.left !== null && c.left <= 0 ? "text-red-700" : "text-emerald-700"}`}
                  >
                    {c.left === null ? "—" : fmtMoney(c.left)}
                  </p>
                </div>
              </div>
            )}
          </Card>

          <Card title="Items">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-3 text-slate-400" />
              <input
                className="input pl-9"
                placeholder="Search items by name, code or category"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Search items"
              />
              {found.length > 0 && (
                <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-slate-200">
                  {found.map((s) => (
                    <li key={s.code}>
                      <button
                        type="button"
                        disabled={s.free <= 0}
                        onClick={() => add(s.code)}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-violet-50 disabled:opacity-50"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-slate-900">{s.name}</span>
                          <span className="text-xs text-slate-500">
                            {s.group} · {s.free} {s.uom} free
                          </span>
                        </span>
                        <span className="tabular-nums text-slate-700">{fmtMoney(s.price)}</span>
                        <Badge tone={s.status === "Out" ? "danger" : s.status === "Low" ? "warn" : "good"}>
                          {s.status}
                        </Badge>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {lines.length ? (
              <table className="mt-4 min-w-full text-sm">
                <thead>
                  <tr>
                    <th className="th">Item</th>
                    <th className="th">Qty</th>
                    <th className="th text-right">Price</th>
                    <th className="th text-right">Amount</th>
                    <th className="th" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((l) => {
                    const s = byCode.get(l.code)!;
                    const short = l.qty > s.free;
                    return (
                      <tr key={l.code}>
                        <td className="td">
                          <p className="font-medium text-slate-900">{s.name}</p>
                          <p className={`text-xs ${short ? "text-red-700" : "text-slate-500"}`}>
                            {s.free} {s.uom} free{short ? " · not enough" : ""}
                          </p>
                        </td>
                        <td className="td">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              className="btn-ghost h-8 w-8 p-0"
                              aria-label="One less"
                              onClick={() => setQty(l.code, l.qty - 1)}
                            >
                              <Minus size={14} />
                            </button>
                            <input
                              inputMode="numeric"
                              className="input h-8 w-16 px-2 text-center tabular-nums"
                              value={l.qty}
                              aria-label={`${s.name} quantity`}
                              onChange={(e) => setQty(l.code, Number(e.target.value.replace(/\D/g, "")) || 0)}
                            />
                            <button
                              type="button"
                              className="btn-ghost h-8 w-8 p-0"
                              aria-label="One more"
                              onClick={() => setQty(l.code, l.qty + 1)}
                            >
                              <Plus size={14} />
                            </button>
                          </div>
                        </td>
                        <td className="td text-right tabular-nums">{fmtMoney(s.price)}</td>
                        <td className="td text-right tabular-nums">{fmtMoney(l.qty * s.price)}</td>
                        <td className="td text-right">
                          <button
                            type="button"
                            className="text-slate-400 hover:text-red-600"
                            aria-label={`Remove ${s.name}`}
                            onClick={() => setLines((ls) => ls.filter((x) => x.code !== l.code))}
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="mt-4 rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
                Search above and click an item to add it.
              </p>
            )}
          </Card>
        </div>

        <div className="card space-y-3 lg:sticky lg:top-20">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <ShoppingBag size={18} /> Order summary
          </h2>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Items</span>
              <span className="tabular-nums">{lines.reduce((s, l) => s + l.qty, 0)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Subtotal</span>
              <span className="tabular-nums">{fmtMoney(subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Tax (5%)</span>
              <span className="tabular-nums">{fmtMoney(subtotal * TAX)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{fmtMoney(total)}</span>
            </div>
          </div>
          {overCredit && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">
              This order is more than {customer}&apos;s credit left. It will be refused unless they pay first
              or their limit is raised.
            </p>
          )}
          <textarea
            className="input min-h-20"
            placeholder="Note for the warehouse (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-label="Note"
          />
          {err && (
            <p
              className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200"
              role="alert"
            >
              {err}
            </p>
          )}
          <button
            type="button"
            className="btn-primary w-full py-3"
            disabled={!customer || !lines.some((l) => l.qty > 0)}
            onClick={place}
          >
            <CheckCircle2 size={16} /> Place order
          </button>
          <p className="text-xs text-slate-500">Makes the invoice and the picking list.</p>
        </div>
      </div>
    </div>
  );
}
