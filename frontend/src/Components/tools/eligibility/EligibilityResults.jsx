import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { RiAlertLine, RiInformationLine, RiFileList3Line } from "react-icons/ri";
import { STATUS_META, RESULT_META, STRENGTH_LABEL, STRENGTH_CLS, sortItems, sourceLabel } from "./eligibilityUtils";

const StatusPill = ({ status }) => {
  const m = STATUS_META[status];
  return (
    <span className={`badge ${m.cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} /> {m.label}
    </span>
  );
};

const Row = ({ item }) => {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-start gap-2">
        <p className="font-semibold text-slate-900 flex-1 min-w-0 break-words">{item.title}</p>
        <span className={`text-xs rounded-full border px-2 py-0.5 font-medium ${STRENGTH_CLS[item.strength]}`}>{STRENGTH_LABEL[item.strength]}</span>
        <StatusPill status={item.status} />
      </div>
      <dl className="mt-2 grid sm:grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <div><dt className="inline text-slate-500">Tender asks: </dt><dd className="inline text-slate-800">{item.required}</dd></div>
        <div><dt className="inline text-slate-500">You declared: </dt><dd className="inline text-slate-800">{item.provided ?? "Nothing entered"}</dd></div>
      </dl>
      <p className="text-sm text-slate-700 mt-1.5">{item.reason}</p>
      <p className="text-xs text-slate-500 mt-1.5">
        Source: <strong className="text-slate-700">{sourceLabel(item)}</strong>
        <button type="button" onClick={() => setOpen((v) => !v)} className="ml-2 text-blue-600 hover:text-blue-700 font-medium">
          {open ? "Hide tender text" : "Show tender text"}
        </button>
      </p>
      {open && (
        <blockquote className="mt-2 border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700 italic break-words">“{item.evidence}”</blockquote>
      )}
    </li>
  );
};

const FILTERS = [["all", "All"], ["not_eligible", "Not Eligible"], ["needs_verification", "Needs Verification"], ["eligible", "Eligible"]];

const EligibilityResults = ({ data, dirty }) => {
  const { evaluation, requirementSet, tender } = data;
  const [filter, setFilter] = useState("all");
  const items = useMemo(() => sortItems(evaluation?.items ?? []), [evaluation]);
  const shown = filter === "all" ? items : items.filter((i) => i.status === filter);
  if (!evaluation) return null;
  const { summary, missingDocuments } = evaluation;
  const meta = RESULT_META[summary.result];

  return (
    <section className="card p-5 space-y-4" aria-label="Eligibility result">
      <h2 className="font-bold text-slate-900">Eligibility result</h2>

      {dirty && (
        <p role="status" className="text-sm rounded-lg border border-amber-300 bg-amber-50 text-amber-900 p-3">
          <RiAlertLine className="w-4 h-4 inline mr-1" /> You have unsaved changes. This result reflects your last saved details — save to update it.
        </p>
      )}
      {requirementSet?.needsRefresh && (
        <p role="alert" className="text-sm rounded-lg border border-amber-300 bg-amber-50 text-amber-900 p-3">
          <RiAlertLine className="w-4 h-4 inline mr-1" /> The tender PDF has changed since its conditions were extracted. Re-extract them to compare against the new file.
        </p>
      )}

      <div className={`rounded-xl border-2 p-4 ${meta.cls}`}>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-2xl font-extrabold flex-1 min-w-0">{meta.label}</p>
          {summary.result !== "undetermined" && <p className="text-3xl font-extrabold tabular-nums">{summary.score}<span className="text-base font-semibold">/100</span></p>}
        </div>
        <p className="text-sm mt-1">{meta.text}</p>
        {summary.result !== "undetermined" && (
          <div className="mt-3 h-2 rounded-full bg-white/70 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={summary.score} aria-label="Eligibility score">
            <div className={`h-full ${meta.bar} transition-all`} style={{ width: `${summary.score}%` }} />
          </div>
        )}
      </div>
      <p className="text-xs text-slate-500">
        Score = weight of verified-eligible conditions ÷ total weight (mandatory 3, not clearly stated 2, optional 1). Conditions that need verification score 0 — nothing is assumed.
        Results are based on the details you declared and on conditions read from the tender PDF; confirm both against the original documents before bidding.
      </p>

      <div className="grid grid-cols-3 gap-3 text-center">
        {[["Eligible", summary.counts.eligible, "text-emerald-700"], ["Not Eligible", summary.counts.notEligible, "text-red-700"], ["Needs Verification", summary.counts.needsVerification, "text-amber-700"]].map(([l, v, c]) => (
          <div key={l} className="rounded-lg border border-slate-100 bg-slate-50 p-3"><p className={`text-2xl font-bold ${c}`}>{v}</p><p className="text-xs text-slate-500">{l}</p></div>
        ))}
      </div>

      {requirementSet?.notes?.map((n) => (
        <p key={n} className="text-xs rounded-lg border border-blue-200 bg-blue-50 text-blue-900 p-3"><RiInformationLine className="w-4 h-4 inline mr-1" />{n}</p>
      ))}

      {items.length > 0 && (
        <>
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter requirements">
            {FILTERS.map(([v, l]) => (
              <button key={v} type="button" role="tab" aria-selected={filter === v} onClick={() => setFilter(v)}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition ${filter === v ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>
                {l}{v !== "all" ? ` (${items.filter((i) => i.status === v).length})` : ` (${items.length})`}
              </button>
            ))}
          </div>
          <ul className="space-y-3">{shown.map((i) => <Row key={i.key} item={i} />)}</ul>
        </>
      )}

      <div>
        <h3 className="font-semibold text-slate-900 mb-1">Missing documents</h3>
        {missingDocuments.length === 0 ? (
          <p className="text-sm text-slate-500">{items.length === 0 ? "No conditions were read from the tender, so no documents could be derived." : "Every proof document implied by the conditions above is marked as ready."}</p>
        ) : (
          <ul className="space-y-1.5">
            {missingDocuments.map((d) => (
              <li key={d.value} className="text-sm rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
                <span className="font-medium text-slate-900">{d.label}</span>
                <span className="text-slate-500"> — needed for: {d.requiredFor.join("; ")}</span>
              </li>
            ))}
          </ul>
        )}
        <Link to={`/explore-tools/document-checklist?tender=${tender.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 mt-2">
          <RiFileList3Line className="w-4 h-4" /> Full list of documents the tender requires
        </Link>
      </div>
    </section>
  );
};

export default EligibilityResults;
