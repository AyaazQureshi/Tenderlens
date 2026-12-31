import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { RiBarChart2Line, RiRefreshLine, RiFileList3Line } from "react-icons/ri";
import { useAnalyticsFilterOptionsQuery, useTenderAnalyticsQuery } from "../../api/analytics";
import AnalyticsFilters from "./AnalyticsFilters";
import AnalyticsKpis from "./AnalyticsKpis";
import AnalyticsCharts from "./AnalyticsCharts";
import AnalyticsAiSummary from "./AnalyticsAiSummary";
import { AwardedTable, DepartmentsTable, RecentTable, UpcomingTable } from "./AnalyticsTables";
import { errMsg } from "./format";

const EMPTY_FILTERS = { dateFrom: "", dateTo: "", status: "", category: "", state: "", authority: "" };
const KEYS = Object.keys(EMPTY_FILTERS);
const STATUS_VALUES = ["open", "awarded", "closed", "cancelled", "draft"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Filters live in the query string so a view survives a refresh and can be shared.
const readUrl = (sp) => {
  const f = { ...EMPTY_FILTERS };
  KEYS.forEach((k) => { f[k] = sp.get(k) ?? ""; });
  if (!DATE_RE.test(f.dateFrom)) f.dateFrom = "";
  if (!DATE_RE.test(f.dateTo)) f.dateTo = "";
  if (!STATUS_VALUES.includes(f.status)) f.status = "";
  return f;
};

const writeUrl = (f) => {
  const sp = new URLSearchParams();
  KEYS.forEach((k) => { if (f[k]) sp.set(k, f[k]); });
  return sp;
};

const toApiParams = (f) => ({
  dateFrom: f.dateFrom || undefined,
  dateTo: f.dateTo || undefined,
  status: f.status || undefined,
  category: f.category ? [f.category] : [],
  state: f.state ? [f.state] : [],
  authority: f.authority ? [f.authority] : [],
});

const Skeleton = () => (
  <div className="space-y-4" aria-busy="true" aria-label="Loading analytics">
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {Array.from({ length: 8 }).map((_, i) => <div key={i} className="card h-24 animate-pulse bg-slate-100" />)}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {Array.from({ length: 3 }).map((_, i) => <div key={i} className="card h-72 animate-pulse bg-slate-100" />)}
    </div>
  </div>
);

const AnalyticsDashboard = ({ user }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => readUrl(searchParams));

  const dateError =
    filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo
      ? "The start date is after the end date. Adjust the range to update the results."
      : "";

  const params = useMemo(() => toApiParams(filters), [filters]);
  const paramsKey = JSON.stringify(params);

  const query = useTenderAnalyticsQuery(params, !dateError);
  const { data: options } = useAnalyticsFilterOptionsQuery();

  useEffect(() => {
    setSearchParams(writeUrl(filters), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  const update = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const clearAll = () => setFilters(EMPTY_FILTERS);
  const hasActive = KEYS.some((k) => filters[k] !== "");

  const a = query.data;
  const showData = Boolean(a) && !dateError;
  const empty = showData && a.kpis.total === 0;

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center flex-shrink-0">
            <RiBarChart2Line className="w-5 h-5 text-blue-600" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="section-title">Tender Analytics</h1>
            <p className="section-sub">
              Activity, values, departments, categories and deadlines across the tenders you can see.
              {a && !dateError && <> Updated {new Date(a.generatedAt).toLocaleTimeString()}.</>}
            </p>
          </div>
          <button type="button" onClick={() => query.refetch()} disabled={query.isFetching || Boolean(dateError)}
            className="btn-secondary btn-sm flex items-center gap-1.5">
            <RiRefreshLine className={`w-3.5 h-3.5 ${query.isFetching ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        <AnalyticsFilters
          filters={filters}
          options={options}
          onChange={update}
          onClear={clearAll}
          hasActive={hasActive}
          dateError={dateError}
          isAdmin={user?.role === "admin"}
        />

        {/* Body: loading / error / empty / data */}
        {dateError ? null : query.isLoading ? (
          <Skeleton />
        ) : query.isError && !a ? (
          <div className="card text-center py-14 px-4">
            <p className="text-slate-700 font-semibold mb-1">Couldn’t load analytics</p>
            <p className="text-slate-400 text-sm mb-4">{errMsg(query.error, "Something went wrong. Please try again.")}</p>
            <button type="button" onClick={() => query.refetch()} className="btn-primary btn-md">Retry</button>
          </div>
        ) : empty ? (
          <div className="card flex flex-col items-center justify-center text-center py-16 px-4">
            <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mb-4">
              <RiFileList3Line className="w-8 h-8 text-slate-400" />
            </div>
            <h3 className="text-slate-700 font-semibold mb-1">{hasActive ? "No tenders match these filters" : "No tender data yet"}</h3>
            <p className="text-slate-400 text-sm">
              {hasActive ? "Widen the date range or clear a filter to see analytics." : "Analytics will appear once tenders have been published."}
            </p>
            {hasActive && <button type="button" onClick={clearAll} className="btn-secondary btn-md mt-4">Clear all filters</button>}
          </div>
        ) : showData ? (
          <div className={`space-y-5 transition-opacity ${query.isFetching ? "opacity-60" : ""}`}>
            {query.isError && (
              <p className="text-sm text-red-500" role="alert">
                Couldn’t refresh: {errMsg(query.error, "showing the previous results.")}
              </p>
            )}
            <AnalyticsKpis kpis={a.kpis} />
            <AnalyticsAiSummary params={params} paramsKey={paramsKey} aiAvailable={a.aiAvailable} disabled={query.isFetching} />
            <AnalyticsCharts analytics={a} />
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <DepartmentsTable data={a.tables.departments} selected={filters.authority} onSelect={(name) => update({ authority: name })} />
              <UpcomingTable rows={a.tables.upcomingDeadlines} />
              <RecentTable rows={a.tables.recent} />
              <AwardedTable rows={a.tables.awarded} />
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
};

export default AnalyticsDashboard;
