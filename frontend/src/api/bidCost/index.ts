import { useQuery } from '@tanstack/react-query';
import apiClient from '../client';
import type { ApiResponse } from '../types';

/** Money is in ₹ lakhs (same unit as Tender.cost). null = "not entered". */
export interface BidCostInputs {
  materialCost: number | null;
  labourCost: number | null;
  transportCost: number | null;
  equipmentCost: number | null;
  otherExpenses: number | null;
  overheadPercent: number | null;
  profitPercent: number | null;
  gstPercent: number | null;
}

export interface BidCostScenario {
  id: string;
  tenderId: string;
  name: string;
  notes: string;
  inputs: BidCostInputs;
  createdAt: string;
  updatedAt: string;
}

export interface BidCostScenarioList {
  tenderId: string;
  scenarios: BidCostScenario[];
  limit: number;
}

export type BidCostScenarioPayload = BidCostInputs & { name: string; notes: string };

export const bidCostKeys = {
  list: (tenderId: string) => ['bid-cost-scenarios', tenderId] as const,
};

const base = (tenderId: string) => `/tenders/${tenderId}/bid-cost-scenarios`;

export const getScenarios = async (tenderId: string) => {
  const { data } = await apiClient.get<ApiResponse<BidCostScenarioList>>(base(tenderId));
  return data;
};

export const createScenario = async (tenderId: string, payload: BidCostScenarioPayload) => {
  const { data } = await apiClient.post<ApiResponse<BidCostScenario>>(base(tenderId), payload);
  return data;
};

export const updateScenario = async (tenderId: string, scenarioId: string, payload: BidCostScenarioPayload) => {
  const { data } = await apiClient.put<ApiResponse<BidCostScenario>>(`${base(tenderId)}/${scenarioId}`, payload);
  return data;
};

export const duplicateScenario = async (tenderId: string, scenarioId: string) => {
  const { data } = await apiClient.post<ApiResponse<BidCostScenario>>(`${base(tenderId)}/${scenarioId}/duplicate`);
  return data;
};

export const deleteScenario = async (tenderId: string, scenarioId: string) => {
  const { data } = await apiClient.delete<ApiResponse>(`${base(tenderId)}/${scenarioId}`);
  return data;
};

export const useScenariosQuery = (tenderId: string) =>
  useQuery({
    queryKey: bidCostKeys.list(tenderId),
    queryFn: () => getScenarios(tenderId),
    select: (res) => res.data as BidCostScenarioList,
    enabled: !!tenderId,
    refetchOnWindowFocus: false,
  });
