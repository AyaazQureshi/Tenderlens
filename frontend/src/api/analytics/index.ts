import { useMutation, useQuery } from '@tanstack/react-query';
import apiClient from '../client';
import type { ApiResponse } from '../types';

// ─── Types (mirror GET /analytics/tenders) ───────────────────────────────────

/** Effective status: an open tender past its deadline is reported as "closed". */
export type AnalyticsStatus = 'open' | 'closed' | 'awarded' | 'cancelled' | 'draft' | 'other';

export interface AnalyticsParams {
  /** Inclusive listing-date range, "YYYY-MM-DD". */
  dateFrom?: string;
  dateTo?: string;
  status?: string;
  category?: string[];
  state?: string[];
  authority?: string[];
}

export interface AnalyticsKpis {
  total: number;
  open: number;
  awarded: number;
  closed: number;
  cancelled: number;
  other: number;
  closingSoon7d: number;
  /** Tender.cost is the reserve (minimum bid) price in ₹ lakhs. */
  value: {
    unit: 'INR_LAKH';
    available: boolean;
    totalReserve: number | null;
    averageReserve: number | null;
    tendersWithValue: number;
    tendersWithoutValue: number;
  };
  awardedValue: { unit: 'INR_LAKH'; available: boolean; total: number | null; awardsCounted: number };
}

export interface AnalyticsTenderRow {
  id: string;
  title: string;
  category: string;
  state: string | null;
  department: string | null;
  cost: number | null;
  status: AnalyticsStatus;
  deadline: string | null;
  daysLeft: number | null;
  createdAt: string;
  bidCount: number;
}

export interface AnalyticsDepartmentRow {
  name: string;
  count: number;
  totalValue: number;
  /** Percentage of the filtered tenders. */
  share: number;
}

export interface TenderAnalytics {
  generatedAt: string;
  aiAvailable: boolean;
  filters: {
    dateFrom: string | null;
    dateTo: string | null;
    status: string | null;
    categories: string[];
    states: string[];
    authorities: string[];
  };
  kpis: AnalyticsKpis;
  charts: {
    status: Array<{ key: AnalyticsStatus; label: string; count: number }>;
    monthly: {
      basis: 'createdAt';
      maxMonths: number;
      truncated: boolean;
      points: Array<{ month: string; count: number }>;
    };
    valueDistribution: {
      unit: 'INR_LAKH';
      available: boolean;
      buckets: Array<{ label: string; min: number; max: number | null; count: number }>;
      withoutValue: number;
    };
    topDepartments: AnalyticsDepartmentRow[];
    categories: Array<{ name: string; count: number }>;
    awards: {
      basis: 'acceptedBid.updatedAt';
      available: boolean;
      points: Array<{ month: string; count: number; value: number }>;
      awardedWithoutDate: number;
    };
    deadlines: {
      buckets: Array<{ label: string; count: number }>;
      noDeadline: number;
      openTotal: number;
    };
  };
  tables: {
    departments: { rows: AnalyticsDepartmentRow[]; distinctDepartments: number; withoutDepartment: number };
    recent: AnalyticsTenderRow[];
    upcomingDeadlines: AnalyticsTenderRow[];
    awarded: Array<AnalyticsTenderRow & { awardedAmount: number | null; awardedAt: string | null }>;
  };
}

export interface AnalyticsFilterOptions {
  categories: string[];
  states: string[];
  authorities: string[];
}

export interface AnalyticsAiSummary {
  generatedAt: string;
  summary: string;
  observations: string[];
}

// ─── Requests ─────────────────────────────────────────────────────────────────

const clean = (p: AnalyticsParams) =>
  Object.fromEntries(
    Object.entries(p).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)),
  );

// category=a&category=b instead of category[]=a
const serializer = { indexes: null } as const;

export const analyticsKeys = {
  all: () => ['analytics'] as const,
  tenders: (p: AnalyticsParams) => ['analytics', 'tenders', p] as const,
  filters: () => ['analytics', 'filters'] as const,
};

export const getTenderAnalytics = async (params: AnalyticsParams) => {
  const { data } = await apiClient.get<ApiResponse<TenderAnalytics>>('/analytics/tenders', {
    params: clean(params),
    paramsSerializer: serializer,
  });
  return data;
};

export const getAnalyticsFilterOptions = async () => {
  const { data } = await apiClient.get<ApiResponse<AnalyticsFilterOptions>>('/analytics/tenders/filters');
  return data;
};

export const getAnalyticsAiSummary = async (params: AnalyticsParams, refresh = false) => {
  // LLM calls can be slow; allow more than the default.
  const { data } = await apiClient.get<ApiResponse<AnalyticsAiSummary>>('/analytics/tenders/ai-summary', {
    params: { ...clean(params), ...(refresh ? { refresh: 1 } : {}) },
    paramsSerializer: serializer,
    timeout: 90_000,
  });
  return data;
};

// ─── Hooks ────────────────────────────────────────────────────────────────────

export const useTenderAnalyticsQuery = (params: AnalyticsParams, enabled = true) =>
  useQuery({
    queryKey: analyticsKeys.tenders(params),
    queryFn: () => getTenderAnalytics(params),
    select: (res) => res.data as TenderAnalytics,
    enabled,
    keepPreviousData: true, // keep the old numbers on screen (dimmed) while new filters load
    staleTime: 30_000,
  });

export const useAnalyticsFilterOptionsQuery = () =>
  useQuery({
    queryKey: analyticsKeys.filters(),
    queryFn: getAnalyticsFilterOptions,
    select: (res) => res.data as AnalyticsFilterOptions,
    staleTime: 5 * 60_000,
  });

/** Manual only: each call costs an LLM request, so it never runs automatically. */
export const useAnalyticsAiSummaryMutation = () =>
  useMutation({
    mutationFn: ({ params, refresh }: { params: AnalyticsParams; refresh?: boolean }) =>
      getAnalyticsAiSummary(params, refresh),
  });
