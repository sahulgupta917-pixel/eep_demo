"use client";

// Central purchasing: store managers' purchase orders wait here until approved. Approving sends the
// order to the supplier; rejecting sends it back to the store with a reason.

import Link from "next/link";
import { useMemo, useState } from "react";
import { CheckCircle2, Send, Store, XCircle } from "lucide-react";
import { useStore } from "@/lib/store";
import { decideStorePO, pendingStorePOs } from "@/lib/erp/reorder";
import { categoryOf, categoryRule } from "@/lib/erp/categories";
import { storeById } from "@/lib/erp/stores";
import { recs } from "@/lib/erp/ledger";
import { poValue } from "@/lib/perf";
import { fmtDate, fmtMoney } from "@/lib/utils";
import { Badge, Card, Modal, NoAccess, PageHeader, StatCard, Table } from "@/components/ui";
import { POStatusBadge } from "@/components/PurchaseOrderParts";

export default function PoApprovalsPage() {
  const { data, user, run } = useStore();
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [mineOnly, setMineOnly] = useState(false);
  const itemByRef = useMemo(() => new Map(recs(data, "item").map((it) => [it.refId, it])), [data]);
  if (user!.role !== "admin") return <NoAccess />;

  const supName = (id: string) => data.suppliers.find((s) => s.id === id)?.name ?? "—";
  const buyersOf = (lines: { refId: string }[]) => [
    ...new Set(
      lines.map((l) => categoryRule(data, categoryOf(itemByRef.get(l.refId))).buyer).filter(Boolean),
    ),
  ];
  const pending = pendingStorePOs(data).filter((p) => !mineOnly || buyersOf(p.lines).includes(user!.name));
  const decided = data.purchaseOrders
    .filter((p) => p.storeId && p.decidedOn)
    .sort((a, b) => (b.decidedOn ?? "").localeCompare(a.decidedOn ?? ""))
    .slice(0, 12);
  const pendingValue = pendingStorePOs(data).reduce((s, p) => s + poValue(p), 0);

  const decide = (id: string, ok: boolean, why?: string) => {
    const p = data.purchaseOrders.find((x) => x.id === id)!;
    const e = run((d) => decideStorePO(d, user!, id, ok, why));
    if (e) return setErr(e);
    setErr(null);
    setRejecting(null);
    setReason("");
    setFlash(
      ok
        ? `${p.poNo} approved and sent to ${supName(p.supplierId)}`
        : `${p.poNo} rejected and sent back to the store`,
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="PO approvals"
        subtitle="Purchase orders raised by store managers. Approve to send them to the supplier, or reject with a reason."
        actions={
          <Link href="/admin/purchase-orders" className="btn-ghost">
            All purchase orders
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Waiting for approval"
          value={pendingStorePOs(data).length}
          tone={pendingStorePOs(data).length ? "warn" : "default"}
          hint={fmtMoney(pendingValue)}
        />
        <StatCard
          label="Stores waiting"
          value={new Set(pendingStorePOs(data).map((p) => p.storeId)).size}
          icon={<Store size={18} />}
        />
        <StatCard
          label="Store orders approved"
          value={
            data.purchaseOrders.filter((p) => p.storeId && p.decidedOn && p.status !== "rejected").length
          }
        />
        <StatCard
          label="Store orders rejected"
          value={data.purchaseOrders.filter((p) => p.status === "rejected").length}
        />
      </div>

      {flash && (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 size={16} /> {flash}
        </p>
      )}
      {err && !rejecting && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200" role="alert">
          {err}
        </p>
      )}

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Waiting for you</h2>
        <label className="inline-flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={mineOnly}
            onChange={(e) => setMineOnly(e.target.checked)}
          />
          Only my categories
        </label>
      </div>

      {!pending.length ? (
        <div className="card py-10 text-center text-sm text-slate-500">
          <CheckCircle2 size={28} className="mx-auto mb-2 text-emerald-500" />
          Nothing waiting. Store orders appear here as soon as a store manager sends one.
        </div>
      ) : (
        pending.map((p) => {
          const st = storeById(data, p.storeId);
          const buyers = buyersOf(p.lines);
          return (
            <div key={p.id} className="card space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
                    {p.poNo} <POStatusBadge po={p} />
                  </p>
                  <p className="text-sm text-slate-600">
                    <span className="font-medium">{st?.storeName ?? "Store"}</span> · {p.createdBy} ·{" "}
                    {fmtDate(p.createdOn)} · to {supName(p.supplierId)}
                  </p>
                  {buyers.length > 0 && <p className="text-xs text-slate-500">Buyer: {buyers.join(", ")}</p>}
                  {p.notes.replace(/^Store order for [^·]+(· )?/, "").trim() && (
                    <p className="mt-1 text-sm italic text-slate-600">
                      “{p.notes.replace(/^Store order for [^·]+(· )?/, "").trim()}”
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xl font-semibold tabular-nums text-slate-900">{fmtMoney(poValue(p))}</p>
                  <p className="text-xs text-slate-500">Expected {fmtDate(p.expectedOn)}</p>
                </div>
              </div>
              <Table
                head={
                  <tr>
                    <th className="th">Item</th>
                    <th className="th">Category</th>
                    <th className="th text-right">Qty</th>
                    <th className="th text-right">Unit price</th>
                    <th className="th text-right">Amount</th>
                  </tr>
                }
              >
                {p.lines.map((l) => (
                  <tr key={l.refId}>
                    <td className="td">{l.name}</td>
                    <td className="td text-slate-600">{categoryOf(itemByRef.get(l.refId))}</td>
                    <td className="td text-right tabular-nums">{l.qty}</td>
                    <td className="td text-right tabular-nums">{fmtMoney(l.unitPrice)}</td>
                    <td className="td text-right tabular-nums">{fmtMoney(l.qty * l.unitPrice)}</td>
                  </tr>
                ))}
              </Table>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-primary" onClick={() => decide(p.id, true)}>
                  <Send size={16} /> Approve and send to supplier
                </button>
                <button
                  type="button"
                  className="btn-ghost text-red-700"
                  onClick={() => {
                    setErr(null);
                    setRejecting(p.id);
                  }}
                >
                  <XCircle size={16} /> Reject
                </button>
              </div>
            </div>
          );
        })
      )}

      <Card title="Recently decided">
        <Table
          empty={!decided.length}
          head={
            <tr>
              <th className="th">PO</th>
              <th className="th">Store</th>
              <th className="th text-right">Value</th>
              <th className="th">Decision</th>
            </tr>
          }
        >
          {decided.map((p) => (
            <tr key={p.id}>
              <td className="td font-medium">{p.poNo}</td>
              <td className="td">{storeById(data, p.storeId)?.storeName ?? "—"}</td>
              <td className="td text-right tabular-nums">{fmtMoney(poValue(p))}</td>
              <td className="td">
                {p.status === "rejected" ? <Badge tone="danger">Rejected</Badge> : <POStatusBadge po={p} />}
                <span className="block text-xs text-slate-500">
                  {p.decidedBy} · {fmtDate(p.decidedOn!)}
                  {p.rejectReason ? ` · ${p.rejectReason}` : ""}
                </span>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Modal open={!!rejecting} onClose={() => setRejecting(null)} title="Reject this order">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            decide(rejecting!, false, reason);
          }}
        >
          <label className="block">
            <span className="label">Reason (the store sees this)</span>
            <textarea
              autoFocus
              className="input mt-1.5 min-h-24"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Warehouse has stock, request it from the warehouse instead"
            />
          </label>
          {err && (
            <p className="text-sm text-red-700" role="alert">
              {err}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setRejecting(null)}>
              Cancel
            </button>
            <button type="submit" className="btn-primary bg-red-600">
              Reject order
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
