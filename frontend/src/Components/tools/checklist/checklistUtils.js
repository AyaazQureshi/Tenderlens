// Pure helpers for the Document Checklist tool (no React, no network).

export const CATEGORIES = [
  { value: "company_registration", label: "Company registration documents" },
  { value: "financial", label: "Financial documents" },
  { value: "experience", label: "Experience and work certificates" },
  { value: "technical", label: "Technical documents" },
  { value: "legal_compliance", label: "Legal and compliance documents" },
  { value: "other", label: "Other tender-specific documents" },
];

export const STATUS_OPTIONS = [
  { value: "pending", label: "Pending", print: "☐ Pending" },
  { value: "prepared", label: "Prepared", print: "☑ Prepared" },
  { value: "not_applicable", label: "Not applicable", print: "— Not applicable" },
];

export const REQUIREMENT_LABEL = {
  mandatory: "Mandatory",
  optional: "Optional",
  unclear: "Mandatory/optional not clearly stated",
};

export const statusLabel = (v) => STATUS_OPTIONS.find((s) => s.value === v)?.label ?? "Pending";

/** Source reference text. Never fabricates: says plainly when something is unavailable. */
export const sourceLabel = (item) => {
  const page = item.pageLabel || "Page not available";
  const clause = item.clause ? `Clause ${String(item.clause).replace(/^clause\s*/i, "")}` : "Clause not stated";
  return `${page} · ${clause}`;
};

/** Group live items by category in the fixed display order; empty groups are omitted. */
export const groupByCategory = (items) =>
  CATEGORIES.map((c) => ({ ...c, items: items.filter((i) => i.category === c.value) }))
    .concat([{ value: "__unknown", label: "Other tender-specific documents", items: items.filter((i) => !CATEGORIES.some((c) => c.value === i.category)) }])
    .filter((g) => g.items.length > 0);

/** Mirror of the server's statistics, used for instant (optimistic) UI updates. */
export const computeStats = (items) => {
  const live = items.filter((i) => !i.stale);
  const prepared = live.filter((i) => i.status === "prepared").length;
  const notApplicable = live.filter((i) => i.status === "not_applicable").length;
  const applicable = live.length - notApplicable;
  return {
    total: live.length,
    prepared,
    pending: live.length - prepared - notApplicable,
    notApplicable,
    completionPercent: applicable > 0 ? Math.round((prepared / applicable) * 100) : 0,
  };
};

export const errMessage = (err, fallback) => err?.response?.data?.message || err?.message || fallback;
