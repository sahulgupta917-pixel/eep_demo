"use client";

// First step of every sale at the till: find the customer by phone number (or name) and see
// everything about them (Maple Points, tier, birthday, anniversary, purchases, points history).
// A number nobody has opens the new-customer popup. Then on to billing and payment.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Cake,
  CalendarHeart,
  Gift,
  Heart,
  Mail,
  Pencil,
  Phone,
  Search,
  UserRound,
  UserX,
  Sparkles,
  X,
} from "lucide-react";
import { useStore } from "@/lib/store";
import {
  celebrations,
  dayMonth,
  findMembers,
  loyaltyOf,
  loyaltySettings,
  member as memberById,
  memberStats,
  phoneKey,
  pointsLabel,
  saveMember,
  TIER_TONE,
  type LoyaltyMember,
} from "@/lib/erp/loyalty";
import { getRec } from "@/lib/erp/ledger";
import { fmtDate, fmtMoney, fmtNum } from "@/lib/utils";
import { Badge, Card, Modal, Table } from "@/components/ui";
import MemberForm, { blankMember, type MemberInput } from "@/components/loyalty/MemberForm";

const KIND_LABEL: Record<string, string> = {
  earn: "Earned on a purchase",
  redeem: "Used on a purchase",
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

/** "(416) 555-0101" from any 10-digit number; anything else as typed */
const prettyPhone = (p: string) => {
  const k = phoneKey(p);
  return k.length === 10 ? `(${k.slice(0, 3)}) ${k.slice(3, 6)}-${k.slice(6)}` : p;
};

export default function CustomerStep({
  storeId,
  onStart,
  onWalkIn,
}: {
  /** the counter's store: new customers join here */
  storeId?: string;
  /** go on to billing for this customer */
  onStart: (memberId: string) => void;
  /** bill without a customer */
  onWalkIn: () => void;
}) {
  const { data, user, run } = useStore();
  const [selectedId, setSelectedId] = useState("");
  const P = pointsLabel(data);
  const S = loyaltySettings(data);

  const [q, setQ] = useState("");
  const [mode, setMode] = useState<"view" | "edit" | "new">("view");
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState("");
  // the number the cashier closed the new-customer popup for, so it doesn't pop straight back up
  const [skipped, setSkipped] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = memberById(data, selectedId);
  const results = useMemo(() => findMembers(data, q, 8), [data, q]);
  const digits = phoneKey(q);
  const exact = digits.length === 10 ? results.find((m) => phoneKey(m.phone) === digits) : undefined;

  const open = (id: string) => {
    setMode("view");
    setErr(null);
    setSelectedId(id);
  };
  const close = () => {
    setMode("view");
    setErr(null);
    setQ("");
    setSelectedId("");
    setTimeout(() => searchRef.current?.focus(), 50);
  };
  const say = (t: string) => {
    setFlash(t);
    setTimeout(() => setFlash(""), 4000);
  };

  // a full phone number that matches a customer opens them straight away
  useEffect(() => {
    if (exact && !selectedId && mode === "view") open(exact.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exact?.id, selectedId]);

  // a full phone number with no customer behind it opens the new-customer popup
  useEffect(() => {
    if (digits.length === 10 && !exact && !selectedId && mode === "view" && skipped !== digits) {
      setErr(null);
      setMode("new");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digits, exact?.id]);

  // what the cashier typed goes into the popup: a number as the phone, words as the name
  const newInitial = (): MemberInput => {
    const t = q.trim();
    if (/[a-z]/i.test(t)) return { ...blankMember(""), name: t.replace(/\b\w/g, (c) => c.toUpperCase()) };
    return blankMember(digits.length >= 7 ? prettyPhone(q) : "");
  };
  const closeNew = () => {
    setSkipped(digits);
    setMode("view");
    setErr(null);
    setTimeout(() => searchRef.current?.focus(), 50);
  };

  // today's birthdays and anniversaries, so the cashier can greet them
  const todays = useMemo(() => celebrations(data, 0), [data]);

  const save = (f: MemberInput, isNew: boolean) => {
    let result: ReturnType<typeof saveMember> | undefined;
    run((d) => {
      result = saveMember(d, { ...f, storeId: isNew ? (storeId ?? user!.storeId) : undefined }, user!.name);
    });
    if (!result || "error" in result)
      return setErr(result && "error" in result ? result.error : "Could not save");
    setErr(null);
    setMode("view");
    if (isNew) {
      say(
        S.welcomeBonus
          ? `${result.name} is now a member, with ${S.welcomeBonus} ${P} as a welcome bonus.`
          : `${result.name} is now a member.`,
      );
      setQ("");
      open(result.id);
    } else say("Customer details updated.");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-violet-600">
            Step 1 of 2 · Customer
          </p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-900">
            Who is the customer?
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Enter their phone number to see their {P}, birthday and past purchases. Billing and payment come
            next.
          </p>
        </div>
        <button type="button" className="btn-ghost" onClick={onWalkIn}>
          <UserX size={16} /> Walk-in, no details
        </button>
      </div>

      {flash && (
        <div
          className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200"
          role="status"
        >
          {flash}
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
        {/* left: find the customer */}
        <div className="space-y-4">
          <Card>
            <label className="relative block">
              <Search
                size={18}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                ref={searchRef}
                autoFocus
                inputMode="search"
                className="input h-12 pl-11 pr-10 text-base"
                placeholder="Phone number or name, e.g. (416) 555-0101"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSkipped("");
                  if (mode === "view") setSelectedId("");
                }}
                onKeyDown={(e) => {
                  // Enter on a search that found nobody opens the new-customer popup
                  if (e.key === "Enter" && q.trim() && !results.length) {
                    e.preventDefault();
                    setErr(null);
                    setMode("new");
                  }
                }}
                aria-label="Find a customer"
              />
              {q && (
                <button
                  type="button"
                  onClick={close}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Clear"
                >
                  <X size={16} />
                </button>
              )}
            </label>

            {q.trim() ? (
              <div className="mt-4">
                {results.length ? (
                  <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl ring-1 ring-slate-200">
                    {results.map((m) => {
                      const st = memberStats(data, m.id);
                      return (
                        <li key={m.id}>
                          <button
                            type="button"
                            onClick={() => open(m.id)}
                            className={`flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-violet-50 ${m.id === selectedId ? "bg-violet-50" : ""}`}
                          >
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                              {initials(m.name)}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block font-medium text-slate-900">{m.name}</span>
                              <span className="block text-xs text-slate-500">{prettyPhone(m.phone)}</span>
                            </span>
                            <span className={`badge ring-1 ${TIER_TONE[st.tier.name] ?? TIER_TONE.Silver}`}>
                              {st.tier.name}
                            </span>
                            <span className="text-right text-sm font-semibold tabular-nums text-slate-900">
                              {fmtNum(st.points)}{" "}
                              <span className="text-xs font-normal text-slate-500">pts</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                    No customer found for “{q.trim()}”.{" "}
                    {digits.length === 10
                      ? "Press Enter to fill in their details."
                      : "Finish the 10-digit number, or press Enter to fill in their details."}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-500">
                Type the customer&apos;s phone number. A full 10-digit number opens their profile, or asks for
                their details if they are new.
              </p>
            )}
          </Card>
          <Card title="Celebrating today" subtitle="Wish them when they come to the counter">
            {todays.length ? (
              <ul className="space-y-2">
                {todays.map((c) => (
                  <li key={c.member.id + c.kind}>
                    <button
                      type="button"
                      onClick={() => open(c.member.id)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50"
                    >
                      {c.kind === "birthday" ? (
                        <Cake size={15} className="text-rose-500" />
                      ) : (
                        <Heart size={15} className="text-violet-500" />
                      )}
                      <span className="flex-1 text-sm font-medium text-slate-800">{c.member.name}</span>
                      <span className="text-xs text-slate-500">
                        {c.kind === "birthday" ? `Turning ${c.years}` : `${c.years} yrs`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No birthdays or anniversaries today.</p>
            )}
          </Card>
        </div>

        {/* right: their details */}
        <div className="min-w-0">
          {selected && mode === "edit" ? (
            <Card title={`Edit details · ${selected.name}`}>
              <MemberForm
                initial={{
                  id: selected.id,
                  name: selected.name,
                  phone: selected.phone,
                  email: selected.email,
                  birthday: selected.birthday,
                  anniversary: selected.anniversary,
                  notes: selected.notes,
                  optIn: selected.optIn,
                }}
                error={err}
                saveLabel="Save changes"
                onCancel={() => {
                  setMode("view");
                  setErr(null);
                }}
                onSave={(f) => save(f, false)}
              />
            </Card>
          ) : selected ? (
            <CustomerProfile
              m={selected}
              P={P}
              onEdit={() => setMode("edit")}
              onClose={close}
              onStart={() => onStart(selected.id)}
            />
          ) : (
            <div className="card grid min-h-[320px] place-items-center text-center">
              <div className="max-w-sm">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-violet-50 text-violet-600">
                  <UserRound size={22} />
                </span>
                <p className="mt-3 font-semibold text-slate-900">Customer details show here</p>
                <p className="mt-1 text-sm text-slate-500">
                  Enter a phone number on the left. You&apos;ll see their {P}, tier, birthday and past
                  purchases, then go on to billing.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
      <Modal open={mode === "new"} onClose={closeNew} title="New customer">
        <p className="mb-4 text-sm text-slate-500">
          {digits.length === 10 ? `No customer has ${prettyPhone(q)} yet. ` : ""}Fill in their details to join
          the loyalty programme{S.welcomeBonus ? ` with ${S.welcomeBonus} ${P} as a welcome bonus` : ""}.
        </p>
        {mode === "new" && (
          <MemberForm
            initial={newInitial()}
            error={err}
            saveLabel="Add customer"
            onCancel={closeNew}
            onSave={(f) => save(f, true)}
          />
        )}
      </Modal>
    </div>
  );
}

const whenLabel = (days: number) => (days === 0 ? "Today" : days === 1 ? "Tomorrow" : `in ${days} days`);

/** everything about one customer */
function CustomerProfile({
  m,
  P,
  onEdit,
  onClose,
  onStart,
}: {
  m: LoyaltyMember;
  P: string;
  onEdit: () => void;
  onClose: () => void;
  onStart: () => void;
}) {
  const { data } = useStore();
  const S = loyaltySettings(data);
  const st = useMemo(() => memberStats(data, m.id), [data, m.id]);
  const txns = useMemo(
    () =>
      loyaltyOf(data)
        .txns.filter((t) => t.memberId === m.id)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 8),
    [data, m.id],
  );
  const occasions = useMemo(() => celebrations(data, 366).filter((c) => c.member.id === m.id), [data, m.id]);
  const home = m.storeId ? getRec(data, "store", m.storeId) : undefined;
  const pct = st.next ? Math.min(100, (st.spend12 / st.next.minSpend) * 100) : 100;
  const storeOfBill = (profile: unknown) => {
    const prof = getRec(data, "pos-profile", String(profile ?? ""));
    const s = prof?.storeId ? getRec(data, "store", String(prof.storeId)) : undefined;
    return (s?.storeName as string | undefined) ?? (prof?.name as string | undefined) ?? "";
  };
  const pointsOnBill = (no: string) =>
    loyaltyOf(data)
      .txns.filter((t) => t.memberId === m.id && t.billNo === no)
      .reduce((s, t) => s + t.points, 0);

  return (
    <div className="space-y-5">
      {/* who */}
      <div className="card flex flex-col gap-4 2xl:flex-row 2xl:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-4 sm:items-center">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-violet-100 text-lg font-bold text-violet-700">
            {initials(m.name)}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight text-slate-900">
              {m.name}
              <span className={`badge ring-1 ${TIER_TONE[st.tier.name] ?? TIER_TONE.Silver}`}>
                {st.tier.name}
              </span>
              {!m.optIn && <Badge tone="muted">No messages</Badge>}
            </h2>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
              <span className="flex items-center gap-1.5">
                <Phone size={14} /> {prettyPhone(m.phone)}
              </span>
              {m.email && (
                <span className="flex items-center gap-1.5">
                  <Mail size={14} /> {m.email}
                </span>
              )}
              <span>
                Member since {fmtDate(m.joinedOn)}
                {home ? ` · joined at ${home.storeName}` : ""}
              </span>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            className="btn-ghost"
            onClick={onClose}
            title="Clear and find another customer"
          >
            <X size={15} /> Clear
          </button>
          <button type="button" className="btn-ghost" onClick={onEdit}>
            <Pencil size={15} /> Edit details
          </button>
          <button type="button" autoFocus className="btn-primary" onClick={onStart}>
            Continue to billing <ArrowRight size={15} />
          </button>
        </div>
      </div>

      {/* points and spending */}
      <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        <div className="card">
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-500">
            <Sparkles size={13} className="text-violet-500" /> {P}
          </p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-slate-900">{fmtNum(st.points)}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Worth {fmtMoney(st.points * S.pointValue)} · usable from {fmtNum(S.minRedeem)}
          </p>
        </div>
        <div className="card">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Tier</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">
            {st.tier.name}{" "}
            <span className="text-sm font-normal text-slate-500">· {st.tier.multiplier}× points</span>
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-violet-500" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {st.next ? `${fmtMoney(st.toNext)} more spend to ${st.next.name}` : "Top tier"}
          </p>
        </div>
        <div className="card">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Spent (12 months)</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{fmtMoney(st.spend12)}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {fmtNum(st.visits)} visit{st.visits === 1 ? "" : "s"} · average bill {fmtMoney(st.avgBill)}
          </p>
        </div>
        <div className="card">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Last visit</p>
          <p className="mt-1 text-xl font-semibold text-slate-900">
            {st.lastVisit ? fmtDate(st.lastVisit) : "—"}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {fmtNum(st.earned)} {P} earned · {fmtNum(Math.abs(st.redeemed))} used
          </p>
        </div>
      </div>

      <div className="grid gap-5 2xl:grid-cols-3">
        {/* occasions + notes */}
        <Card title="Birthday & anniversary">
          <ul className="space-y-3">
            {(["birthday", "anniversary"] as const).map((k) => {
              const date = m[k];
              const c = occasions.find((o) => o.kind === k);
              const Icon = k === "birthday" ? Cake : CalendarHeart;
              return (
                <li key={k} className="flex items-start gap-3">
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${k === "birthday" ? "bg-rose-50 text-rose-500" : "bg-violet-50 text-violet-500"}`}
                  >
                    <Icon size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium capitalize text-slate-900">{k}</p>
                    {date ? (
                      <p className="text-sm text-slate-600">
                        {dayMonth(date)}
                        {c && (
                          <>
                            {" · "}
                            <span className={c.inDays === 0 ? "font-semibold text-rose-600" : ""}>
                              {whenLabel(c.inDays)}
                            </span>
                            {k === "birthday"
                              ? ` · turning ${c.years}`
                              : ` · ${c.years} year${c.years === 1 ? "" : "s"}`}
                          </>
                        )}
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={onEdit}
                        className="text-sm text-violet-700 hover:underline"
                      >
                        Not on file · add it
                      </button>
                    )}
                    {c?.wished && (
                      <p className="mt-0.5 text-xs text-emerald-700">
                        Wish sent{c.wish?.bonus ? ` · +${c.wish.bonus} ${P}` : ""}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {m.notes && (
            <div className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-100">
              <span className="font-medium">Note:</span> {m.notes}
            </div>
          )}
        </Card>

        {/* purchases */}
        <div className="2xl:col-span-2">
          <Card title="Recent purchases">
            <Table
              basic={false}
              empty={!st.bills.length}
              head={
                <tr>
                  <th className="th">Date</th>
                  <th className="th">Bill</th>
                  <th className="th">Store</th>
                  <th className="th text-right">Amount</th>
                  <th className="th text-right">{P}</th>
                </tr>
              }
            >
              {st.bills.slice(0, 6).map((b) => {
                const pts = pointsOnBill(String(b.name));
                return (
                  <tr key={b.id as string}>
                    <td className="td whitespace-nowrap">{fmtDate(String(b.postingDate))}</td>
                    <td className="td">
                      {String(b.name)}
                      {b.isReturn ? <span className="ml-1.5 text-xs text-rose-600">Return</span> : null}
                    </td>
                    <td className="td text-slate-600">{storeOfBill(b.posProfile)}</td>
                    <td className="td text-right tabular-nums">
                      {fmtMoney((b.isReturn ? -1 : 1) * Number(b.roundedTotal ?? 0))}
                    </td>
                    <td
                      className={`td text-right tabular-nums ${pts < 0 ? "text-rose-600" : "text-slate-700"}`}
                    >
                      {pts ? (pts > 0 ? `+${fmtNum(pts)}` : fmtNum(pts)) : "—"}
                    </td>
                  </tr>
                );
              })}
            </Table>
          </Card>
        </div>
      </div>

      {/* points history */}
      <Card title={`${P} history`}>
        <Table
          basic={false}
          empty={!txns.length}
          head={
            <tr>
              <th className="th">Date</th>
              <th className="th">What</th>
              <th className="th">Bill</th>
              <th className="th text-right">Points</th>
            </tr>
          }
        >
          {txns.map((t) => (
            <tr key={t.id}>
              <td className="td whitespace-nowrap">{fmtDate(t.date)}</td>
              <td className="td">
                <span className="inline-flex items-center gap-1.5">
                  {t.kind === "birthday" || t.kind === "anniversary" || t.kind === "welcome" ? (
                    <Gift size={13} className="text-amber-500" />
                  ) : null}
                  {KIND_LABEL[t.kind] ?? t.kind}
                </span>
              </td>
              <td className="td text-slate-600">{t.billNo ?? "—"}</td>
              <td
                className={`td text-right tabular-nums ${t.points < 0 ? "text-rose-600" : "text-emerald-700"}`}
              >
                {t.points > 0 ? `+${fmtNum(t.points)}` : fmtNum(t.points)}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
