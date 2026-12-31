import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  getalltenderquery,
  useTenderListQuery,
  useTenderFilterOptionsQuery,
} from "../../api/tender";
import Navbar from "../Navbar";
import Loading from "../utils/Loading";
import TenderCard from "../tender/TenderCard";
import TenderFilters from "../tender/TenderFilters";
import Pagination from "../utils/Pagination";
import { GetMyDetailsQuery } from "../../api/user";
import { useDebounce } from "../../hooks/useDebounce";
import ClosingSoon from "../utils/ClosingSoon";
import QuickStats from "../utils/QuickStats";
import AIInsights from "./AIInsights";
import {
  RiFileList3Line, RiCheckboxCircleLine, RiFilterLine,
  RiCloseLine, RiSearchLine, RiSparklingLine,
} from "react-icons/ri";

const PAGE_SIZE = 12;
const MAX_QUERY_LENGTH = 100; // matches the API limit

const TAB_OPEN    = "open";
const TAB_AWARDED = "awarded";
const TAB_AI      = "insights";

const SORTS = [
  { value: "newest",      label: "Newest first" },
  { value: "deadline",    label: "Deadline: soonest first" },
  { value: "budget_high", label: "Budget: high to low" },
  { value: "budget_low",  label: "Budget: low to high" },
];

const EMPTY_FILTERS = {
  q: "", categories: [], state: "", authority: "",
  minBudget: "", maxBudget: "", deadlineFrom: "", deadlineTo: "",
};

// ── URL <-> state ────────────────────────────────────────────────────────────
// Filters live in the query string so a search survives a refresh and can be shared.
const readUrl = (sp) => {
  const page = parseInt(sp.get("page") ?? "1", 10);
  const sort = sp.get("sort");
  return {
    q: sp.get("q") ?? "",
    categories: sp.getAll("category"),
    state: sp.get("state") ?? "",
    authority: sp.get("authority") ?? "",
    minBudget: sp.get("minBudget") ?? "",
    maxBudget: sp.get("maxBudget") ?? "",
    deadlineFrom: sp.get("deadlineFrom") ?? "",
    deadlineTo: sp.get("deadlineTo") ?? "",
    sort: SORTS.some((s) => s.value === sort) ? sort : "newest",
    page: Number.isFinite(page) && page > 0 ? page : 1,
    tab: sp.get("tab") === TAB_AWARDED ? TAB_AWARDED : sp.get("tab") === TAB_AI ? TAB_AI : TAB_OPEN,
  };
};

const writeUrl = (f) => {
  const sp = new URLSearchParams();
  if (f.q.trim()) sp.set("q", f.q.trim());
  f.categories.forEach((c) => sp.append("category", c));
  ["state", "authority", "minBudget", "maxBudget", "deadlineFrom", "deadlineTo"].forEach((k) => {
    if (f[k] !== "") sp.set(k, f[k]);
  });
  if (f.sort !== "newest") sp.set("sort", f.sort);
  if (f.page > 1) sp.set("page", String(f.page));
  if (f.tab !== TAB_OPEN) sp.set("tab", f.tab);
  return sp;
};

const budgetProblem = ({ minBudget, maxBudget }) => {
  const min = minBudget === "" ? null : Number(minBudget);
  const max = maxBudget === "" ? null : Number(maxBudget);
  if ((min !== null && (!Number.isFinite(min) || min < 0)) || (max !== null && (!Number.isFinite(max) || max < 0)))
    return "Budget cannot be negative.";
  if (min !== null && max !== null && min > max) return "Minimum budget is higher than the maximum.";
  return "";
};

const toApiParams = (f) => ({
  page: f.page,
  limit: PAGE_SIZE,
  q: f.q.trim().slice(0, MAX_QUERY_LENGTH),
  category: f.categories,
  state: f.state ? [f.state] : [],
  authority: f.authority ? [f.authority] : [],
  minBudget: f.minBudget === "" ? undefined : Number(f.minBudget),
  maxBudget: f.maxBudget === "" ? undefined : Number(f.maxBudget),
  // Dates are picked in the user's local day; send the exact instants.
  deadlineFrom: f.deadlineFrom ? new Date(`${f.deadlineFrom}T00:00:00`).toISOString() : undefined,
  deadlineTo: f.deadlineTo ? new Date(`${f.deadlineTo}T23:59:59.999`).toISOString() : undefined,
  sort: f.sort,
  status: f.tab,
});

// ── Small presentational pieces ──────────────────────────────────────────────
const EmptyTenders = ({ onClear, canClear }) => (
  <div className="flex flex-col items-center justify-center py-20 text-center">
    <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mb-4">
      <RiFileList3Line className="w-8 h-8 text-slate-400" />
    </div>
    <h3 className="text-slate-700 font-semibold mb-1">No tenders found</h3>
    <p className="text-slate-400 text-sm">Try adjusting your filters or search term.</p>
    {canClear && (
      <button onClick={onClear} className="btn-secondary btn-md mt-4">Clear all filters</button>
    )}
  </div>
);

const GridSkeleton = () => (
  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5" aria-busy="true">
    {Array.from({ length: 6 }).map((_, i) => (
      <div key={i} className="card h-80 animate-pulse bg-slate-100" />
    ))}
  </div>
);

const Chip = ({ label, onRemove }) => (
  <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 border border-blue-100 rounded-full pl-3 pr-1.5 py-1 text-xs font-medium">
    {label}
    <button type="button" onClick={onRemove} aria-label={`Remove filter ${label}`}
      className="p-0.5 rounded-full hover:bg-blue-100">
      <RiCloseLine className="w-3.5 h-3.5" />
    </button>
  </span>
);

// ── Page ─────────────────────────────────────────────────────────────────────
const Home = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => readUrl(searchParams));
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const mainRef = useRef(null);

  const { data: user, isLoading: userLoading } = GetMyDetailsQuery();
  // Right-hand widgets keep their previous behaviour (latest open tenders, unfiltered).
  const { data: latestOpen = [] } = getalltenderquery();

  // Typing in search / budget boxes shouldn't fire a request per keystroke.
  const debounced = useDebounce(filters, 350);
  const params = useMemo(() => toApiParams(debounced), [debounced]);
  const debouncedBudgetError = budgetProblem(debounced);

  const {
    data, isLoading: listLoading, isFetching, isError, error, refetch,
  } = useTenderListQuery(params, !debouncedBudgetError && debounced.tab !== TAB_AI);
  const { data: options } = useTenderFilterOptionsQuery(filters.tab === TAB_AI ? TAB_OPEN : filters.tab);

  // Keep the URL in sync (replace → no history spam).
  useEffect(() => {
    setSearchParams(writeUrl(debounced), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  // If the URL (or a shrinking result set) leaves us on a page past the end, jump to the last page.
  useEffect(() => {
    if (data && data.pages > 0 && filters.page > data.pages) {
      setFilters((f) => ({ ...f, page: data.pages }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const update = (patch) => setFilters((f) => ({ ...f, ...patch, page: 1 }));
  const changePage = (page) => {
    setFilters((f) => ({ ...f, page }));
    mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };
  const clearAll = () => setFilters((f) => ({ ...EMPTY_FILTERS, sort: f.sort, tab: f.tab, page: 1 }));

  const budgetError = budgetProblem(filters);

  // Active-filter chips (also drive the "Clear all" visibility and the mobile badge).
  const chips = [];
  if (filters.q.trim()) chips.push({ key: "q", label: `“${filters.q.trim()}”`, remove: () => update({ q: "" }) });
  filters.categories.forEach((c) =>
    chips.push({ key: `c-${c}`, label: c, remove: () => update({ categories: filters.categories.filter((x) => x !== c) }) }));
  if (filters.state) chips.push({ key: "state", label: filters.state, remove: () => update({ state: "" }) });
  if (filters.authority) chips.push({ key: "auth", label: filters.authority, remove: () => update({ authority: "" }) });
  if (filters.minBudget !== "" || filters.maxBudget !== "") {
    const label = `₹ ${filters.minBudget || "0"} – ${filters.maxBudget || "any"} L`;
    chips.push({ key: "budget", label, remove: () => update({ minBudget: "", maxBudget: "" }) });
  }
  if (filters.deadlineFrom || filters.deadlineTo) {
    const label = `Deadline ${filters.deadlineFrom || "…"} → ${filters.deadlineTo || "…"}`;
    chips.push({ key: "deadline", label, remove: () => update({ deadlineFrom: "", deadlineTo: "" }) });
  }
  const hasActiveFilters = chips.length > 0;

  if (userLoading) {
    return (
      <div className="page-container">
        <Navbar user={null} />
        <Loading />
      </div>
    );
  }

  const tenders = data?.tenders ?? [];
  const total = data?.total ?? 0;
  const firstShown = total === 0 ? 0 : (data.page - 1) * data.limit + 1;
  const lastShown = total === 0 ? 0 : firstShown + tenders.length - 1;

  const filterPanel = (
    <TenderFilters
      filters={filters}
      options={options}
      onChange={update}
      onClear={clearAll}
      hasActiveFilters={hasActiveFilters}
      budgetError={budgetError}
    />
  );

  const isAi = filters.tab === TAB_AI;

  const tabClass = (tab, active) =>
    `flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
      filters.tab === tab ? active : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
    }`;

  return (
    <div className="page-container">
      <Navbar
        searchTerm={filters.q}
        onSearchChange={(q) => update({ q })}
        handleSearch={() => {}}
        user={user}
      />

      <div className="flex h-[calc(100vh-3.5rem)]">
        {/* ── Left Sidebar ─────────────────────────────────────── */}
        <aside className="hidden lg:flex flex-col w-64 flex-shrink-0 bg-white border-r border-slate-200 overflow-y-auto">
          <div className="p-4 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-800 text-sm flex items-center gap-2">
                <RiFilterLine className="w-4 h-4" /> Filters
              </h2>
              {hasActiveFilters && (
                <button onClick={clearAll} className="text-xs text-red-500 hover:text-red-600 font-medium">
                  Clear
                </button>
              )}
            </div>
          </div>
          <div className="p-4 flex flex-col gap-4">{filterPanel}</div>
        </aside>

        {/* ── Main Content ─────────────────────────────────────── */}
        <main ref={mainRef} className="flex-1 overflow-y-auto bg-slate-50">
          {/* Tab bar */}
          <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 flex items-center gap-1 h-12">
            <button onClick={() => update({ tab: TAB_OPEN })} className={tabClass(TAB_OPEN, "text-blue-700 bg-blue-50")}>
              <RiFileList3Line className="w-4 h-4" />
              Open Tenders
            </button>
            <button onClick={() => update({ tab: TAB_AWARDED })} className={tabClass(TAB_AWARDED, "text-violet-700 bg-violet-50")}>
              <RiCheckboxCircleLine className="w-4 h-4" />
              Awarded
            </button>
            <button onClick={() => update({ tab: TAB_AI })} className={tabClass(TAB_AI, "text-emerald-700 bg-emerald-50")}>
              <RiSparklingLine className="w-4 h-4" />
              AI Insights
            </button>

            {/* Mobile filter trigger */}
            <button
              onClick={() => setSidebarOpen(true)}
              className="ml-auto lg:hidden btn-secondary btn-sm flex items-center gap-1.5"
            >
              <RiFilterLine className="w-3.5 h-3.5" />
              Filters
              {hasActiveFilters && (
                <span className="bg-blue-600 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center">
                  {chips.length}
                </span>
              )}
            </button>
          </div>

          {isAi ? <AIInsights /> : (<>
          {/* Results toolbar: count + sort */}
          <div className="px-6 pt-4 flex flex-wrap items-center gap-3">
            <p className="text-sm text-slate-500" aria-live="polite">
              {listLoading
                ? "Loading tenders…"
                : isError
                  ? ""
                  : total === 0
                    ? "No tenders match"
                    : `Showing ${firstShown}–${lastShown} of ${total} tender${total === 1 ? "" : "s"}`}
              {isFetching && !listLoading && <span className="ml-2 text-blue-500">Updating…</span>}
            </p>
            <label className="ml-auto flex items-center gap-2 text-sm text-slate-500">
              Sort by
              <select
                className="input !w-auto !py-1.5 appearance-none pr-8"
                value={filters.sort}
                onChange={(e) => update({ sort: e.target.value })}
              >
                {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </label>
          </div>

          {/* Active filter chips */}
          {hasActiveFilters && (
            <div className="px-6 pt-3 flex flex-wrap items-center gap-2">
              {chips.map((c) => <Chip key={c.key} label={c.label} onRemove={c.remove} />)}
              <button onClick={clearAll} className="text-xs text-red-500 hover:text-red-600 font-medium ml-1">
                Clear all
              </button>
            </div>
          )}

          {/* Search hint when keyword is active */}
          {filters.q.trim() && !isError && !listLoading && (
            <div className="mx-6 mt-3 px-4 py-2.5 rounded-lg bg-blue-50 border border-blue-100 text-sm text-blue-700 flex items-center gap-2">
              <RiSearchLine className="w-4 h-4 flex-shrink-0" />
              <span className="truncate">Results for “<strong>{filters.q.trim()}</strong>” in title, description or tender ID</span>
            </div>
          )}

          {/* Tender grid */}
          <div className="p-6">
            {budgetError ? (
              <p className="text-sm text-red-500">{budgetError} Fix the budget range to update results.</p>
            ) : isError ? (
              <div className="text-center py-16">
                <p className="text-slate-700 font-semibold mb-1">Couldn’t load tenders</p>
                <p className="text-slate-400 text-sm mb-4">
                  {error?.response?.data?.message ?? "Something went wrong. Please try again."}
                </p>
                <button onClick={() => refetch()} className="btn-primary btn-md">Retry</button>
              </div>
            ) : listLoading ? (
              <GridSkeleton />
            ) : tenders.length === 0 ? (
              <EmptyTenders onClear={clearAll} canClear={hasActiveFilters} />
            ) : (
              <>
                <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 transition-opacity ${isFetching ? "opacity-60" : ""}`}>
                  {tenders.map((tender) => (
                    <TenderCard key={tender.id} tender={tender} user={user} />
                  ))}
                </div>
                <Pagination page={data.page} pages={data.pages} onPageChange={changePage} disabled={isFetching} />
              </>
            )}
          </div>
          </>)}
        </main>

        {/* ── Right Sidebar ─────────────────────────────────────── */}
        <aside className="hidden xl:flex flex-col w-56 flex-shrink-0 bg-white border-l border-slate-200 overflow-y-auto p-3 gap-3">
          <QuickStats tenders={latestOpen} />
          <ClosingSoon tenders={latestOpen} />
        </aside>
      </div>

      {/* Mobile filter drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setSidebarOpen(false)} />
          <div className="absolute left-0 top-0 bottom-0 w-72 bg-white shadow-xl overflow-y-auto animate-slide-up">
            <div className="flex items-center justify-between p-4 border-b border-slate-200">
              <h2 className="font-semibold text-slate-800">Filters</h2>
              <button onClick={() => setSidebarOpen(false)} className="p-1 text-slate-400 hover:text-slate-600">
                <RiCloseLine className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 flex flex-col gap-4">
              {filterPanel}
              <button onClick={() => setSidebarOpen(false)} className="btn-primary btn-md mt-2">
                {total > 0 ? `Show ${total} tender${total === 1 ? "" : "s"}` : "Apply Filters"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Home;