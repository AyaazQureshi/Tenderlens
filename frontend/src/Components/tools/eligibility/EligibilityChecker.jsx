import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  RiSearchLine, RiShieldCheckLine, RiExternalLinkLine, RiInformationLine, RiSparklingLine, RiRefreshLine, RiSaveLine, RiDeleteBinLine, RiFilePdf2Line,
} from "react-icons/ri";
import { useDebounce } from "../../../hooks/useDebounce";
import { getTenderList, tenderKeys as listKeys } from "../../../api";
import { getMyTender, tenderKeys as myKeys } from "../../../api/tender";
import { useEligibilityQuery, useExtractRequirements, useSaveEligibility, useDeleteEligibility } from "../../../api/eligibility";
import StatusBadge from "../../ui/StatusBadge";
import Spinner from "../../ui/Spinner";
import { shortId, formatDateTime, toDate } from "../comparison/compareUtils";
import ProfileForm from "./ProfileForm";
import EligibilityResults from "./EligibilityResults";
import SavedAssessments from "./SavedAssessments";
import { formFromProfile, profileFromForm, validateForm, formatLakhText, errMessage } from "./eligibilityUtils";

const LIST_STATUSES = ["open", "closed", "awarded"];
const toastOpts = { position: "top-center", autoClose: 3500, hideProgressBar: true, theme: "light" };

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
      <ul className="space-y-2 max-h-[40vh] overflow-y-auto pr-1">
        {tenders.map((t) => (
          <li key={t.id}>
            <button type="button" onClick={() => onSelect(t.id)} aria-pressed={t.id === selectedId}
              className={`w-full text-left p-3 rounded-lg border transition ${t.id === selectedId ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500" : "border-slate-100 bg-white hover:border-slate-300"}`}>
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

// ─── Tender facts + PDF + requirement extraction ──────────────────────────────
const TenderCard = ({ data, extract, onExtract, extractError }) => {
  const { tender, document: doc, requirementSet: rs } = data;
  const size = doc ? `${Math.max(1, Math.round(doc.sizeBytes / 1024))} KB` : null;
  const deadline = tender.deadline && toDate(tender.deadline) ? formatDateTime(tender.deadline) : "Not specified";
  const canExtract = doc?.status === "ready";

  return (
    <section className="card p-5 space-y-4" aria-label="Tender details">
      <div>
        <div className="flex flex-wrap items-start gap-2">
          <h2 className="text-lg font-bold text-slate-900 flex-1 min-w-0 break-words">{tender.title}</h2>
          {tender.status && <StatusBadge status={tender.status} />}
        </div>
        <p className="text-sm text-slate-500 mt-1">#{shortId(tender.id)}{tender.companyName ? ` · ${tender.companyName}` : ""}</p>
        <Link to={`/tender/${tender.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 mt-1">
          View tender <RiExternalLinkLine className="w-3.5 h-3.5" />
        </Link>
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        {[["Category", tender.category], ["State", tender.state], ["Tender cost", tender.cost != null ? formatLakhText(tender.cost) : null], ["Bid deadline", deadline]].map(([k, v]) => (
          <div key={k}><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{k}</dt><dd className="mt-0.5 text-slate-900 break-words">{v || "—"}</dd></div>
        ))}
      </dl>
      {tender.description && <p className="text-sm text-slate-600 line-clamp-3 break-words">{tender.description}</p>}

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
        <p className="text-sm font-semibold text-slate-800 flex items-center gap-1.5"><RiFilePdf2Line className="w-4 h-4 text-red-500" /> Tender document</p>
        {!doc && (
          <p role="status" className="text-sm text-slate-700"><RiInformationLine className="w-4 h-4 inline mr-1 text-slate-500" />
            No PDF has been uploaded for this tender, so its eligibility conditions cannot be read. Nothing is guessed — check the tender details or ask the issuing organization in the Q&amp;A section.</p>
        )}
        {doc?.status === "processing" && <p role="status" className="flex items-center gap-2 text-sm text-slate-600"><Spinner /> The tender PDF is still being processed…</p>}
        {doc?.status === "failed" && <p role="alert" className="text-sm text-red-700">{doc.errorMessage || "The tender PDF could not be processed."}</p>}
        {doc?.status === "ready" && (
          <p className="text-sm text-slate-700 break-words">{doc.fileName} · {doc.pageCount} page{doc.pageCount === 1 ? "" : "s"} · {size}</p>
        )}

        {canExtract && !rs && (
          <div className="pt-1 space-y-2">
            <p className="text-sm text-slate-700">Read the eligibility conditions from this PDF. Only conditions written in the document are listed, each with its page and clause.</p>
            <button type="button" onClick={onExtract} disabled={extract.isLoading} className="btn-primary btn-md">
              {extract.isLoading ? <><Spinner /> Reading the tender…</> : <><RiSparklingLine className="w-4 h-4" /> Extract eligibility requirements</>}
            </button>
          </div>
        )}
        {rs && (
          <div className="pt-1 flex flex-wrap items-center gap-2 text-sm text-slate-700">
            <span><strong>{rs.count}</strong> condition{rs.count === 1 ? "" : "s"} read from {rs.sourceFileName ?? "the PDF"} on {formatDateTime(rs.extractedAt)}.</span>
            {canExtract && (
              <button type="button" onClick={onExtract} disabled={extract.isLoading} className={rs.needsRefresh ? "btn-primary btn-sm" : "btn-secondary btn-sm"}>
                <RiRefreshLine className="w-4 h-4" /> {extract.isLoading ? "Re-reading…" : "Re-extract from current PDF"}
              </button>
            )}
            {rs.documentRemoved && <span className="text-amber-800">The PDF is no longer available; the earlier extraction is kept.</span>}
          </div>
        )}
        {extractError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{extractError}</p>}
      </div>
    </section>
  );
};

// ─── Panel for one tender ─────────────────────────────────────────────────────
const EligibilityPanel = ({ tenderId }) => {
  const query = useEligibilityQuery(tenderId);
  const extract = useExtractRequirements(tenderId);
  const save = useSaveEligibility(tenderId);
  const del = useDeleteEligibility(tenderId);
  const [form, setForm] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [tried, setTried] = useState(false);
  const [extractError, setExtractError] = useState("");

  const data = query.data;
  useEffect(() => {
    if (data && form === null) setForm(formFromProfile(data.assessment?.profile, data.defaults.companyName));
  }, [data, form]);

  const update = (updater) => { setForm(updater); setDirty(true); };
  const errors = useMemo(() => (tried && form ? validateForm(form).errors : {}), [tried, form]);

  const runExtract = async () => {
    if (data?.requirementSet && !window.confirm("Re-extract the eligibility conditions from the current PDF?\n\nYour saved details are kept; your result is recalculated against the new conditions.")) return;
    setExtractError("");
    try { await extract.mutateAsync(); } catch (e) { setExtractError(errMessage(e, "Could not read the tender. Please try again.")); }
  };

  const onSave = async (e) => {
    e.preventDefault();
    setTried(true);
    const v = validateForm(form);
    if (!v.valid) { toast.error("Please fix the highlighted fields", toastOpts); return; }
    try {
      await save.mutateAsync(profileFromForm(form));
      setDirty(false);
      toast.success(data?.requirementSet ? "Assessment saved" : "Details saved — extract the tender's requirements to see your result", toastOpts);
    } catch (err) {
      toast.error(errMessage(err, "Could not save your assessment"), toastOpts);
    }
  };

  const onDelete = async () => {
    if (!window.confirm("Delete your saved assessment for this tender? This cannot be undone.")) return;
    try {
      await del.mutateAsync();
      setForm(null); setDirty(false); setTried(false);
      toast.success("Assessment deleted", toastOpts);
    } catch (err) {
      toast.error(errMessage(err, "Could not delete the assessment"), toastOpts);
    }
  };

  if (query.isLoading || (data && form === null)) return <div className="py-12 flex justify-center"><Spinner /></div>;
  if (query.isError) return <p role="alert" className="card p-4 text-sm text-red-700">{errMessage(query.error, "Could not load this tender.")}</p>;

  const needsExtract = !data.requirementSet;
  return (
    <div className="space-y-4">
      <TenderCard data={data} extract={extract} onExtract={runExtract} extractError={extractError} />

      <form onSubmit={onSave} noValidate className="card p-5 space-y-5" aria-label="Your company details">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-bold text-slate-900 flex-1">2. Your company details</h2>
          {data.assessment && <span className="text-xs text-slate-500">Saved {formatDateTime(data.assessment.updatedAt)}</span>}
        </div>
        <p className="text-xs text-slate-500">
          Enter only what is true. Anything you leave blank is treated as unknown and shown as <strong>Needs Verification</strong> — it is never assumed to meet a condition.
        </p>
        <ProfileForm form={form} setForm={update} errors={errors} documentTypes={data.documentTypes} />
        {needsExtract && data.document?.status === "ready" && (
          <p className="text-xs rounded-lg border border-blue-200 bg-blue-50 text-blue-900 p-3"><RiInformationLine className="w-4 h-4 inline mr-1" />Extract the tender's eligibility requirements above to see your result. You can save your details now.</p>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          {data.assessment && (
            <button type="button" onClick={onDelete} disabled={del.isLoading} className="btn-secondary btn-md text-red-600"><RiDeleteBinLine className="w-4 h-4" /> Delete assessment</button>
          )}
          <button type="submit" disabled={save.isLoading} className="btn-primary btn-md">
            {save.isLoading ? <Spinner /> : needsExtract ? <RiSaveLine className="w-4 h-4" /> : <RiShieldCheckLine className="w-4 h-4" />}
            {needsExtract ? "Save details" : data.assessment ? "Save & re-check eligibility" : "Check eligibility & save"}
          </button>
        </div>
      </form>

      <EligibilityResults data={data} dirty={dirty} />
    </div>
  );
};

// ─── Main ─────────────────────────────────────────────────────────────────────
const EligibilityChecker = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get("tender") || "";
  const select = (id) => {
    const p = new URLSearchParams(searchParams);
    p.set("tender", id);
    setSearchParams(p, { replace: true });
  };

  return (
    <main className="content-area w-full py-8">
      <div className="mb-6">
        <Link to="/explore-tools" className="text-sm font-medium text-blue-600 hover:text-blue-700">← Explore Tools</Link>
        <h1 className="section-title mt-2 text-3xl flex items-center gap-2"><RiShieldCheckLine className="w-7 h-7 text-blue-600" /> Tender Eligibility Checker</h1>
        <p className="section-sub mt-1 max-w-3xl">
          Pick a tender, enter your company details, and compare them with the eligibility conditions written in the tender PDF. Where something is missing or unclear, the result says “Needs Verification” instead of guessing.
        </p>
      </div>
      <div className="grid lg:grid-cols-[22rem_1fr] gap-6 items-start">
        <div className="space-y-4">
          <TenderPicker selectedId={selectedId} onSelect={select} />
          <SavedAssessments selectedId={selectedId} onSelect={select} />
        </div>
        <div>
          {selectedId
            ? <EligibilityPanel key={selectedId} tenderId={selectedId} />
            : <div className="card p-8 text-center text-slate-500">Select a tender, or open one of your saved assessments.</div>}
        </div>
      </div>
    </main>
  );
};

export default EligibilityChecker;
