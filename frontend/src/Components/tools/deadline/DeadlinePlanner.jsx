import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import {
  RiSearchLine, RiAlertLine, RiCalendarCheckLine, RiArrowLeftLine, RiCheckLine,
  RiTimeLine, RiExternalLinkLine, RiRestartLine, RiFlagLine, RiLightbulbLine,
} from "react-icons/ri";
import { useDebounce } from "../../../hooks/useDebounce";
import { getTenderList, tenderKeys as listKeys } from "../../../api";
import { tenderdetailsquery, getallcategoryquery } from "../../../api/tender";
import StatusBadge from "../../ui/StatusBadge";
import Spinner from "../../ui/Spinner";
import { remainingTime, formatDateTime, formatDate, formatCost, shortId } from "../comparison/compareUtils";
import {
  GROUPS, groupTenders, dedupeById, classifyTender, isExpired, buildPlan, progressOf,
  toDate, toDateInput, leadFromDateInput, clampLead, storageKeyFor, loadProgress, saveProgress,
} from "./plannerUtils";

const PAGE_LIMIT = 100;
const STATUS_FILTERS = [
  { value: "all", label: "All statuses", fetch: ["open", "closed", "awarded", "cancelled"] },
  { value: "open", label: "Open", fetch: ["open"] },
  { value: "closed", label: "Closed", fetch: ["closed"] },
  { value: "awarded", label: "Awarded", fetch: ["awarded"] },
  { value: "cancelled", label: "Cancelled", fetch: ["cancelled"] },
];

const TONE = {
  red: { chip: "bg-red-50 text-red-700 border-red-200", bar: "bg-red-500", text: "text-red-700" },
  orange: { chip: "bg-orange-50 text-orange-700 border-orange-200", bar: "bg-orange-500", text: "text-orange-700" },
  amber: { chip: "bg-amber-50 text-amber-700 border-amber-200", bar: "bg-amber-500", text: "text-amber-700" },
  blue: { chip: "bg-blue-50 text-blue-700 border-blue-200", bar: "bg-blue-500", text: "text-blue-700" },
  slate: { chip: "bg-slate-100 text-slate-600 border-slate-200", bar: "bg-slate-400", text: "text-slate-600" },
};

const errMessage = (err, fallback) => err?.response?.data?.message || err?.message || fallback;

// ─── Tender list item ─────────────────────────────────────────────────────────
const TenderRow = ({ tender, groupKey, selected, progress, now, onSelect }) => {
  const tone = TONE[GROUPS.find((g) => g.key === groupKey)?.tone ?? "slate"];
  const rem = remainingTime(tender.deadline, now);
  const p = progress ? progressOf(progress) : null;
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(tender.id)}
        aria-pressed={selected}
        className={`w-full text-left p-3 rounded-lg border transition ${selected ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500" : "border-slate-100 bg-white hover:border-slate-300"}`}
      >
        <div className="flex items-start gap-2">
          <p className="font-semibold text-slate-900 text-sm flex-1 min-w-0 break-words">{tender.title || "Untitled tender"}</p>
          <StatusBadge status={tender.status} />
        </div>
        <p className="text-xs text-slate-500 mt-0.5 truncate">
          #{shortId(tender.id)} · {tender.companyName || tender.owner?.name || "Organization not specified"}{tender.category ? ` · ${tender.category}` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${tone.chip}`}>
            <RiTimeLine className="w-3 h-3" />
            {rem ? rem.label : "No deadline set"}
          </span>
          <span className="text-slate-500">{tender.deadline && toDate(tender.deadline) ? formatDateTime(tender.deadline) : "Deadline not provided"}</span>
          {p && p.done > 0 && <span className="ml-auto text-emerald-700 font-medium">{p.done}/{p.total} steps done</span>}
        </div>
      </button>
    </li>
  );
};

// ─── Plan detail ──────────────────────────────────────────────────────────────
const STATE_STYLE = {
  done: { label: "Completed", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  overdue: { label: "Overdue", cls: "bg-red-50 text-red-700 border-red-200" },
  today: { label: "Due today", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  upcoming: { label: "Upcoming", cls: "bg-slate-50 text-slate-600 border-slate-200" },
};

const PlanPanel = ({ tender, saved, now, onChange, onReset, storageOk }) => {
  const expired = isExpired(tender, now);
  const deadline = toDate(tender.deadline);
  const rem = remainingTime(tender.deadline, now);
  const status = String(tender.status ?? "").toLowerCase();
  const plan = !expired && deadline ? buildPlan(tender.deadline, saved, now) : null;
  const prog = plan ? progressOf(saved) : null;
  const deadlineChanged = saved?.deadline && deadline && saved.deadline !== deadline.toISOString();

  return (
    <div className="card p-5 space-y-5">
      <div>
        <div className="flex flex-wrap items-start gap-2">
          <h2 className="text-lg font-bold text-slate-900 flex-1 min-w-0 break-words">{tender.title || "Untitled tender"}</h2>
          <StatusBadge status={tender.status} />
        </div>
        <p className="text-sm text-slate-500 mt-1">
          #{shortId(tender.id)} · {tender.companyName || tender.owner?.name || "Organization not specified"}
          {tender.category ? ` · ${tender.category}` : ""}{tender.state ? ` · ${tender.state}` : ""}
          {Number.isFinite(Number(tender.cost)) && tender.cost !== null ? ` · ${formatCost(tender.cost)}` : ""}
        </p>
        <div className="flex flex-wrap gap-3 mt-2 text-sm">
          <Link to={`/tender/${tender.id}`} className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700">View tender <RiExternalLinkLine className="w-3.5 h-3.5" /></Link>
          <Link to={`/explore-tools/tender-comparison?ids=${tender.id}`} className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700">Add to comparison <RiExternalLinkLine className="w-3.5 h-3.5" /></Link>
        </div>
      </div>

      {/* Official deadline — source of truth from the tender record */}
      <div className="rounded-xl border-2 border-blue-600 bg-blue-50 p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-blue-700 flex items-center gap-1"><RiFlagLine className="w-4 h-4" /> Official submission deadline</p>
        {deadline ? (
          <>
            <p className="text-xl font-bold text-slate-900 mt-1">{formatDateTime(tender.deadline)}</p>
            <p className={`text-sm font-semibold mt-0.5 ${rem?.expired ? "text-red-700" : "text-blue-800"}`}>{rem?.label}</p>
          </>
        ) : (
          <p className="text-sm text-slate-700 mt-1">This tender has no submission deadline on record.</p>
        )}
        <p className="text-[11px] text-blue-700/80 mt-2">Taken directly from the tender. It is the only official date on this page.</p>
      </div>

      {!deadline && !expired && (
        <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <RiAlertLine className="w-4 h-4 inline mr-1 text-slate-500" />
          No preparation schedule can be built because there is no official deadline to work back from. Check the tender details or contact the issuing organization.
        </div>
      )}

      {expired && (
        <div role="status" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <RiAlertLine className="w-4 h-4 inline mr-1" />
          {["closed", "awarded", "cancelled"].includes(status)
            ? `This tender is ${status} and is no longer accepting submissions, so no preparation schedule is shown.`
            : "The submission deadline has passed, so no preparation schedule is shown."}
        </div>
      )}

      {plan && (
        <>
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <h3 className="font-bold text-slate-900 flex items-center gap-1.5"><RiLightbulbLine className="w-4 h-4 text-amber-500" /> Suggested preparation milestones</h3>
              <button type="button" onClick={onReset} className="btn-secondary btn-sm"><RiRestartLine className="w-4 h-4" /> Reset to suggested</button>
            </div>
            <p className="text-xs text-slate-500">
              These dates are <strong>suggestions</strong> generated by TenderLens by counting back from the official deadline — they are not set by the tender issuer. Adjust the lead time or date to suit your team.
            </p>
            <div className="mt-3 h-2 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={prog.total} aria-valuenow={prog.done} aria-label="Milestones completed">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(prog.done / prog.total) * 100}%` }} />
            </div>
            <p className="text-xs text-slate-500 mt-1">{prog.done} of {prog.total} milestones completed</p>
          </div>

          {plan.compressed && (
            <p className="text-xs rounded-lg border border-amber-200 bg-amber-50 text-amber-800 p-3">
              Only {plan.availableDays} calendar day{plan.availableDays === 1 ? "" : "s"} remain, so the suggested schedule has been compressed to fit before the deadline.
            </p>
          )}
          {plan.outOfOrder && (
            <p role="alert" className="text-xs rounded-lg border border-amber-200 bg-amber-50 text-amber-800 p-3">
              Some milestones are scheduled out of order (a later step falls before an earlier one). You can keep this or adjust the dates.
            </p>
          )}
          {deadlineChanged && (
            <p className="text-xs rounded-lg border border-blue-200 bg-blue-50 text-blue-800 p-3">
              The official deadline has changed since you last used this plan. Milestone dates were recalculated from the new deadline using your saved lead times.
            </p>
          )}
          {!storageOk && (
            <p role="alert" className="text-xs rounded-lg border border-red-200 bg-red-50 text-red-700 p-3">
              Your browser blocked saving, so progress will be lost when you leave this page.
            </p>
          )}

          <ol className="space-y-3">
            {plan.milestones.map((m, i) => {
              const st = STATE_STYLE[m.state];
              const done = m.state === "done";
              return (
                <li key={m.key} className={`rounded-xl border border-dashed p-3 sm:p-4 ${done ? "border-emerald-300 bg-emerald-50/40" : "border-slate-300 bg-white"}`}>
                  <div className="flex items-start gap-3">
                    <input
                      id={`ms-${m.key}`}
                      type="checkbox"
                      checked={done}
                      onChange={(e) => onChange({ type: "complete", key: m.key, value: e.target.checked })}
                      className="mt-1 w-5 h-5 accent-emerald-600 flex-shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor={`ms-${m.key}`} className={`font-semibold cursor-pointer ${done ? "line-through text-slate-500" : "text-slate-900"}`}>
                          {i + 1}. {m.label}
                        </label>
                        <span className="text-[10px] font-bold uppercase tracking-wide rounded px-1.5 py-0.5 bg-amber-100 text-amber-800">Suggested</span>
                        <span className={`text-xs rounded-full border px-2 py-0.5 font-medium ${st.cls}`}>{st.label}</span>
                        {m.customised && <span className="text-xs text-blue-700 font-medium">Edited</span>}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{m.hint}</p>
                      <p className="text-sm text-slate-800 mt-2">
                        Target: <strong>{formatDate(m.date)}</strong>
                        <span className="text-slate-500"> · {m.leadDays === 0 ? "on the deadline day" : `${m.leadDays} day${m.leadDays === 1 ? "" : "s"} before the deadline`}</span>
                      </p>
                      {done && m.completedAt && toDate(m.completedAt) && <p className="text-xs text-emerald-700 mt-0.5">Marked done on {formatDate(m.completedAt)}</p>}
                      <div className="flex flex-wrap items-center gap-3 mt-3">
                        <label className="flex items-center gap-2 text-xs text-slate-600">
                          Days before deadline
                          <input
                            type="number" min={0} max={365} step={1} value={m.leadDays}
                            onChange={(e) => onChange({ type: "lead", key: m.key, value: e.target.value })}
                            className="input w-20 py-1" aria-label={`Lead time in days for ${m.label}`}
                          />
                        </label>
                        <label className="flex items-center gap-2 text-xs text-slate-600">
                          Or pick a date
                          <input
                            type="date" value={toDateInput(m.date)} max={toDateInput(deadline)}
                            onChange={(e) => onChange({ type: "date", key: m.key, value: e.target.value })}
                            className="input py-1" aria-label={`Target date for ${m.label}`}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="text-xs text-slate-500 flex items-start gap-1"><RiCheckLine className="w-4 h-4 flex-shrink-0 text-slate-400" /> Progress is saved in this browser only (not on the server), per account, so it won’t appear on other devices.</p>
        </>
      )}
    </div>
  );
};

// ─── Main component ───────────────────────────────────────────────────────────
const DeadlinePlanner = ({ userId }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get("tender") || "";
  const [text, setText] = useState("");
  const [category, setCategory] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const q = useDebounce(text.trim(), 350);
  const [now, setNow] = useState(Date.now());
  const detailRef = useRef(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  // ── persisted milestone progress (per user, per tender)
  const storageKey = storageKeyFor(userId);
  const [store, setStore] = useState(() => loadProgress(storageKey));
  const [storageOk, setStorageOk] = useState(true);
  useEffect(() => { setStore(loadProgress(storageKey)); }, [storageKey]);

  const persist = (next) => {
    setStore(next);
    setStorageOk(saveProgress(storageKey, next));
  };

  // ── fetch real tenders (one request per status; filters applied server-side)
  const statuses = STATUS_FILTERS.find((s) => s.value === statusFilter).fetch;
  const listQueries = useQueries({
    queries: statuses.map((status) => {
      const params = { status, q: q || undefined, category: category ? [category] : undefined, sort: "deadline", limit: PAGE_LIMIT, page: 1 };
      return {
        queryKey: listKeys.list(params),
        queryFn: () => getTenderList(params),
        select: (res) => res.data,
        keepPreviousData: true,
        retry: 1,
      };
    }),
  });
  const { data: categories } = getallcategoryquery();

  const loading = listQueries.some((x) => x.isLoading);
  const failed = listQueries.filter((x) => x.isError);
  const allFailed = failed.length === listQueries.length;
  const tenders = useMemo(() => dedupeById(listQueries.map((x) => x.data?.tenders)), [listQueries]); // eslint-disable-line react-hooks/exhaustive-deps
  const totalAvailable = listQueries.reduce((n, x) => n + (x.data?.total ?? 0), 0);
  const grouped = useMemo(() => groupTenders(tenders, now), [tenders, now]);

  // ── selected tender (fresh copy from the API; falls back to the list entry while loading)
  const detail = tenderdetailsquery(selectedId);
  const fromList = tenders.find((t) => t.id === selectedId);
  const selected = detail.data ?? fromList ?? null;

  const select = (id) => {
    const p = new URLSearchParams(searchParams);
    p.set("tender", id);
    setSearchParams(p, { replace: true });
    if (window.innerWidth < 1024) setTimeout(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  const clearSelection = () => {
    const p = new URLSearchParams(searchParams);
    p.delete("tender");
    setSearchParams(p, { replace: true });
  };

  // ── milestone edits
  const handleChange = (action) => {
    if (!selected) return;
    const deadlineIso = toDate(selected.deadline)?.toISOString();
    const cur = store[selected.id] ?? {};
    const entry = { ...cur, leads: { ...(cur.leads ?? {}) }, completed: { ...(cur.completed ?? {}) } };
    if (deadlineIso) entry.deadline = deadlineIso;

    if (action.type === "complete") {
      if (action.value) entry.completed[action.key] = new Date().toISOString();
      else delete entry.completed[action.key];
    } else if (action.type === "lead") {
      if (action.value === "" || !Number.isFinite(Number(action.value))) return;
      entry.leads[action.key] = clampLead(action.value);
    } else if (action.type === "date") {
      const lead = leadFromDateInput(selected.deadline, action.value);
      if (lead === null) return;
      entry.leads[action.key] = lead;
    }
    persist({ ...store, [selected.id]: entry });
  };
  const handleReset = () => {
    if (!selected) return;
    const next = { ...store };
    const cur = next[selected.id];
    // Reset schedule edits only — keep completion ticks.
    if (cur) next[selected.id] = { ...cur, leads: {} };
    persist(next);
  };

  const hasAny = tenders.length > 0;
  const emptyMsg = q || category || statusFilter !== "all"
    ? "No tenders match your filters. Try clearing the search or changing the category/status."
    : "There are no tenders to plan for yet.";

  return (
    <main className="content-area w-full py-8">
      <Link to="/explore-tools" className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 mb-4">
        <RiArrowLeftLine className="w-4 h-4" /> Explore Tools
      </Link>
      <div className="mb-6">
        <h1 className="section-title flex items-center gap-2"><RiCalendarCheckLine className="w-7 h-7 text-blue-600" /> Deadline Planner</h1>
        <p className="section-sub mt-1 max-w-2xl">
          See which tenders close soonest and plan your preparation backwards from the official submission deadline.
        </p>
      </div>

      {/* Summary chips */}
      {hasAny && (
        <div className="flex flex-wrap gap-2 mb-5" aria-label="Tenders by urgency">
          {GROUPS.map((g) => (
            <span key={g.key} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${TONE[g.tone].chip}`}>
              {g.label}: {grouped[g.key].length}
            </span>
          ))}
        </div>
      )}

      <div className="grid lg:grid-cols-5 gap-6 items-start">
        {/* Left: filters + grouped list */}
        <section className="lg:col-span-2 space-y-4" aria-label="Tenders">
          <div className="card p-4 space-y-3">
            <div className="relative">
              <RiSearchLine className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by title, description or tender ID…" className="input pl-9 w-full" aria-label="Search tenders" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="input" aria-label="Category">
                <option value="">All categories</option>
                {(categories ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input" aria-label="Status">
                {STATUS_FILTERS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="card py-12 flex justify-center"><Spinner /></div>
          ) : allFailed ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-3">
              <RiAlertLine className="w-5 h-5 flex-shrink-0" />
              <span className="flex-1">{errMessage(failed[0]?.error, "Could not load tenders.")}</span>
              <button type="button" onClick={() => listQueries.forEach((x) => x.refetch())} className="btn-secondary btn-sm">Retry</button>
            </div>
          ) : (
            <>
              {failed.length > 0 && (
                <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 flex items-center gap-2">
                  <RiAlertLine className="w-4 h-4 flex-shrink-0" />
                  <span className="flex-1">Some tenders could not be loaded, so this list may be incomplete.</span>
                  <button type="button" onClick={() => failed.forEach((x) => x.refetch())} className="underline font-medium">Retry</button>
                </div>
              )}
              {!hasAny ? (
                <div className="card p-8 text-center text-sm text-slate-500">{emptyMsg}</div>
              ) : (
                GROUPS.filter((g) => grouped[g.key].length > 0).map((g) => (
                  <div key={g.key}>
                    <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800 mb-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${TONE[g.tone].bar}`} />
                      {g.label} <span className="text-slate-400 font-medium">({grouped[g.key].length})</span>
                    </h2>
                    <ul className="space-y-2">
                      {grouped[g.key].map((t) => (
                        <TenderRow key={t.id} tender={t} groupKey={classifyTender(t, now)} selected={t.id === selectedId} progress={store[t.id]} now={now} onSelect={select} />
                      ))}
                    </ul>
                  </div>
                ))
              )}
              {hasAny && totalAvailable > tenders.length && (
                <p className="text-xs text-slate-500">
                  Showing {tenders.length} of {totalAvailable} matching tenders. Narrow the search or filters to see the rest.
                </p>
              )}
            </>
          )}
        </section>

        {/* Right: plan */}
        <section className="lg:col-span-3 lg:sticky lg:top-4" ref={detailRef} aria-label="Deadline plan">
          {!selectedId ? (
            <div className="card p-10 text-center">
              <RiCalendarCheckLine className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="font-semibold text-slate-800">Select a tender to see its deadline plan</p>
              <p className="text-sm text-slate-500 mt-1">You’ll see the official deadline, time remaining and a suggested preparation schedule.</p>
            </div>
          ) : !selected && detail.isLoading ? (
            <div className="card py-16 flex justify-center"><Spinner /></div>
          ) : !selected ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-3">
              <RiAlertLine className="w-5 h-5 flex-shrink-0" />
              <span className="flex-1">Tender could not be loaded: {errMessage(detail.error, "it may have been deleted or you may not have access.")}</span>
              <button type="button" onClick={clearSelection} className="underline font-medium">Clear</button>
            </div>
          ) : (
            <PlanPanel tender={selected} saved={store[selected.id]} now={now} onChange={handleChange} onReset={handleReset} storageOk={storageOk} />
          )}
        </section>
      </div>
    </main>
  );
};

export default DeadlinePlanner;
