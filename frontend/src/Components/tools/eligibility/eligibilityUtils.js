// Pure helpers for the Eligibility Checker (no React, no network).
// The server validates and evaluates everything again; this file only shapes the form.

export const ENTITY_OPTIONS = [
  { value: "private_limited", label: "Private Limited Company" },
  { value: "public_limited", label: "Public Limited Company" },
  { value: "llp", label: "LLP" },
  { value: "partnership", label: "Partnership firm" },
  { value: "proprietorship", label: "Proprietorship" },
  { value: "trust_society", label: "Trust / Society" },
  { value: "government", label: "Government body" },
  { value: "other", label: "Other" },
];

export const STATUS_META = {
  eligible: { label: "Eligible", cls: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  not_eligible: { label: "Not Eligible", cls: "bg-red-50 text-red-700 border-red-200", dot: "bg-red-500" },
  needs_verification: { label: "Needs Verification", cls: "bg-amber-50 text-amber-800 border-amber-200", dot: "bg-amber-500" },
};

export const RESULT_META = {
  eligible: { label: "Eligible", cls: "border-emerald-300 bg-emerald-50 text-emerald-900", bar: "bg-emerald-500",
    text: "Every non-optional condition we could read in the tender is met by what you declared." },
  partially_eligible: { label: "Partially Eligible", cls: "border-amber-300 bg-amber-50 text-amber-900", bar: "bg-amber-500",
    text: "No mandatory condition is failed, but some conditions still need to be verified or are not met." },
  not_eligible: { label: "Not Eligible", cls: "border-red-300 bg-red-50 text-red-900", bar: "bg-red-500",
    text: "At least one mandatory condition is not met by what you declared." },
  undetermined: { label: "Cannot be determined", cls: "border-slate-300 bg-slate-50 text-slate-800", bar: "bg-slate-400",
    text: "No eligibility conditions could be read from the tender PDF, so nothing can be concluded. Read the tender yourself." },
};

export const STRENGTH_LABEL = { mandatory: "Mandatory", optional: "Optional", unclear: "Not clearly stated" };
export const STRENGTH_CLS = {
  mandatory: "bg-red-50 text-red-700 border-red-200",
  optional: "bg-slate-100 text-slate-600 border-slate-200",
  unclear: "bg-amber-50 text-amber-800 border-amber-200",
};
export const STATUS_ORDER = { not_eligible: 0, needs_verification: 1, eligible: 2 };

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;
const UDYAM_RE = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;

export const emptyCertification = () => ({ name: "", number: "", validTill: "" });
export const emptyProject = () => ({ name: "", client: "", valueLakh: "", year: "", similar: false });

export const emptyForm = (companyName = "") => ({
  companyName, registrationType: "", registrationNumber: "", registrationDate: "", registeredState: "",
  yearsExperience: "", annualTurnoverLakh: "",
  gstRegistered: "", gstNumber: "", panNumber: "", msmeRegistered: "", udyamNumber: "",
  certifications: [], projects: [], documentsHeld: [],
});

const s = (v) => (v === null || v === undefined ? "" : String(v));
const triFromBool = (b) => (b === true ? "yes" : b === false ? "no" : "");

export const formFromProfile = (p, defaults = "") => {
  if (!p) return emptyForm(defaults);
  return {
    companyName: s(p.companyName) || defaults,
    registrationType: s(p.registrationType), registrationNumber: s(p.registrationNumber),
    registrationDate: s(p.registrationDate), registeredState: s(p.registeredState),
    yearsExperience: s(p.yearsExperience), annualTurnoverLakh: s(p.annualTurnoverLakh),
    gstRegistered: triFromBool(p.gstRegistered), gstNumber: s(p.gstNumber), panNumber: s(p.panNumber),
    msmeRegistered: triFromBool(p.msmeRegistered), udyamNumber: s(p.udyamNumber),
    certifications: (p.certifications ?? []).map((c) => ({ name: s(c.name), number: s(c.number), validTill: s(c.validTill) })),
    projects: (p.projects ?? []).map((x) => ({ name: s(x.name), client: s(x.client), valueLakh: s(x.valueLakh), year: s(x.year), similar: !!x.similar })),
    documentsHeld: [...(p.documentsHeld ?? [])],
  };
};

const numOrNull = (v) => (String(v).trim() === "" ? null : Number(v));
const txt = (v) => (String(v).trim() === "" ? null : String(v).trim());
const up = (v) => (String(v).trim() === "" ? null : String(v).trim().toUpperCase());
const boolFromTri = (v) => (v === "yes" ? true : v === "no" ? false : null);

export const profileFromForm = (f) => ({
  companyName: f.companyName.trim(),
  registrationType: f.registrationType || null,
  registrationNumber: txt(f.registrationNumber),
  registrationDate: f.registrationDate || null,
  registeredState: txt(f.registeredState),
  yearsExperience: numOrNull(f.yearsExperience),
  annualTurnoverLakh: numOrNull(f.annualTurnoverLakh),
  gstRegistered: boolFromTri(f.gstRegistered),
  gstNumber: up(f.gstNumber),
  panNumber: up(f.panNumber),
  msmeRegistered: boolFromTri(f.msmeRegistered),
  udyamNumber: up(f.udyamNumber),
  certifications: f.certifications.map((c) => ({ name: c.name.trim(), number: txt(c.number), validTill: c.validTill || null })),
  projects: f.projects.map((p) => ({ name: p.name.trim(), client: txt(p.client), valueLakh: numOrNull(p.valueLakh), year: numOrNull(p.year), similar: !!p.similar })),
  documentsHeld: [...new Set(f.documentsHeld)],
});

/** Returns { valid, errors } where errors is { field: msg, "certifications.0.name": msg, ... }. */
export const validateForm = (f) => {
  const e = {};
  if (!f.companyName.trim()) e.companyName = "Company name is required";
  else if (f.companyName.length > 150) e.companyName = "Company name must be 150 characters or fewer";
  const nonNeg = (key, label, max) => {
    const v = String(f[key]).trim();
    if (v === "") return;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) e[key] = `${label} must be 0 or more`;
    else if (n > max) e[key] = `${label} is too large`;
  };
  nonNeg("yearsExperience", "Years of experience", 100);
  nonNeg("annualTurnoverLakh", "Annual turnover", 100000000);
  if (f.gstNumber.trim() && !GSTIN_RE.test(f.gstNumber.trim().toUpperCase())) e.gstNumber = "GSTIN format is invalid (15 characters, e.g. 27ABCDE1234F1Z5)";
  if (f.panNumber.trim() && !PAN_RE.test(f.panNumber.trim().toUpperCase())) e.panNumber = "PAN format is invalid (e.g. ABCDE1234F)";
  if (f.udyamNumber.trim() && !UDYAM_RE.test(f.udyamNumber.trim().toUpperCase())) e.udyamNumber = "Udyam format is invalid (e.g. UDYAM-MH-01-0000001)";
  if (f.registrationNumber.length > 60) e.registrationNumber = "Max 60 characters";
  f.certifications.forEach((c, i) => {
    if (!c.name.trim()) e[`certifications.${i}.name`] = "Name is required";
  });
  const year = new Date().getFullYear() + 1;
  f.projects.forEach((p, i) => {
    if (!p.name.trim()) e[`projects.${i}.name`] = "Project name is required";
    if (String(p.valueLakh).trim() !== "" && !(Number(p.valueLakh) >= 0)) e[`projects.${i}.valueLakh`] = "Must be 0 or more";
    if (String(p.year).trim() !== "") {
      const y = Number(p.year);
      if (!Number.isInteger(y) || y < 1950 || y > year) e[`projects.${i}.year`] = "Enter a valid year";
    }
  });
  return { valid: Object.keys(e).length === 0, errors: e };
};

export const formatLakhText = (lakh) => {
  const n = Number(lakh);
  if (!Number.isFinite(n)) return "—";
  const r = (x) => String(Math.round(x * 100) / 100);
  return n >= 100 ? `₹${r(n / 100)} crore` : `₹${r(n)} lakh`;
};

/** Never fabricates a reference: says plainly when something is unavailable. */
export const sourceLabel = (item) => {
  const page = item.pageLabel || "Page not available";
  const clause = item.clause ? `Clause ${String(item.clause).replace(/^clause\s*/i, "")}` : "Clause not stated";
  return `${page} · ${clause}`;
};

export const sortItems = (items) =>
  [...items].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      ["mandatory", "unclear", "optional"].indexOf(a.strength) - ["mandatory", "unclear", "optional"].indexOf(b.strength) ||
      (a.pageStart ?? 1e9) - (b.pageStart ?? 1e9),
  );

export const errMessage = (err, fallback) => err?.response?.data?.message || err?.message || fallback;
