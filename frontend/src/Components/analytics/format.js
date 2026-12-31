/** Formatting helpers for the analytics dashboard. Tender.cost is stored in ₹ lakhs. */

const trim = (n) => Number(n.toFixed(2)).toLocaleString("en-IN");

/** ₹ lakhs → "₹ 12.5 L", or "₹ 1.2 Cr" from 100 lakhs up. Null/invalid → "—". */
export const formatLakhs = (value) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  const n = Number(value);
  return Math.abs(n) >= 100 ? `₹ ${trim(n / 100)} Cr` : `₹ ${trim(n)} L`;
};

export const formatCount = (n) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString("en-IN") : "—");

export const formatDate = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

/** "2026-03" → "Mar 26". Parsed manually so the label never shifts with the viewer's time zone. */
export const formatMonth = (key) => {
  const [y, m] = String(key).split("-").map(Number);
  if (!y || !m) return String(key);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
};

export const shorten = (text, max = 22) => (text && text.length > max ? `${text.slice(0, max - 1)}…` : text ?? "");

export const daysLeftLabel = (days) => {
  if (days === null || days === undefined) return "No deadline";
  if (days < 0) return "Passed";
  if (days === 0) return "Today";
  return `${days} day${days === 1 ? "" : "s"}`;
};

/** YYYY-MM-DD in the viewer's local calendar. */
export const isoDay = (d) => {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Pure `fetch error → message` helper shared by the dashboard panels. */
export const errMsg = (e, fallback) => e?.response?.data?.message ?? fallback;
