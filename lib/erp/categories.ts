// Category management and dynamic reordering.
//
// Every item belongs to a category (its item group). Each category carries buying rules: how many days
// suppliers take to deliver, how many days of safety stock to keep, how many days one order should
// cover, and who buys it. Reorder points then come from what actually sold recently instead of a
// fixed level: reorder point = daily sales × (lead time + safety days).

import { isoDate } from "@/lib/utils";
import type { ErpData } from "../types";
import { recs } from "./ledger";
import type { Rec } from "./types";
import { saleLines } from "./trends";

export interface CategoryRule {
  /** days a supplier takes to deliver */
  leadDays: number;
  /** extra days of stock kept for busy spells and late deliveries */
  safetyDays: number;
  /** days of sales one order should cover */
  coverDays: number;
  /** the central buyer who looks after this category */
  buyer?: string;
  /** store managers' orders in this category need central approval (on by default) */
  storeApproval: boolean;
}

export const DEFAULT_RULE: CategoryRule = { leadDays: 5, safetyDays: 3, coverDays: 14, storeApproval: true };

/** how many days of sales the reorder point is based on */
export const DEMAND_DAYS = 28;

export const categoryOf = (it: Rec | undefined): string => it?.itemGroup || "Uncategorised";

export function categoryRule(d: ErpData, cat: string): CategoryRule {
  return { ...DEFAULT_RULE, ...(d.categoryRules?.[cat] ?? {}) };
}

export function setCategoryRule(d: ErpData, cat: string, rule: Partial<CategoryRule>) {
  d.categoryRules ??= {};
  d.categoryRules[cat] = { ...categoryRule(d, cat), ...rule };
}

const daysAgo = (n: number, now = new Date()) => {
  const t = new Date(now);
  t.setDate(t.getDate() - n);
  return isoDate(t);
};

/** units sold per item over the last `days` days (all channels, or one store's counter) */
export function demandByItem(d: ErpData, days = DEMAND_DAYS, storeId?: string, now = new Date()) {
  const from = daysAgo(days, now);
  const out = new Map<string, number>();
  for (const l of saleLines(d)) {
    if (l.date < from) continue;
    if (storeId && l.storeId !== storeId) continue;
    out.set(l.code, (out.get(l.code) ?? 0) + l.qty);
  }
  return out;
}

/** reorder point and order-up-to level for one item, from its recent daily sales */
export function dynamicLevels(perDay: number, rule: CategoryRule, fixedLevel = 0) {
  if (perDay <= 0) {
    // nothing sold recently: fall back to the item's fixed level
    return { basis: "Fixed" as const, reorderPoint: fixedLevel, target: fixedLevel * 2 };
  }
  return {
    basis: "Sales" as const,
    reorderPoint: Math.ceil(perDay * (rule.leadDays + rule.safetyDays)),
    target: Math.ceil(perDay * (rule.leadDays + rule.safetyDays + rule.coverDays)),
  };
}

/** one row per category for the category management page */
export function categoryRows(d: ErpData, now = new Date()) {
  const sold = new Map<string, { qty: number; value: number }>();
  const from = daysAgo(DEMAND_DAYS, now);
  const prevFrom = daysAgo(DEMAND_DAYS * 2, now);
  const prev = new Map<string, number>();
  const itemCat = new Map<string, string>();
  for (const it of recs(d, "item")) itemCat.set(it.name, categoryOf(it));
  for (const l of saleLines(d)) {
    const c = itemCat.get(l.code) ?? "Uncategorised";
    if (l.date >= from) {
      const x = sold.get(c) ?? { qty: 0, value: 0 };
      x.qty += l.qty;
      x.value += l.amount;
      sold.set(c, x);
    } else if (l.date >= prevFrom) prev.set(c, (prev.get(c) ?? 0) + l.amount);
  }
  const groups = new Map<string, { items: number; section: string }>();
  for (const it of recs(d, "item")) {
    if (it.disabled) continue;
    const c = categoryOf(it);
    const g = groups.get(c) ?? { items: 0, section: it.section };
    g.items++;
    groups.set(c, g);
  }
  return [...groups.entries()]
    .map(([name, g]) => {
      const s = sold.get(name) ?? { qty: 0, value: 0 };
      const p = prev.get(name) ?? 0;
      return {
        name,
        section: g.section,
        items: g.items,
        soldQty: Math.round(s.qty),
        soldValue: Math.round(s.value * 100) / 100,
        change: p > 0 ? Math.round(((s.value - p) / p) * 1000) / 10 : null,
        rule: categoryRule(d, name),
        custom: !!d.categoryRules?.[name],
      };
    })
    .sort((a, b) => b.soldValue - a.soldValue);
}
export type CategoryRow = ReturnType<typeof categoryRows>[number];
