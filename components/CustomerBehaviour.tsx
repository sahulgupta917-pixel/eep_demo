"use client";

// Sales trends: one store (or all of them) and how its customers behave.

import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { change, customerBehaviour, type Period } from "@/lib/erp/trends";
import { stores } from "@/lib/erp/stores";
import { fmtMoney } from "@/lib/utils";
import { Badge, Card } from "@/components/ui";
import { BarChartBox } from "@/components/charts";
import { ChangeChip } from "@/components/TrendBits";
import ExportMenu from "@/components/ExportMenu";

export default function CustomerBehaviour({
  period,
  storeId,
  setStoreId,
}: {
  period: Period;
  storeId: string;
  setStoreId: (id: string) => void;
}) {
  const { data } = useStore();
  const list = stores(data);
  const cb = useMemo(() => customerBehaviour(data, period, storeId || undefined), [data, period, storeId]);
  const c = cb.cur,
    p = cb.prev;
  const name = storeId
    ? (list.find((s) => s.id === storeId)?.storeName ?? "Store")
    : "All stores and wholesale";
  const tiles: { label: string; value: string; ch: number | null; hint?: string }[] = [
    { label: "Sales", value: fmtMoney(c.sales), ch: change(c.sales, p.sales) },
    { label: "Bills", value: String(c.bills), ch: change(c.bills, p.bills) },
    {
      label: "Customers",
      value: String(c.customers),
      ch: change(c.customers, p.customers),
      hint: `${c.newCustomers} new · ${c.returning} returning`,
    },
    {
      label: "Repeat customers",
      value: `${c.repeatRate}%`,
      ch: change(c.repeatRate, p.repeatRate),
      hint: "Bought 2+ times this period",
    },
    {
      label: "Average bill",
      value: fmtMoney(c.avgBill),
      ch: change(c.avgBill, p.avgBill),
      hint: `${c.itemsPerBill} items per bill`,
    },
    {
      label: "Days between visits",
      value: c.daysBetween === null ? "—" : String(c.daysBetween),
      ch: null,
      hint: `${c.billsPerCustomer} bills per customer`,
    },
  ];

  return (
    <Card
      title="Store view and customer behaviour"
      subtitle={`${name} · this period against ${cb.range.vs} · ${c.knownShare}% of bills have a known customer`}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="input w-56 py-1.5"
            value={storeId}
            onChange={(e) => setStoreId(e.target.value)}
            aria-label="Store"
          >
            <option value="">All stores and wholesale</option>
            {list.map((s) => (
              <option key={s.id} value={s.id}>
                {s.storeName}
              </option>
            ))}
          </select>
          <ExportMenu
            filename={`customer-behaviour-${storeId || "all"}`}
            sheet="Customers"
            rows={() =>
              c.top.map((t) => ({
                Store: name,
                Customer: t.name,
                Bills: t.bills,
                Spend: t.spend,
                "New this period": t.isNew ? "Yes" : "No",
              }))
            }
          />
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
            <p className="text-xs text-slate-500">{t.label}</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">{t.value}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              {t.ch !== null && <ChangeChip value={t.ch} />}
              {t.hint && <span>{t.hint}</span>}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-900">Busiest days of the week</p>
          <BarChartBox
            data={c.byDay}
            xKey="day"
            money
            height={220}
            series={[{ key: "sales", label: "Sales", color: "#9b8cf5" }]}
          />
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-900">Best customers</p>
          <table className="min-w-full text-sm">
            <thead>
              <tr>
                <th className="th">Customer</th>
                <th className="th text-right">Bills</th>
                <th className="th text-right">Spend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {c.top.map((t) => (
                <tr key={t.key}>
                  <td className="td">
                    {t.name} {t.isNew && <Badge tone="info">New</Badge>}
                  </td>
                  <td className="td text-right tabular-nums">{t.bills}</td>
                  <td className="td text-right tabular-nums">{fmtMoney(t.spend)}</td>
                </tr>
              ))}
              {!c.top.length && (
                <tr>
                  <td colSpan={3} className="td py-6 text-center text-slate-500">
                    No known customers in this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Card>
  );
}
