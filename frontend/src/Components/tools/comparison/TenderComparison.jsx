import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import {
  RiSearchLine, RiAddLine, RiCloseLine, RiScalesLine, RiArrowLeftLine, RiAlertLine,
  RiExternalLinkLine, RiCheckLine,
} from "react-icons/ri";
import { useDebounce } from "../../../hooks/useDebounce";
import { useTenderListQuery, tenderdetails, getTenderDocument, tenderKeys } from "../../../api/tender";
import StatusBadge from "../../ui/StatusBadge";
import Spinner from "../../ui/Spinner";
import {
  MAX_COMPARE, MIN_COMPARE, ROWS, buildFacts, computeHighlights, badgesFor, rowDiffers,
  parseIds, serializeIds, addId, removeId, formatCost, shortId, MISSING,
} from "./compareUtils";

const PAGE_SIZE = 8;
const STATUS_OPTIONS = [
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
  { value: "awarded", label: "Awarded" },
  { value: "cancelled", label: "Cancelled" },
];

const errMessage = (err, fallback) => err?.response?.data?.message || err?.message || fallback;

// ─── Search & select ──────────────────────────────────────────────────────────
const SearchPanel = ({ selectedIds, onAdd, onRemove }) => {
  const [text, setText] = useState("");
  const [status, setStatus] = useState("open");
  const [page, setPage] = useState(1);
  const q = useDebounce(text.trim(), 350);

  useEffect(() => setPage(1), [q, status]);

  const { data, isLoading, isError, error, refetch, isFetching } = useTenderListQuery({
    q: q || undefined, status, page, limit: PAGE_SIZE, sort: "newest",
  });
  const tenders = data?.tenders ?? [];
  const full = selectedIds.length >= MAX_COMPARE;

  return (
    <section className="card p-5" aria-label="Find tenders to compare">
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <RiSearchLine className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search by title, description or tender ID…"
            className="input pl-9 w-full"
            aria-label="Search tenders"
          />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="input sm:w-40" aria-label="Tender status">
          {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      {isLoading ? (
        <div className="py-10 flex justify-center"><Spinner /></div>
      ) : isError ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-3">
          <RiAlertLine className="w-5 h-5 flex-shrink-0" />
          <span className="flex-1">{errMessage(error, "Could not load tenders.")}</span>
          <button type="button" onClick={() => refetch()} className="btn-secondary btn-sm">Retry</button>
        </div>
      ) : tenders.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">
          No {status} tenders found{q ? ` for “${q}”` : ""}. Try a different search or status.
        </p>
      ) : (
        <>
          <ul className={`divide-y divide-slate-100 ${isFetching ? "opacity-70" : ""}`}>
            {tenders.map((t) => {
              const selected = selectedIds.includes(t.id);
              return (
                <li key={t.id} className="py-3 flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 truncate">{t.title}</p>
                    <p className="text-xs text-slate-500 truncate">
                      #{shortId(t.id)} · {t.companyName || t.owner?.name || "Organization not specified"} · {t.category || "No category"} · {formatCost(t.cost)}
                    </p>
                  </div>
                  <StatusBadge status={t.status} />
                  {selected ? (
                    <button type="button" onClick={() => onRemove(t.id)} className="btn-secondary btn-sm" aria-label={`Remove ${t.title} from comparison`}>
                      <RiCheckLine className="w-4 h-4" /> Added
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onAdd(t.id)}
                      disabled={full}
                      title={full ? `You can compare at most ${MAX_COMPARE} tenders` : "Add to comparison"}
                      className="btn-primary btn-sm"
                      aria-label={`Add ${t.title} to comparison`}
                    >
                      <RiAddLine className="w-4 h-4" /> Compare
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {data && data.pages > 1 && (
            <div className="flex items-center justify-between pt-3 text-sm text-slate-500">
              <span>{data.total} tenders · page {data.page} of {data.pages}</span>
              <div className="flex gap-2">
                <button type="button" className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
                <button type="button" className="btn-secondary btn-sm" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};

// ─── Comparison table ─────────────────────────────────────────────────────────
const BADGE_CLS = "inline-flex items-center rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold";

const ComparisonTable = ({ columns, onRemove }) => {
  const [diffOnly, setDiffOnly] = useState(false);
  const ready = columns.filter((c) => c.facts);
  const factsList = ready.map((c) => c.facts);
  const highlights = useMemo(() => computeHighlights(factsList), [columns]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = ROWS.map((row) => ({ row, differs: rowDiffers(row, factsList) }));
  const visible = diffOnly ? rows.filter((r) => r.differs) : rows;
  const identicalCount = rows.length - rows.filter((r) => r.differs).length;

  const cellHighlight = (rowKey, id) =>
    (rowKey === "cost" && highlights.lowestCost.includes(id)) ||
    (rowKey === "deadline" && highlights.earliestDeadline.includes(id)) ||
    (rowKey === "bids" && highlights.mostBids.includes(id));

  return (
    <section aria-label="Comparison">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex flex-wrap gap-2 text-xs">
          {ready.length >= 2 && !highlights.lowestCost.length && !highlights.earliestDeadline.length && !highlights.mostBids.length && (
            <span className="text-slate-500">No standout differences to highlight yet.</span>
          )}
          {highlights.lowestCost.length > 0 && (
            <span className={BADGE_CLS}>Lowest cost: {ready.filter((c) => highlights.lowestCost.includes(c.id)).map((c) => c.facts.title ?? `#${c.facts.shortId}`).join(", ")}</span>
          )}
          {highlights.earliestDeadline.length > 0 && (
            <span className={BADGE_CLS}>Earliest deadline: {ready.filter((c) => highlights.earliestDeadline.includes(c.id)).map((c) => c.facts.title ?? `#${c.facts.shortId}`).join(", ")}</span>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none">
          <input type="checkbox" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} className="w-4 h-4 accent-blue-600" />
          Show differences only
        </label>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm border-collapse" style={{ minWidth: `${180 + columns.length * 220}px` }}>
          <thead>
            <tr className="bg-slate-50">
              <th scope="col" className="sticky left-0 z-10 bg-slate-50 text-left p-3 w-44 text-xs font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200">Field</th>
              {columns.map((c) => (
                <th key={c.id} scope="col" className="text-left align-top p-3 border-b border-slate-200 border-l border-slate-100">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      {c.facts ? (
                        <>
                          <p className="font-bold text-slate-900 break-words">{c.facts.title ?? "Untitled tender"}</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {badgesFor(c.id, highlights).map((b) => <span key={b} className={BADGE_CLS}>{b}</span>)}
                          </div>
                          <Link to={`/tender/${c.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 mt-1">
                            View tender <RiExternalLinkLine className="w-3 h-3" />
                          </Link>
                        </>
                      ) : c.loading ? (
                        <p className="text-slate-500 font-medium">Loading…</p>
                      ) : (
                        <p className="text-red-600 font-medium">Tender unavailable</p>
                      )}
                    </div>
                    <button type="button" onClick={() => onRemove(c.id)} className="p-1 rounded hover:bg-slate-200 text-slate-500" aria-label="Remove from comparison">
                      <RiCloseLine className="w-4 h-4" />
                    </button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr><td colSpan={columns.length + 1} className="p-6 text-center text-slate-500">All compared fields are identical.</td></tr>
            ) : visible.map(({ row, differs }) => (
              <tr key={row.key} className="border-b border-slate-100 last:border-0">
                <th scope="row" className="sticky left-0 z-10 bg-white text-left align-top p-3 font-medium text-slate-600">
                  {row.label}
                  {differs && <span className="ml-2 inline-block w-1.5 h-1.5 rounded-full bg-amber-400 align-middle" title="Values differ" />}
                </th>
                {columns.map((c) => {
                  if (!c.facts) {
                    return (
                      <td key={c.id} className="p-3 align-top border-l border-slate-100 text-slate-400">
                        {c.loading ? "…" : MISSING}
                      </td>
                    );
                  }
                  const text = row.display(c.facts);
                  const missing = text === MISSING;
                  const hl = cellHighlight(row.key, c.id);
                  return (
                    <td key={c.id} className={`p-3 align-top border-l border-slate-100 ${hl ? "bg-emerald-50 font-semibold text-emerald-800" : missing ? "text-slate-400" : "text-slate-800"}`}>
                      {row.key === "status" && c.facts.status ? <StatusBadge status={c.facts.status} /> :
                        row.key === "description" ? <p className="whitespace-pre-line break-words max-w-xs">{text}</p> : text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {diffOnly && identicalCount > 0 && visible.length > 0 && (
        <p className="text-xs text-slate-500 mt-2">{identicalCount} identical field{identicalCount === 1 ? "" : "s"} hidden.</p>
      )}
    </section>
  );
};

// ─── Main component ───────────────────────────────────────────────────────────
const TenderComparison = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const ids = useMemo(() => parseIds(searchParams.get("ids")), [searchParams]);
  const [now, setNow] = useState(Date.now());

  // Keep "remaining time" fresh.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const setIds = (next) => {
    const p = new URLSearchParams(searchParams);
    if (next.length) p.set("ids", serializeIds(next));
    else p.delete("ids");
    setSearchParams(p, { replace: true });
  };

  const detailQueries = useQueries({
    queries: ids.map((id) => ({
      queryKey: tenderKeys.detail(id),
      queryFn: () => tenderdetails(id),
      select: (res) => res.data,
      retry: false,
    })),
  });
  const docQueries = useQueries({
    queries: ids.map((id) => ({
      queryKey: tenderKeys.document(id),
      queryFn: () => getTenderDocument(id),
      select: (res) => res.data ?? null,
      retry: false,
    })),
  });

  const columns = ids.map((id, i) => {
    const dq = detailQueries[i];
    const docq = docQueries[i];
    const tender = dq?.data;
    const facts = tender
      ? buildFacts(tender, { loaded: !!docq && !docq.isLoading, error: !!docq?.isError, doc: docq?.data ?? null }, now)
      : null;
    return { id, facts, loading: !!dq?.isLoading, error: dq?.error };
  });

  const failed = columns.filter((c) => !c.loading && !c.facts);
  const readyCount = columns.filter((c) => c.facts).length;

  const clearAll = () => setIds([]);

  return (
    <main className="content-area w-full py-8">
      <Link to="/explore-tools" className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 mb-4">
        <RiArrowLeftLine className="w-4 h-4" /> Explore Tools
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <h1 className="section-title flex items-center gap-2"><RiScalesLine className="w-7 h-7 text-blue-600" /> Tender Comparison</h1>
          <p className="section-sub mt-1 max-w-2xl">
            Select {MIN_COMPARE}–{MAX_COMPARE} tenders to compare side by side. Your selection is saved in the page URL, so you can refresh or share the link.
          </p>
        </div>
        {ids.length > 0 && (
          <button type="button" onClick={clearAll} className="btn-secondary btn-sm">Clear all</button>
        )}
      </div>

      {/* Selected chips */}
      <div className="flex flex-wrap items-center gap-2 mb-4" aria-live="polite">
        <span className="text-sm font-semibold text-slate-700">{ids.length} of {MAX_COMPARE} selected</span>
        {columns.map((c) => (
          <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 pl-3 pr-1 py-1 text-xs font-medium max-w-[16rem]">
            <span className="truncate">{c.facts?.title ?? (c.loading ? "Loading…" : `#${shortId(c.id)}`)}</span>
            <button type="button" onClick={() => setIds(removeId(ids, c.id))} className="p-0.5 rounded-full hover:bg-blue-100" aria-label="Remove">
              <RiCloseLine className="w-3.5 h-3.5" />
            </button>
          </span>
        ))}
        {ids.length >= MAX_COMPARE && <span className="text-xs text-amber-700">Maximum reached — remove one to add another.</span>}
      </div>

      <div className="space-y-6">
        <SearchPanel selectedIds={ids} onAdd={(id) => setIds(addId(ids, id))} onRemove={(id) => setIds(removeId(ids, id))} />

        {failed.length > 0 && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 space-y-1">
            {failed.map((c) => (
              <p key={c.id} className="flex items-center gap-2">
                <RiAlertLine className="w-4 h-4 flex-shrink-0" />
                <span className="flex-1">
                  Tender #{shortId(c.id)} could not be loaded: {errMessage(c.error, "it may have been deleted or you may not have access.")}
                </span>
                <button type="button" onClick={() => setIds(removeId(ids, c.id))} className="underline font-medium">Remove</button>
              </p>
            ))}
          </div>
        )}

        {ids.length === 0 ? (
          <div className="card p-10 text-center">
            <RiScalesLine className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="font-semibold text-slate-800">No tenders selected yet</p>
            <p className="text-sm text-slate-500 mt-1">Use the search above and press “Compare” on at least {MIN_COMPARE} tenders.</p>
          </div>
        ) : ids.length < MIN_COMPARE ? (
          <>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              Select at least {MIN_COMPARE} tenders to start comparing. {ids.length} selected so far.
            </div>
            {readyCount === 1 && <ComparisonTable columns={columns} onRemove={(id) => setIds(removeId(ids, id))} />}
          </>
        ) : (
          <ComparisonTable columns={columns} onRemove={(id) => setIds(removeId(ids, id))} />
        )}
      </div>
    </main>
  );
};

export default TenderComparison;
