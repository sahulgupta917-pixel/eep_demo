"use client";

// Executive dashboard: stores, sales team and categories at a glance, each opening its full report.

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight } from "lucide-react";
import { useStore } from "@/lib/store";
import { REPORTS } from "@/lib/erp/reports";
import { isoDate } from "@/lib/utils";
import { fmtMoney } from "@/lib/utils";
import { Badge, Card } from "@/components/ui";
import { ChangeChip } from "@/components/TrendBits";

const ago = (n: number) => isoDate(new Date(Date.now() - n * 864e5));

export default function ExecOperations({ base }: { base: string }) {
  const { data } = useStore();
  const v = useMemo(() => {
    const to = isoDate();
    const month = `${to.slice(0, 8)}01`;
    return {
      stores: REPORTS["store-performance"].run(data, { from: ago(13), to }),
      team: REPORTS["sales-team"].run(data, { from: month, to }),
      cats: REPORTS["category-performance"].run(data, { from: ago(13), to }),
      cust: REPORTS["customer-behaviour"].run(data, { from: ago(13), to }),
    };
  }, [data]);
  const more = (key: string, label = "Full report") => (
    <Link
      href={`${base}/report/${key}`}
      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
    >
      {label} <ArrowRight size={12} />
    </Link>
  );
  // demo stores only have recent counter sales: with nothing to compare, show bills instead of "New"
  const hasPrev = v.stores.rows.some((r) => r.change !== null);
  const s = (r: { summary?: { label: string; value: string }[] }, label: string) =>
    r.summary?.find((x) => x.label === label)?.value ?? "—";

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card
        title="Stores, last 14 days"
        subtitle={`All stores ${s(v.stores, "All stores")}${hasPrev ? ` · ${s(v.stores, "Change")} on the 14 days before` : ` · top: ${s(v.stores, "Top store")}`}`}
        action={more("store-performance")}
      >
        <table className="min-w-full text-sm">
          <thead>
            <tr>
              <th className="th">Store</th>
              <th className="th text-right">Sales</th>
              <th className="th text-right">Avg bill</th>
              <th className="th text-right">{hasPrev ? "Change" : "Bills"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {v.stores.rows.slice(0, 6).map((r) => (
              <tr key={r.store}>
                <td className="td font-medium text-slate-900">{String(r.store).replace(" Store", "")}</td>
                <td className="td text-right tabular-nums">{fmtMoney(r.sales)}</td>
                <td className="td text-right tabular-nums">{fmtMoney(r.avgBill)}</td>
                <td className="td text-right">
                  {!hasPrev ? (
                    <span className="tabular-nums">{r.bills}</span>
                  ) : r.change === null ? (
                    <Badge tone="info">New</Badge>
                  ) : (
                    <ChangeChip value={r.change} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card
        title="Sales team, this month"
        subtitle={`${s(v.team, "Team sales")} sold · ${s(v.team, "Commission due")} commission · ${s(v.team, "On target")} on target`}
        action={more("sales-team")}
      >
        <table className="min-w-full text-sm">
          <thead>
            <tr>
              <th className="th">Salesperson</th>
              <th className="th text-right">Sales</th>
              <th className="th text-right">Of target</th>
              <th className="th text-right">Commission</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {v.team.rows.slice(0, 6).map((r) => (
              <tr key={r.rep}>
                <td className="td font-medium text-slate-900">{r.rep}</td>
                <td className="td text-right tabular-nums">{fmtMoney(r.sales)}</td>
                <td className="td text-right tabular-nums">
                  <span
                    className={
                      r.achieved >= 100 ? "text-emerald-700" : r.achieved < 50 ? "text-amber-700" : ""
                    }
                  >
                    {Math.round(r.achieved)}%
                  </span>
                </td>
                <td className="td text-right tabular-nums">{fmtMoney(r.commission)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card
        title="Categories, last 14 days"
        subtitle={`Top: ${s(v.cats, "Top category")} · ${s(v.cats, "Need buying")} need buying`}
        action={more("category-performance")}
      >
        <table className="min-w-full text-sm">
          <thead>
            <tr>
              <th className="th">Category</th>
              <th className="th text-right">Sales</th>
              <th className="th text-right">Margin</th>
              <th className="th text-right">Days of cover</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {v.cats.rows.slice(0, 6).map((r) => (
              <tr key={r.category}>
                <td className="td font-medium text-slate-900">
                  {r.category} {r.toBuy > 0 && <Badge tone="warn">buy</Badge>}
                </td>
                <td className="td text-right tabular-nums">{fmtMoney(r.sales)}</td>
                <td className="td text-right tabular-nums">{r.margin.toFixed(1)}%</td>
                <td className="td text-right tabular-nums">{r.cover ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card
        title="Customers, last 14 days"
        subtitle="How customers buy across stores and wholesale"
        action={more("customer-behaviour")}
      >
        <div className="grid grid-cols-2 gap-3">
          {(v.cust.summary ?? []).map((x) => (
            <div key={x.label} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
              <p className="text-xs text-slate-500">{x.label}</p>
              <p className="mt-0.5 text-base font-semibold text-slate-900">{x.value}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Visits per customer: {(v.cust.chart?.data ?? []).map((sg) => `${sg.seg} ${sg.n}`).join(" · ")}
        </p>
      </Card>
    </div>
  );
}
