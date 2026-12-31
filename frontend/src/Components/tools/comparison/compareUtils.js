// Pure helpers for the Tender Comparison tool. No React, no network — easy to unit test.
// Rule: a missing value is shown as "—" and is never invented.

export const MAX_COMPARE = 4;
export const MIN_COMPARE = 2;
export const MISSING = "—";

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;

/** "?ids=a,b,c" → unique, valid ids (max 4). Anything malformed is dropped. */
export const parseIds = (raw) => {
  if (!raw) return [];
  const seen = new Set();
  for (const part of String(raw).split(",")) {
    const id = part.trim();
    if (OBJECT_ID_RE.test(id)) seen.add(id);
    if (seen.size >= MAX_COMPARE) break;
  }
  return [...seen];
};

export const serializeIds = (ids) => ids.join(",");

export const shortId = (id) => (id ? String(id).slice(-8).toUpperCase() : null);

const isBlank = (v) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

export const toNumber = (v) => {
  if (isBlank(v) || typeof v === "boolean") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const toDate = (v) => {
  if (isBlank(v)) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Tender.cost is stored in ₹ lakhs (same convention as the rest of the app). */
export const formatCost = (v) => {
  const n = toNumber(v);
  if (n === null) return MISSING;
  return `₹ ${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })} L`;
};

export const formatDateTime = (v) => {
  const d = toDate(v);
  if (!d) return MISSING;
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

export const formatDate = (v) => {
  const d = toDate(v);
  if (!d) return MISSING;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

/** Human remaining time until the deadline. Returns { label, expired, ms } or null when no deadline. */
export const remainingTime = (deadline, now = Date.now()) => {
  const d = toDate(deadline);
  if (!d) return null;
  const ms = d.getTime() - now;
  if (ms <= 0) return { label: "Deadline passed", expired: true, ms };
  const mins = Math.floor(ms / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  let label;
  if (days > 0) label = `${days} day${days === 1 ? "" : "s"}${hours ? ` ${hours} hr` : ""}`;
  else if (hours > 0) label = `${hours} hr ${m} min`;
  else label = `${Math.max(m, 1)} min`;
  return { label: `${label} left`, expired: false, ms };
};

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * Normalise one tender (+ its optional document lookup) into display-ready facts.
 * `docState`: { loaded: boolean, error: boolean, doc: object|null }
 */
export const buildFacts = (tender, docState = { loaded: false, error: false, doc: null }, now = Date.now()) => {
  const cost = toNumber(tender?.cost);
  const deadline = toDate(tender?.deadline);
  const bids = toNumber(tender?._count?.bids);
  const rem = remainingTime(tender?.deadline, now);

  let documentLabel;
  let documentKey;
  if (docState.error) { documentLabel = "Unknown (could not check)"; documentKey = "unknown"; }
  else if (!docState.loaded) { documentLabel = "Checking…"; documentKey = "loading"; }
  else if (!docState.doc) { documentLabel = "No document uploaded"; documentKey = "none"; }
  else if (docState.doc.status === "ready") { documentLabel = `Available${docState.doc.fileName ? ` (${docState.doc.fileName})` : ""}`; documentKey = "ready"; }
  else if (docState.doc.status === "processing") { documentLabel = "Uploaded — still processing"; documentKey = "processing"; }
  else { documentLabel = "Uploaded — processing failed"; documentKey = "failed"; }

  const orgName = !isBlank(tender?.companyName) ? tender.companyName.trim() : !isBlank(tender?.owner?.name) ? tender.owner.name.trim() : null;

  return {
    id: tender?.id,
    shortId: shortId(tender?.id),
    title: isBlank(tender?.title) ? null : tender.title.trim(),
    organization: orgName,
    category: isBlank(tender?.category) ? null : tender.category.trim(),
    cost,
    state: isBlank(tender?.state) ? null : tender.state.trim(),
    deadline,
    remaining: rem,
    status: isBlank(tender?.status) ? null : String(tender.status).toLowerCase(),
    description: isBlank(tender?.description) ? null : tender.description.trim(),
    bids,
    documentKey,
    documentLabel,
    rating: toNumber(tender?.rating),
    createdAt: toDate(tender?.createdAt),
    updatedAt: toDate(tender?.updatedAt),
  };
};

/**
 * Comparison row definitions. `value` returns a comparable primitive (null = missing);
 * `display` is the text shown. Rows are only marked "different" via `valueKey`.
 */
export const ROWS = [
  { key: "shortId", label: "Tender ID", value: (f) => f.shortId, display: (f) => f.shortId ?? MISSING },
  { key: "organization", label: "Organization / Company", value: (f) => f.organization, display: (f) => f.organization ?? MISSING },
  { key: "category", label: "Category", value: (f) => f.category, display: (f) => f.category ?? MISSING },
  { key: "cost", label: "Estimated cost / Reserve price", value: (f) => f.cost, display: (f) => formatCost(f.cost) },
  { key: "state", label: "State", value: (f) => f.state, display: (f) => f.state ?? MISSING },
  { key: "deadline", label: "Submission deadline", value: (f) => (f.deadline ? f.deadline.getTime() : null), display: (f) => formatDateTime(f.deadline) },
  { key: "remaining", label: "Remaining time", value: (f) => (f.remaining ? (f.remaining.expired ? "expired" : f.remaining.label) : null), display: (f) => f.remaining?.label ?? "No deadline set" },
  { key: "status", label: "Status", value: (f) => f.status, display: (f) => (f.status ? cap(f.status) : MISSING) },
  { key: "bids", label: "Number of bids", value: (f) => f.bids, display: (f) => (f.bids === null ? MISSING : String(f.bids)) },
  { key: "document", label: "Tender document", value: (f) => f.documentKey, display: (f) => f.documentLabel },
  { key: "rating", label: "Rating", value: (f) => f.rating, display: (f) => (f.rating === null ? MISSING : `${f.rating} / 5`) },
  { key: "createdAt", label: "Published on", value: (f) => (f.createdAt ? f.createdAt.getTime() : null), display: (f) => formatDate(f.createdAt) },
  { key: "description", label: "Description", value: (f) => (f.description ? f.description.toLowerCase().replace(/\s+/g, " ") : null), display: (f) => f.description ?? MISSING },
];

/** A row differs when the (normalised) values are not all identical. Missing counts as its own value. */
export const rowDiffers = (row, factsList) => {
  if (factsList.length < 2) return false;
  const vals = factsList.map((f) => {
    const v = row.value(f);
    return v === null || v === undefined ? "∅" : `${typeof v}:${v}`;
  });
  return new Set(vals).size > 1;
};

/**
 * Highlights (ids of the "best" tender per metric). Only awarded when at least two tenders have
 * a value and the values are not all equal — otherwise there is nothing to highlight.
 */
export const computeHighlights = (factsList, now = Date.now()) => {
  const out = { lowestCost: [], earliestDeadline: [], mostBids: [] };

  const withCost = factsList.filter((f) => f.cost !== null);
  if (withCost.length >= 2) {
    const min = Math.min(...withCost.map((f) => f.cost));
    if (withCost.some((f) => f.cost !== min)) out.lowestCost = withCost.filter((f) => f.cost === min).map((f) => f.id);
  }

  // Earliest deadline among tenders that can still be submitted to (deadline in the future).
  const upcoming = factsList.filter((f) => f.deadline && f.deadline.getTime() > now);
  if (upcoming.length >= 1 && factsList.filter((f) => f.deadline).length >= 2) {
    const min = Math.min(...upcoming.map((f) => f.deadline.getTime()));
    if (upcoming.some((f) => f.deadline.getTime() !== min) || upcoming.length < factsList.filter((f) => f.deadline).length) {
      out.earliestDeadline = upcoming.filter((f) => f.deadline.getTime() === min).map((f) => f.id);
    }
  }

  const withBids = factsList.filter((f) => f.bids !== null);
  if (withBids.length >= 2) {
    const max = Math.max(...withBids.map((f) => f.bids));
    if (max > 0 && withBids.some((f) => f.bids !== max)) out.mostBids = withBids.filter((f) => f.bids === max).map((f) => f.id);
  }
  return out;
};

/** Which highlight badges apply to a given tender id. */
export const badgesFor = (id, highlights) => {
  const b = [];
  if (highlights.lowestCost.includes(id)) b.push("Lowest cost");
  if (highlights.earliestDeadline.includes(id)) b.push("Earliest deadline");
  if (highlights.mostBids.includes(id)) b.push("Most bids");
  return b;
};

/** Add an id respecting the max. Returns the new array (same array if unchanged). */
export const addId = (ids, id) => (ids.includes(id) || ids.length >= MAX_COMPARE ? ids : [...ids, id]);
export const removeId = (ids, id) => ids.filter((x) => x !== id);
