import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import apiClient from '../client';
import type { ApiResponse } from '../types';

export type ChecklistItemStatus = 'pending' | 'prepared' | 'not_applicable';
export type ChecklistRequirement = 'mandatory' | 'optional' | 'unclear';

export interface ChecklistItem {
  id: string;
  name: string;
  category: string;
  description: string;
  requirement: ChecklistRequirement;
  pageStart: number | null;
  pageEnd: number | null;
  pageLabel: string | null;
  clause: string | null;
  /** Verbatim text from the tender PDF that supports this item. */
  evidence: string | null;
  status: ChecklistItemStatus;
  notes: string;
  /** No longer found in the current PDF (kept so progress is never silently lost). */
  stale: boolean;
}

export interface ChecklistStats {
  total: number;
  prepared: number;
  pending: number;
  notApplicable: number;
  completionPercent: number;
}

export interface ChecklistData {
  tenderId: string;
  document: { status: 'processing' | 'ready' | 'failed'; fileName: string; pageCount: number; errorMessage: string | null } | null;
  checklist: null | {
    id: string;
    generatedAt: string;
    sourceFileName: string | null;
    notes: string[];
    needsRegeneration: boolean;
    documentRemoved: boolean;
    items: ChecklistItem[];
    stats: ChecklistStats;
  };
}

export const checklistKeys = {
  detail: (tenderId: string) => ['document-checklist', tenderId] as const,
};

const base = (tenderId: string) => `/tenders/${tenderId}/document-checklist`;

export const getChecklist = async (tenderId: string) => {
  const { data } = await apiClient.get<ApiResponse<ChecklistData>>(base(tenderId));
  return data;
};

export const generateChecklist = async (tenderId: string) => {
  // One LLM call over the tender text: allow longer than the default.
  const { data } = await apiClient.post<ApiResponse<ChecklistData>>(`${base(tenderId)}/generate`, undefined, { timeout: 120_000 });
  return data;
};

export const updateChecklistItem = async (
  tenderId: string,
  itemId: string,
  patch: { status?: ChecklistItemStatus; notes?: string },
) => {
  const { data } = await apiClient.patch<ApiResponse<ChecklistItem>>(`${base(tenderId)}/items/${itemId}`, patch);
  return data;
};

export const deleteChecklistItem = async (tenderId: string, itemId: string) => {
  const { data } = await apiClient.delete<ApiResponse>(`${base(tenderId)}/items/${itemId}`);
  return data;
};

/** Polls while the tender PDF is still being processed. */
export const useChecklistQuery = (tenderId: string) =>
  useQuery({
    queryKey: checklistKeys.detail(tenderId),
    queryFn: () => getChecklist(tenderId),
    select: (res) => res.data as ChecklistData,
    enabled: !!tenderId,
    refetchOnWindowFocus: false,
    refetchInterval: (data) => (data?.document?.status === 'processing' ? 3000 : false),
  });

/** Never retries: each call costs an LLM request. */
export const useGenerateChecklist = (tenderId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => generateChecklist(tenderId),
    retry: false,
    onSuccess: (res) => qc.setQueryData(checklistKeys.detail(tenderId), res),
  });
};

export const useDeleteChecklistItem = (tenderId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) => deleteChecklistItem(tenderId, itemId),
    onSuccess: () => qc.invalidateQueries({ queryKey: checklistKeys.detail(tenderId) }),
  });
};
