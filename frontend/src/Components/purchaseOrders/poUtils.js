// Pure helpers for the Purchase Order screens. Mirrors the server maths in
// backend/src/v1/services/purchaseOrder.utils.ts (the server recomputes everything anyway).

export const PO_STATUS_LIST = [
  "draft", "issued", "accepted", "in_progress", "partially_delivered", "completed", "cancelled",
];

export const PO_STATUS_META = {
  draft:               { label: "Draft",               cls: "bg-amber-50 text-amber-700 border-amber-200" },
  issued:              { label: "Issued",              cls: "bg-blue-50 text-blue-700 border-blue-200" },
  accepted:            { label: "Accepted",            cls: "bg-green-50 text-green-700 border-green-200" },
  in_progress:         { label: "In Progress",         cls: "bg-sky-50 text-sky-700 border-sky-200" },
  partially_delivered: { label: "Partially Delivered", cls: "bg-violet-50 text-violet-700 border-violet-200" },
  completed:           { label: "Completed",           cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  cancelled:           { label: "Cancelled",           cls: "bg-red-50 text-red-700 border-red-200" },
};

// Wording of the action button that moves a PO into each status.
export const STATUS_ACTION_LABEL = {
  issued: "Issue to vendor",
  accepted: "Accept order",
  in_progress: "Start work",
  partially_delivered: "Mark partially delivered",
  completed: "Mark completed",
  cancelled: "Cancel order",
};

export const ORDER_TYPES = [
  { value: "product", label: "Product" },
  { value: "service", label: "Service" },
];

export const GST_RATES = [0, 5, 12, 18, 28];

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export const emptyItem = () => ({ description: "", unit: "", quantity: "1", unitPrice: "", gstPercent: "18" });

const num = (v) => {
  if (v === "" || v === null || v === undefined) return NaN;
  return Number(v);
};

/** Line maths from raw (string) form values. Invalid/blank numbers count as 0 so totals never show NaN. */
export const computeLine = (item) => {
  const q = num(item.quantity), p = num(item.unitPrice), g = num(item.gstPercent);
  const quantity = Number.isFinite(q) ? q : 0;
  const unitPrice = Number.isFinite(p) ? p : 0;
  const gst = Number.isFinite(g) ? g : 0;
  const subtotal = round2(quantity * unitPrice);
  const gstAmount = round2((subtotal * gst) / 100);
  return { subtotal, gstAmount, total: round2(subtotal + gstAmount) };
};

export const computeTotals = (items) => {
  const lines = items.map(computeLine);
  const subtotal = round2(lines.reduce((s, l) => s + l.subtotal, 0));
  const gstTotal = round2(lines.reduce((s, l) => s + l.gstAmount, 0));
  return { lines, subtotal, gstTotal, total: round2(subtotal + gstTotal) };
};

/** 1234567.5 -> "12,34,567.50" */
export const formatInr = (n) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return "0.00";
  const [int, dec] = Math.abs(round2(v)).toFixed(2).split(".");
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}` : last3;
  return `${v < 0 ? "-" : ""}${grouped}.${dec}`;
};
export const formatMoney = (n) => `₹${formatInr(n)}`;

export const formatDate = (d) =>
  d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

/** ISO string -> value for <input type="date"> */
export const toDateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");

export const emptyForm = (tenderId = "") => ({
  tenderId,
  orderType: "product",
  title: "",
  issueDate: "",
  deliveryDate: "",
  paymentTerms: "",
  notes: "",
  items: [emptyItem()],
});

export const formFromPo = (po) => ({
  tenderId: po.tenderId,
  orderType: po.orderType,
  title: po.title ?? "",
  issueDate: toDateInput(po.issueDate),
  deliveryDate: toDateInput(po.deliveryDate),
  paymentTerms: po.paymentTerms ?? "",
  notes: po.notes ?? "",
  items: po.items.map((i) => ({
    description: i.description,
    unit: i.unit ?? "",
    quantity: String(i.quantity),
    unitPrice: String(i.unitPrice),
    gstPercent: String(i.gstPercent),
  })),
});

/** Returns { top: {field: msg}, items: [{field: msg}] } — empty objects mean valid. */
export const validateForm = (form, { requireTender = true } = {}) => {
  const top = {};
  const items = form.items.map(() => ({}));
  if (requireTender && !form.tenderId) top.tenderId = "Choose an awarded tender";
  if (form.title.length > 150) top.title = "Title must be 150 characters or fewer";
  if (form.paymentTerms.length > 500) top.paymentTerms = "Payment terms must be 500 characters or fewer";
  if (form.notes.length > 2000) top.notes = "Notes must be 2000 characters or fewer";
  if (form.issueDate && form.deliveryDate && form.deliveryDate < form.issueDate)
    top.deliveryDate = "Delivery date cannot be before the issue date";
  if (form.items.length === 0) top.items = "Add at least one item";
  form.items.forEach((it, i) => {
    const e = items[i];
    if (!it.description.trim()) e.description = "Required";
    else if (it.description.length > 300) e.description = "Max 300 characters";
    const q = num(it.quantity), p = num(it.unitPrice), g = num(it.gstPercent);
    if (!(q > 0)) e.quantity = "Must be > 0";
    if (!(p >= 0)) e.unitPrice = "Enter a price";
    if (!(g >= 0 && g <= 100)) e.gstPercent = "0–100";
    if (it.unit.length > 30) e.unit = "Max 30";
  });
  const valid = Object.keys(top).length === 0 && items.every((e) => Object.keys(e).length === 0);
  return { top, items, valid };
};

export const payloadFromForm = (form, { includeTender = true } = {}) => ({
  ...(includeTender ? { tenderId: form.tenderId } : {}),
  orderType: form.orderType,
  title: form.title.trim() || null,
  items: form.items.map((i) => ({
    description: i.description.trim(),
    unit: i.unit.trim() || null,
    quantity: Number(i.quantity),
    unitPrice: Number(i.unitPrice),
    gstPercent: Number(i.gstPercent),
  })),
  issueDate: form.issueDate || null,
  deliveryDate: form.deliveryDate || null,
  paymentTerms: form.paymentTerms.trim() || null,
  notes: form.notes.trim() || null,
});

export const errMessage = (err, fallback) => err?.response?.data?.message || err?.message || fallback;

// ─── Delivery tracking ────────────────────────────────────────────────────────

export const formatQty = (n) => (Number.isFinite(Number(n)) ? String(Math.round(Number(n) * 1000) / 1000) : "0");
export const formatPercent = (n) => `${Math.round((Number(n) || 0) * 10) / 10}%`;
export const todayInput = () => new Date().toISOString().slice(0, 10);

/**
 * form = { deliveredAt: "YYYY-MM-DD", notes, qty: { [itemIndex]: "string" } }
 * items = PO items carrying remainingQty (from the server).
 * Returns { valid, errors: { deliveredAt?, notes?, lines?, qty: { [i]: msg } }, lines }.
 */
export const validateDelivery = (form, items) => {
  const errors = { qty: {} };
  const lines = [];
  if (!form.deliveredAt) errors.deliveredAt = "Choose the delivery date";
  else if (form.deliveredAt > new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10))
    errors.deliveredAt = "Delivery date cannot be in the future";
  if ((form.notes ?? "").length > 1000) errors.notes = "Notes must be 1000 characters or fewer";
  items.forEach((it, i) => {
    const raw = form.qty[i];
    if (raw === undefined || raw === "") return;
    const q = Number(raw);
    if (!Number.isFinite(q) || q <= 0) errors.qty[i] = "Must be > 0";
    else if (Math.round(q * 1000) / 1000 > (it.remainingQty ?? 0)) errors.qty[i] = `Max ${formatQty(it.remainingQty)}`;
    else lines.push({ itemIndex: i, quantity: q });
  });
  if (lines.length === 0 && Object.keys(errors.qty).length === 0) errors.lines = "Enter a delivered quantity for at least one item";
  const valid = !errors.deliveredAt && !errors.notes && !errors.lines && Object.keys(errors.qty).length === 0;
  return { valid, errors, lines };
};
