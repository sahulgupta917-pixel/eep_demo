"use client";

// Warehouse / wholesale dashboard: buying trends, purchase order tracking, and seasonal buying and pricing.

import Link from "next/link";
import { useMemo } from "react";
import { CalendarRange, Clock, PackageCheck, Truck } from "lucide-react";
import { useStore } from "@/lib/store";
import { buyingTrend, poTracking, seasonality } from "@/lib/erp/buying";
import { storeById } from "@/lib/erp/stores";
import { poValue } from "@/lib/perf";
import { fmtDate, fmtMoney } from "@/lib/utils";
import { Card } from "@/components/ui";
import { BarChartBox, LineChartBox } from "@/components/charts";
import { POStatusBadge } from "@/components/PurchaseOrderParts";

export default function BuyingPanel({ base, readOnly }: { base: string; readOnly?: boolean }) {
  // the executive can't open the purchase order pages: their links go to the tracking report instead
  const link = (href: string) => (readOnly ? "report/po-tracking?groupBy=Status" : href);
  const { data } = useStore();
  const trend = useMemo(() => buyingTrend(data), [data]);
  const season = useMemo(() => seasonality(data), [data]);
  const po = useMemo(() => poTracking(data), [data]);
  const sup = (id: string) => data.suppliers.find((s) => s.id === id)?.name ?? "—";
  const last = trend[10],
    prev = trend[9];
  const ch = prev?.buying ? Math.round(((last.buying - prev.buying) / prev.buying) * 1000) / 10 : null;

  const tiles = [
    {
      label: "Awaiting approval",
      value: po.pending.length,
      href: "po-approvals",
      icon: Clock,
      tone: "text-amber-600",
    },
    {
      label: "Ordered",
      value: po.ordered.length,
      href: "purchase-orders?tab=sent",
      icon: Truck,
      tone: "text-violet-600",
    },
    {
      label: "Part delivered",
      value: po.partial.length,
      href: "purchase-orders?tab=partial",
      icon: PackageCheck,
      tone: "text-sky-600",
    },
    {
      label: "Overdue",
      value: po.overdue.length,
      href: "purchase-orders?tab=open",
      icon: CalendarRange,
      tone: po.overdue.length ? "text-red-600" : "text-slate-500",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card
          title="Buying trend"
          subtitle="Stock bought each month (at cost) and purchase orders raised"
          action={
            ch !== null ? (
              <div className="text-right">
                <p className="text-xs text-slate-500">Last full month</p>
                <p className="text-sm font-semibold text-slate-900">{fmtMoney(last.buying)}</p>
              </div>
            ) : undefined
          }
        >
          <BarChartBox
            data={trend}
            xKey="month"
            money
            height={240}
            series={[
              { key: "buying", label: "Stock bought", color: "#9b8cf5" },
              { key: "poValue", label: "Purchase orders", color: "#4fd1c5" },
            ]}
          />
        </Card>

        <Card
          title="Purchase order tracking"
          subtitle={`${fmtMoney(po.openValue)} on order · ${po.dueThisWeek.length} due this week`}
          action={
            <Link
              href={`${base}/${readOnly ? "report/po-tracking" : "purchase-orders"}`}
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              All orders →
            </Link>
          }
        >
          <div className="grid grid-cols-4 gap-2">
            {tiles.map((t) => (
              <Link
                key={t.label}
                href={`${base}/${link(t.href)}`}
                className="rounded-xl bg-slate-50 p-2.5 text-center ring-1 ring-slate-200/70 transition hover:bg-white hover:shadow-sm"
              >
                <t.icon size={16} className={`mx-auto ${t.tone}`} />
                <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{t.value}</p>
                <p className="text-[11px] leading-tight text-slate-500">{t.label}</p>
              </Link>
            ))}
          </div>
          <ul className="mt-4 divide-y divide-slate-100 text-sm">
            {po.next.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">
                    {p.poNo} · {sup(p.supplierId)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {p.status === "pending"
                      ? `From ${storeById(data, p.storeId)?.storeName ?? "a store"}`
                      : `Expected ${fmtDate(p.expectedOn)}`}{" "}
                    · {fmtMoney(poValue(p))}
                  </p>
                </div>
                <POStatusBadge po={p} showDate={false} />
              </li>
            ))}
            {!po.next.length && <li className="py-4 text-center text-slate-500">No open orders.</li>}
          </ul>
        </Card>
      </div>

      <Card
        title="Seasonal buying and pricing"
        subtitle={`Average of ${season.years[2]}–${season.years[0]}. 100 = an average month. Buying index = stock bought; price level = average bill value.`}
      >
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <LineChartBox
            data={season.rows}
            xKey="month"
            height={240}
            series={[
              { key: "buyingIndex", label: "Buying index", color: "#9b8cf5" },
              { key: "priceIndex", label: "Price level index", color: "#f9b384" },
            ]}
          />
          <div className="space-y-4 text-sm">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Busiest buying months
              </p>
              <ul className="mt-2 space-y-1.5">
                {season.peaks.map((p) => (
                  <li key={p.month} className="flex justify-between">
                    <span className="font-medium text-slate-900">{p.month}</span>
                    <span className="tabular-nums text-slate-600">
                      {p.buyingIndex} · {fmtMoney(p.avgBuying)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl bg-violet-50 p-3 text-violet-900 ring-1 ring-violet-200">
              <p className="font-semibold">Buy ahead in {[...new Set(season.buyAhead)].join(", ")}</p>
              <p className="mt-0.5 text-xs text-violet-800">
                Order the month before the peaks, while suppliers have stock and prices are steady.
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Quietest months</p>
              <p className="mt-1 text-slate-700">
                {season.quiet.map((q) => `${q.month} (${q.buyingIndex})`).join(", ")}: keep orders small.
              </p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
