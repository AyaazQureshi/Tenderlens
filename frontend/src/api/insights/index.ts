import { useQuery } from '@tanstack/react-query';
import apiClient from '../client';
import type { ApiResponse } from '../types';

export interface InsightDeadline {
  id: string; title: string; category: string; deadline: string;
  daysLeft: number; urgency: 'critical' | 'soon' | 'upcoming'; bidCount: number;
}
export interface InsightRisk {
  id: string; title: string; category: string; level: 'low' | 'medium' | 'high'; score: number; factors: string[];
}
export interface InsightRecommendation {
  id: string; title: string; category: string; state: string | null; cost: number;
  deadline: string | null; bidCount: number; reasons: string[];
}
export interface InsightsOverview {
  generatedAt: string;
  openTenderCount: number;
  aiAvailable: boolean;
  deadlines: InsightDeadline[];
  risks: InsightRisk[];
  recommendations: { personalised: boolean; items: InsightRecommendation[] };
}
export interface AiTenderInsight {
  id: string; title: string; summary: string;
  eligibility: string[]; requiredDocuments: string[]; basedOn: 'document' | 'listing';
}
export interface AiInsights { generatedAt: string; tenders: AiTenderInsight[] }

export const insightKeys = {
  overview: () => ['insights', 'overview'] as const,
  ai: () => ['insights', 'ai'] as const,
};

export const getInsightsOverview = async () => {
  const { data } = await apiClient.get<ApiResponse<InsightsOverview>>('/insights');
  return data;
};

export const getAiInsights = async (refresh = false) => {
  // AI generation can take a while; allow more than the default.
  const { data } = await apiClient.get<ApiResponse<AiInsights>>('/insights/ai', {
    params: refresh ? { refresh: 1 } : undefined,
    timeout: 90_000,
  });
  return data;
};

export const useInsightsOverviewQuery = (enabled = true) =>
  useQuery({
    queryKey: insightKeys.overview(),
    queryFn: getInsightsOverview,
    select: (res) => res.data,
    enabled,
    staleTime: 60_000,
  });

/** Only runs once the overview says AI is configured, and never retries (each call costs money). */
export const useAiInsightsQuery = (enabled: boolean) =>
  useQuery({
    queryKey: insightKeys.ai(),
    queryFn: () => getAiInsights(false),
    select: (res) => res.data,
    enabled,
    retry: false,
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });
