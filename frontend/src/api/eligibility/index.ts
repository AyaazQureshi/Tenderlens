import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import apiClient from '../client';
import type { ApiResponse } from '../types';

export type EligibilityStatus = 'eligible' | 'not_eligible' | 'needs_verification';
export type EligibilityResult = 'eligible' | 'partially_eligible' | 'not_eligible' | 'undetermined';
export type RequirementStrength = 'mandatory' | 'optional' | 'unclear';

export interface EligibilityProfile {
  companyName: string;
  registrationType: string | null;
  registrationNumber: string | null;
  registrationDate: string | null;
  registeredState: string | null;
  yearsExperience: number | null;
  /** ₹ lakhs */
  annualTurnoverLakh: number | null;
  gstRegistered: boolean | null;
  gstNumber: string | null;
  panNumber: string | null;
  msmeRegistered: boolean | null;
  udyamNumber: string | null;
  certifications: { name: string; number: string | null; validTill: string | null }[];
  projects: { name: string; client: string | null; valueLakh: number | null; year: number | null; similar: boolean }[];
  documentsHeld: string[];
}

export interface EvaluatedRequirement {
  key: string;
  title: string;
  kind: string;
  strength: RequirementStrength;
  status: EligibilityStatus;
  required: string;
  provided: string | null;
  reason: string;
  pageStart: number;
  pageEnd: number;
  pageLabel: string;
  clause: string | null;
  /** Verbatim text from the tender PDF. */
  evidence: string;
}

export interface EligibilitySummary {
  result: EligibilityResult;
  score: number;
  counts: { total: number; eligible: number; notEligible: number; needsVerification: number };
}

export interface EligibilityData {
  tender: {
    id: string; title: string; description: string | null; category: string; state: string | null;
    cost: number; deadline: string | null; status: string | null; companyName: string | null;
  };
  document: { status: 'processing' | 'ready' | 'failed'; fileName: string; pageCount: number; sizeBytes: number; errorMessage: string | null } | null;
  requirementSet: null | {
    extractedAt: string; sourceFileName: string | null; notes: string[]; count: number; needsRefresh: boolean; documentRemoved: boolean;
  };
  assessment: null | {
    id: string; profile: EligibilityProfile | null; savedScore: number | null; savedResult: EligibilityResult | null;
    evaluatedAt: string | null; updatedAt: string;
  };
  evaluation: null | {
    items: EvaluatedRequirement[];
    summary: EligibilitySummary;
    missingDocuments: { value: string; label: string; requiredFor: string[] }[];
  };
  documentTypes: { value: string; label: string }[];
  defaults: { companyName: string };
}

export interface SavedAssessment {
  id: string;
  tenderId: string;
  tender: { id: string; title: string; status: string | null; companyName: string | null; deadline: string | null };
  companyName: string | null;
  score: number | null;
  result: EligibilityResult | null;
  evaluatedAt: string | null;
  updatedAt: string;
}

export const eligibilityKeys = {
  detail: (tenderId: string) => ['eligibility', tenderId] as const,
  saved: () => ['eligibility-assessments'] as const,
};

const base = (tenderId: string) => `/tenders/${tenderId}/eligibility`;

export const getEligibility = async (tenderId: string) => {
  const { data } = await apiClient.get<ApiResponse<EligibilityData>>(base(tenderId));
  return data;
};

export const extractRequirements = async (tenderId: string) => {
  // One LLM call over the tender text: allow longer than the default.
  const { data } = await apiClient.post<ApiResponse<EligibilityData>>(`${base(tenderId)}/extract`, undefined, { timeout: 120_000 });
  return data;
};

export const saveEligibility = async (tenderId: string, profile: EligibilityProfile) => {
  const { data } = await apiClient.put<ApiResponse<EligibilityData>>(base(tenderId), { profile });
  return data;
};

export const deleteEligibility = async (tenderId: string) => {
  const { data } = await apiClient.delete<ApiResponse>(base(tenderId));
  return data;
};

export const getSavedAssessments = async () => {
  const { data } = await apiClient.get<ApiResponse<SavedAssessment[]>>('/tenders/eligibility/assessments');
  return data;
};

export const useEligibilityQuery = (tenderId: string) =>
  useQuery({
    queryKey: eligibilityKeys.detail(tenderId),
    queryFn: () => getEligibility(tenderId),
    select: (res) => res.data as EligibilityData,
    enabled: !!tenderId,
    refetchOnWindowFocus: false,
    // poll while the tender PDF is still being indexed
    refetchInterval: (data) => (data?.document?.status === 'processing' ? 3000 : false),
  });

export const useSavedAssessmentsQuery = () =>
  useQuery({
    queryKey: eligibilityKeys.saved(),
    queryFn: getSavedAssessments,
    select: (res) => res.data ?? [],
    refetchOnWindowFocus: false,
  });

/** Never retries: each call costs an LLM request. */
export const useExtractRequirements = (tenderId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => extractRequirements(tenderId),
    retry: false,
    onSuccess: (res) => qc.setQueryData(eligibilityKeys.detail(tenderId), res),
  });
};

export const useSaveEligibility = (tenderId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (profile: EligibilityProfile) => saveEligibility(tenderId, profile),
    onSuccess: (res) => {
      qc.setQueryData(eligibilityKeys.detail(tenderId), res);
      qc.invalidateQueries({ queryKey: eligibilityKeys.saved() });
    },
  });
};

export const useDeleteEligibility = (tenderId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteEligibility(tenderId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: eligibilityKeys.detail(tenderId) });
      qc.invalidateQueries({ queryKey: eligibilityKeys.saved() });
    },
  });
};
