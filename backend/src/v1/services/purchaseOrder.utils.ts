// Pure helpers for Purchase Orders (no database access) so they can be unit-tested.

export const PO_STATUSES = [
  'draft',
  'issued',
  'accepted',
  'in_progress',
  'partially_delivered',
  'completed',
  'cancelled',
] as const;
export type PoStatus = (typeof PO_STATUSES)[number];

export const ORDER_TYPES = ['product', 'service'] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export type PoActor = 'company' | 'vendor';

/** status -> allowed next statuses and who may perform each move (admins act as the company). */
export const PO_TRANSITIONS: Record<PoStatus, Partial<Record<PoStatus, PoActor[]>>> = {
  draft: { issued: ['company'], cancelled: ['company'] },
  issued: { accepted: ['vendor'], cancelled: ['company'] },
  accepted: { in_progress: ['vendor'], cancelled: ['company'] },
  in_progress: { partially_delivered: ['vendor'], completed: ['vendor', 'company'], cancelled: ['company'] },
  partially_delivered: { completed: ['vendor', 'company'], cancelled: ['company'] },
  completed: {},
  cancelled: {},
};

export const allowedNextStatuses = (from: PoStatus, actor: PoActor): PoStatus[] =>
  (Object.entries(PO_TRANSITIONS[from] ?? {}) as [PoStatus, PoActor[]][])
    .filter(([, who]) => who.includes(actor))
    .map(([to]) => to);

export const canTransition = (from: PoStatus, to: PoStatus, actor: PoActor) =>
  allowedNextStatuses(from, actor).includes(to);

/** Round to 2 decimals without binary-float drift (e.g. 1.005 -> 1.01). */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface ItemInput {
  description: string;
  unit?: string | null;
  quantity: number;
  unitPrice: number;
  gstPercent: number;
}
export interface ItemComputed extends ItemInput {
  unit: string | null;
  subtotal: number;
  gstAmount: number;
  total: number;
}

export const computeItem = (i: ItemInput): ItemComputed => {
  const subtotal = round2(i.quantity * i.unitPrice);
  const gstAmount = round2((subtotal * i.gstPercent) / 100);
  return { ...i, unit: i.unit?.trim() || null, subtotal, gstAmount, total: round2(subtotal + gstAmount) };
};

export const computeTotals = (inputs: ItemInput[]) => {
  const items = inputs.map(computeItem);
  const subtotal = round2(items.reduce((s, i) => s + i.subtotal, 0));
  const gstTotal = round2(items.reduce((s, i) => s + i.gstAmount, 0));
  return { items, subtotal, gstTotal, total: round2(subtotal + gstTotal) };
};

export const formatPoNumber = (year: number, seq: number) => `PO-${year}-${String(seq).padStart(6, '0')}`;

/** Indian digit grouping: 1234567.5 -> "12,34,567.50" */
export const formatInr = (n: number) => {
  const [int, dec] = Math.abs(round2(n)).toFixed(2).split('.');
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}` : last3;
  return `${n < 0 ? '-' : ''}${grouped}.${dec}`;
};

/** Escapes a user search string for use in a case-insensitive "contains" filter. */
export const cleanSearch = (q: unknown) => (typeof q === 'string' ? q.trim().slice(0, 100) : '');

// ─── Delivery tracking ────────────────────────────────────────────────────────

/** Quantities are compared at 3 decimals so 0.1 + 0.2 style drift never blocks a full delivery. */
export const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

export interface DeliveryRecord {
  id: string;
  deliveredAt: Date | string;
  notes?: string | null;
  lines: { itemIndex: number; quantity: number }[];
  recordedById?: string;
  recordedAt?: Date | string;
}

export const summarizeDeliveries = (
  items: { quantity: number; subtotal?: number }[],
  deliveries: DeliveryRecord[] | null | undefined,
) => {
  const delivered = items.map(() => 0);
  for (const d of deliveries ?? [])
    for (const l of d.lines) if (l.itemIndex >= 0 && l.itemIndex < items.length) delivered[l.itemIndex] += l.quantity;

  const rows = items.map((it, i) => {
    const deliveredQty = round3(Math.min(delivered[i], it.quantity));
    const remainingQty = round3(Math.max(0, it.quantity - deliveredQty));
    return {
      orderedQty: it.quantity,
      deliveredQty,
      remainingQty,
      progress: it.quantity > 0 ? Math.round((deliveredQty / it.quantity) * 1000) / 10 : 0,
    };
  });

  // Overall progress: each item counts in proportion to its value (so a 1-unit crane outweighs 1 box of
  // screws); falls back to a plain average when every line is free.
  const weights = items.map((it) => it.subtotal ?? 0);
  const wSum = weights.reduce((a, b) => a + b, 0);
  const parts = rows.map((r, i) => (wSum > 0 ? (weights[i] / wSum) * r.progress : r.progress / (rows.length || 1)));
  const raw = parts.reduce((a, b) => a + b, 0);
  const fullyDelivered = rows.length > 0 && rows.every((r) => r.remainingQty === 0);
  const anyDelivered = rows.some((r) => r.deliveredQty > 0);
  // never show 100% unless truly complete, never 0% once something arrived
  const overall = fullyDelivered ? 100 : Math.min(99.9, Math.max(anyDelivered ? 0.1 : 0, Math.round(raw * 10) / 10));

  const dates = (deliveries ?? []).map((d) => new Date(d.deliveredAt).getTime());
  return {
    rows,
    progress: overall,
    fullyDelivered,
    anyDelivered,
    deliveryCount: (deliveries ?? []).length,
    firstDeliveryDate: dates.length ? new Date(Math.min(...dates)) : null,
    // "actual delivery date" = the day the last outstanding quantity arrived
    actualDeliveryDate: fullyDelivered && dates.length ? new Date(Math.max(...dates)) : null,
  };
};

/** Returns an error message, or null when the lines fit within what is still outstanding. */
export const checkDeliveryLines = (
  items: { quantity: number; description?: string }[],
  deliveries: DeliveryRecord[] | null | undefined,
  lines: { itemIndex: number; quantity: number }[],
): string | null => {
  const { rows } = summarizeDeliveries(items, deliveries);
  const seen = new Set<number>();
  for (const l of lines) {
    if (!Number.isInteger(l.itemIndex) || l.itemIndex < 0 || l.itemIndex >= items.length) return 'Unknown item in delivery.';
    if (seen.has(l.itemIndex)) return 'Each item can appear only once per delivery.';
    seen.add(l.itemIndex);
    if (round3(l.quantity) > rows[l.itemIndex].remainingQty) {
      const name = items[l.itemIndex].description ?? `Item ${l.itemIndex + 1}`;
      return `Delivered quantity for "${name}" exceeds the remaining ${rows[l.itemIndex].remainingQty}.`;
    }
  }
  return null;
};

/**
 * Status after a delivery is recorded. Anything still outstanding -> partially_delivered. When the last quantity
 * arrives the status stays put, except "accepted", which moves to in_progress (the state from which the order can
 * then be completed).
 */
export const statusAfterDelivery = (current: PoStatus, fullyDelivered: boolean): PoStatus =>
  !fullyDelivered ? 'partially_delivered' : current === 'accepted' ? 'in_progress' : current;
