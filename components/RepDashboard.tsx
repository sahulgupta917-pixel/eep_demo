"use client";

// The salesperson's dashboard: only what helps sell. What's in stock and at what price, each client's
// credit, their target and the commission earned so far.

import Link from "next/link";
import { useMemo, useState } from "react";
import { CheckSquare, ClipboardList, Coins, CreditCard, Search, ShoppingBag, Target } from "lucide-react";
import { useStore } from "@/lib/store";
import { availability, creditLeft, repCommission } from "@/lib/erp/clientOrders";
import { recs } from "@/lib/erp/ledger";
import { repStats } from "@/lib/perf";
import { fmtMoney } from "@/lib/utils";
import { Badge, Card, PageHeader, StatCard } from "@/components/ui";
import { Progress } from "@/components/PerformanceView";
import MyRequests from "@/components/MyRequests";

export default function RepDashboard() {
  const { data, user } = useStore();
  const base = `/${user!.role}`;
  const [q, setQ] = useState("");
  const [cq, setCq] = useState("");
  const st = repStats(data, user!.name);
  const com = repCommission(data, user!);
  const stock = useMemo(() => availability(data), [data]);
  const credit = useMemo(
    () =>
      creditLeft(data).sort(
        (a, b) => (a.left ?? Number.POSITIVE_INFINITY) - (b.left ?? Number.POSITIVE_INFINITY),
      ),
    [data],
  );
  const toPick = recs(data, "pick-list").filter(
    (p) => p.docstatus === 0 && p.createdBy === user!.name && p.purpose === "Delivery",
  ).length;
  const target = user!.monthlySalesTarget || 0;
  const pct = target ? Math.round((st.salesMonth / target) * 100) : 0;
  const tight = credit.filter((c) => c.status === "Over limit" || c.status === "Near limit").length;

  const term = q.trim().toLowerCase();
  const items = (
    term
      ? stock.filter(
          (s) =>
            s.name.toLowerCase().includes(term) ||
            s.group.toLowerCase().includes(term) ||
            s.code.toLowerCase().includes(term),
        )
      : stock.filter((s) => s.free > 0)
  ).slice(0, 8);
  const ct = cq.trim().toLowerCase();
  const clients = credit.filter((c) => !ct || c.name.toLowerCase().includes(ct)).slice(0, 8);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hi ${user!.name.split(" ")[0]}`}
        subtitle="Stock, prices, client credit, your target and commission."
        actions={
          <Link href={`${base}/order`} className="btn-primary">
            <ShoppingBag size={16} /> New client order
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Sales this month"
          value={fmtMoney(st.salesMonth)}
          icon={<Target size={18} />}
          tone={pct >= 100 ? "good" : "default"}
          hint={target ? `${pct}% of ${fmtMoney(target)} target` : "No target set"}
        />
        <StatCard
          label="Commission this month"
          value={fmtMoney(com.earned)}
          icon={<Coins size={18} />}
          hint={`${Math.round(com.rate * 1000) / 10}% of sales · last month ${fmtMoney(com.lastMonth)}`}
        />
        <StatCard
          label="Clients near or over limit"
          value={tight}
          icon={<CreditCard size={18} />}
          tone={tight ? "warn" : "default"}
          hint="Check before taking an order"
        />
        <StatCard
          label="My orders being picked"
          value={toPick}
          icon={<ClipboardList size={18} />}
          hint="Picking lists open in the warehouse"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Product availability and prices" subtitle="Free to sell in the warehouse right now">
          <div className="relative mb-3">
            <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              className="input py-1.5 pl-8"
              placeholder="Search a product or category"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search products"
            />
          </div>
          <table className="min-w-full text-sm">
            <thead>
              <tr>
                <th className="th">Product</th>
                <th className="th text-right">Free</th>
                <th className="th text-right">Price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((s) => (
                <tr key={s.code}>
                  <td className="td">
                    <p className="font-medium text-slate-900">{s.name}</p>
                    <p className="text-xs text-slate-500">{s.group}</p>
                  </td>
                  <td className="td text-right tabular-nums">
                    {s.free} {s.uom}
                    <span className="block">
                      <Badge tone={s.status === "Out" ? "danger" : s.status === "Low" ? "warn" : "good"}>
                        {s.status}
                      </Badge>
                    </span>
                  </td>
                  <td className="td text-right font-medium tabular-nums">{fmtMoney(s.price)}</td>
                </tr>
              ))}
              {!items.length && (
                <tr>
                  <td colSpan={3} className="td py-6 text-center text-slate-500">
                    No product matches.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>

        <Card title="Client credit limits" subtitle="Least credit left first">
          <div className="relative mb-3">
            <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              className="input py-1.5 pl-8"
              placeholder="Search a client"
              value={cq}
              onChange={(e) => setCq(e.target.value)}
              aria-label="Search clients"
            />
          </div>
          <table className="min-w-full text-sm">
            <thead>
              <tr>
                <th className="th">Client</th>
                <th className="th text-right">Limit</th>
                <th className="th text-right">Owes</th>
                <th className="th text-right">Left</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {clients.map((c) => (
                <tr key={c.name}>
                  <td className="td">
                    <p className="font-medium text-slate-900">{c.name}</p>
                    {c.status !== "OK" && c.status !== "No limit" && (
                      <Badge tone={c.status === "Over limit" ? "danger" : "warn"}>{c.status}</Badge>
                    )}
                  </td>
                  <td className="td text-right tabular-nums">{c.limit ? fmtMoney(c.limit) : "—"}</td>
                  <td className="td text-right tabular-nums">{fmtMoney(c.due)}</td>
                  <td
                    className={`td text-right font-medium tabular-nums ${c.left !== null && c.left <= 0 ? "text-red-700" : "text-emerald-700"}`}
                  >
                    {c.left === null ? "No limit" : fmtMoney(c.left)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="Targets and commission"
          action={
            <Link
              href={`${base}/performance`}
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Details →
            </Link>
          }
        >
          <div className="space-y-4">
            <Progress label="Sales this month" value={st.salesMonth} target={target} money />
            <Progress label="Tasks done this week" value={st.tasksWeek} target={user!.weeklyTaskTarget} />
            <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3 text-sm ring-1 ring-slate-200/70">
              <div>
                <p className="text-xs text-slate-500">Commission rate</p>
                <p className="font-semibold">{Math.round(com.rate * 1000) / 10}%</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Earned this month</p>
                <p className="font-semibold tabular-nums">{fmtMoney(com.earned)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">At target you&apos;d earn</p>
                <p className="font-semibold tabular-nums">
                  {fmtMoney(Math.max(target, st.salesMonth) * com.rate)}
                </p>
              </div>
            </div>
            <Link href={`${base}/tasks`} className="btn-ghost w-full">
              <CheckSquare size={16} /> {st.openTasks} task{st.openTasks === 1 ? "" : "s"} open
            </Link>
          </div>
        </Card>
        <MyRequests limit={4} />
      </div>
    </div>
  );
}
