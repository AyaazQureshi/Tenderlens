import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import apiClient from '../client';
import type { ApiResponse } from '../types';

export type PoStatus =
  | 'draft' | 'issued' | 'accepted' | 'in_progress' | 'partially_delivered' | 'completed' | 'cancelled';
export type PoOrderType = 'product' | 'service';

export interface PoItem {
  description: string;
  unit?: string | null;
  quantity: number;
  unitPrice: number;
  gstPercent: number;
  subtotal?: number;
  gstAmount?: number;
  total?: number;
  // delivery tracking (computed by the server)
  orderedQty?: number;
  deliveredQty?: number;
  remainingQty?: number;
  progress?: number;
}

export interface PoDeliveryLine { itemIndex: number; quantity: number }
export interface PoDelivery {
  id: string;
  deliveredAt: string;
  notes?: string | null;
  lines: PoDeliveryLine[];
  recordedById?: string;
  recordedAt?: string;
}
export interface DeliveryPayload { deliveredAt: string; notes: string | null; lines: PoDeliveryLine[] }

export interface PoParty { id: string; name?: string | null; email?: string | null }

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  orderType: PoOrderType;
  title?: string | null;
  status: PoStatus;
  tenderId: string;
  tender: { id: string; title: string; category?: string; status?: string };
  company: PoParty;
  vendor: PoParty;
  items: PoItem[];
  subtotal: number;
  gstTotal: number;
  total: number;
  issueDate?: string | null;
  deliveryDate?: string | null;
  paymentTerms?: string | null;
  notes?: string | null;
  deliveries: PoDelivery[];
  expectedDeliveryDate?: string | null;
  actualDeliveryDate?: string | null;
  deliveryProgress: number;
  fullyDelivered: boolean;
  deliveryCount: number;
  canAddDelivery: boolean;
  createdAt: string;
  updatedAt: string;
  myRole: 'company' | 'vendor' | null;
  allowedStatuses: PoStatus[];
  canEdit: boolean;
  canDelete: boolean;
}

export interface PoListParams {
  q?: string;
  status?: string;
  orderType?: string;
  tenderId?: string;
  sort?: string;
  page?: number;
  limit?: number;
}

export interface PoList {
  purchaseOrders: PurchaseOrder[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface EligibleTender {
  id: string;
  title: string;
  category: string;
  cost: number;
  vendor: PoParty | null;
}

export interface PoPayload {
  tenderId?: string;
  orderType: PoOrderType;
  title: string | null;
  items: { description: string; unit: string | null; quantity: number; unitPrice: number; gstPercent: number }[];
  issueDate: string | null;
  deliveryDate: string | null;
  paymentTerms: string | null;
  notes: string | null;
}

export const poKeys = {
  all: () => ['purchase-orders'] as const,
  list: (p: PoListParams) => ['purchase-orders', 'list', p] as const,
  detail: (id: string) => ['purchase-orders', 'detail', id] as const,
  eligible: () => ['purchase-orders', 'eligible-tenders'] as const,
};

const clean = (p: PoListParams) =>
  Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export const getPurchaseOrders = async (params: PoListParams) => {
  const { data } = await apiClient.get<ApiResponse<PoList>>('/purchase-orders', { params: clean(params) });
  return data;
};
export const getPurchaseOrder = async (id: string) => {
  const { data } = await apiClient.get<ApiResponse<PurchaseOrder>>(`/purchase-orders/${id}`);
  return data;
};
export const getEligibleTenders = async () => {
  const { data } = await apiClient.get<ApiResponse<EligibleTender[]>>('/purchase-orders/eligible-tenders');
  return data;
};
export const createPurchaseOrder = async (payload: PoPayload) => {
  const { data } = await apiClient.post<ApiResponse<PurchaseOrder>>('/purchase-orders', payload);
  return data;
};
export const updatePurchaseOrder = async (id: string, payload: PoPayload) => {
  const { data } = await apiClient.put<ApiResponse<PurchaseOrder>>(`/purchase-orders/${id}`, payload);
  return data;
};
export const deletePurchaseOrder = async (id: string) => {
  const { data } = await apiClient.delete<ApiResponse>(`/purchase-orders/${id}`);
  return data;
};
export const changePurchaseOrderStatus = async (id: string, status: PoStatus) => {
  const { data } = await apiClient.patch<ApiResponse<PurchaseOrder>>(`/purchase-orders/${id}/status`, { status });
  return data;
};

export const addPoDelivery = async (id: string, payload: DeliveryPayload) => {
  const { data } = await apiClient.post<ApiResponse<PurchaseOrder>>(`/purchase-orders/${id}/deliveries`, payload);
  return data;
};

/** Downloads the PO as a PDF (authenticated, so it goes through axios rather than a plain link). */
export const downloadPurchaseOrderPdf = async (id: string, fileName: string) => {
  const res = await apiClient.get(`/purchase-orders/${id}/pdf`, { responseType: 'blob' });
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// ─── Hooks ────────────────────────────────────────────────────────────────────

export const usePurchaseOrdersQuery = (params: PoListParams) =>
  useQuery({
    queryKey: poKeys.list(params),
    queryFn: () => getPurchaseOrders(params),
    select: (res) => res.data as PoList,
    keepPreviousData: true,
  });

export const usePurchaseOrderQuery = (id: string) =>
  useQuery({
    queryKey: poKeys.detail(id),
    queryFn: () => getPurchaseOrder(id),
    select: (res) => res.data as PurchaseOrder,
    enabled: !!id,
    retry: false,
  });

export const useEligibleTendersQuery = (enabled = true) =>
  useQuery({
    queryKey: poKeys.eligible(),
    queryFn: getEligibleTenders,
    select: (res) => res.data ?? [],
    enabled,
    staleTime: 30_000,
  });

export const useCreatePurchaseOrder = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: PoPayload) => createPurchaseOrder(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: poKeys.all() }),
  });
};

export const useUpdatePurchaseOrder = (id: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: PoPayload) => updatePurchaseOrder(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: poKeys.all() }),
  });
};

export const useDeletePurchaseOrder = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deletePurchaseOrder(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: poKeys.all() }),
  });
};

export const useChangePoStatus = (id: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (status: PoStatus) => changePurchaseOrderStatus(id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: poKeys.all() }),
  });
};

export const useAddPoDelivery = (id: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: DeliveryPayload) => addPoDelivery(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: poKeys.all() }),
  });
};
