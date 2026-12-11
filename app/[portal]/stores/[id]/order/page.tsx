"use client";

// Store managers order from suppliers here. Suggested quantities come from what the store actually
// sold over the last 4 weeks. Orders go to the central purchasing team for approval before the
// supplier sees them (unless a category is set to skip approval).

import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { CheckCircle2, Clock, Search, Send, XCircle } from "lucide-react";
import { useStore } from "@/lib/store";
import { storeById } from "@/lib/erp/stores";
import { canManage } from "@/lib/erp/storeOps";
import { createStorePOs, storeOrderRows } from "@/lib/erp/reorder";
import { DEMAND_DAYS } from "@/lib/erp/categories";
import { poValue } from "@/lib/perf";
import { fmtDate, fmtMoney } from "@/lib/utils";
import { Badge, Card, PageHeader, Table } from "@/components/ui";
import { POStatusBadge } from "@/components/PurchaseOrderParts";

interface Pick {
  on: boolean;
  qty: string;
  supplierId: string;
  price: string;
}

export default function StoreOrderPage() {
  const { id } = useParams<{ id: string }>();
  const { data, user, run } = useStore();
  const st = storeById(data, id)!;
  const mine = canManage(user!, st) || user!.role === "admin";
  const rows = useMemo(() => storeOrderRows(data, st), [data, st]);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const pick = (code: string): Pick => {
    const r = rows.find((x) => x.code === code)!;
    return (
      picks[code] ?? {
        on: false,
        qty: r.suggest ? String(r.suggest) : "",
        supplierId: r.supplierId,
        price: r.price ? String(r.price) : "",
      }
    );
  };
  const set = (code: string, p: Partial<Pick>) =>
    setPicks((x) => ({ ...x, [code]: { ...pick(code), ...p } }));

  const term = q.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (all || r.low || pick(r.code).on) &&
      (!term || r.name.toLowerCase().includes(term) || r.category.toLowerCase().includes(term)),
  );
  const chosen = rows.filter((r) => pick(r.code).on && Number(pick(r.code).qty) > 0);
  const total = chosen.reduce((s, r) => s + Number(pick(r.code).qty) * (Number(pick(r.code).price) || 0), 0);
  const orders = data.purchaseOrders.filter((p) => p.storeId === st.id);
  const supName = (sid: string) => data.suppliers.find((s) => s.id === sid)?.name ?? "—";

  const submit = () => {
    let res: { made: string[]; pending: string[] } | null = null;
    const e = run((d) => {
      const r = createStorePOs(
        d,
        user!,
        st,
        chosen.map((x) => ({
          itemCode: x.code,
          qty: Number(pick(x.code).qty),
          supplierId: pick(x.code).supplierId,
          unitPrice: Number(pick(x.code).price),
        })),
        note.trim() || undefined,
      );
      if ("error" in r) return r.error;
      res = r;
    });
    if (e) return setErr(e);
    const r = res as unknown as { made: string[]; pending: string[] };
    setErr(null);
    setPicks({});
    setNote("");
    const sent = r.made.filter((x) => !r.pending.includes(x));
    setFlash(
      [
        r.pending.length ? `${r.pending.join(", ")} sent to central purchasing for approval` : "",
        sent.length ? `${sent.join(", ")} sent straight to the supplier` : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  };

  return (
    <div className="space-y-6 pb-24">
      <PageHeader
        title="Order from suppliers"
        subtitle={`Suggested quantities follow what ${st.storeName} sold over the last ${DEMAND_DAYS} days. Orders go to central purchasing for approval before the supplier gets them.`}
      />

      {flash && (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 size={16} /> {flash}
        </p>
      )}

      {mine && (
        <div className="card p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
            <p className="text-sm text-slate-600">
              {rows.filter((r) => r.low).length} items are under their reorder point at this store.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={all}
                  onChange={(e) => setAll(e.target.checked)}
                />
                Show all items
              </label>
              <div className="relative">
                <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  className="input w-52 py-1.5 pl-8"
                  placeholder="Search items or categories"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  aria-label="Search items"
                />
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="rtable stack min-w-full text-sm">
              <thead>
                <tr>
                  <th className="th w-8" />
                  <th className="th">Item</th>
                  <th className="th text-right">In store</th>
                  <th className="th text-right">Sells a day</th>
                  <th className="th">Quantity</th>
                  <th className="th">Supplier</th>
                  <th className="th">Unit price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((r) => {
                  const p = pick(r.code);
                  const sups = data.suppliers.filter((s) => s.sections.includes(r.section));
                  return (
                    <tr key={r.code} className={p.on ? "bg-emerald-50/40" : ""}>
                      <td className="td">
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          aria-label={`Order ${r.name}`}
                          checked={p.on}
                          onChange={(e) => set(r.code, { on: e.target.checked })}
                        />
                      </td>
                      <td className="td">
                        <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                          {r.name} {r.low && <Badge tone="warn">Low</Badge>}
                        </p>
                        <p className="text-xs text-slate-500">
                          {r.category} · reorder at {r.reorderPoint}
                          {!r.needsApproval && " · goes straight to supplier"}
                        </p>
                      </td>
                      <td className="td text-right tabular-nums">
                        {r.inStore} {r.uom}
                        {r.incoming > 0 && (
                          <span className="block text-xs text-slate-500">{r.incoming} coming</span>
                        )}
                      </td>
                      <td className="td text-right tabular-nums">{r.perDay || "—"}</td>
                      <td className="td">
                        <input
                          inputMode="decimal"
                          className="input w-24 py-1 tabular-nums"
                          value={p.qty}
                          aria-label={`${r.name} quantity`}
                          onChange={(e) =>
                            set(r.code, { qty: e.target.value.replace(/[^\d.]/g, ""), on: true })
                          }
                        />
                      </td>
                      <td className="td">
                        <select
                          className="input w-44 py-1"
                          value={p.supplierId}
                          aria-label={`${r.name} supplier`}
                          onChange={(e) => set(r.code, { supplierId: e.target.value })}
                        >
                          <option value="">Pick a supplier</option>
                          {sups.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="td">
                        <input
                          inputMode="decimal"
                          className="input w-24 py-1 tabular-nums"
                          value={p.price}
                          aria-label={`${r.name} price`}
                          onChange={(e) => set(r.code, { price: e.target.value.replace(/[^\d.]/g, "") })}
                        />
                      </td>
                    </tr>
                  );
                })}
                {!shown.length && (
                  <tr>
                    <td colSpan={7} className="td py-8 text-center text-slate-500">
                      Nothing under its reorder point. Tick “Show all items” to order something else.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Card
        title="This store's supplier orders"
        subtitle="Awaiting approval, ordered, rejected and delivered"
      >
        <Table
          empty={!orders.length}
          head={
            <tr>
              <th className="th">PO</th>
              <th className="th">Supplier</th>
              <th className="th">Ordered</th>
              <th className="th text-right">Value</th>
              <th className="th">Status</th>
            </tr>
          }
        >
          {orders.map((p) => (
            <tr key={p.id}>
              <td className="td font-medium text-slate-900">
                {p.poNo}
                <span className="block text-xs font-normal text-slate-500">
                  {p.lines.length} item{p.lines.length === 1 ? "" : "s"} · by {p.createdBy}
                </span>
              </td>
              <td className="td">{supName(p.supplierId)}</td>
              <td className="td">{fmtDate(p.createdOn)}</td>
              <td className="td text-right tabular-nums">{fmtMoney(poValue(p))}</td>
              <td className="td">
                <POStatusBadge po={p} />
                {p.status === "pending" && (
                  <span className="mt-1 flex items-center gap-1 text-xs text-amber-700">
                    <Clock size={12} /> With central purchasing
                  </span>
                )}
                {p.decidedBy && p.status !== "pending" && (
                  <span
                    className={`mt-1 block text-xs ${p.status === "rejected" ? "text-red-700" : "text-slate-500"}`}
                  >
                    {p.status === "rejected" ? (
                      <>
                        <XCircle size={12} className="inline" /> {p.decidedBy}: {p.rejectReason}
                      </>
                    ) : (
                      `Approved by ${p.decidedBy} on ${fmtDate(p.decidedOn!)}`
                    )}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {mine && (
        <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:left-64">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3">
            <p className="text-sm text-slate-700">
              <span className="font-semibold">{chosen.length}</span> item{chosen.length === 1 ? "" : "s"} ·{" "}
              <span className="font-semibold tabular-nums">{fmtMoney(total)}</span>
            </p>
            <input
              className="input w-64 flex-1 py-1.5"
              placeholder="Note for central purchasing (optional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-label="Note for central purchasing"
            />
            {err && (
              <p className="text-sm text-red-700" role="alert">
                {err}
              </p>
            )}
            <button type="button" className="btn-primary" disabled={!chosen.length} onClick={submit}>
              <Send size={16} /> Send for approval
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
