"use client";

// Category management: the buying rules behind dynamic reordering and store purchase orders.

import Link from "next/link";
import { useMemo, useState } from "react";
import { Layers, ShoppingCart, TrendingDown, TrendingUp } from "lucide-react";
import { useStore } from "@/lib/store";
import { DEMAND_DAYS, categoryRows, setCategoryRule, type CategoryRule } from "@/lib/erp/categories";
import { needsBuying, reorderRows } from "@/lib/erp/reorder";
import { SECTION_META, fmtMoney, fmtNum } from "@/lib/utils";
import { Badge, NoAccess, PageHeader, StatCard } from "@/components/ui";
import ExportMenu from "@/components/ExportMenu";
import type { Section } from "@/lib/types";

export default function CategoriesPage() {
  const { data, user, update } = useStore();
  const [q, setQ] = useState("");
  const [saved, setSaved] = useState("");
  const rows = useMemo(() => categoryRows(data), [data]);
  const toBuy = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of reorderRows(data)) if (needsBuying(r)) m.set(r.category, (m.get(r.category) ?? 0) + 1);
    return m;
  }, [data]);
  if (user!.role !== "admin") return <NoAccess />;

  const buyers = data.users.filter((u) => u.active && u.role === "admin");
  const shown = rows.filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase()));
  const save = (cat: string, patch: Partial<CategoryRule>) => {
    update((d) => setCategoryRule(d, cat, patch));
    setSaved(cat);
    setTimeout(() => setSaved((s) => (s === cat ? "" : s)), 1500);
  };
  const num = (v: string, min = 0, max = 120) => Math.min(max, Math.max(min, Math.round(Number(v) || 0)));
  const totalSold = rows.reduce((s, r) => s + r.soldValue, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categories"
        subtitle="Buying rules for each category. Reorder points follow recent sales using these lead, safety and cover days."
        actions={
          <>
            <ExportMenu
              filename="categories"
              sheet="Categories"
              rows={() =>
                rows.map((r) => ({
                  Category: r.name,
                  "Business unit": SECTION_META[r.section as Section]?.label ?? r.section,
                  Items: r.items,
                  [`Units sold (${DEMAND_DAYS} days)`]: r.soldQty,
                  [`Sales (${DEMAND_DAYS} days)`]: r.soldValue,
                  "Change vs previous %": r.change ?? "",
                  "Lead time (days)": r.rule.leadDays,
                  "Safety stock (days)": r.rule.safetyDays,
                  "Order covers (days)": r.rule.coverDays,
                  Buyer: r.rule.buyer ?? "",
                  "Store orders need approval": r.rule.storeApproval ? "Yes" : "No",
                  "Items to buy now": toBuy.get(r.name) ?? 0,
                }))
              }
            />
            <Link href="/admin/reorder" className="btn-primary">
              <ShoppingCart size={16} /> Buy stock
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Categories" value={rows.length} icon={<Layers size={18} />} />
        <StatCard label={`Sales, last ${DEMAND_DAYS} days`} value={fmtMoney(totalSold)} />
        <StatCard
          label="Categories with items to buy"
          value={[...toBuy.keys()].length}
          tone={toBuy.size ? "warn" : "default"}
          hint={`${[...toBuy.values()].reduce((a, b) => a + b, 0)} items under their reorder point`}
        />
        <StatCard
          label="Custom rules"
          value={rows.filter((r) => r.custom).length}
          hint="The rest use 5 lead · 3 safety · 14 cover days"
        />
      </div>

      <div className="card p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <p className="text-sm text-slate-600">
            Reorder point = units sold a day × (lead time + safety days). One order tops stock up to cover the
            cover days as well. Changes apply straight away on Buy stock.
          </p>
          <input
            className="input w-56 py-1.5"
            placeholder="Search categories"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search categories"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="rtable stack min-w-full text-sm">
            <thead>
              <tr>
                <th className="th">Category</th>
                <th className="th text-right">Items</th>
                <th className="th text-right">Sales, {DEMAND_DAYS} days</th>
                <th className="th">Lead time</th>
                <th className="th">Safety stock</th>
                <th className="th">Order covers</th>
                <th className="th">Buyer</th>
                <th className="th">Store orders</th>
                <th className="th text-right">To buy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((r) => (
                <tr key={r.name} className={saved === r.name ? "bg-emerald-50/60" : ""}>
                  <td className="td">
                    <p className="font-medium text-slate-900">{r.name}</p>
                    <p className="flex items-center gap-1.5 text-xs text-slate-500">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: SECTION_META[r.section as Section]?.color }}
                      />
                      {SECTION_META[r.section as Section]?.label ?? r.section}
                      {saved === r.name && <span className="font-medium text-emerald-700"> · saved</span>}
                    </p>
                  </td>
                  <td className="td text-right tabular-nums">{r.items}</td>
                  <td className="td text-right tabular-nums">
                    {fmtMoney(r.soldValue)}
                    <span className="block text-xs text-slate-500">
                      {fmtNum(r.soldQty)} units
                      {r.change !== null && (
                        <span className={r.change >= 0 ? "text-emerald-700" : "text-red-700"}>
                          {" "}
                          {r.change >= 0 ? (
                            <TrendingUp size={12} className="inline" />
                          ) : (
                            <TrendingDown size={12} className="inline" />
                          )}{" "}
                          {Math.abs(r.change)}%
                        </span>
                      )}
                    </span>
                  </td>
                  {(["leadDays", "safetyDays", "coverDays"] as const).map((k) => (
                    <td key={k} className="td">
                      <label className="inline-flex items-center gap-1.5 text-sm">
                        <input
                          type="number"
                          min={k === "leadDays" ? 1 : 0}
                          max={120}
                          className="input w-16 px-2 py-1 text-right tabular-nums"
                          defaultValue={r.rule[k]}
                          aria-label={`${r.name} ${k}`}
                          onBlur={(e) => {
                            const v = num(e.target.value, k === "leadDays" ? 1 : 0);
                            e.target.value = String(v);
                            if (v !== r.rule[k]) save(r.name, { [k]: v });
                          }}
                        />
                        <span className="text-slate-500">days</span>
                      </label>
                    </td>
                  ))}
                  <td className="td">
                    <select
                      className="input w-40 py-1"
                      value={r.rule.buyer ?? ""}
                      aria-label={`${r.name} buyer`}
                      onChange={(e) => save(r.name, { buyer: e.target.value || undefined })}
                    >
                      <option value="">Central team</option>
                      {buyers.map((u) => (
                        <option key={u.id} value={u.name}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="td">
                    <label className="inline-flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={r.rule.storeApproval}
                        onChange={(e) => save(r.name, { storeApproval: e.target.checked })}
                      />
                      Need approval
                    </label>
                  </td>
                  <td className="td text-right">
                    {toBuy.get(r.name) ? (
                      <Badge tone="warn">
                        {toBuy.get(r.name)} item{toBuy.get(r.name) === 1 ? "" : "s"}
                      </Badge>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
