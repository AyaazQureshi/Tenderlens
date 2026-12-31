import { z } from 'zod';

/**
 * Query validation for the Tender Analytics endpoints.
 *
 * Filters follow the same conventions as GET /tenders: repeated params
 * (?category=a&category=b) arrive as arrays, a single one as a string; values inside one facet are
 * ORed, facets are ANDed; date-only strings are inclusive whole UTC days.
 */

/** Statuses a caller may filter on (Tender.status values defined by the schema). */
export const ANALYTICS_STATUSES = ['open', 'closed', 'awarded', 'cancelled', 'draft'] as const;

const stringList = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) =>
    (v === undefined ? [] : Array.isArray(v) ? v : [v])
      .map((s) => s.trim().slice(0, 120))
      .filter(Boolean),
  )
  .refine((list) => list.length <= 25, 'Too many values');

const dateBound = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined)
  .refine(
    (v) => v === undefined || /^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isNaN(new Date(v).getTime()),
    'Invalid date',
  );

export const TenderAnalyticsQueryDto = z
  .object({
    /** Tender listing date (Tender.createdAt), inclusive. */
    dateFrom: dateBound,
    dateTo: dateBound,
    status: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v.toLowerCase() : undefined))
      .refine(
        (v) => v === undefined || (ANALYTICS_STATUSES as readonly string[]).includes(v),
        `Status must be one of: ${ANALYTICS_STATUSES.join(', ')}`,
      ),
    category: stringList,
    state: stringList,
    /** Issuing company / department (Tender.companyName). */
    authority: stringList,
    /** AI summary only: bypass the short-lived per-user cache. */
    refresh: z
      .enum(['1', 'true', '0', 'false'])
      .optional()
      .transform((v) => v === '1' || v === 'true'),
  })
  .refine(
    (v) => {
      if (!v.dateFrom || !v.dateTo) return true;
      const from = new Date(v.dateFrom).getTime();
      const to = new Date(v.dateTo).getTime();
      return from <= to;
    },
    { message: 'The start date cannot be after the end date', path: ['dateFrom'] },
  );

export type TenderAnalyticsQuery = z.infer<typeof TenderAnalyticsQueryDto>;
