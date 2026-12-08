"use client";

// Customer being served: type the customer's phone number, see straight away whether they are
// already a member, fill in (or check) their details with the bill amount and invoice number,
// and submit. Their Maple Points are added and a congratulations message confirms it.

import { useMemo, useRef, useState } from "react";
import { CheckCircle2, PartyPopper, Phone, RotateCcw, Sparkles, UserCheck, UserPlus } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  TIER_TONE,
  addBillPoints,
  loyaltySettings,
  memberStats,
  phoneKey,
  pointsForBill,
  pointsLabel,
  saveMember,
  loyaltyOf,
} from "@/lib/erp/loyalty";
import { fmtDate, fmtMoney, fmtNum } from "@/lib/utils";
import { Card, NoAccess, PageHeader } from "@/components/ui";

const pretty = (p: string) => {
  const k = phoneKey(p);
  return k.length === 10 ? `(${k.slice(0, 3)}) ${k.slice(3, 6)}-${k.slice(6)}` : p;
};
const today = () => new Date().toISOString().slice(0, 10);

interface Done {
  name: string;
  isNew: boolean;
  welcome: number;
  points: number;
  balance: number;
  invoiceNo: string;
  amount: number;
}

const BLANK = { name: "", email: "", birthday: "", anniversary: "", invoiceNo: "", amount: "" };

export default function ServingPage() {
  const { data, user, run } = useStore();
  const P = pointsLabel(data);
  const S = loyaltySettings(data);
  const [phone, setPhone] = useState("");
  const [f, setF] = useState(BLANK);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const phoneRef = useRef<HTMLInputElement>(null);

  const digits = phoneKey(phone);
  const ready = digits.length === 10;
  const existing = useMemo(
    () => (ready ? loyaltyOf(data).members.find((m) => phoneKey(m.phone) === digits) : undefined),
    [data, digits, ready],
  );
  const st = existing ? memberStats(data, existing.id) : null;
  const amount = Number(f.amount) || 0;
  const preview = pointsForBill(data, existing?.id, amount).points;

  if (user!.role !== "admin") return <NoAccess />;

  const set = (k: keyof typeof BLANK, v: string) => setF((x) => ({ ...x, [k]: v }));

  const reset = () => {
    setPhone("");
    setF(BLANK);
    setErr(null);
    setDone(null);
    setTimeout(() => phoneRef.current?.focus(), 50);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.invoiceNo.trim()) return setErr("Enter the invoice number");
    if (!(amount > 0)) return setErr("Enter the bill amount");
    let out: Done | { error: string } = { error: "Could not save" };
    run((d) => {
      let id = existing?.id;
      let name = existing?.name ?? "";
      if (!id) {
        const m = saveMember(
          d,
          {
            name: f.name,
            phone: pretty(phone),
            email: f.email,
            birthday: f.birthday,
            anniversary: f.anniversary,
          },
          user!.name,
        );
        if ("error" in m) return void (out = m);
        id = m.id;
        name = m.name;
      }
      const r = addBillPoints(d, id, f.invoiceNo, amount, user!.name);
      if ("error" in r) {
        // a new customer is only kept if the bill went through
        if (!existing) {
          const L = loyaltyOf(d);
          L.members = L.members.filter((m) => m.id !== id);
          L.txns = L.txns.filter((t) => t.memberId !== id);
        }
        return void (out = r);
      }
      out = {
        name,
        isNew: !existing,
        welcome: existing ? 0 : S.welcomeBonus,
        points: r.points,
        balance: r.balance,
        invoiceNo: f.invoiceNo.trim(),
        amount,
      };
    });
    if ("error" in out) return setErr(out.error);
    setErr(null);
    setDone(out);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Customer being served"
        subtitle={`Enter the customer's phone number, then the bill, to add their ${P}.`}
      />

      {done ? (
        <div className="card overflow-hidden p-0" role="status">
          <div className="bg-gradient-to-br from-violet-600 to-fuchsia-500 px-6 py-8 text-center text-white">
            <PartyPopper size={40} className="mx-auto" />
            <h2 className="mt-3 text-2xl font-semibold">Congratulations, {done.name.split(" ")[0]}!</h2>
            <p className="mt-1 text-white/90">
              {fmtNum(done.points + done.welcome)} {P} added
              {done.isNew ? " · welcome to the rewards programme" : ""}
            </p>
          </div>
          <div className="space-y-3 px-6 py-5 text-sm">
            <Row label="Invoice" value={done.invoiceNo} />
            <Row label="Bill amount" value={fmtMoney(done.amount)} />
            <Row label="Points for this bill" value={`+${fmtNum(done.points)}`} good />
            {done.welcome > 0 && <Row label="Welcome bonus" value={`+${fmtNum(done.welcome)}`} good />}
            <Row
              label={`${P} balance now`}
              value={`${fmtNum(done.balance)} · worth ${fmtMoney(done.balance * S.pointValue)}`}
              strong
            />
            <button type="button" autoFocus className="btn-primary mt-2 w-full py-3" onClick={reset}>
              <RotateCcw size={16} /> Serve the next customer
            </button>
          </div>
        </div>
      ) : (
        <>
          <Card>
            <label className="label" htmlFor="serve-phone">
              Customer&apos;s phone number
            </label>
            <div className="relative mt-1.5">
              <Phone
                size={18}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                id="serve-phone"
                ref={phoneRef}
                autoFocus
                inputMode="tel"
                className="input h-12 pl-11 text-base tabular-nums"
                placeholder="(416) 555-0101"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setErr(null);
                }}
              />
            </div>

            {!ready ? (
              <p className="mt-3 text-sm text-slate-500">
                Enter all 10 digits to check whether they are already a member.
              </p>
            ) : existing && st ? (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-emerald-50 px-4 py-3 ring-1 ring-emerald-200">
                <UserCheck size={20} className="text-emerald-600" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-emerald-900">Existing customer · {existing.name}</p>
                  <p className="text-sm text-emerald-800">
                    Member since {fmtDate(existing.joinedOn)} · {st.visits} visit{st.visits === 1 ? "" : "s"}
                  </p>
                </div>
                <span className={`badge ring-1 ${TIER_TONE[st.tier.name] ?? TIER_TONE.Silver}`}>
                  {st.tier.name}
                </span>
                <span className="text-right">
                  <span className="block text-lg font-semibold tabular-nums text-slate-900">
                    {fmtNum(st.points)}
                  </span>
                  <span className="block text-xs text-slate-500">{P}</span>
                </span>
              </div>
            ) : (
              <div className="mt-4 flex items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200">
                <UserPlus size={20} className="text-amber-600" />
                <div>
                  <p className="font-semibold text-amber-900">
                    New customer · {pretty(phone)} is not on file
                  </p>
                  <p className="text-sm text-amber-800">
                    Fill in their details below to join
                    {S.welcomeBonus ? ` with ${S.welcomeBonus} ${P} as a welcome bonus` : ""}.
                  </p>
                </div>
              </div>
            )}
          </Card>

          {ready && (
            <form onSubmit={submit} className="card space-y-5">
              <div>
                <h2 className="font-semibold text-slate-900">Customer details</h2>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  {existing ? (
                    <>
                      <Info label="Name" value={existing.name} />
                      <Info label="Phone" value={pretty(existing.phone)} />
                      <Info label="Email" value={existing.email || "—"} />
                      <Info
                        label="Birthday · anniversary"
                        value={`${existing.birthday ? fmtDate(existing.birthday) : "—"} · ${existing.anniversary ? fmtDate(existing.anniversary) : "—"}`}
                      />
                    </>
                  ) : (
                    <>
                      <Field label="Name *">
                        <input
                          autoFocus
                          className="input"
                          value={f.name}
                          onChange={(e) => set("name", e.target.value)}
                          placeholder="Full name"
                        />
                      </Field>
                      <Field label="Email">
                        <input
                          type="email"
                          className="input"
                          value={f.email}
                          onChange={(e) => set("email", e.target.value)}
                          placeholder="name@example.com"
                        />
                      </Field>
                      <Field label="Birthday">
                        <input
                          type="date"
                          max={today()}
                          className="input"
                          value={f.birthday}
                          onChange={(e) => set("birthday", e.target.value)}
                        />
                      </Field>
                      <Field label="Anniversary">
                        <input
                          type="date"
                          max={today()}
                          className="input"
                          value={f.anniversary}
                          onChange={(e) => set("anniversary", e.target.value)}
                        />
                      </Field>
                    </>
                  )}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-5">
                <h2 className="font-semibold text-slate-900">Bill</h2>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <Field label="Invoice number *">
                    <input
                      autoFocus={!!existing}
                      className="input"
                      value={f.invoiceNo}
                      onChange={(e) => set("invoiceNo", e.target.value)}
                      placeholder="e.g. INV-10482"
                    />
                  </Field>
                  <Field label="Bill amount *">
                    <input
                      inputMode="decimal"
                      className="input tabular-nums"
                      value={f.amount}
                      onChange={(e) => set("amount", e.target.value.replace(/[^\d.]/g, ""))}
                      placeholder="0.00"
                    />
                  </Field>
                </div>
                <p className="mt-3 flex items-center gap-1.5 text-sm text-violet-700">
                  <Sparkles size={15} />
                  {amount > 0
                    ? `This bill earns ${fmtNum(preview)} ${P}${existing ? "" : ` + ${fmtNum(S.welcomeBonus)} welcome bonus`}.`
                    : `Enter the amount to see the ${P} it earns.`}
                </p>
              </div>

              {err && (
                <p
                  className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200"
                  role="alert"
                >
                  {err}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <button type="submit" className="btn-primary px-6">
                  <CheckCircle2 size={16} /> Submit
                </button>
                <button type="button" className="btn-ghost" onClick={reset}>
                  Clear
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="label">{label}</p>
      <p className="mt-1.5 text-sm font-medium text-slate-900">{value}</p>
    </div>
  );
}

function Row({
  label,
  value,
  good,
  strong,
}: {
  label: string;
  value: string;
  good?: boolean;
  strong?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-2 last:border-0">
      <span className="text-slate-500">{label}</span>
      <span
        className={`tabular-nums ${good ? "font-semibold text-emerald-700" : ""} ${strong ? "font-semibold text-slate-900" : ""}`}
      >
        {value}
      </span>
    </div>
  );
}
