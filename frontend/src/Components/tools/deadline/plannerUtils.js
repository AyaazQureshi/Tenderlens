// Pure helpers for the Deadline Planner. No React, no network.
// Official deadlines come ONLY from the tender record. Milestones are suggestions derived from it.

export const DAY_MS = 86400000;

export const GROUPS = [
  { key: "d3", label: "Closing within 3 days", tone: "red" },
  { key: "d7", label: "Closing within 7 days", tone: "orange" },
  { key: "d15", label: "Closing within 15 days", tone: "amber" },
  { key: "later", label: "Closing later", tone: "blue" },
  { key: "missing", label: "Missing deadline", tone: "slate" },
  { key: "expired", label: "Expired / closed", tone: "slate" },
];

const NOT_ACCEPTING = ["closed", "awarded", "cancelled"];

export const toDate = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Is this tender no longer accepting submissions? (status or passed deadline) */
export const isExpired = (tender, now = Date.now()) => {
  const status = String(tender?.status ?? "").toLowerCase();
  if (NOT_ACCEPTING.includes(status)) return true;
  const d = toDate(tender?.deadline);
  return !!d && d.getTime() <= now;
};

export const classifyTender = (tender, now = Date.now()) => {
  if (isExpired(tender, now)) return "expired";
  const d = toDate(tender?.deadline);
  if (!d) return "missing";
  const ms = d.getTime() - now;
  if (ms <= 3 * DAY_MS) return "d3";
  if (ms <= 7 * DAY_MS) return "d7";
  if (ms <= 15 * DAY_MS) return "d15";
  return "later";
};

const ts = (t) => toDate(t.deadline)?.getTime() ?? null;

export const groupTenders = (tenders, now = Date.now()) => {
  const out = Object.fromEntries(GROUPS.map((g) => [g.key, []]));
  for (const t of tenders) out[classifyTender(t, now)].push(t);
  for (const g of ["d3", "d7", "d15", "later"]) out[g].sort((a, b) => ts(a) - ts(b));
  out.expired.sort((a, b) => (ts(b) ?? -Infinity) - (ts(a) ?? -Infinity));
  out.missing.sort((a, b) => String(a.title ?? "").localeCompare(String(b.title ?? "")));
  return out;
};

/** Merge several fetched pages/status lists, de-duplicated by id. */
export const dedupeById = (lists) => {
  const map = new Map();
  for (const list of lists) for (const t of list ?? []) if (t?.id && !map.has(t.id)) map.set(t.id, t);
  return [...map.values()];
};

// ─── Milestones ───────────────────────────────────────────────────────────────
// `baseLead` = suggested number of days BEFORE the official deadline.
export const MILESTONE_DEFS = [
  { key: "review", label: "Review tender requirements", hint: "Read the full tender, eligibility and evaluation criteria; decide go / no-go.", baseLead: 14 },
  { key: "documents", label: "Prepare mandatory documents", hint: "Collect registrations, certificates, financial and experience proofs.", baseLead: 10 },
  { key: "proposal", label: "Prepare bid proposal", hint: "Draft the technical and commercial proposal and pricing.", baseLead: 6 },
  { key: "verify", label: "Review and verify documents", hint: "Cross-check every document and figure against the requirements.", baseLead: 2 },
  { key: "submit", label: "Final submission", hint: "Submit your bid with a safety buffer before the official deadline.", baseLead: 1 },
];
export const DEFAULT_WINDOW_DAYS = 14;

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Whole calendar days from a to b (local time). Positive when b is later. */
export const calendarDaysBetween = (a, b) =>
  Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY_MS);

export const clampLead = (n) => {
  const x = Math.round(Number(n));
  if (!Number.isFinite(x)) return 0;
  return Math.min(365, Math.max(0, x));
};

/**
 * Default lead times. If fewer days remain than the ideal window, the schedule is compressed
 * proportionally so every suggested date still falls between today and the deadline.
 */
export const defaultLeads = (deadline, now = Date.now()) => {
  const d = toDate(deadline);
  if (!d) return null;
  const avail = Math.max(0, calendarDaysBetween(new Date(now), d));
  const scale = Math.min(1, avail / DEFAULT_WINDOW_DAYS);
  const leads = {};
  let prev = Infinity;
  for (const m of MILESTONE_DEFS) {
    let lead = m.baseLead <= avail ? m.baseLead : Math.round(m.baseLead * scale);
    lead = Math.min(lead, avail, prev);
    leads[m.key] = clampLead(lead);
    prev = leads[m.key];
  }
  return { leads, compressed: avail < DEFAULT_WINDOW_DAYS, availableDays: avail };
};

export const milestoneDate = (deadline, leadDays) => {
  const d = toDate(deadline);
  if (!d) return null;
  const out = new Date(d.getTime());
  out.setDate(out.getDate() - clampLead(leadDays));
  return out;
};

/** yyyy-mm-dd in local time (for <input type="date">). */
export const toDateInput = (d) => {
  if (!d) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** Picked yyyy-mm-dd → lead days before the deadline (clamped; null when unparseable). */
export const leadFromDateInput = (deadline, value) => {
  const d = toDate(deadline);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!d || !m) return null;
  const picked = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(picked.getTime())) return null;
  return clampLead(calendarDaysBetween(picked, d));
};

/**
 * Build the plan. `saved` = { leads?: {key:number}, completed?: {key:isoString} } (user data).
 */
export const buildPlan = (deadline, saved = {}, now = Date.now()) => {
  const base = defaultLeads(deadline, now);
  if (!base) return null;
  const milestones = MILESTONE_DEFS.map((def) => {
    const customised = saved.leads && Object.prototype.hasOwnProperty.call(saved.leads, def.key);
    const leadDays = customised ? clampLead(saved.leads[def.key]) : base.leads[def.key];
    const date = milestoneDate(deadline, leadDays);
    const completedAt = saved.completed?.[def.key] ?? null;
    return { ...def, leadDays, defaultLead: base.leads[def.key], customised: !!customised && leadDays !== base.leads[def.key], date, completedAt, state: milestoneState(date, completedAt, now) };
  });
  // Out of order = a later step scheduled earlier than a previous step.
  const outOfOrder = milestones.some((m, i) => i > 0 && m.date.getTime() < milestones[i - 1].date.getTime());
  return { milestones, compressed: base.compressed, availableDays: base.availableDays, outOfOrder };
};

export const milestoneState = (date, completedAt, now = Date.now()) => {
  if (completedAt) return "done";
  const diff = calendarDaysBetween(new Date(now), date);
  if (diff < 0) return "overdue";
  if (diff === 0) return "today";
  return "upcoming";
};

export const progressOf = (saved) => {
  const done = MILESTONE_DEFS.filter((m) => saved?.completed?.[m.key]).length;
  return { done, total: MILESTONE_DEFS.length };
};

// ─── Persistence (localStorage, per user) ─────────────────────────────────────
export const storageKeyFor = (userId) => `TenderLens:deadline-planner:v1:${userId || "guest"}`;

const sanitize = (raw) => {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [tenderId, v] of Object.entries(raw)) {
    if (!v || typeof v !== "object") continue;
    const entry = {};
    if (v.leads && typeof v.leads === "object") {
      entry.leads = {};
      for (const def of MILESTONE_DEFS) if (def.key in v.leads && Number.isFinite(Number(v.leads[def.key]))) entry.leads[def.key] = clampLead(v.leads[def.key]);
    }
    if (v.completed && typeof v.completed === "object") {
      entry.completed = {};
      for (const def of MILESTONE_DEFS) if (typeof v.completed[def.key] === "string") entry.completed[def.key] = v.completed[def.key];
    }
    if (typeof v.deadline === "string") entry.deadline = v.deadline;
    out[tenderId] = entry;
  }
  return out;
};

export const loadProgress = (key, storage = globalThis.localStorage) => {
  try {
    const raw = storage?.getItem(key);
    return raw ? sanitize(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
};

/** Returns true when the write succeeded (false when storage is blocked/full). */
export const saveProgress = (key, data, storage = globalThis.localStorage) => {
  try {
    storage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
};
