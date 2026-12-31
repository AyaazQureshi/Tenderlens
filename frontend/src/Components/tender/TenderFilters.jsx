import React from "react";
import { INDIAN_STATES } from "../utils/indianStates";
import {
  RiMapPinLine, RiBuilding2Line, RiMoneyDollarCircleLine, RiTimeLine, RiCloseLine,
} from "react-icons/ri";
import CategoryFilter from "../utils/CategoryFilter";

export const isoDay = (d) => {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const addDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return isoDay(d);
};

const Widget = ({ icon: Icon, title, badge, children }) => (
  <div className="sidebar-widget w-full">
    <div className="sidebar-widget-header flex items-center gap-2">
      <Icon className="w-4 h-4" />
      {title}
      {badge ? (
        <span className="ml-auto bg-blue-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{badge}</span>
      ) : null}
    </div>
    <div className="p-4 flex flex-col gap-3">{children}</div>
  </div>
);

// Always show the currently selected value even if the options list doesn't (yet) contain it.
const withSelected = (list = [], selected) =>
  selected && !list.some((v) => v.toLowerCase() === selected.toLowerCase()) ? [selected, ...list] : list;

/**
 * Filter panel for the tender marketplace. It is purely presentational: all state lives in
 * Home (so the same panel renders in the desktop sidebar and the mobile drawer).
 */
const TenderFilters = ({ filters, options, onChange, onClear, hasActiveFilters, budgetError }) => {
  const states = withSelected(
  [...new Set([...(options?.states ?? []), ...INDIAN_STATES])],
  filters.state
);
  const authorities = withSelected(options?.authorities, filters.authority);
  const budgetHint = options?.budget;

  const toggleCategory = (idx) => {
    const name = options?.categories?.[idx];
    if (!name) return;
    const has = filters.categories.some((c) => c.toLowerCase() === name.toLowerCase());
    onChange({
      categories: has
        ? filters.categories.filter((c) => c.toLowerCase() !== name.toLowerCase())
        : [...filters.categories, name],
    });
  };

  const presetActive = (days) =>
    filters.deadlineFrom === isoDay(new Date()) && filters.deadlineTo === addDays(days);

  return (
    <div className="flex flex-col gap-3">
      <Widget icon={RiMapPinLine} title="State / Location" badge={filters.state ? 1 : 0}>
        <select
          className="input appearance-none"
          value={filters.state}
          onChange={(e) => onChange({ state: e.target.value })}
          aria-label="State or location"
        >
          <option value="">All states</option>
          {states.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        {options && states.length === 0 && (
          <p className="text-xs text-slate-400">No tender has a location set yet.</p>
        )}
      </Widget>

      <CategoryFilter
        categories={options?.categories ?? []}
        selectedCategories={filters.categories.map((c) => c.toLowerCase())}
        onCategoryChange={toggleCategory}
      />

      <Widget icon={RiBuilding2Line} title="Department / Authority" badge={filters.authority ? 1 : 0}>
        <select
          className="input appearance-none"
          value={filters.authority}
          onChange={(e) => onChange({ authority: e.target.value })}
          aria-label="Department or authority"
        >
          <option value="">All authorities</option>
          {authorities.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </Widget>

      <Widget
        icon={RiMoneyDollarCircleLine}
        title="Budget (₹ Lakhs)"
        badge={(filters.minBudget !== "" ? 1 : 0) + (filters.maxBudget !== "" ? 1 : 0)}
      >
        <div className="flex items-center gap-2">
          <input
            type="number" min="0" step="any" inputMode="decimal"
            className={`input ${budgetError ? "input-error" : ""}`}
            placeholder={budgetHint ? `Min ${budgetHint.min}` : "Min"}
            value={filters.minBudget}
            onChange={(e) => onChange({ minBudget: e.target.value })}
            aria-label="Minimum budget in lakhs"
          />
          <span className="text-slate-400 text-sm">–</span>
          <input
            type="number" min="0" step="any" inputMode="decimal"
            className={`input ${budgetError ? "input-error" : ""}`}
            placeholder={budgetHint ? `Max ${budgetHint.max}` : "Max"}
            value={filters.maxBudget}
            onChange={(e) => onChange({ maxBudget: e.target.value })}
            aria-label="Maximum budget in lakhs"
          />
        </div>
        {budgetError && <p className="text-xs text-red-500">{budgetError}</p>}
      </Widget>

      <Widget
        icon={RiTimeLine}
        title="Bid Deadline"
        badge={(filters.deadlineFrom ? 1 : 0) + (filters.deadlineTo ? 1 : 0)}
      >
        <div className="flex flex-wrap gap-2">
          {[7, 30].map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => onChange({ deadlineFrom: isoDay(new Date()), deadlineTo: addDays(days) })}
              className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors
                ${presetActive(days)
                  ? "bg-blue-50 border-blue-300 text-blue-700"
                  : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}
            >
              Next {days} days
            </button>
          ))}
        </div>
        <label className="text-xs text-slate-500 flex flex-col gap-1">
          From
          <input
            type="date" className="input" value={filters.deadlineFrom}
            max={filters.deadlineTo || undefined}
            onChange={(e) => onChange({ deadlineFrom: e.target.value })}
          />
        </label>
        <label className="text-xs text-slate-500 flex flex-col gap-1">
          To
          <input
            type="date" className="input" value={filters.deadlineTo}
            min={filters.deadlineFrom || undefined}
            onChange={(e) => onChange({ deadlineTo: e.target.value })}
          />
        </label>
        {(filters.deadlineFrom || filters.deadlineTo) && (
          <button
            type="button"
            onClick={() => onChange({ deadlineFrom: "", deadlineTo: "" })}
            className="self-start text-xs text-slate-500 hover:text-slate-700 underline"
          >
            Any deadline
          </button>
        )}
      </Widget>

      {hasActiveFilters && (
        <button
          type="button"
          onClick={onClear}
          className="flex items-center justify-center gap-1.5 text-xs text-red-500 hover:text-red-600 font-medium px-4 py-2"
        >
          <RiCloseLine className="w-4 h-4" /> Clear all filters
        </button>
      )}
    </div>
  );
};

export default TenderFilters;