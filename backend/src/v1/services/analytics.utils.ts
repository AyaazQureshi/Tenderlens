/**
 * Pure helpers for the Tender Analytics feature.
 * Nothing here touches the database or the network, so everything can be unit-tested directly.
 */
import type { Prisma } from '@prisma/client';
import { buildTenderWhere, NO_DEADLINE } from './tenderSearch';

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Longest month series returned for the trend charts. */
export const MAX_TREND_MONTHS = 24;

export interface AnalyticsFilters {
  /** Inclusive bounds on Tender.createdAt. */
  dateFrom?: Date;
  dateTo?: Date;
  status?: string;
  categories: string[];
  states: string[];
  authorities: string[];
}

export type EffectiveStatus = 'open' | 'closed' | 'awarded' | 'cancelled' | 'draft' | 'other';

// ─── Status ───────────────────────────────────────────────────────────────────

/**
 * The status a tender effectively has right now. The app closes overdue open tenders lazily
 * (on the next tender list request), so a row can still say "open" after its deadline. Analytics
 * is read-only and must not depend on that having run, so an overdue open tender counts as closed.
 */
export const effectiveStatus = (
  status: string | null | undefined,
  deadline: Date | null | undefined,
  now: Date,
): EffectiveStatus => {
  if (status === 'open') return deadline && deadline.getTime() < now.getTime() ? 'closed' : 'open';
  if (status === 'closed' || status === 'awarded' || status === 'cancelled' || status === 'draft') return status;
  return 'other'; // null or an unknown value
};

/** `where` that selects tenders whose EFFECTIVE status is `status` (see effectiveStatus). */
export const effectiveStatusWhere = (
  status: 'open' | 'closed' | 'awarded' | 'cancelled' | 'draft',
  now: Date,
): Prisma.TenderWhereInput => {
  switch (status) {
    case 'open':
      return { status: 'open', OR: [NO_DEADLINE, { deadline: { gte: now } }] };
    case 'closed':
      return { OR: [{ status: 'closed' }, { status: 'open', deadline: { lt: now } }] };
    default:
      return { status };
  }
};

// ─── Scope (the filtered set every metric is computed on) ─────────────────────

/**
 * Builds the `where` for the user-controlled filters. Drafts are unpublished, so they are never
 * part of the analytics unless an admin explicitly asks for them.
 */
export const buildScope = (f: AnalyticsFilters, now: Date): Prisma.TenderWhereInput => {
  const and: Prisma.TenderWhereInput[] = [
    buildTenderWhere({ categories: f.categories, states: f.states, authorities: f.authorities }),
  ];

  if (f.status) {
    and.push(effectiveStatusWhere(f.status as 'open' | 'closed' | 'awarded' | 'cancelled' | 'draft', now));
  } else {
    and.push({ NOT: { status: 'draft' } });
  }

  if (f.dateFrom || f.dateTo) {
    and.push({
      createdAt: {
        ...(f.dateFrom ? { gte: f.dateFrom } : {}),
        ...(f.dateTo ? { lte: f.dateTo } : {}),
      },
    });
  }
  return { AND: and };
};

/** Intersection helper that keeps the call sites readable. */
export const all = (...wheres: Prisma.TenderWhereInput[]): Prisma.TenderWhereInput => ({ AND: wheres });

// ─── Buckets ──────────────────────────────────────────────────────────────────

export interface ValueBucket {
  label: string;
  /** Inclusive lower / exclusive upper bound in ₹ lakhs (Tender.cost unit). */
  min: number;
  max: number | null;
}

/** Ranges in ₹ lakhs, the unit of Tender.cost. */
export const VALUE_BUCKETS: ValueBucket[] = [
  { label: '< ₹1 L', min: 0, max: 1 },
  { label: '₹1–5 L', min: 1, max: 5 },
  { label: '₹5–10 L', min: 5, max: 10 },
  { label: '₹10–25 L', min: 10, max: 25 },
  { label: '₹25–50 L', min: 25, max: 50 },
  { label: '₹50–100 L', min: 50, max: 100 },
  { label: '₹100–500 L', min: 100, max: 500 },
  { label: '≥ ₹500 L', min: 500, max: null },
];

/** `where` clause for one value bucket; only tenders with a positive cost are ever bucketed. */
export const valueBucketWhere = (b: ValueBucket): Prisma.TenderWhereInput => ({
  cost: {
    // The first bucket starts just above zero: cost <= 0 means "no usable value" and is reported separately.
    ...(b.min === 0 ? { gt: 0 } : { gte: b.min }),
    ...(b.max !== null ? { lt: b.max } : {}),
  },
});

export interface DeadlineBucket {
  label: string;
  /** Days from now, `from` exclusive (except the first bucket, which starts at "now"), `to` inclusive. */
  fromDays: number;
  toDays: number | null;
}

export const DEADLINE_BUCKETS: DeadlineBucket[] = [
  { label: '0–3 days', fromDays: 0, toDays: 3 },
  { label: '4–7 days', fromDays: 3, toDays: 7 },
  { label: '8–14 days', fromDays: 7, toDays: 14 },
  { label: '15–30 days', fromDays: 14, toDays: 30 },
  { label: '31–60 days', fromDays: 30, toDays: 60 },
  { label: '60+ days', fromDays: 60, toDays: null },
];

export const deadlineBucketWhere = (b: DeadlineBucket, now: Date): Prisma.TenderWhereInput => {
  const from = new Date(now.getTime() + b.fromDays * DAY_MS);
  const lower = b.fromDays === 0 ? { gte: now } : { gt: from };
  const upper = b.toDays === null ? {} : { lte: new Date(now.getTime() + b.toDays * DAY_MS) };
  return { deadline: { ...lower, ...upper } };
};

// ─── Time series ──────────────────────────────────────────────────────────────

/** "YYYY-MM" in UTC. */
export const monthKey = (d: Date): string =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

const monthStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
const addMonths = (d: Date, n: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));

/** First instant covered by the trend charts for a given filter set (at most MAX_TREND_MONTHS back). */
export const trendWindowStart = (f: Pick<AnalyticsFilters, 'dateFrom' | 'dateTo'>, now: Date): Date => {
  const end = f.dateTo && f.dateTo.getTime() < now.getTime() ? f.dateTo : now;
  const earliest = addMonths(monthStart(end), -(MAX_TREND_MONTHS - 1));
  return f.dateFrom && f.dateFrom.getTime() > earliest.getTime() ? monthStart(f.dateFrom) : earliest;
};

export interface MonthPoint {
  /** "YYYY-MM" (UTC). */
  month: string;
  count: number;
  /** Optional summed amount for the month (₹ lakhs). */
  value?: number;
}

/**
 * Counts items per calendar month (UTC) and fills months with no activity with zero so the chart
 * axis is continuous. The series runs from `from` (or the first month with data) to `to`.
 * Items with a null/invalid date are ignored. Returns [] when there is nothing to show.
 */
export const buildMonthSeries = (
  items: Array<{ date: Date | null | undefined; value?: number | null }>,
  range: { from?: Date; to: Date },
): MonthPoint[] => {
  const counts = new Map<string, { count: number; value: number }>();
  let first: Date | null = null;
  for (const it of items) {
    if (!it.date || Number.isNaN(it.date.getTime())) continue;
    const key = monthKey(it.date);
    const cur = counts.get(key) ?? { count: 0, value: 0 };
    cur.count += 1;
    if (typeof it.value === 'number' && Number.isFinite(it.value)) cur.value += it.value;
    counts.set(key, cur);
    if (!first || it.date.getTime() < first.getTime()) first = it.date;
  }
  if (counts.size === 0) return [];

  const startFrom = range.from ?? first!;
  let cursor = monthStart(startFrom);
  const last = monthStart(range.to);
  // Defensive: never emit more than MAX_TREND_MONTHS points even if called with a huge range.
  const earliestAllowed = addMonths(last, -(MAX_TREND_MONTHS - 1));
  if (cursor.getTime() < earliestAllowed.getTime()) cursor = earliestAllowed;

  const out: MonthPoint[] = [];
  while (cursor.getTime() <= last.getTime()) {
    const key = monthKey(cursor);
    const c = counts.get(key);
    out.push({ month: key, count: c?.count ?? 0, value: c?.value ?? 0 });
    cursor = addMonths(cursor, 1);
  }
  return out;
};

// ─── Grouping ─────────────────────────────────────────────────────────────────

export interface Group {
  name: string | null;
  count: number;
  totalValue: number;
}

/**
 * Merges database groups whose names differ only by case or surrounding whitespace (filters match
 * case-insensitively, so "Roads" and "roads" are one category to the user) and sorts by count.
 * Null/blank names are collected into a single group with `name: null`.
 */
export const mergeGroups = (
  rows: Array<{ name: string | null | undefined; count: number; totalValue?: number | null }>,
): Group[] => {
  const merged = new Map<string, Group>();
  for (const r of rows) {
    const trimmed = r.name?.trim() ?? '';
    const key = trimmed.toLowerCase();
    const cur = merged.get(key) ?? { name: trimmed || null, count: 0, totalValue: 0 };
    cur.count += r.count;
    cur.totalValue += typeof r.totalValue === 'number' && Number.isFinite(r.totalValue) ? r.totalValue : 0;
    merged.set(key, cur);
  }
  return [...merged.values()].sort(
    (a, b) => b.count - a.count || (a.name ?? '￿').localeCompare(b.name ?? '￿'),
  );
};

/** Keeps the first `n` groups and folds the rest into one "Other" group (never folds an empty rest). */
export const topWithOther = (groups: Group[], n: number, otherLabel = 'Other'): Group[] => {
  if (groups.length <= n) return groups;
  const rest = groups.slice(n);
  return [
    ...groups.slice(0, n),
    {
      name: otherLabel,
      count: rest.reduce((s, g) => s + g.count, 0),
      totalValue: rest.reduce((s, g) => s + g.totalValue, 0),
    },
  ];
};

/** Rounds to at most 2 decimals; used so floating-point sums don't leak into the UI. */
export const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Stable cache key for a filter set (the AI summary cache). */
export const filtersKey = (f: AnalyticsFilters): string =>
  JSON.stringify([
    f.dateFrom?.toISOString() ?? null,
    f.dateTo?.toISOString() ?? null,
    f.status ?? null,
    [...f.categories].map((s) => s.toLowerCase()).sort(),
    [...f.states].map((s) => s.toLowerCase()).sort(),
    [...f.authorities].map((s) => s.toLowerCase()).sort(),
  ]);
