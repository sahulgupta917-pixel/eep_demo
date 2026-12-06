"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  BellOff,
  Cake,
  CheckCircle2,
  Clock,
  Download,
  Gift,
  Heart,
  PartyPopper,
  Plus,
  Sparkles,
  Users,
} from "lucide-react";
import { useStore } from "@/lib/store";
import {
  autoSendWishes,
  celebrations,
  dayMonth,
  loyaltyOf,
  loyaltySummary,
  pointsLabel,
  memberStats,
  pendingWishes,
  saveMember,
  TIER_TONE,
  wishText,
  type Celebration,
  type LoyaltySettings,
} from "@/lib/erp/loyalty";
import { Badge, Card, Modal, NoAccess, PageHeader, StatCard, TabButtons, Table } from "@/components/ui";
import { FullViewButton } from "@/components/FullView";
import MemberForm, { blankMember } from "@/components/loyalty/MemberForm";
import { downloadCsv, fmtDate, fmtMoney } from "@/lib/utils";

type Tab = "members" | "celebrations" | "activity" | "rules";

const KIND_LABEL: Record<string, string> = {
  earn: "Earned",
  redeem: "Used",
  welcome: "Welcome bonus",
  birthday: "Birthday bonus",
  anniversary: "Anniversary bonus",
  adjust: "Adjustment",
  reverse: "Return",
};

const initials = (name: string) =>
  name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** one birthday / anniversary: festive header, who it is, and whether the wish has gone out */
function CelebrationCard({
  c,
  portal,
  text,
  P,
}: {
  c: Celebration;
  portal: string;
  text: string;
  P: string;
}) {
  const isB = c.kind === "birthday";
  const today = c.inDays === 0;
  const when = today ? "Today" : c.inDays === 1 ? "Tomorrow" : `in ${c.inDays} days`;
  const sentAt = c.wish?.at && c.wish.at.length > 10 ? new Date(c.wish.at) : null;
  return (
    <div
      className={`celebrate-card group overflow-hidden rounded-2xl bg-white shadow-sm ring-1 transition hover:-translate-y-1 hover:shadow-lg ${
        today ? "ring-rose-200" : "ring-slate-200"
      }`}
    >
      <div className={`celebrate-head relative h-20 ${isB ? "is-birthday" : "is-anniversary"}`}>
        <span className="absolute right-3 top-3 rounded-full bg-white/85 px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm">
          {today ? "🎉 Today" : `${dayMonth(c.date)} · ${when}`}
        </span>
        <span className="absolute -bottom-6 left-4 grid h-14 w-14 place-items-center rounded-2xl bg-white text-lg font-bold text-slate-800 shadow-md ring-4 ring-white">
          {initials(c.member.name)}
          <span
            className={`absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full text-white shadow ${
              isB ? "bg-rose-500" : "bg-violet-500"
            }`}
          >
            {isB ? <Cake size={14} /> : <Heart size={14} />}
          </span>
        </span>
      </div>

      <div className="flex flex-col gap-3 px-4 pb-4 pt-8">
        <div>
          <Link
            href={`/${portal}/loyalty/${c.member.id}`}
            className="text-base font-semibold text-slate-900 hover:underline"
          >
            {c.member.name}
          </Link>
          <p className="text-sm text-slate-600">
            {isB
              ? `Birthday · turning ${c.years}`
              : `Anniversary · ${c.years} year${c.years === 1 ? "" : "s"}`}
          </p>
        </div>

        {c.wished ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <CheckCircle2 size={15} /> Wish sent
                {sentAt && (
                  <span className="font-normal text-emerald-600">
                    · {sentAt.toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" })}
                  </span>
                )}
              </span>
              {!!c.wish?.bonus && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200">
                  <Gift size={13} /> +{c.wish.bonus} {P}
                </span>
              )}
            </div>
            <p className="celebrate-bubble relative rounded-xl rounded-tl-sm bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600 ring-1 ring-slate-100">
              {text}
            </p>
          </>
        ) : !c.member.optIn ? (
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-600">
            <BellOff size={14} /> Not sent · has not agreed to messages
          </span>
        ) : (
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1 text-sm text-violet-700 ring-1 ring-violet-100">
            <Clock size={14} /> Wish goes out automatically on {dayMonth(c.date)}
          </span>
        )}
      </div>
    </div>
  );
}

export default function LoyaltyPage() {
  const { portal } = useParams<{ portal: string }>();
  const router = useRouter();
  const { data, user, run } = useStore();
  const [tab, setTab] = useState<Tab>("members");
  const [q, setQ] = useState("");
  const [tier, setTier] = useState("all");
  const [span, setSpan] = useState(7);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState("");
  const L = loyaltyOf(data);
  const P = pointsLabel(data);
  const sum = useMemo(() => loyaltySummary(data), [data]);
  const rows = useMemo(
    () =>
      L.members
        .map((m) => ({ m, s: memberStats(data, m.id) }))
        .sort((a, b) => (b.s.lastVisit || b.m.joinedOn).localeCompare(a.s.lastVisit || a.m.joinedOn)),
    [data, L.members],
  );
  const cel = useMemo(() => celebrations(data, span), [data, span]);
  // wishes go out by themselves on the day (also if the app was left open past midnight)
  const pending = pendingWishes(data);
  useEffect(() => {
    if (pending > 0) run((d) => void autoSendWishes(d));
  }, [pending, run]);
  const todays = useMemo(() => celebrations(data, 0), [data]);
  const today = useMemo(() => celebrations(data, 0).length, [data]);
  if (!["admin", "rep", "store", "executive"].includes(user!.role)) return <NoAccess />;
  const canEdit = user!.role !== "executive";
  const isAdmin = user!.role === "admin";

  const s = q.trim().toLowerCase();
  const shown = rows.filter(
    ({ m, s: st }) =>
      (tier === "all" || st.tier.name === tier) &&
      (!s ||
        m.name.toLowerCase().includes(s) ||
        m.email.toLowerCase().includes(s) ||
        m.phone.replace(/\D/g, "").includes(s.replace(/\D/g, "") || "~")),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Loyalty & rewards"
        subtitle={`Members, ${P}, tiers and birthday / anniversary wishes. ${P} are earned on every counter bill and used at the till.`}
        actions={
          <>
            <button
              className="btn-ghost"
              onClick={() =>
                downloadCsv(
                  "loyalty-members.csv",
                  shown.map(({ m, s: st }) => ({
                    "Client Name": m.name,
                    "Contact No.": m.phone,
                    Email: m.email,
                    Birthday: m.birthday,
                    Anniversary: m.anniversary,
                    Tier: st.tier.name,
                    Points: st.points,
                    Visits: st.visits,
                    "Total Spend": st.spend,
                    "Last Visit": st.lastVisit,
                    "Joined On": m.joinedOn,
                  })),
                )
              }
            >
              <Download size={16} /> CSV
            </button>
            <FullViewButton />
            {canEdit && (
              <button
                className="btn-primary"
                onClick={() => {
                  setErr(null);
                  setAdding(true);
                }}
              >
                <Plus size={16} /> Add member
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
        <StatCard
          label="Members"
          value={sum.members.toLocaleString("en-CA")}
          icon={<Users size={16} />}
          hint={`${sum.newThisMonth} joined this month`}
        />
        <StatCard
          label="Active, last 90 days"
          value={sum.active.toLocaleString("en-CA")}
          icon={<Sparkles size={16} />}
          tone="good"
          hint={`${sum.repeatRate}% came back more than once`}
        />
        <StatCard
          label={`${P} outstanding`}
          value={sum.outstanding.toLocaleString("en-CA")}
          icon={<Gift size={16} />}
          tone="warn"
          hint={`Worth ${fmtMoney(sum.liability)} · ${sum.redeemRate}% used so far`}
        />
        <StatCard
          label="Member sales, 90 days"
          value={fmtMoney(sum.memberSales90)}
          icon={<Heart size={16} />}
          hint={`${sum.shareOfSales}% of counter sales · avg bill ${fmtMoney(sum.avgMemberBill)} vs ${fmtMoney(sum.avgOtherBill)}`}
        />
      </div>

      <TabButtons
        tabs={[
          { id: "members" as Tab, label: "Members", count: L.members.length },
          { id: "celebrations" as Tab, label: "Birthdays & anniversaries", count: today || undefined },
          { id: "activity" as Tab, label: `${P} activity` },
          { id: "rules" as Tab, label: "Programme rules" },
        ]}
        active={tab}
        onChange={setTab}
      />

      {flash && (
        <div
          className="rounded-xl bg-teal-50 px-4 py-2.5 text-sm text-teal-800 ring-1 ring-teal-200"
          role="status"
        >
          {flash}
        </div>
      )}

      {tab === "members" && (
        <div className="space-y-3">
          <div className="no-print flex flex-wrap items-center gap-2">
            <input
              className="input max-w-xs"
              placeholder="Search name, phone or email…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select className="input w-auto" value={tier} onChange={(e) => setTier(e.target.value)}>
              <option value="all">All tiers</option>
              {L.settings.tiers.map((t) => (
                <option key={t.name}>{t.name}</option>
              ))}
            </select>
            <span className="ml-auto text-sm text-slate-500">{shown.length} members</span>
          </div>
          <Table
            empty={!shown.length}
            fullState={{ q, tier }}
            head={
              <tr>
                <th className="th">Client Name</th>
                <th className="th">Contact No.</th>
                <th className="th">Email</th>
                <th className="th">Birthday</th>
                <th className="th">Anniversary</th>
                <th className="th">Tier</th>
                <th className="th text-right">Visits</th>
                <th className="th text-right">Total Spend</th>
                <th className="th">Last Visit</th>
                <th className="th text-right">{P}</th>
              </tr>
            }
          >
            {shown.map(({ m, s: st }) => (
              <tr
                key={m.id}
                className="cursor-pointer"
                onClick={() => router.push(`/${portal}/loyalty/${m.id}`)}
              >
                <td className="td font-medium text-slate-900">{m.name}</td>
                <td className="td tabular-nums">{m.phone}</td>
                <td className="td">{m.email || "—"}</td>
                <td className="td">{dayMonth(m.birthday)}</td>
                <td className="td">{dayMonth(m.anniversary)}</td>
                <td className="td">
                  <span className={`badge ring-1 ${TIER_TONE[st.tier.name] ?? TIER_TONE.Silver}`}>
                    {st.tier.name}
                  </span>
                </td>
                <td className="td text-right tabular-nums">{st.visits}</td>
                <td className="td text-right tabular-nums">{fmtMoney(st.spend)}</td>
                <td className="td">{st.lastVisit ? fmtDate(st.lastVisit) : "—"}</td>
                <td className="td text-right font-semibold tabular-nums text-violet-700">
                  {st.points.toLocaleString("en-CA")}
                </td>
              </tr>
            ))}
          </Table>
        </div>
      )}

      {tab === "celebrations" && (
        <div className="space-y-5">
          {/* today at a glance */}
          <div className="celebrate-banner relative overflow-hidden rounded-2xl p-5 sm:p-6">
            <div className="relative flex flex-wrap items-center gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/80 text-rose-500 shadow-sm">
                <PartyPopper size={24} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold text-slate-900">
                  {todays.length
                    ? `${todays.length} celebration${todays.length === 1 ? "" : "s"} today`
                    : "No celebrations today"}
                </p>
                <p className="text-sm text-slate-600">
                  {todays.length
                    ? `${todays.filter((c) => c.wished).length} wish${todays.filter((c) => c.wished).length === 1 ? "" : "es"} sent automatically · `
                    : ""}
                  Wishes go out by themselves on the day, with {L.settings.birthdayBonus} bonus {P} for a
                  birthday and {L.settings.anniversaryBonus} for an anniversary.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 rounded-full bg-white/70 p-1 shadow-sm">
                {[
                  [0, "Today"],
                  [7, "Next 7 days"],
                  [30, "Next 30 days"],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${span === v ? "bg-violet-600 text-white shadow" : "text-slate-600 hover:bg-white"}`}
                    onClick={() => setSpan(v as number)}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {cel.length ? (
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {cel.map((c) => (
                <CelebrationCard
                  key={c.member.id + c.kind}
                  c={c}
                  portal={portal}
                  text={wishText(data, c)}
                  P={P}
                />
              ))}
            </div>
          ) : (
            <Card>
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <Cake size={28} className="text-violet-300" />
                <p className="text-sm text-slate-500">No birthdays or anniversaries in this period.</p>
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === "activity" && (
        <Table
          head={
            <tr>
              <th className="th">Posting Date</th>
              <th className="th">Client Name</th>
              <th className="th">Transaction Type</th>
              <th className="th">Invoice No.</th>
              <th className="th">Remarks</th>
              <th className="th text-right">{P}</th>
            </tr>
          }
          preview={7}
        >
          {[...L.txns]
            .sort((a, b) => b.date.localeCompare(a.date))
            .slice(0, 600)
            .map((t) => {
              const m = L.members.find((x) => x.id === t.memberId);
              return (
                <tr key={t.id}>
                  <td className="td">{fmtDate(t.date)}</td>
                  <td className="td">
                    {m ? (
                      <Link
                        href={`/${portal}/loyalty/${m.id}`}
                        className="font-medium text-slate-900 hover:underline"
                      >
                        {m.name}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="td">{KIND_LABEL[t.kind] ?? t.kind}</td>
                  <td className="td">{t.billNo ?? "—"}</td>
                  <td className="td text-slate-500">{t.note ?? ""}</td>
                  <td
                    className={`td text-right font-semibold tabular-nums ${t.points < 0 ? "text-rose-600" : "text-teal-700"}`}
                  >
                    {t.points > 0 ? "+" : ""}
                    {t.points.toLocaleString("en-CA")}
                  </td>
                </tr>
              );
            })}
        </Table>
      )}

      {tab === "rules" && <Rules settings={L.settings} editable={isAdmin} />}

      <Modal open={adding} onClose={() => setAdding(false)} title="New loyalty member">
        <MemberForm
          initial={blankMember()}
          error={err}
          onCancel={() => setAdding(false)}
          onSave={(f) => {
            let id = "";
            const e = run((d) => {
              const r = saveMember(d, { ...f, storeId: user!.storeId }, user!.name);
              if ("error" in r) return r.error;
              id = r.id;
            });
            if (e) return setErr(e);
            setAdding(false);
            router.push(`/${portal}/loyalty/${id}`);
          }}
        />
      </Modal>
    </div>
  );
}

function Rules({ settings, editable }: { settings: LoyaltySettings; editable: boolean }) {
  const { run } = useStore();
  const [f, setF] = useState<LoyaltySettings>(() => JSON.parse(JSON.stringify(settings)));
  const [saved, setSaved] = useState(false);
  const num = (k: keyof LoyaltySettings, label: string, hint: string, step = "1") => (
    <label>
      <span className="label">{label}</span>
      <input
        className="input"
        type="number"
        step={step}
        min="0"
        disabled={!editable}
        value={f[k] as number}
        onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })}
      />
      <span className="mt-1 block text-xs text-slate-500">{hint}</span>
    </label>
  );
  const back = f.earnPerDollar * f.pointValue * 100;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <Card title={`Earning and using ${f.pointsName || "Maple Points"}`}>
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              run((d) => {
                d.loyalty!.settings = f;
              });
              setSaved(true);
              setTimeout(() => setSaved(false), 2500);
            }}
          >
            <label className="flex items-center gap-2 text-sm font-medium text-slate-800 sm:col-span-2">
              <input
                type="checkbox"
                disabled={!editable}
                checked={f.enabled}
                onChange={(e) => setF({ ...f, enabled: e.target.checked })}
              />
              Loyalty programme is on (members can be added and points earned at the counters)
            </label>
            <label className="sm:col-span-2">
              <span className="label">Name of the points</span>
              <input
                className="input"
                disabled={!editable}
                placeholder="Maple Points"
                value={f.pointsName ?? ""}
                onChange={(e) => setF({ ...f, pointsName: e.target.value })}
              />
              <span className="mt-1 block text-xs text-slate-500">
                Shown at the till, on receipts, in wishes and on these pages
              </span>
            </label>
            {num(
              "earnPerDollar",
              `${f.pointsName || "Maple Points"} per $1 spent`,
              "Before the tier multiplier",
              "0.1",
            )}
            {num("pointValue", "Value of 1 point ($)", "What a point is worth at the till", "0.01")}
            {num("minRedeem", "Points needed to redeem", "Below this, points can't be used yet")}
            {num(
              "maxRedeemPct",
              "Most of a bill paid with points (%)",
              "The rest is paid by cash, debit or card",
            )}
            {num("welcomeBonus", "Welcome bonus (points)", "Given when a member joins")}
            {num("birthdayBonus", "Birthday bonus (points)", "Given with the birthday wish, once a year")}
            {num(
              "anniversaryBonus",
              "Anniversary bonus (points)",
              "Given with the anniversary wish, once a year",
            )}
            <div className="sm:col-span-2">
              <p className="label">Tiers (by spend in the last 12 months)</p>
              <div className="space-y-2">
                {f.tiers.map((t, i) => (
                  <div key={i} className="grid grid-cols-3 gap-2">
                    <input
                      className="input"
                      aria-label="Tier name"
                      disabled={!editable}
                      value={t.name}
                      onChange={(e) => {
                        const tiers = [...f.tiers];
                        tiers[i] = { ...t, name: e.target.value };
                        setF({ ...f, tiers });
                      }}
                    />
                    <input
                      className="input"
                      type="number"
                      aria-label="Spend from ($)"
                      disabled={!editable || i === 0}
                      value={t.minSpend}
                      onChange={(e) => {
                        const tiers = [...f.tiers];
                        tiers[i] = { ...t, minSpend: Number(e.target.value) };
                        setF({ ...f, tiers });
                      }}
                    />
                    <input
                      className="input"
                      type="number"
                      step="0.05"
                      aria-label="Points multiplier"
                      disabled={!editable}
                      value={t.multiplier}
                      onChange={(e) => {
                        const tiers = [...f.tiers];
                        tiers[i] = { ...t, multiplier: Number(e.target.value) };
                        setF({ ...f, tiers });
                      }}
                    />
                  </div>
                ))}
                <p className="text-xs text-slate-500">Name · spend from ($) · points multiplier</p>
              </div>
            </div>
            {editable && (
              <div className="flex items-center justify-end gap-3 sm:col-span-2">
                {saved && <span className="text-sm text-teal-700">Saved ✓</span>}
                <button className="btn-primary">Save rules</button>
              </div>
            )}
          </form>
        </Card>
      </div>
      <Card title="What a customer gets">
        <ul className="space-y-3 text-sm text-slate-700">
          <li>
            Spend <b>$100</b> →{" "}
            <b>
              {Math.floor(100 * f.earnPerDollar)} {f.pointsName || "Maple Points"}
            </b>{" "}
            as {f.tiers[0]?.name}, worth <b>{fmtMoney(100 * f.earnPerDollar * f.pointValue)}</b> (
            {back.toFixed(1)}% back).
          </li>
          {f.tiers.slice(1).map((t) => (
            <li key={t.name}>
              {t.name} (spend {fmtMoney(t.minSpend)}+ a year): ×{t.multiplier} →{" "}
              {(back * t.multiplier).toFixed(1)}% back.
            </li>
          ))}
          <li>
            Points can be used from <b>{f.minRedeem}</b> points ({fmtMoney(f.minRedeem * f.pointValue)}), for
            up to <b>{f.maxRedeemPct}%</b> of a bill.
          </li>
          <li>
            Bonuses: {f.welcomeBonus} on joining, {f.birthdayBonus} on the birthday, {f.anniversaryBonus} on
            the anniversary.
          </li>
          <li className="text-xs text-slate-500">
            {f.pointsName || "Maple Points"} used at the till are booked to the Loyalty Rewards expense
            account; sales stay at full value.
          </li>
        </ul>
      </Card>
    </div>
  );
}
