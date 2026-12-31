/**
 * Pure helpers for the tender search / filter / sort feature.
 * Nothing here touches the database, so it can be unit-tested directly.
 */
import type { Prisma } from '@prisma/client';

export const SORT_OPTIONS = ['newest', 'deadline', 'budget_high', 'budget_low'] as const;
export type TenderSort = (typeof SORT_OPTIONS)[number];

export interface TenderSearchCriteria {
  q?: string;
  categories?: string[];
  states?: string[];
  authorities?: string[];
  /** Budget bounds are in the same unit as Tender.cost (₹ lakhs). Inclusive. */
  minBudget?: number;
  maxBudget?: number;
  /** Deadline bounds, inclusive. */
  deadlineFrom?: Date;
  deadlineTo?: Date;
}

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const MAX_TOKENS = 6;
const MAX_TOKEN_LENGTH = 60;

/** Splits a keyword query into at most MAX_TOKENS whitespace-separated terms. */
export const tokenize = (q?: string): string[] =>
  (q ?? '')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, MAX_TOKENS)
    .map((t) => t.slice(0, MAX_TOKEN_LENGTH));

const anyOf = (field: 'category' | 'state' | 'companyName', values: string[]): Prisma.TenderWhereInput => ({
  OR: values.map((value) => ({ [field]: { equals: value, mode: 'insensitive' } }) as Prisma.TenderWhereInput),
});

/**
 * Builds the Prisma `where` for the user-controlled filters (it does NOT add status or
 * visibility rules — the service owns those).
 *
 * Keyword search: every term must match the title, the description, or — when the term is a
 * full 24-character tender ID — the ID itself (terms are ANDed, so "road bridge" needs both).
 * Facet filters: values inside one facet are ORed, facets are ANDed.
 */
export const buildTenderWhere = (c: TenderSearchCriteria): Prisma.TenderWhereInput => {
  const and: Prisma.TenderWhereInput[] = [];

  for (const term of tokenize(c.q)) {
    const or: Prisma.TenderWhereInput[] = [
      { title: { contains: term, mode: 'insensitive' } },
      { description: { contains: term, mode: 'insensitive' } },
    ];
    if (OBJECT_ID.test(term)) or.push({ id: term.toLowerCase() });
    and.push({ OR: or });
  }

  if (c.categories?.length) and.push(anyOf('category', c.categories));
  if (c.states?.length) and.push(anyOf('state', c.states));
  if (c.authorities?.length) and.push(anyOf('companyName', c.authorities));

  if (c.minBudget !== undefined || c.maxBudget !== undefined) {
    and.push({
      cost: {
        ...(c.minBudget !== undefined ? { gte: c.minBudget } : {}),
        ...(c.maxBudget !== undefined ? { lte: c.maxBudget } : {}),
      },
    });
  }

  if (c.deadlineFrom || c.deadlineTo) {
    and.push({
      deadline: {
        ...(c.deadlineFrom ? { gte: c.deadlineFrom } : {}),
        ...(c.deadlineTo ? { lte: c.deadlineTo } : {}),
      },
    });
  }

  return and.length ? { AND: and } : {};
};

/** Deterministic ordering (id tie-breaker) so pages never overlap or skip rows. */
export const orderByFor = (sort: TenderSort): Prisma.TenderOrderByWithRelationInput[] => {
  switch (sort) {
    case 'deadline':
      return [{ deadline: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }];
    case 'budget_high':
      return [{ cost: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }];
    case 'budget_low':
      return [{ cost: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }];
    case 'newest':
    default:
      return [{ createdAt: 'desc' }, { id: 'asc' }];
  }
};

/** Tenders that have a deadline / that do not (null or field missing). */
export const HAS_DEADLINE: Prisma.TenderWhereInput = { deadline: { not: null } };
export const NO_DEADLINE: Prisma.TenderWhereInput = {
  OR: [{ deadline: null }, { deadline: { isSet: false } }],
};

/**
 * Date-only strings ("2026-11-05") are inclusive whole days in UTC; full ISO strings are used as-is.
 * Returns undefined for anything unparseable.
 */
export const parseDeadlineBound = (value: string | undefined, edge: 'from' | 'to'): Date | undefined => {
  if (!value) return undefined;
  const v = value.trim();
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(v);
  const d = new Date(dateOnly ? `${v}T${edge === 'from' ? '00:00:00.000' : '23:59:59.999'}Z` : v);
  return Number.isNaN(d.getTime()) ? undefined : d;
};