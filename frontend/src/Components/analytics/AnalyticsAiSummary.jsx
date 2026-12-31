import React, { useEffect, useRef } from "react";
import { RiSparklingLine, RiRefreshLine } from "react-icons/ri";
import { useAnalyticsAiSummaryMutation } from "../../api/analytics";
import { errMsg } from "./format";

/**
 * Optional AI narrative. It is requested only on click (each request costs an LLM call) and is
 * completely independent of the dashboard data: if it fails, nothing else on the page changes.
 */
const AnalyticsAiSummary = ({ params, paramsKey, aiAvailable, disabled }) => {
  const mutation = useAnalyticsAiSummaryMutation();
  const generatedFor = useRef(null);

  // A summary describes one filter set; drop it when the filters change instead of showing stale text.
  useEffect(() => {
    if (generatedFor.current !== null && generatedFor.current !== paramsKey) {
      mutation.reset();
      generatedFor.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey]);

  const run = (refresh = false) => {
    generatedFor.current = paramsKey;
    mutation.mutate({ params, refresh });
  };

  const data = mutation.data?.data;

  return (
    <section className="card p-4" aria-live="polite">
      <div className="flex items-start gap-2">
        <RiSparklingLine className="w-5 h-5 text-emerald-600 mt-0.5" />
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold text-slate-800 text-sm">AI analytics summary</h2>
          <p className="text-xs text-slate-400">
            A plain-language reading of the numbers on this page. It only sees the aggregated figures, not individual tenders.
          </p>
        </div>
        {aiAvailable && (
          <button type="button" onClick={() => run(Boolean(data))} disabled={disabled || mutation.isLoading}
            className="btn-secondary btn-sm flex items-center gap-1.5 flex-shrink-0">
            <RiRefreshLine className={`w-3.5 h-3.5 ${mutation.isLoading ? "animate-spin" : ""}`} />
            {data ? "Regenerate" : "Generate summary"}
          </button>
        )}
      </div>

      <div className="mt-3">
        {!aiAvailable ? (
          <p className="text-sm text-slate-400">AI is not configured on this server. Everything else on this page still works.</p>
        ) : mutation.isLoading ? (
          <div className="space-y-2 animate-pulse" aria-busy="true">
            <div className="h-4 rounded bg-slate-100 w-11/12" /><div className="h-4 rounded bg-slate-100 w-9/12" /><div className="h-4 rounded bg-slate-100 w-10/12" />
          </div>
        ) : mutation.isError ? (
          <p className="text-sm text-red-500" role="alert">{errMsg(mutation.error, "The AI summary is unavailable right now. The dashboard is unaffected.")}</p>
        ) : data ? (
          <div>
            {data.summary && <p className="text-sm text-slate-700">{data.summary}</p>}
            {data.observations.length > 0 && (
              <ul className="list-disc pl-5 mt-2 text-sm text-slate-600 space-y-1">
                {data.observations.map((o, i) => <li key={i}>{o}</li>)}
              </ul>
            )}
            <p className="text-[11px] text-slate-400 mt-3">
              AI-generated from the aggregates above; it can make mistakes, so check important figures against the charts and tables.
            </p>
          </div>
        ) : (
          <p className="text-sm text-slate-400">Click “Generate summary” to describe the current selection.</p>
        )}
      </div>
    </section>
  );
};

export default AnalyticsAiSummary;
