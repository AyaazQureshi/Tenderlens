// Pure helpers for the Bid Cost Calculator. No React, no network — unit tested in bidCostUtils.test.js.
//
// Rules this file enforces:
//   • Money is in ₹ lakhs, the same unit as Tender.cost.
//   • A blank field means "not entered". It is NEVER replaced by a default amount or tax rate.
//     Blank costs/percentages contribute 0 to the arithmetic and are reported as "not entered".
//   • The tender's own cost is only ever read from the tender record, never guessed.

export const MAX_AMOUNT_LAKHS = 10_000_000; // keep in sync with backend/src/v1/dtos/bidCost.dto.ts
export const MAX_PERCENT = 100;
export const MAX_NAME_LENGTH = 80;
export const MAX_NOTES_LENGTH = 1000;
export const LAKH = 100_000;
const EPS = 1e-9;

export const COST_FIELDS = [
  { key: "materialCost", label: "Material cost", hint: "Raw materials and consumables" },
  { key: "labourCost", label: "Labour cost", hint: "Wages, staff and sub-contract labour" },
  { key: "transportCost", label: "Transportation cost", hint: "Freight, logistics, site mobilisation" },
  { key: "equipmentCost", label: "Equipment cost", hint: "Purchase, hire or depreciation of equipment" },
  { key: "otherExpenses", label: "Other expenses", hint: "Anything else directly tied to this tender" },
];

export const PERCENT_FIELDS = [
  { key: "overheadPercent", label: "Overhead %", hint: "% of direct cost (office, admin, insurance…)" },
  { key: "profitPercent", label: "Profit margin %", hint: "% added on top of total estimated cost" },
  { key: "gstPercent", label: "GST %", hint: "Enter the rate that applies to this tender — none is assumed" },
];

export const ALL_FIELDS = [...COST_FIELDS, ...PERCENT_FIELDS];
const PERCENT_KEYS = new Set(PERCENT_FIELDS.map((f) => f.key));
export const labelOf = (key) => ALL_FIELDS.find((f) => f.key === key)?.label ?? key;

export const emptyForm = () => Object.fromEntries(ALL_FIELDS.map((f) => [f.key, ""]));

// ─── Parsing & validation ─────────────────────────────────────────────────────

/**
 * Parse one text box. Returns { value, error }.
 * blank → { value: null, error: null } (not entered). Commas / spaces / a leading ₹ are tolerated.
 */
export const parseField = (key, raw) => {
  const label = labelOf(key);
  const text = String(raw ?? "").replace(/[\s,₹]/g, "");
  if (text === "") return { value: null, error: null };
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text)) return { value: null, error: `${label} must be a number.` };
  const n = Number(text);
  if (!Number.isFinite(n)) return { value: null, error: `${label} must be a valid number.` };
  if (n < 0) return { value: null, error: `${label} cannot be negative.` };
  if (PERCENT_KEYS.has(key)) {
    if (n > MAX_PERCENT) return { value: null, error: `${label} cannot be more than ${MAX_PERCENT}%.` };
  } else if (n > MAX_AMOUNT_LAKHS) {
    return { value: null, error: `${label} is too large.` };
  }
  return { value: n, error: null };
};

/** Validate the whole form. Returns { values, errors } where values has number|null per field. */
export const parseForm = (form) => {
  const values = {};
  const errors = {};
  for (const { key } of ALL_FIELDS) {
    const r = parseField(key, form?.[key]);
    values[key] = r.value;
    if (r.error) errors[key] = r.error;
  }
  return { values, errors };
};

export const validateName = (name) => {
  const t = String(name ?? "").trim();
  if (!t) return "Give the scenario a name.";
  if (t.length > MAX_NAME_LENGTH) return `Name must be ${MAX_NAME_LENGTH} characters or fewer.`;
  return null;
};

// ─── Calculation ──────────────────────────────────────────────────────────────

const round6 = (n) => Math.round((n + Number.EPSILON) * 1e6) / 1e6;
const orZero = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const entered = (v) => typeof v === "number" && Number.isFinite(v);

/**
 * values: { materialCost, labourCost, … gstPercent } each number|null (already validated, non-negative).
 *
 *   directCost       = material + labour + transport + equipment + other
 *   overheadAmount   = directCost × overhead% ÷ 100
 *   totalCost        = directCost + overheadAmount
 *   profitAmount     = totalCost × profit% ÷ 100
 *   bidBeforeGst     = totalCost + profitAmount
 *   gstAmount        = bidBeforeGst × GST% ÷ 100
 *   finalBid         = bidBeforeGst + gstAmount
 *   marginOnPrice    = profitAmount ÷ bidBeforeGst × 100   (profit as a share of the pre-GST price)
 */
export const calculate = (values) => {
  const v = values ?? {};
  const directCost = round6(COST_FIELDS.reduce((s, f) => s + orZero(v[f.key]), 0));
  const overheadAmount = round6((directCost * orZero(v.overheadPercent)) / 100);
  const totalCost = round6(directCost + overheadAmount);
  const profitAmount = round6((totalCost * orZero(v.profitPercent)) / 100);
  const bidBeforeGst = round6(totalCost + profitAmount);
  const gstAmount = round6((bidBeforeGst * orZero(v.gstPercent)) / 100);
  const finalBid = round6(bidBeforeGst + gstAmount);
  return {
    directCost,
    overheadAmount,
    totalCost,
    profitAmount,
    bidBeforeGst,
    gstAmount,
    finalBid,
    markupOnCostPercent: entered(v.profitPercent) ? v.profitPercent : null,
    marginOnPricePercent: bidBeforeGst > 0 ? round6((profitAmount / bidBeforeGst) * 100) : null,
    // which optional inputs the user actually provided
    hasCosts: COST_FIELDS.some((f) => entered(v[f.key])),
    overheadEntered: entered(v.overheadPercent),
    profitEntered: entered(v.profitPercent),
    gstEntered: entered(v.gstPercent),
    missingCosts: COST_FIELDS.filter((f) => !entered(v[f.key])).map((f) => f.label),
  };
};

/** The tender's recorded cost in ₹ lakhs, or null when it is missing / not a positive number. */
export const reservePriceOf = (tender) => {
  const raw = tender?.cost;
  if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * Compare the final bid with the tender's recorded cost. Never invents a reserve price.
 * status: "no-reserve" | "no-input" | "exceeds" | "equal" | "within"
 */
export const compareWithReserve = (finalBid, reserve, { gstEntered = false } = {}) => {
  if (reserve === null || reserve === undefined || !Number.isFinite(reserve) || reserve <= 0) {
    return { status: "no-reserve", reserve: null };
  }
  if (!Number.isFinite(finalBid) || finalBid <= 0) return { status: "no-input", reserve };
  const difference = round6(finalBid - reserve); // + over, − under
  const differencePercent = round6((difference / reserve) * 100);
  const status = finalBid > reserve + EPS ? "exceeds" : Math.abs(difference) <= EPS ? "equal" : "within";
  return { status, reserve, difference, differencePercent, gstEntered };
};

// ─── Formatting ───────────────────────────────────────────────────────────────

export const MISSING = "—";

/** ₹ lakhs with 2–4 decimals, e.g. "₹ 12.50 L". */
export const formatLakh = (n) => {
  if (!Number.isFinite(n)) return MISSING;
  return `₹ ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} L`;
};

/** Same amount in whole rupees with Indian digit grouping, e.g. "₹ 12,50,000". */
export const formatRupees = (lakh) => {
  if (!Number.isFinite(lakh)) return MISSING;
  return `₹ ${Math.round(lakh * LAKH).toLocaleString("en-IN")}`;
};

export const formatPercent = (n) => (Number.isFinite(n) ? `${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}%` : MISSING);

// ─── Form ⇄ saved scenario ────────────────────────────────────────────────────

const numToText = (n) => (typeof n === "number" && Number.isFinite(n) ? String(n) : "");

export const formFromInputs = (inputs) =>
  Object.fromEntries(ALL_FIELDS.map((f) => [f.key, numToText(inputs?.[f.key])]));

/** Build the API payload from the text form. Blank → null (not entered). */
export const payloadFromForm = (form, name, notes) => {
  const { values } = parseForm(form);
  return { name: String(name ?? "").trim(), notes: String(notes ?? ""), ...values };
};

/** True when the form differs from a saved scenario (or, with no scenario, when anything is entered). */
export const isDirty = (form, name, notes, scenario) => {
  const base = scenario ? formFromInputs(scenario.inputs) : emptyForm();
  const baseName = scenario ? scenario.name : "";
  const baseNotes = scenario ? scenario.notes ?? "" : "";
  const normalise = (t) => String(t ?? "").replace(/[\s,₹]/g, "");
  if (String(name ?? "").trim() !== baseName.trim()) return true;
  if (String(notes ?? "") !== baseNotes) return true;
  return ALL_FIELDS.some(({ key }) => {
    const a = normalise(form?.[key]);
    const b = normalise(base[key]);
    if (a === b) return false;
    const na = Number(a);
    const nb = Number(b);
    return !(a !== "" && b !== "" && Number.isFinite(na) && Number.isFinite(nb) && na === nb);
  });
};

export const errMessage = (err, fallback) => err?.response?.data?.message || err?.message || fallback;

// ─── Formula text shown to the user ───────────────────────────────────────────

export const FORMULAS = [
  { name: "Direct cost", formula: "Material + Labour + Transportation + Equipment + Other expenses" },
  { name: "Overhead amount", formula: "Direct cost × Overhead % ÷ 100" },
  { name: "Total estimated cost", formula: "Direct cost + Overhead amount" },
  { name: "Profit amount", formula: "Total estimated cost × Profit margin % ÷ 100" },
  { name: "Bid before GST", formula: "Total estimated cost + Profit amount" },
  { name: "GST amount", formula: "Bid before GST × GST % ÷ 100" },
  { name: "Final bid amount", formula: "Bid before GST + GST amount" },
  { name: "Effective profit margin", formula: "Profit amount ÷ Bid before GST × 100 (the profit share of the price before GST)" },
];
