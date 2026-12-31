import React from "react";
import { useSavedAssessmentsQuery } from "../../../api/eligibility";
import Spinner from "../../ui/Spinner";
import { RESULT_META } from "./eligibilityUtils";

const SavedAssessments = ({ selectedId, onSelect }) => {
  const { data, isLoading, isError } = useSavedAssessmentsQuery();
  return (
    <div className="card p-4 space-y-3">
      <h2 className="font-bold text-slate-900">My saved assessments</h2>
      {isLoading && <div className="py-4 flex justify-center"><Spinner /></div>}
      {isError && <p role="alert" className="text-sm text-red-700">Could not load your saved assessments.</p>}
      {!isLoading && !isError && (data ?? []).length === 0 && <p className="text-sm text-slate-500">Nothing saved yet. Your assessments appear here so you can revisit and edit them.</p>}
      <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
        {(data ?? []).map((a) => {
          const meta = a.result ? RESULT_META[a.result] : null;
          return (
            <li key={a.id}>
              <button type="button" onClick={() => onSelect(a.tenderId)} aria-pressed={a.tenderId === selectedId}
                className={`w-full text-left p-3 rounded-lg border transition ${a.tenderId === selectedId ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500" : "border-slate-100 bg-white hover:border-slate-300"}`}>
                <p className="font-semibold text-slate-900 text-sm break-words">{a.tender?.title ?? "Tender"}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {meta ? <><strong>{meta.label}</strong> · {a.score}/100</> : "Profile saved · not scored yet"} · {new Date(a.updatedAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                </p>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default SavedAssessments;
