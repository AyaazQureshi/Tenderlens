import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import apiClient from './client';
import type {
  ApiResponse,
  Tender,
  TenderStats,
  Question,
  CreateTenderPayload,
  UpdateTenderPayload,
  ReviewTenderPayload,
  PaginatedTenders,
  TenderDocument,
  TenderAnswer,
  TenderSearchParams,
  TenderFilterOptions,
} from './types';

// ─── Query key factory ────────────────────────────────────────────────────────
export const tenderKeys = {
  all:        () => ['tenders'] as const,
  // Starts with 'tenders' so invalidating tenderKeys.all() also refreshes these.
  list:       (p: TenderSearchParams) => ['tenders', 'list', p] as const,
  filterOptions: (status: string) => ['tenders', 'filter-options', status] as const,
  awarded:    () => ['tenders-awarded'] as const,
  mine:       () => ['get-my-tenders'] as const,
  won:        () => ['tenders-won'] as const,
  detail:     (id: string) => ['tenderdetails', id] as const,
  categories: () => ['categories'] as const,
  search:     (q: string) => ['search-tenders', q] as const,
  stats:      (id: string) => ['tender-stats', id] as const,
  questions:  (id: string) => ['questions', id] as const,
  document:   (id: string) => ['tender-document', id] as const,
};

// ─── Raw async functions ──────────────────────────────────────────────────────

export const getAllTenders = async (params?: {
  page?: number;
  limit?: number;
  category?: string;
  status?: string;
}): Promise<ApiResponse<PaginatedTenders>> => {
  const { data } = await apiClient.get<ApiResponse<PaginatedTenders>>('/tenders', { params });
  return data;
};

export const getMyTender = async (): Promise<ApiResponse<Tender[]>> => {
  const { data } = await apiClient.get<ApiResponse<Tender[]>>('/tenders/mine');
  return data;
};

export const getWonTenders = async (): Promise<ApiResponse<Tender[]>> => {
  const { data } = await apiClient.get<ApiResponse<Tender[]>>('/tenders/won');
  return data;
};

export const searchTenders = async (name: string): Promise<ApiResponse<Tender[]>> => {
  const { data } = await apiClient.get<ApiResponse<Tender[]>>('/tenders/search', {
    params: { name },
  });
  return data;
};

export const getAllCategories = async (): Promise<ApiResponse<string[]>> => {
  const { data } = await apiClient.get<ApiResponse<string[]>>('/tenders/categories');
  return data;
};

export const uploadTenderImage = async (file: File): Promise<string> => {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await apiClient.post<ApiResponse<{ imageUrl: string }>>('/tenders/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data.data!.imageUrl;
};

export const tenderdetails = async (tenderId: string): Promise<ApiResponse<Tender>> => {
  const { data } = await apiClient.get<ApiResponse<Tender>>(`/tenders/${tenderId}`);
  return data;
};

export const createTender = async (payload: CreateTenderPayload): Promise<ApiResponse<Tender>> => {
  const { data } = await apiClient.post<ApiResponse<Tender>>('/tenders', payload);
  return data;
};

export const updateTender = async (
  tenderId: string,
  payload: UpdateTenderPayload
): Promise<ApiResponse<Tender>> => {
  const { data } = await apiClient.put<ApiResponse<Tender>>(`/tenders/${tenderId}`, payload);
  return data;
};

export const deleteTender = async (tenderId: string): Promise<ApiResponse> => {
  const { data } = await apiClient.delete<ApiResponse>(`/tenders/${tenderId}`);
  return data;
};

export const reviewTender = async (
  tenderId: string,
  payload: ReviewTenderPayload
): Promise<ApiResponse<Tender>> => {
  const { data } = await apiClient.put<ApiResponse<Tender>>(
    `/tenders/${tenderId}/review`,
    payload
  );
  return data;
};

// ─── Lifecycle ────────────────────────────────────────────────────────────────

export const publishTender = async (tenderId: string): Promise<ApiResponse<Tender>> => {
  const { data } = await apiClient.patch<ApiResponse<Tender>>(`/tenders/${tenderId}/publish`);
  return data;
};

export const closeTender = async (tenderId: string): Promise<ApiResponse<Tender>> => {
  const { data } = await apiClient.patch<ApiResponse<Tender>>(`/tenders/${tenderId}/close`);
  return data;
};

export const cancelTender = async (tenderId: string): Promise<ApiResponse<Tender>> => {
  const { data } = await apiClient.patch<ApiResponse<Tender>>(`/tenders/${tenderId}/cancel`);
  return data;
};

export const getTenderStats = async (tenderId: string): Promise<ApiResponse<TenderStats>> => {
  const { data } = await apiClient.get<ApiResponse<TenderStats>>(`/tenders/${tenderId}/stats`);
  return data;
};

// ─── Q&A ─────────────────────────────────────────────────────────────────────

export const getQuestions = async (tenderId: string): Promise<ApiResponse<Question[]>> => {
  const { data } = await apiClient.get<ApiResponse<Question[]>>(
    `/tenders/${tenderId}/questions`
  );
  return data;
};

export const askQuestion = async (
  tenderId: string,
  body: string
): Promise<ApiResponse<Question>> => {
  const { data } = await apiClient.post<ApiResponse<Question>>(
    `/tenders/${tenderId}/questions`,
    { text: body }
  );
  return data;
};

export const answerQuestion = async (
  tenderId: string,
  questionId: string,
  answer: string
): Promise<ApiResponse<Question>> => {
  const { data } = await apiClient.post<ApiResponse<Question>>(
    `/tenders/${tenderId}/questions/${questionId}/answers`,
    { text: answer }
  );
  return data;
};

// ─── React Query Hooks ────────────────────────────────────────────────────────

export const getalltenderquery = (params?: {
  page?: number;
  limit?: number;
  category?: string;
  status?: string;
}) =>
  useQuery({
    queryKey: tenderKeys.all(),
    queryFn: () => getAllTenders(params),
    select: (res) => res.data?.tenders ?? [],
  });

export const getMyTendersQuery = () =>
  useQuery({
    queryKey: tenderKeys.mine(),
    queryFn: getMyTender,
    select: (res) => res.data,
  });

export const useWonTendersQuery = () =>
  useQuery({
    queryKey: tenderKeys.won(),
    queryFn: getWonTenders,
    select: (res) => res.data ?? [],
  });

export const useAwardedTendersQuery = () =>
  useQuery({
    queryKey: tenderKeys.awarded(),
    queryFn: () => getAllTenders({ status: 'awarded' }),
    select: (res) => res.data?.tenders ?? [],
  });

export const getallcategoryquery = () =>
  useQuery({
    queryKey: tenderKeys.categories(),
    queryFn: getAllCategories,
    select: (res) => res.data,
  });

export const tenderdetailsquery = (tenderId: string) =>
  useQuery({
    queryKey: tenderKeys.detail(tenderId),
    queryFn: () => tenderdetails(tenderId),
    select: (res) => res.data,
    enabled: !!tenderId,
  });

export const searchTendersQuery = (searchQuery: string) =>
  useQuery({
    queryKey: tenderKeys.search(searchQuery),
    queryFn: () => searchTenders(searchQuery),
    select: (res) => (res.data as any)?.tenders ?? [],
    enabled: searchQuery.length > 0,
  });

export const useTenderStats = (tenderId: string) =>
  useQuery({
    queryKey: tenderKeys.stats(tenderId),
    queryFn: () => getTenderStats(tenderId),
    select: (res) => res.data,
    enabled: !!tenderId,
  });

export const useQuestionsQuery = (tenderId: string) =>
  useQuery({
    queryKey: tenderKeys.questions(tenderId),
    queryFn: () => getQuestions(tenderId),
    select: (res) => res.data,
    enabled: !!tenderId,
  });

// ─── Mutation Hooks ───────────────────────────────────────────────────────────

const invalidateTenderLists = (queryClient: ReturnType<typeof useQueryClient>) => {
  queryClient.invalidateQueries({ queryKey: tenderKeys.mine() });
  queryClient.invalidateQueries({ queryKey: tenderKeys.all() });
};

export const useCreateTender = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateTenderPayload) => createTender(payload),
    onSuccess: () => invalidateTenderLists(queryClient),
  });
};

export const useUpdateTender = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ tenderId, payload }: { tenderId: string; payload: UpdateTenderPayload }) =>
      updateTender(tenderId, payload),
    onSuccess: (_, { tenderId }) => {
      invalidateTenderLists(queryClient);
      queryClient.invalidateQueries({ queryKey: tenderKeys.detail(tenderId) });
    },
  });
};

export const useDeleteTender = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tenderId: string) => deleteTender(tenderId),
    onSuccess: () => invalidateTenderLists(queryClient),
  });
};

export const useReviewTender = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      tenderId,
      payload,
    }: {
      tenderId: string;
      payload: ReviewTenderPayload;
    }) => reviewTender(tenderId, payload),
    onSuccess: (_, { tenderId }) => {
      invalidateTenderLists(queryClient);
      queryClient.invalidateQueries({ queryKey: tenderKeys.detail(tenderId) });
    },
  });
};

export const usePublishTender = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tenderId: string) => publishTender(tenderId),
    onSuccess: (_, tenderId) => {
      invalidateTenderLists(queryClient);
      queryClient.invalidateQueries({ queryKey: tenderKeys.detail(tenderId) });
    },
  });
};

export const useCloseTender = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tenderId: string) => closeTender(tenderId),
    onSuccess: (_, tenderId) => {
      invalidateTenderLists(queryClient);
      queryClient.invalidateQueries({ queryKey: tenderKeys.detail(tenderId) });
    },
  });
};

export const useCancelTender = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tenderId: string) => cancelTender(tenderId),
    onSuccess: (_, tenderId) => {
      invalidateTenderLists(queryClient);
      queryClient.invalidateQueries({ queryKey: tenderKeys.detail(tenderId) });
    },
  });
};

export const useAskQuestion = (tenderId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => askQuestion(tenderId, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: tenderKeys.questions(tenderId) });
    },
  });
};

export const useAnswerQuestion = (tenderId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ questionId, answer }: { questionId: string; answer: string }) =>
      answerQuestion(tenderId, questionId, answer),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: tenderKeys.questions(tenderId) });
    },
  });
};


// ─── "Ask This Tender" (RAG) ──────────────────────────────────────────────────

export const getTenderDocument = async (tenderId: string) => {
  const { data } = await apiClient.get<ApiResponse<TenderDocument | null>>(`/tenders/${tenderId}/document`);
  return data;
};

export const uploadTenderDocument = async (tenderId: string, file: File) => {
  const form = new FormData();
  form.append('file', file);
  const { data } = await apiClient.post<ApiResponse<TenderDocument>>(`/tenders/${tenderId}/document`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
};

export const deleteTenderDocument = async (tenderId: string) => {
  const { data } = await apiClient.delete<ApiResponse>(`/tenders/${tenderId}/document`);
  return data;
};

export const downloadTenderDocument = async (tenderId: string, fileName: string) => {
  const res = await apiClient.get(`/tenders/${tenderId}/document/file`, { responseType: 'blob' });
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
};

export const askTenderQuestion = async (tenderId: string, question: string) => {
  const { data } = await apiClient.post<ApiResponse<TenderAnswer>>(`/tenders/${tenderId}/ask`, { question });
  return data;
};

/** Polls every 2s while the document is still being embedded. */
export const useTenderDocumentQuery = (tenderId: string) =>
  useQuery({
    queryKey: tenderKeys.document(tenderId),
    queryFn: () => getTenderDocument(tenderId),
    select: (res) => res.data ?? null,
    enabled: !!tenderId,
    // react-query v4 passes the already-`select`ed data here.
    refetchInterval: (doc) => (doc?.status === 'processing' ? 2000 : false),
  });

export const useUploadTenderDocument = (tenderId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => uploadTenderDocument(tenderId, file),
    onSuccess: () => qc.invalidateQueries({ queryKey: tenderKeys.document(tenderId) }),
  });
};

export const useDeleteTenderDocument = (tenderId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteTenderDocument(tenderId),
    onSuccess: () => qc.invalidateQueries({ queryKey: tenderKeys.document(tenderId) }),
  });
};

export const useAskTender = (tenderId: string) =>
  useMutation({ mutationFn: (question: string) => askTenderQuestion(tenderId, question) });


// ─── Advanced search & filters ────────────────────────────────────────────────

const cleanParams = (params: TenderSearchParams) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)),
  );

/** Server-side keyword search + filters + sort + pagination (GET /tenders). */
export const getTenderList = async (params: TenderSearchParams): Promise<ApiResponse<PaginatedTenders>> => {
  const { data } = await apiClient.get<ApiResponse<PaginatedTenders>>('/tenders', {
    params: cleanParams(params),
    // category=a&category=b instead of category[]=a
    paramsSerializer: { indexes: null },
  });
  return data;
};

export const getTenderFilterOptions = async (status: string): Promise<ApiResponse<TenderFilterOptions>> => {
  const { data } = await apiClient.get<ApiResponse<TenderFilterOptions>>('/tenders/filter-options', {
    params: { status },
  });
  return data;
};

export const useTenderListQuery = (params: TenderSearchParams, enabled = true) =>
  useQuery({
    queryKey: tenderKeys.list(params),
    queryFn: () => getTenderList(params),
    select: (res) => res.data,
    enabled,
    keepPreviousData: true, // keep showing the old page while the next one loads
  });

export const useTenderFilterOptionsQuery = (status: string) =>
  useQuery({
    queryKey: tenderKeys.filterOptions(status),
    queryFn: () => getTenderFilterOptions(status),
    select: (res) => res.data,
    staleTime: 60_000,
  });


  
export const registerUser = async (payload: {
  name: string;
  email: string;
  password: string;
  role: string;
}) => {
  const { data } = await apiClient.post('/auth/register', payload);
  return data;
};

export const loginUser = async (payload: {
  email: string;
  password: string;
}) => {
  const { data } = await apiClient.post('/auth/login', payload);
  return data;
};




// Advanced search and filters
