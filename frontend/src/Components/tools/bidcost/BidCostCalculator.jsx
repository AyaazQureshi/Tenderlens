import React, { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueries, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  RiSearchLine, RiAlertLine, RiCalculatorLine, RiExternalLinkLine, RiInformationLine, RiRestartLine,
  RiSaveLine, RiFileCopyLine, RiDeleteBinLine, RiEditLine, RiCheckLine, RiErrorWarningLine,
} from "react-icons/ri";
import { useDebounce } from "../../../hooks/useDebounce";
import { getTenderList, tenderKeys as listKeys } from "../../../api";
import { getMyTender, tenderKeys as myKeys, tenderdetailsquery } from "../../../api/tender";
import {
  bidCostKeys, createScenario, updateScenario, duplicateScenario, deleteScenario, useScenariosQuery,
} from "../../../api/bidCost";
import StatusBadge from "../../ui/StatusBadge";
import Spinner from "../../ui/Spinner";
import { shortId, formatDateTime, toDate } from "../comparison/compareUtils";
import {
  COST_FIELDS, PERCENT_FIELDS, FORMULAS, MAX_NAME_LENGTH, MAX_NOTES_LENGTH, MISSING,
  emptyForm, parseForm, validateName, calculate, reservePriceOf, compareWithReserve,
  formatLakh, formatRupees, formatPercent, formFromInputs, payloadFromForm, isDirty, errMessage,
} from "./bidCostUtils";

const LIST_STATUSES = ["open", "closed", "awarded"];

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

// ─── One numeric input ────────────────────────────────────────────────────────
const NumberField = ({ field, value, error, unit, onChange }) => {
  const id = `bc-${field.key}`;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">{field.label}</label>
      <div className="relative mt-1">
        <input
          id={id} type="text" inputMode="decimal" autoComplete="off" value={value}
          placeholder="Not entered"
          onChange={(e) => onChange(field.key, e.target.value)}
          aria-invalid={error ? "true" : "false"} aria-describedby={`${id}-help`}
          className={`input w-full pr-12 ${error ? "input-error" : ""}`}
        />
        <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">{unit}</span>
      </div>
      <p id={`${id}-help`} role={error ? "alert" : undefined} className={`text-xs mt-1 ${error ? "text-red-700" : "text-slate-500"}`}>
        {error || field.hint}
      </p>
    </div>
  );
};

// ─── Tender facts + reserve price ─────────────────────────────────────────────
const TenderFacts = ({ tenderId, tender, loading, error }) => {
  const reserve = reservePriceOf(tender);
  return (
    <div className="card p-5 space-y-3">
      {loading && <div className="flex items-center gap-2 text-sm text-slate-600"><Spinner /> Loading tender details…</div>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errMessage(error, "Could not load this tender.")}</p>}
      {tender && (
        <>
          <div className="flex flex-wrap items-start gap-2">
            <h2 className="text-lg font-bold text-slate-900 flex-1 min-w-0 break-words">{tender.title || "Untitled tender"}</h2>
            <StatusBadge status={tender.status} />
          </div>
          <p className="text-sm text-slate-500">
            #{shortId(tenderId)}{tender.companyName || tender.owner?.name ? ` · ${tender.companyName || tender.owner?.name}` : ""}
            {tender.category ? ` · ${tender.category}` : ""}{tender.state ? ` · ${tender.state}` : ""}
          </p>
          <dl className="grid sm:grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <dt className="text-xs text-slate-500">Tender cost / reserve price (from tender record)</dt>
              <dd className="text-lg font-bold text-slate-900">{reserve !== null ? formatLakh(reserve) : "Not recorded"}</dd>
              {reserve !== null && <dd className="text-xs text-slate-500">{formatRupees(reserve)}</dd>}
            </div>
            <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
              <dt className="text-xs text-slate-500">Submission deadline</dt>
              <dd className="text-sm font-semibold text-slate-900">{toDate(tender.deadline) ? formatDateTime(tender.deadline) : "Not provided"}</dd>
            </div>
          </dl>
          <p className="text-xs text-slate-500">
            <RiInformationLine className="w-3.5 h-3.5 inline mr-1" />
            {reserve !== null
              ? "TenderLens keeps one cost figure per tender (in ₹ lakhs). It does not record whether that figure is a reserve price or an estimate, or whether it includes GST — confirm in the tender document."
              : "This tender has no usable cost on record, so your bid cannot be compared with a reserve price. Nothing has been assumed."}
          </p>
          <Link to={`/tender/${tenderId}`} className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700">
            View tender <RiExternalLinkLine className="w-3.5 h-3.5" />
          </Link>
        </>
      )}
    </div>
  );
};

// ─── Cost breakdown ───────────────────────────────────────────────────────────
const SEGMENTS = [
  { key: "directCost", label: "Direct cost", bar: "bg-slate-500" },
  { key: "overheadAmount", label: "Overhead", bar: "bg-amber-500" },
  { key: "profitAmount", label: "Profit", bar: "bg-emerald-500" },
  { key: "gstAmount", label: "GST", bar: "bg-blue-500" },
];

const Row = ({ label, value, note, strong, indent }) => (
  <tr className={strong ? "bg-slate-50 font-bold text-slate-900" : "text-slate-700"}>
    <th scope="row" className={`text-left py-2 pr-3 font-medium ${indent ? "pl-4" : ""}`}>
      {label}
      {note && <span className="block text-xs font-normal text-slate-500">{note}</span>}
    </th>
    <td className="py-2 text-right whitespace-nowrap">{value}</td>
  </tr>
);

const Breakdown = ({ calc, reserveCmp }) => {
  const total = calc.finalBid;
  const pct = (n) => (total > 0 ? (n / total) * 100 : 0);
  const money = (n) => (
    <>
      <span className="block">{formatLakh(n)}</span>
      <span className="block text-xs font-normal text-slate-500">{formatRupees(n)}</span>
    </>
  );
  const notEntered = (flag, text) => (flag ? null : `${text} not entered — counted as 0`);

  return (
    <div className="card p-5 space-y-4" aria-live="polite">
      <h3 className="font-bold text-slate-900">3. Cost breakdown</h3>

      {!calc.hasCosts && (
        <p role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          <RiInformationLine className="w-4 h-4 inline mr-1 text-slate-500" />
          Enter at least one cost above to see the calculation.
        </p>
      )}

      {total > 0 && (
        <div>
          <div className="flex h-3 rounded-full overflow-hidden bg-slate-100" role="img" aria-label={`Share of final bid: ${SEGMENTS.map((s) => `${s.label} ${pct(calc[s.key]).toFixed(1)}%`).join(", ")}`}>
            {SEGMENTS.map((s) => (calc[s.key] > 0 ? <div key={s.key} className={s.bar} style={{ width: `${pct(calc[s.key])}%` }} /> : null))}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-slate-600">
            {SEGMENTS.filter((s) => calc[s.key] > 0).map((s) => (
              <li key={s.key} className="inline-flex items-center gap-1"><span className={`inline-block w-2.5 h-2.5 rounded-sm ${s.bar}`} />{s.label} {pct(calc[s.key]).toFixed(1)}%</li>
            ))}
          </ul>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Bid cost breakdown in ₹ lakhs</caption>
          <tbody className="divide-y divide-slate-100">
            <Row label="Direct cost" value={money(calc.directCost)} note={calc.missingCosts.length ? `Not entered (counted as 0): ${calc.missingCosts.join(", ")}` : undefined} />
            <Row label="Overhead amount" value={money(calc.overheadAmount)} note={notEntered(calc.overheadEntered, "Overhead %")} indent />
            <Row label="Total estimated cost" value={money(calc.totalCost)} strong />
            <Row label="Profit amount" value={money(calc.profitAmount)} note={notEntered(calc.profitEntered, "Profit margin %")} indent />
            <Row label="Bid before GST" value={money(calc.bidBeforeGst)} />
            <Row label="GST amount" value={money(calc.gstAmount)} note={calc.gstEntered ? undefined : "GST % not entered — no tax added"} indent />
            <Row label={calc.gstEntered ? "Final bid amount (incl. GST)" : "Final bid amount (GST not included)"} value={money(calc.finalBid)} strong />
          </tbody>
        </table>
      </div>

      <div className="grid sm:grid-cols-2 gap-3 text-sm">
        <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
          <p className="text-xs text-slate-500">Profit margin on cost (as entered)</p>
          <p className="font-bold text-slate-900">{calc.markupOnCostPercent !== null ? formatPercent(calc.markupOnCostPercent) : MISSING}</p>
        </div>
        <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
          <p className="text-xs text-slate-500">Effective profit margin on bid before GST</p>
          <p className="font-bold text-slate-900">{calc.marginOnPricePercent !== null ? formatPercent(calc.marginOnPricePercent) : MISSING}</p>
        </div>
      </div>

      <ReserveComparison cmp={reserveCmp} calc={calc} />
    </div>
  );
};

// ─── Comparison with the tender's recorded cost ───────────────────────────────
const ReserveComparison = ({ cmp, calc }) => {
  if (cmp.status === "no-reserve") {
    return (
      <p role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
        <RiInformationLine className="w-4 h-4 inline mr-1 text-slate-500" />
        No reserve price or cost is recorded for this tender, so no comparison is shown.
      </p>
    );
  }
  if (cmp.status === "no-input") {
    return (
      <p role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
        <RiInformationLine className="w-4 h-4 inline mr-1 text-slate-500" />
        Tender cost on record: <strong>{formatLakh(cmp.reserve)}</strong>. Enter your costs to compare your bid with it.
      </p>
    );
  }
  const over = cmp.difference > 0;
  const abs = Math.abs(cmp.difference);
  const basis = calc.gstEntered ? "final bid including GST" : "final bid (GST % not entered, so no GST is included)";
  if (cmp.status === "exceeds") {
    return (
      <div role="alert" className="rounded-lg border-2 border-red-300 bg-red-50 p-4 text-sm text-red-900">
        <p className="font-bold flex items-center gap-1.5"><RiErrorWarningLine className="w-5 h-5" /> Your bid exceeds the tender’s recorded cost</p>
        <p className="mt-1">
          {basis[0].toUpperCase() + basis.slice(1)} of <strong>{formatLakh(calc.finalBid)}</strong> is <strong>{formatLakh(abs)}</strong> ({formatPercent(cmp.differencePercent)}) above the tender cost of <strong>{formatLakh(cmp.reserve)}</strong>.
          A bid above the reserve price may be rejected — check the tender document.
        </p>
      </div>
    );
  }
  return (
    <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
      <p className="font-bold flex items-center gap-1.5"><RiCheckLine className="w-5 h-5" /> {cmp.status === "equal" ? "Your bid equals the tender’s recorded cost" : "Your bid is within the tender’s recorded cost"}</p>
      <p className="mt-1">
        {basis[0].toUpperCase() + basis.slice(1)} of <strong>{formatLakh(calc.finalBid)}</strong>
        {cmp.status === "equal" ? " matches" : <> is <strong>{formatLakh(abs)}</strong> ({formatPercent(Math.abs(cmp.differencePercent))}) {over ? "above" : "below"}</>} the tender cost of <strong>{formatLakh(cmp.reserve)}</strong>.
      </p>
    </div>
  );
};

// ─── Formulas ─────────────────────────────────────────────────────────────────
const Formulas = () => (
  <section className="card p-5 space-y-3" aria-labelledby="bc-formulas">
    <h3 id="bc-formulas" className="font-bold text-slate-900">How the numbers are calculated</h3>
    <dl className="grid sm:grid-cols-[13rem_1fr] gap-x-4 gap-y-2 text-sm">
      {FORMULAS.map((f) => (
        <React.Fragment key={f.name}>
          <dt className="font-semibold text-slate-800">{f.name}</dt>
          <dd className="text-slate-600">{f.formula}</dd>
        </React.Fragment>
      ))}
    </dl>
    <ul className="list-disc pl-5 text-xs text-slate-600 space-y-1">
      <li>All amounts are in ₹ lakhs (1 lakh = ₹ 1,00,000), the same unit TenderLens uses for a tender’s cost.</li>
      <li>Overhead is applied to direct cost. Profit margin is applied to total estimated cost (a mark-up on cost). GST is applied to the bid before GST.</li>
      <li>A field you leave blank is treated as “not entered” and adds 0. <strong>No cost, overhead, profit or GST rate is assumed for you</strong> — enter the GST rate that applies to your tender.</li>
      <li>Tender cost is read from the tender record. Whether it includes GST is not recorded, so the comparison uses your final bid as shown.</li>
      <li>Percentages must be between 0 and 100; costs cannot be negative.</li>
    </ul>
  </section>
);

// ─── Saved scenarios ──────────────────────────────────────────────────────────
const ScenarioList = ({ query, activeId, reserve, busyId, onLoad, onDuplicate, onDelete }) => {
  const list = query.data?.scenarios ?? [];
  return (
    <section className="card p-5 space-y-3" aria-labelledby="bc-saved">
      <h3 id="bc-saved" className="font-bold text-slate-900">
        Saved scenarios {query.data ? <span className="text-sm font-normal text-slate-500">({list.length}/{query.data.limit})</span> : null}
      </h3>
      {query.isLoading && <div className="flex items-center gap-2 text-sm text-slate-600"><Spinner /> Loading…</div>}
      {query.isError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errMessage(query.error, "Could not load saved scenarios.")}</p>}
      {query.data && list.length === 0 && <p className="text-sm text-slate-500">No scenarios saved for this tender yet. Fill in the inputs and save one to compare approaches.</p>}
      <ul className="space-y-2">
        {list.map((s) => {
          const c = calculate(s.inputs);
          const cmp = compareWithReserve(c.finalBid, reserve, { gstEntered: c.gstEntered });
          const active = s.id === activeId;
          return (
            <li key={s.id} className={`rounded-lg border p-3 ${active ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500" : "border-slate-200 bg-white"}`}>
              <div className="flex flex-wrap items-start gap-2">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-900 break-words">{s.name}{active && <span className="ml-2 text-xs font-medium text-blue-700">editing</span>}</p>
                  <p className="text-sm text-slate-700">
                    Final bid <strong>{c.finalBid > 0 ? formatLakh(c.finalBid) : MISSING}</strong>
                    {c.marginOnPricePercent !== null && <span className="text-slate-500"> · margin {formatPercent(c.marginOnPricePercent)}</span>}
                    {!c.gstEntered && c.finalBid > 0 && <span className="text-slate-500"> · GST not entered</span>}
                  </p>
                  {cmp.status === "exceeds" && <p className="text-xs font-semibold text-red-700 mt-0.5"><RiAlertLine className="w-3.5 h-3.5 inline mr-0.5" />Above tender cost by {formatLakh(cmp.difference)}</p>}
                  {(cmp.status === "within" || cmp.status === "equal") && <p className="text-xs text-emerald-700 mt-0.5">Within tender cost</p>}
                  {s.notes && <p className="text-xs text-slate-500 mt-1 break-words">{s.notes}</p>}
                  <p className="text-[11px] text-slate-400 mt-1">Updated {toDate(s.updatedAt) ? formatDateTime(s.updatedAt) : ""}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className="btn-secondary btn-sm" onClick={() => onLoad(s)} disabled={busyId === s.id} aria-label={`Edit scenario ${s.name}`}><RiEditLine className="w-4 h-4" /> Edit</button>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => onDuplicate(s)} disabled={busyId === s.id} aria-label={`Duplicate scenario ${s.name}`}><RiFileCopyLine className="w-4 h-4" /> Duplicate</button>
                  <button type="button" className="btn-secondary btn-sm text-red-700" onClick={() => onDelete(s)} disabled={busyId === s.id} aria-label={`Delete scenario ${s.name}`}><RiDeleteBinLine className="w-4 h-4" /> Delete</button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-slate-500">Scenarios are saved to your account for this tender and are not visible to anyone else.</p>
    </section>
  );
};

// ─── Calculator for the selected tender ───────────────────────────────────────
const CalculatorPanel = ({ tenderId, tender, tenderLoading, tenderError }) => {
  const qc = useQueryClient();
  const scenariosQuery = useScenariosQuery(tenderId);
  const scenarios = scenariosQuery.data?.scenarios ?? [];

  const [form, setForm] = useState(emptyForm);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [activeId, setActiveId] = useState(null);
  const [touchedSave, setTouchedSave] = useState(false);
  const [message, setMessage] = useState(null); // { type: 'ok'|'error', text }
  const [busyId, setBusyId] = useState(null);

  const active = scenarios.find((s) => s.id === activeId) ?? null;
  const { values, errors } = useMemo(() => parseForm(form), [form]);
  const calc = useMemo(() => calculate(values), [values]);
  const reserve = reservePriceOf(tender);
  const reserveCmp = compareWithReserve(calc.finalBid, reserve, { gstEntered: calc.gstEntered });
  const hasErrors = Object.keys(errors).length > 0;
  const nameError = validateName(name);
  const dirty = isDirty(form, name, notes, active);

  const refresh = () => qc.invalidateQueries({ queryKey: bidCostKeys.list(tenderId) });
  const ok = (text) => setMessage({ type: "ok", text });
  const fail = (e, fallback) => setMessage({ type: "error", text: errMessage(e, fallback) });

  const saveMutation = useMutation({
    mutationFn: (payload) => (activeId ? updateScenario(tenderId, activeId, payload) : createScenario(tenderId, payload)),
    onSuccess: (res) => { setActiveId(res.data.id); setTouchedSave(false); ok(activeId ? "Scenario updated." : "Scenario saved."); refresh(); },
    onError: (e) => fail(e, "Could not save the scenario. Please try again."),
  });

  const onChangeField = (key, value) => { setForm((f) => ({ ...f, [key]: value })); setMessage(null); };

  const confirmDiscard = () => !dirty || window.confirm("You have unsaved changes in the calculator. Discard them?");

  const loadScenario = (s) => {
    if (s.id !== activeId && !confirmDiscard()) return;
    setForm(formFromInputs(s.inputs)); setName(s.name); setNotes(s.notes ?? ""); setActiveId(s.id); setTouchedSave(false); setMessage(null);
    document.getElementById("bc-inputs")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const reset = () => {
    const anyInput = dirty || Object.values(form).some((v) => String(v).trim() !== "");
    if (anyInput && !window.confirm("Clear all inputs and start a new scenario? Saved scenarios are not affected.")) return;
    setForm(emptyForm()); setName(""); setNotes(""); setActiveId(null); setTouchedSave(false); setMessage(null);
  };

  const submit = (asNew) => {
    setTouchedSave(true); setMessage(null);
    if (hasErrors || validateName(name)) return;
    const payload = payloadFromForm(form, name, notes);
    if (asNew && activeId) {
      createScenario(tenderId, payload)
        .then((res) => { setActiveId(res.data.id); setTouchedSave(false); ok("Saved as a new scenario."); refresh(); })
        .catch((e) => fail(e, "Could not save the scenario. Please try again."));
      return;
    }
    saveMutation.mutate(payload);
  };

  const duplicate = async (s) => {
    setBusyId(s.id); setMessage(null);
    try { await duplicateScenario(tenderId, s.id); ok(`Duplicated “${s.name}”.`); await refresh(); }
    catch (e) { fail(e, "Could not duplicate the scenario."); }
    finally { setBusyId(null); }
  };

  const remove = async (s) => {
    if (!window.confirm(`Delete the scenario “${s.name}”? This cannot be undone.`)) return;
    setBusyId(s.id); setMessage(null);
    try {
      await deleteScenario(tenderId, s.id);
      if (s.id === activeId) { setActiveId(null); }
      ok(`Deleted “${s.name}”.`); await refresh();
    } catch (e) { fail(e, "Could not delete the scenario."); }
    finally { setBusyId(null); }
  };

  const saving = saveMutation.isLoading;

  return (
    <div className="space-y-4">
      <TenderFacts tenderId={tenderId} tender={tender} loading={tenderLoading} error={tenderError} />

      <section id="bc-inputs" className="card p-5 space-y-5 scroll-mt-24" aria-labelledby="bc-inputs-title">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id="bc-inputs-title" className="font-bold text-slate-900 flex-1">2. Your costs and margins <span className="text-sm font-normal text-slate-500">(₹ lakhs)</span></h3>
          {active && <span className="text-xs rounded-full border border-blue-200 bg-blue-50 text-blue-700 px-2 py-0.5 font-medium">Editing “{active.name}”</span>}
          <button type="button" onClick={reset} className="btn-secondary btn-sm"><RiRestartLine className="w-4 h-4" /> Reset</button>
        </div>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-slate-800 mb-1">Direct costs</legend>
          <div className="grid sm:grid-cols-2 gap-4">
            {COST_FIELDS.map((f) => <NumberField key={f.key} field={f} value={form[f.key]} error={errors[f.key]} unit="₹ L" onChange={onChangeField} />)}
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-slate-800 mb-1">Percentages</legend>
          <div className="grid sm:grid-cols-3 gap-4">
            {PERCENT_FIELDS.map((f) => <NumberField key={f.key} field={f} value={form[f.key]} error={errors[f.key]} unit="%" onChange={onChangeField} />)}
          </div>
        </fieldset>

        <div className="border-t border-slate-100 pt-4 space-y-3">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bc-name" className="block text-sm font-medium text-slate-700">Scenario name</label>
              <input
                id="bc-name" value={name} maxLength={MAX_NAME_LENGTH} onChange={(e) => { setName(e.target.value); setMessage(null); }}
                placeholder="e.g. Competitive, Base case"
                aria-invalid={touchedSave && nameError ? "true" : "false"} aria-describedby="bc-name-help"
                className={`input mt-1 w-full ${touchedSave && nameError ? "input-error" : ""}`}
              />
              <p id="bc-name-help" role={touchedSave && nameError ? "alert" : undefined} className={`text-xs mt-1 ${touchedSave && nameError ? "text-red-700" : "text-slate-500"}`}>
                {touchedSave && nameError ? nameError : "Needed only when you save."}
              </p>
            </div>
            <div>
              <label htmlFor="bc-notes" className="block text-sm font-medium text-slate-700">Notes (optional)</label>
              <textarea id="bc-notes" value={notes} rows={2} maxLength={MAX_NOTES_LENGTH} onChange={(e) => { setNotes(e.target.value); setMessage(null); }} placeholder="Assumptions, supplier quotes…" className="input mt-1 w-full" />
            </div>
          </div>

          {touchedSave && hasErrors && <p role="alert" className="text-sm text-red-700">Fix the highlighted fields before saving.</p>}

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => submit(false)} disabled={saving} className="btn-primary btn-md">
              {saving ? <><Spinner /> Saving…</> : <><RiSaveLine className="w-4 h-4" /> {active ? "Update scenario" : "Save scenario"}</>}
            </button>
            {active && (
              <button type="button" onClick={() => submit(true)} disabled={saving} className="btn-secondary btn-md"><RiFileCopyLine className="w-4 h-4" /> Save as new</button>
            )}
          </div>
          {message && (
            <p role={message.type === "error" ? "alert" : "status"} className={`text-sm rounded-lg border p-3 ${message.type === "error" ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
              {message.text}
            </p>
          )}
        </div>
      </section>

      {hasErrors ? (
        <div role="alert" className="card p-5 text-sm text-red-800 border-red-200">
          <RiAlertLine className="w-4 h-4 inline mr-1" /> The calculation is paused until the highlighted inputs are valid: {Object.values(errors).join(" ")}
        </div>
      ) : (
        <Breakdown calc={calc} reserveCmp={reserveCmp} />
      )}

      <ScenarioList query={scenariosQuery} activeId={activeId} reserve={reserve} busyId={busyId} onLoad={loadScenario} onDuplicate={duplicate} onDelete={remove} />
      <Formulas />
    </div>
  );
};

// ─── Main ─────────────────────────────────────────────────────────────────────
const BidCostCalculator = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get("tender") || "";

  const select = (id) => {
    if (id === selectedId) return;
    const p = new URLSearchParams(searchParams);
    p.set("tender", id);
    setSearchParams(p, { replace: true });
  };

  const detail = tenderdetailsquery(selectedId);

  return (
    <main className="content-area w-full py-8">
      <div className="mb-6">
        <Link to="/explore-tools" className="text-sm font-medium text-blue-600 hover:text-blue-700">← Explore Tools</Link>
        <h1 className="section-title mt-2 text-3xl flex items-center gap-2"><RiCalculatorLine className="w-7 h-7 text-blue-600" /> Bid Cost Calculator</h1>
        <p className="section-sub mt-1 max-w-3xl">
          Pick a tender, enter your own costs and margins, and see the bid price they produce. Only the tender’s recorded cost is pulled in automatically — every other figure is yours, and nothing is assumed.
        </p>
      </div>
      <div className="grid lg:grid-cols-[22rem_1fr] gap-6 items-start">
        <TenderPicker selectedId={selectedId} onSelect={select} />
        <div>
          {selectedId
            ? <CalculatorPanel key={selectedId} tenderId={selectedId} tender={detail.data ?? null} tenderLoading={detail.isLoading} tenderError={detail.isError ? detail.error : null} />
            : <div className="card p-8 text-center text-slate-500">Select a tender to start calculating your bid.</div>}
        </div>
      </div>
    </main>
  );
};

export default BidCostCalculator;
