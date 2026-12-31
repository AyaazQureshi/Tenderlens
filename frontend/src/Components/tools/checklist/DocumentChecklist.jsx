import React, { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueries, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  RiSearchLine, RiAlertLine, RiFileList3Line, RiPrinterLine, RiRefreshLine, RiSparklingLine,
  RiExternalLinkLine, RiDeleteBinLine, RiInformationLine,
} from "react-icons/ri";
import { useDebounce } from "../../../hooks/useDebounce";
import { getTenderList, tenderKeys as listKeys } from "../../../api";
import { getMyTender, tenderKeys as myKeys, tenderdetailsquery } from "../../../api/tender";
import {
  checklistKeys, updateChecklistItem, useChecklistQuery, useGenerateChecklist, useDeleteChecklistItem,
} from "../../../api/documentChecklist";
import StatusBadge from "../../ui/StatusBadge";
import Spinner from "../../ui/Spinner";
import { shortId, formatDateTime, toDate } from "../comparison/compareUtils";
import {
  STATUS_OPTIONS, REQUIREMENT_LABEL, groupByCategory, computeStats, sourceLabel, errMessage,
} from "./checklistUtils";

const LIST_STATUSES = ["open", "closed", "awarded"];
const REQ_STYLE = {
  mandatory: "bg-red-50 text-red-700 border-red-200",
  optional: "bg-slate-100 text-slate-600 border-slate-200",
  unclear: "bg-amber-50 text-amber-800 border-amber-200",
};
const STATUS_STYLE = {
  pending: "border-slate-300 bg-white",
  prepared: "border-emerald-300 bg-emerald-50",
  not_applicable: "border-slate-200 bg-slate-100 text-slate-500",
};

// ─── Tender picker ────────────────────────────────────────────────────────────
const TenderPicker = ({ selectedId, onSelect }) => {
  const [text, setText] = useState("");
  const q = useDebounce(text.trim(), 350);

  const listQueries = useQueries({
    queries: LIST_STATUSES.map((status) => {
      const params = { status, q: q || undefined, sort: "deadline", limit: 50, page: 1 };
      return { queryKey: listKeys.list(params), queryFn: () => getTenderList(params), select: (r) => r.data, keepPreviousData: true, retry: 1 };
    }),
  });
  // The user's own tenders (includes drafts, which are not in the public list).
  const mine = useQuery({ queryKey: myKeys.mine(), queryFn: getMyTender, select: (r) => r.data ?? [], retry: 1 });

  const tenders = useMemo(() => {
    const map = new Map();
    const needle = q.toLowerCase();
    [...(mine.data ?? []).filter((t) => !needle || String(t.title ?? "").toLowerCase().includes(needle)),
      ...listQueries.flatMap((x) => x.data?.tenders ?? [])].forEach((t) => { if (t?.id && !map.has(t.id)) map.set(t.id, t); });
    return [...map.values()];
  }, [listQueries, mine.data, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const loading = listQueries.some((x) => x.isLoading) || mine.isLoading;
  const allFailed = listQueries.every((x) => x.isError);

  return (
    <div className="card p-4 space-y-3">
      <h2 className="font-bold text-slate-900">1. Choose a tender</h2>
      <label className="relative block">
        <span className="sr-only">Search tenders</span>
        <RiSearchLine className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by title…" className="input pl-9 w-full" />
      </label>
      {loading && <div className="py-6 flex justify-center"><Spinner /></div>}
      {!loading && allFailed && <p role="alert" className="text-sm text-red-700">Could not load tenders. Please refresh and try again.</p>}
      {!loading && !allFailed && tenders.length === 0 && <p className="text-sm text-slate-500">No tenders match your search.</p>}
      <ul className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
        {tenders.map((t) => (
          <li key={t.id}>
            <button
              type="button" onClick={() => onSelect(t.id)} aria-pressed={t.id === selectedId}
              className={`w-full text-left p-3 rounded-lg border transition ${t.id === selectedId ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500" : "border-slate-100 bg-white hover:border-slate-300"}`}
            >
              <div className="flex items-start gap-2">
                <p className="font-semibold text-slate-900 text-sm flex-1 min-w-0 break-words">{t.title || "Untitled tender"}</p>
                <StatusBadge status={t.status} />
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                #{shortId(t.id)} · {t.companyName || t.owner?.name || "Organization not specified"}{t.category ? ` · ${t.category}` : ""}
              </p>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

// ─── One checklist row ────────────────────────────────────────────────────────
const ItemRow = ({ item, onPatch, onRemove, removing }) => {
  const [notes, setNotes] = useState(item.notes);
  const [showEvidence, setShowEvidence] = useState(false);
  const [saveError, setSaveError] = useState("");

  // keep the box in sync if the server copy changes (e.g. after regeneration)
  React.useEffect(() => { setNotes(item.notes); }, [item.notes]);

  const patch = async (p) => {
    setSaveError("");
    try { await onPatch(item.id, p); } catch (e) { setSaveError(errMessage(e, "Could not save. Please try again.")); }
  };

  return (
    <li className={`rounded-xl border p-3 sm:p-4 ${item.stale ? "border-dashed border-amber-300 bg-amber-50/40" : "border-slate-200 bg-white"}`}>
      <div className="flex flex-wrap items-start gap-2">
        <p className="font-semibold text-slate-900 flex-1 min-w-0 break-words">{item.name}</p>
        <span className={`text-xs rounded-full border px-2 py-0.5 font-medium ${REQ_STYLE[item.requirement] ?? REQ_STYLE.unclear}`}>
          {REQUIREMENT_LABEL[item.requirement] ?? REQUIREMENT_LABEL.unclear}
        </span>
      </div>
      <p className="text-sm text-slate-700 mt-1">{item.description}</p>
      <p className="text-xs text-slate-500 mt-1">
        Source: <strong className="text-slate-700">{sourceLabel(item)}</strong>
        {item.evidence && (
          <button type="button" onClick={() => setShowEvidence((v) => !v)} className="ml-2 text-blue-600 hover:text-blue-700 font-medium">
            {showEvidence ? "Hide tender text" : "Show tender text"}
          </button>
        )}
      </p>
      {showEvidence && item.evidence && (
        <blockquote className="mt-2 border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700 italic break-words">
          “{item.evidence}”
        </blockquote>
      )}

      {item.stale && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-amber-800">
          <RiAlertLine className="w-4 h-4" /> Not found in the current PDF. Your status and notes are kept.
          <button type="button" disabled={removing} onClick={() => onRemove(item)} className="btn-secondary btn-sm ml-auto">
            <RiDeleteBinLine className="w-4 h-4" /> Remove
          </button>
        </div>
      )}

      <div className="grid sm:grid-cols-[11rem_1fr] gap-3 mt-3">
        <label className="text-xs text-slate-600">
          Status
          <select
            value={item.status} onChange={(e) => patch({ status: e.target.value })}
            className={`input mt-1 w-full py-1.5 ${STATUS_STYLE[item.status]}`} aria-label={`Status for ${item.name}`}
          >
            {STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-600">
          Notes
          <textarea
            value={notes} rows={2} maxLength={2000} placeholder="Where the file is, who signs, expiry date…"
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => { if (notes !== item.notes) patch({ notes }); }}
            className="input mt-1 w-full py-1.5" aria-label={`Notes for ${item.name}`}
          />
        </label>
      </div>
      {saveError && <p role="alert" className="text-xs text-red-700 mt-2">{saveError}</p>}
    </li>
  );
};

// ─── Print-only view ──────────────────────────────────────────────────────────
const PrintView = ({ tender, data }) => {
  const { checklist } = data;
  const live = checklist.items.filter((i) => !i.stale);
  const stale = checklist.items.filter((i) => i.stale);
  const s = checklist.stats;
  const row = (i) => (
    <tr key={i.id} className="align-top">
      <td className="border border-slate-400 p-1.5 w-28">{STATUS_OPTIONS.find((o) => o.value === i.status)?.print}</td>
      <td className="border border-slate-400 p-1.5"><strong>{i.name}</strong><br />{i.description}{i.stale ? <><br /><em>Not found in the current PDF</em></> : null}</td>
      <td className="border border-slate-400 p-1.5 w-24">{i.requirement === "mandatory" ? "Mandatory" : i.requirement === "optional" ? "Optional" : "Not clearly stated"}</td>
      <td className="border border-slate-400 p-1.5 w-32">{sourceLabel(i)}</td>
      <td className="border border-slate-400 p-1.5 w-40">{i.notes}</td>
    </tr>
  );
  return (
    <div className="hidden print:block text-[11px] text-black">
      <h1 className="text-lg font-bold">Document checklist — {tender?.title || "Tender"}</h1>
      <p>Tender #{shortId(data.tenderId)}{tender?.companyName ? ` · ${tender.companyName}` : ""} · Printed {new Date().toLocaleDateString()}</p>
      <p className="mb-2">
        Total {s.total} · Prepared {s.prepared} · Pending {s.pending} · Not applicable {s.notApplicable} · Completion {s.completionPercent}%
        {checklist.sourceFileName ? ` · Source: ${checklist.sourceFileName}` : ""}
      </p>
      {checklist.needsRegeneration && <p className="font-bold">Note: the tender PDF has changed since this checklist was generated.</p>}
      {checklist.notes.map((n) => <p key={n}>Note: {n}</p>)}
      {groupByCategory(live).map((g) => (
        <div key={g.value} className="mt-3 break-inside-avoid">
          <h2 className="font-bold text-sm">{g.label}</h2>
          <table className="w-full border-collapse mt-1">
            <thead><tr className="bg-slate-200"><th className="border border-slate-400 p-1 text-left">Status</th><th className="border border-slate-400 p-1 text-left">Document</th><th className="border border-slate-400 p-1 text-left">Requirement</th><th className="border border-slate-400 p-1 text-left">Source</th><th className="border border-slate-400 p-1 text-left">Notes</th></tr></thead>
            <tbody>{g.items.map(row)}</tbody>
          </table>
        </div>
      ))}
      {stale.length > 0 && (
        <div className="mt-3">
          <h2 className="font-bold text-sm">No longer found in the current PDF</h2>
          <table className="w-full border-collapse mt-1"><tbody>{stale.map(row)}</tbody></table>
        </div>
      )}
      <p className="mt-3">Generated by TenderLens from the uploaded tender PDF. Verify every requirement against the original tender document before submitting.</p>
    </div>
  );
};

// ─── Checklist panel ──────────────────────────────────────────────────────────
const ChecklistPanel = ({ tenderId, tender }) => {
  const qc = useQueryClient();
  const query = useChecklistQuery(tenderId);
  const generate = useGenerateChecklist(tenderId);
  const remove = useDeleteChecklistItem(tenderId);
  const [genError, setGenError] = useState("");

  // Optimistic status/notes updates; roll back on failure.
  const patchMutation = useMutation({
    mutationFn: ({ itemId, patch }) => updateChecklistItem(tenderId, itemId, patch),
    onMutate: async ({ itemId, patch }) => {
      await qc.cancelQueries({ queryKey: checklistKeys.detail(tenderId) });
      const prev = qc.getQueryData(checklistKeys.detail(tenderId));
      if (prev?.data?.checklist) {
        const items = prev.data.checklist.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i));
        qc.setQueryData(checklistKeys.detail(tenderId), { ...prev, data: { ...prev.data, checklist: { ...prev.data.checklist, items, stats: computeStats(items) } } });
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(checklistKeys.detail(tenderId), ctx.prev); },
    onSettled: () => qc.invalidateQueries({ queryKey: checklistKeys.detail(tenderId) }),
  });
  const onPatch = (itemId, patch) => patchMutation.mutateAsync({ itemId, patch });

  const data = query.data;
  const doc = data?.document;
  const checklist = data?.checklist;
  const grouped = useMemo(() => (checklist ? groupByCategory(checklist.items.filter((i) => !i.stale)) : []), [checklist]);
  const stale = checklist ? checklist.items.filter((i) => i.stale) : [];

  const runGenerate = async () => {
    if (checklist && !window.confirm("Regenerate the checklist from the current PDF?\n\nYour statuses and notes are kept. New requirements are added, and items no longer found in the PDF are flagged — nothing is deleted automatically.")) return;
    setGenError("");
    try { await generate.mutateAsync(); } catch (e) { setGenError(errMessage(e, "Could not generate the checklist. Please try again.")); }
  };
  const onRemove = (item) => {
    if (window.confirm(`Remove “${item.name}” and its notes from your checklist? This cannot be undone.`)) remove.mutate(item.id);
  };

  const header = (
    <div>
      <div className="flex flex-wrap items-start gap-2">
        <h2 className="text-lg font-bold text-slate-900 flex-1 min-w-0 break-words">{tender?.title || "Selected tender"}</h2>
        {tender?.status && <StatusBadge status={tender.status} />}
      </div>
      <p className="text-sm text-slate-500 mt-1">
        #{shortId(tenderId)}{tender?.companyName ? ` · ${tender.companyName}` : ""}
      </p>
      <Link to={`/tender/${tenderId}`} className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 mt-1">
        View tender <RiExternalLinkLine className="w-3.5 h-3.5" />
      </Link>
    </div>
  );

  let body;
  if (query.isLoading) body = <div className="py-10 flex justify-center"><Spinner /></div>;
  else if (query.isError) body = <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{errMessage(query.error, "Could not load the checklist.")}</p>;
  else if (!doc) {
    body = (
      <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        <RiInformationLine className="w-4 h-4 inline mr-1 text-slate-500" />
        No PDF has been uploaded for this tender, so required documents cannot be extracted. Nothing is guessed — check the tender details or ask the issuing organization in the Q&amp;A section.
        {checklist && <p className="mt-2">Your saved checklist is shown below.</p>}
      </div>
    );
  } else if (doc.status === "processing") body = <div role="status" className="flex items-center gap-2 text-sm text-slate-600"><Spinner /> The tender PDF is still being processed…</div>;
  else if (doc.status === "failed") body = <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{doc.errorMessage || "The tender PDF could not be processed."}</p>;

  const canGenerate = doc?.status === "ready";

  return (
    <div className="space-y-4">
      <div className="card p-5 space-y-4 print:hidden">
        {header}
        {body}

        {canGenerate && !checklist && (
          <div className="rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 p-5 text-center space-y-3">
            <RiFileList3Line className="w-8 h-8 mx-auto text-blue-600" />
            <p className="text-sm text-slate-700">
              Extract the documents required by <strong>{doc.fileName}</strong> ({doc.pageCount} page{doc.pageCount === 1 ? "" : "s"}).
              Only requirements actually written in the PDF are listed, each with a page reference and the tender’s own wording.
            </p>
            <button type="button" onClick={runGenerate} disabled={generate.isLoading} className="btn-primary btn-md">
              {generate.isLoading ? <><Spinner /> Reading the tender…</> : <><RiSparklingLine className="w-4 h-4" /> Generate checklist</>}
            </button>
          </div>
        )}
        {genError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{genError}</p>}

        {checklist && (
          <>
            {/* summary */}
            <div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
                {[["Total", checklist.stats.total, "text-slate-900"], ["Prepared", checklist.stats.prepared, "text-emerald-700"], ["Pending", checklist.stats.pending, "text-amber-700"], ["Not applicable", checklist.stats.notApplicable, "text-slate-500"], ["Complete", `${checklist.stats.completionPercent}%`, "text-blue-700"]].map(([label, v, cls]) => (
                  <div key={label} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <p className={`text-2xl font-bold ${cls}`}>{v}</p>
                    <p className="text-xs text-slate-500">{label}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 h-2 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={checklist.stats.completionPercent} aria-label="Checklist completion">
                <div className="h-full bg-emerald-500 transition-all" style={{ width: `${checklist.stats.completionPercent}%` }} />
              </div>
              <p className="text-xs text-slate-500 mt-1">Completion = prepared ÷ (total − not applicable). Items no longer in the PDF are not counted.</p>
            </div>

            <div className="flex flex-wrap gap-2">
              {canGenerate && (
                <button type="button" onClick={runGenerate} disabled={generate.isLoading} className={checklist.needsRegeneration ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>
                  <RiRefreshLine className="w-4 h-4" /> {generate.isLoading ? "Regenerating…" : "Regenerate from current PDF"}
                </button>
              )}
              <button type="button" onClick={() => window.print()} className="btn-secondary btn-sm"><RiPrinterLine className="w-4 h-4" /> Print checklist</button>
            </div>

            {checklist.needsRegeneration && (
              <p role="alert" className="text-sm rounded-lg border border-amber-300 bg-amber-50 text-amber-900 p-3">
                <RiAlertLine className="w-4 h-4 inline mr-1" />
                The tender PDF has changed since this checklist was generated. Regenerate to compare it with the new file — your statuses and notes will be kept.
              </p>
            )}
            {checklist.documentRemoved && (
              <p className="text-sm rounded-lg border border-amber-300 bg-amber-50 text-amber-900 p-3">The tender PDF is no longer available. Your saved checklist is kept as it was.</p>
            )}
            {checklist.notes.map((n) => (
              <p key={n} className="text-xs rounded-lg border border-blue-200 bg-blue-50 text-blue-900 p-3"><RiInformationLine className="w-4 h-4 inline mr-1" />{n}</p>
            ))}
            <p className="text-xs text-slate-500">
              Generated {toDate(checklist.generatedAt) ? formatDateTime(checklist.generatedAt) : ""}{checklist.sourceFileName ? ` from ${checklist.sourceFileName}` : ""}.
              Descriptions are AI-written summaries of the quoted tender text — always confirm against the original PDF. Page numbers show where the passage was found.
              Your progress is saved to your account for this tender.
            </p>
          </>
        )}
      </div>

      {checklist && checklist.items.filter((i) => !i.stale).length === 0 && (
        <div role="status" className="card p-5 text-sm text-slate-700 print:hidden">
          <RiInformationLine className="w-4 h-4 inline mr-1 text-slate-500" />
          No required documents could be identified in this tender’s PDF text. Nothing has been assumed — read the tender document or ask the issuing organization.
        </div>
      )}

      {grouped.map((g) => (
        <section key={g.value} className="card p-5 print:hidden" aria-labelledby={`cat-${g.value}`}>
          <h3 id={`cat-${g.value}`} className="font-bold text-slate-900 mb-3">{g.label} <span className="text-sm font-normal text-slate-500">({g.items.length})</span></h3>
          <ul className="space-y-3">
            {g.items.map((i) => <ItemRow key={i.id} item={i} onPatch={onPatch} onRemove={onRemove} removing={remove.isLoading} />)}
          </ul>
        </section>
      ))}

      {stale.length > 0 && (
        <section className="card p-5 print:hidden" aria-labelledby="cat-stale">
          <h3 id="cat-stale" className="font-bold text-slate-900 mb-1">No longer found in the current PDF <span className="text-sm font-normal text-slate-500">({stale.length})</span></h3>
          <p className="text-xs text-slate-500 mb-3">These were in an earlier version of the checklist. They are kept (with your progress) until you remove them.</p>
          <ul className="space-y-3">
            {stale.map((i) => <ItemRow key={i.id} item={i} onPatch={onPatch} onRemove={onRemove} removing={remove.isLoading} />)}
          </ul>
        </section>
      )}

      {checklist && <PrintView tender={tender} data={data} />}
    </div>
  );
};

// ─── Main ─────────────────────────────────────────────────────────────────────
const DocumentChecklist = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get("tender") || "";

  const select = (id) => {
    const p = new URLSearchParams(searchParams);
    p.set("tender", id);
    setSearchParams(p, { replace: true });
  };

  const detail = tenderdetailsquery(selectedId);
  const tender = detail.data ?? null;

  return (
    <main className="content-area w-full py-8 print:py-0">
      <div className="mb-6 print:hidden">
        <Link to="/explore-tools" className="text-sm font-medium text-blue-600 hover:text-blue-700">← Explore Tools</Link>
        <h1 className="section-title mt-2 text-3xl flex items-center gap-2"><RiFileList3Line className="w-7 h-7 text-blue-600" /> Document Checklist</h1>
        <p className="section-sub mt-1 max-w-3xl">
          Pick a tender and get the list of documents its PDF requires, then track what you have prepared. Requirements come only from the uploaded tender PDF — nothing is invented.
        </p>
      </div>
      <div className="grid lg:grid-cols-[22rem_1fr] gap-6 items-start">
        <div className="print:hidden"><TenderPicker selectedId={selectedId} onSelect={select} /></div>
        <div>
          {selectedId
            ? <ChecklistPanel key={selectedId} tenderId={selectedId} tender={tender} />
            : <div className="card p-8 text-center text-slate-500 print:hidden">Select a tender to see its document checklist.</div>}
        </div>
      </div>
    </main>
  );
};

export default DocumentChecklist;
