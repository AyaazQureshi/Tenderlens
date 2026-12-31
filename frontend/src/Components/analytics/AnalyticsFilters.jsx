import React from "react";
import { RiFilterLine, RiCloseLine } from "react-icons/ri";
import { isoDay } from "./format";

const STATUSES = [
  { value: "open", label: "Open" },
  { value: "awarded", label: "Awarded" },
  { value: "closed", label: "Closed / expired" },
  { value: "cancelled", label: "Cancelled" },
];

const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return isoDay(d);
};

const PRESETS = [
  { label: "Last 30 days", range: () => ({ dateFrom: daysAgo(30), dateTo: isoDay(new Date()) }) },
  { label: "Last 90 days", range: () => ({ dateFrom: daysAgo(90), dateTo: isoDay(new Date()) }) },
  { label: "Last 12 months", range: () => ({ dateFrom: daysAgo(365), dateTo: isoDay(new Date()) }) },
  { label: "All time", range: () => ({ dateFrom: "", dateTo: "" }) },
];

// Keep an active value selectable even when the option list doesn't contain it (yet).
const withSelected = (list = [], selected) =>
  selected && !list.some((v) => v.toLowerCase() === selected.toLowerCase()) ? [selected, ...list] : list;

// `options` are plain strings or { value, label } pairs.
const Select = ({ label, value, onChange, options, allLabel, id }) => (
  <div className="min-w-0">
    <label htmlFor={id} className="label !mb-1 text-xs">{label}</label>
    <select id={id} className="input appearance-none" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{allLabel}</option>
      {options.map((o) => {
        const opt = typeof o === "string" ? { value: o, label: o } : o;
        return <option key={opt.value} value={opt.value}>{opt.label}</option>;
      })}
    </select>
  </div>
);

/**
 * Presentational filter bar. Every control maps to a query parameter the server applies, so
 * nothing here is decorative.
 */
const AnalyticsFilters = ({ filters, options, onChange, onClear, hasActive, dateError, isAdmin }) => {
  const presetActive = (p) => {
    const r = p.range();
    return r.dateFrom === filters.dateFrom && r.dateTo === filters.dateTo;
  };
  const statuses = isAdmin ? [...STATUSES, { value: "draft", label: "Draft (admin)" }] : STATUSES;

  return (
    <section className="card p-4" aria-label="Analytics filters">
      <div className="flex items-center gap-2 mb-3">
        <RiFilterLine className="w-4 h-4 text-slate-500" />
        <h2 className="text-sm font-semibold text-slate-800">Filters</h2>
        <div className="ml-auto flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => onChange(p.range())}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                presetActive(p) ? "bg-blue-600 text-white" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <div>
          <label htmlFor="an-from" className="label !mb-1 text-xs">Listed from</label>
          <input id="an-from" type="date" className={`input ${dateError ? "input-error" : ""}`} value={filters.dateFrom}
            max={filters.dateTo || undefined} onChange={(e) => onChange({ dateFrom: e.target.value })} />
        </div>
        <div>
          <label htmlFor="an-to" className="label !mb-1 text-xs">Listed to</label>
          <input id="an-to" type="date" className={`input ${dateError ? "input-error" : ""}`} value={filters.dateTo}
            min={filters.dateFrom || undefined} onChange={(e) => onChange({ dateTo: e.target.value })} />
        </div>
        <Select id="an-status" label="Status" value={filters.status} onChange={(status) => onChange({ status })}
          options={statuses} allLabel="All statuses" />
        <Select id="an-category" label="Category" value={filters.category} onChange={(category) => onChange({ category })}
          options={withSelected(options?.categories, filters.category)} allLabel="All categories" />
        <Select id="an-dept" label="Department / organisation" value={filters.authority} onChange={(authority) => onChange({ authority })}
          options={withSelected(options?.authorities, filters.authority)} allLabel="All departments" />
        <Select id="an-state" label="Location / state" value={filters.state} onChange={(state) => onChange({ state })}
          options={withSelected(options?.states, filters.state)} allLabel="All locations" />
      </div>

      {dateError && <p className="text-xs text-red-500 mt-2" role="alert">{dateError}</p>}
      <p className="text-xs text-slate-400 mt-2">
        Dates filter by listing date. The same filters apply to every card, chart and table below.
      </p>
      {hasActive && (
        <button type="button" onClick={onClear} className="mt-2 inline-flex items-center gap-1 text-xs text-red-500 hover:text-red-600 font-medium">
          <RiCloseLine className="w-3.5 h-3.5" /> Clear all filters
        </button>
      )}
    </section>
  );
};

export default AnalyticsFilters;
