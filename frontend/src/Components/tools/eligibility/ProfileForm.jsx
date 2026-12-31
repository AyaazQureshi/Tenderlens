import React from "react";
import { RiAddLine, RiDeleteBinLine } from "react-icons/ri";
import { ENTITY_OPTIONS, emptyCertification, emptyProject } from "./eligibilityUtils";

const Err = ({ children }) => (children ? <p role="alert" className="text-red-500 text-xs mt-1">{children}</p> : null);
const ic = (err) => `input w-full${err ? " input-error" : ""}`;

const Field = ({ label, id, hint, error, children }) => (
  <div>
    <label className="label" htmlFor={id}>{label}</label>
    {children}
    {hint && !error && <p className="text-xs text-slate-400 mt-1">{hint}</p>}
    <Err>{error}</Err>
  </div>
);

const YesNo = ({ id, value, onChange }) => (
  <select id={id} className="input w-full" value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">Not answered</option>
    <option value="yes">Yes</option>
    <option value="no">No</option>
  </select>
);

/** Controlled form. `form` / `errors` come from the parent; `setForm` receives an updater. */
const ProfileForm = ({ form, setForm, errors, documentTypes }) => {
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const setRow = (list, i, patch) => setForm((f) => ({ ...f, [list]: f[list].map((r, idx) => (idx === i ? { ...r, ...patch } : r)) }));
  const addRow = (list, make) => setForm((f) => (f[list].length >= 30 ? f : { ...f, [list]: [...f[list], make()] }));
  const delRow = (list, i) => setForm((f) => ({ ...f, [list]: f[list].filter((_, idx) => idx !== i) }));
  const toggleDoc = (v) =>
    setForm((f) => ({ ...f, documentsHeld: f.documentsHeld.includes(v) ? f.documentsHeld.filter((d) => d !== v) : [...f.documentsHeld, v] }));

  return (
    <div className="space-y-6">
      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold text-slate-800 mb-2">Company &amp; registration</legend>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Company name *" id="el-company" error={errors.companyName}>
            <input id="el-company" className={ic(errors.companyName)} value={form.companyName} onChange={set("companyName")} maxLength={150} />
          </Field>
          <Field label="Registration type" id="el-regtype">
            <select id="el-regtype" className="input w-full" value={form.registrationType} onChange={set("registrationType")}>
              <option value="">Not answered</option>
              {ENTITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          <Field label="Registration number (CIN / LLPIN / firm no.)" id="el-regno" error={errors.registrationNumber}>
            <input id="el-regno" className={ic(errors.registrationNumber)} value={form.registrationNumber} onChange={set("registrationNumber")} maxLength={60} />
          </Field>
          <Field label="Registration date" id="el-regdate">
            <input id="el-regdate" type="date" className="input w-full" value={form.registrationDate} onChange={set("registrationDate")} />
          </Field>
          <Field label="State of registration" id="el-state">
            <input id="el-state" className="input w-full" value={form.registeredState} onChange={set("registeredState")} maxLength={60} />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold text-slate-800 mb-2">Experience &amp; finances</legend>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Years of experience" id="el-years" error={errors.yearsExperience} hint="In the field this tender covers.">
            <input id="el-years" type="number" inputMode="decimal" min="0" step="any" className={ic(errors.yearsExperience)} value={form.yearsExperience} onChange={set("yearsExperience")} />
          </Field>
          <Field label="Average annual turnover (₹ lakhs)" id="el-turnover" error={errors.annualTurnoverLakh} hint="1 crore = 100 lakhs. Use your average over the last 3 financial years.">
            <input id="el-turnover" type="number" inputMode="decimal" min="0" step="any" className={ic(errors.annualTurnoverLakh)} value={form.annualTurnoverLakh} onChange={set("annualTurnoverLakh")} />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold text-slate-800 mb-2">Tax &amp; statutory registrations</legend>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="GST registered?" id="el-gst"><YesNo id="el-gst" value={form.gstRegistered} onChange={setVal("gstRegistered")} /></Field>
          <Field label="GSTIN" id="el-gstno" error={errors.gstNumber}>
            <input id="el-gstno" className={ic(errors.gstNumber)} value={form.gstNumber} onChange={set("gstNumber")} maxLength={15} placeholder="27ABCDE1234F1Z5" />
          </Field>
          <Field label="PAN" id="el-pan" error={errors.panNumber}>
            <input id="el-pan" className={ic(errors.panNumber)} value={form.panNumber} onChange={set("panNumber")} maxLength={10} placeholder="ABCDE1234F" />
          </Field>
          <div className="hidden sm:block" />
          <Field label="MSME registered?" id="el-msme"><YesNo id="el-msme" value={form.msmeRegistered} onChange={setVal("msmeRegistered")} /></Field>
          <Field label="Udyam registration number" id="el-udyam" error={errors.udyamNumber}>
            <input id="el-udyam" className={ic(errors.udyamNumber)} value={form.udyamNumber} onChange={set("udyamNumber")} maxLength={30} placeholder="UDYAM-MH-01-0000001" />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <div className="flex items-center gap-2">
          <legend className="text-sm font-semibold text-slate-800 flex-1">Certifications &amp; licences</legend>
          <button type="button" onClick={() => addRow("certifications", emptyCertification)} className="btn-secondary btn-sm"><RiAddLine className="w-4 h-4" /> Add</button>
        </div>
        {form.certifications.length === 0 && <p className="text-xs text-slate-500">None added. Add every certification or licence you hold (e.g. ISO 9001, contractor class, trade licence).</p>}
        {form.certifications.map((c, i) => (
          <div key={i} className="grid grid-cols-2 sm:grid-cols-[1fr_9rem_9rem_2rem] gap-2 items-start rounded-lg bg-slate-50 p-2">
            <div className="col-span-2 sm:col-span-1">
              <input aria-label={`Certification ${i + 1} name`} className={ic(errors[`certifications.${i}.name`])} placeholder="Name, e.g. ISO 9001:2015" value={c.name} onChange={(e) => setRow("certifications", i, { name: e.target.value })} maxLength={100} />
              <Err>{errors[`certifications.${i}.name`]}</Err>
            </div>
            <input aria-label={`Certification ${i + 1} number`} className="input w-full" placeholder="Certificate no." value={c.number} onChange={(e) => setRow("certifications", i, { number: e.target.value })} maxLength={60} />
            <input aria-label={`Certification ${i + 1} valid till`} type="date" title="Valid till" className="input w-full" value={c.validTill} onChange={(e) => setRow("certifications", i, { validTill: e.target.value })} />
            <button type="button" aria-label={`Remove certification ${i + 1}`} onClick={() => delRow("certifications", i)} className="p-2 rounded-lg text-red-500 hover:bg-red-50 justify-self-end"><RiDeleteBinLine className="w-4 h-4" /></button>
          </div>
        ))}
      </fieldset>

      <fieldset className="space-y-3">
        <div className="flex items-center gap-2">
          <legend className="text-sm font-semibold text-slate-800 flex-1">Previous project experience</legend>
          <button type="button" onClick={() => addRow("projects", emptyProject)} className="btn-secondary btn-sm"><RiAddLine className="w-4 h-4" /> Add</button>
        </div>
        {form.projects.length === 0 && <p className="text-xs text-slate-500">None added. List completed projects; tick “Similar to this tender” only for work comparable to what this tender asks for.</p>}
        {form.projects.map((p, i) => (
          <div key={i} className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_7rem_5.5rem_2rem] gap-2 items-start rounded-lg bg-slate-50 p-2">
            <div className="col-span-2 sm:col-span-1">
              <input aria-label={`Project ${i + 1} name`} className={ic(errors[`projects.${i}.name`])} placeholder="Project name" value={p.name} onChange={(e) => setRow("projects", i, { name: e.target.value })} maxLength={150} />
              <Err>{errors[`projects.${i}.name`]}</Err>
            </div>
            <input aria-label={`Project ${i + 1} client`} className="input w-full" placeholder="Client" value={p.client} onChange={(e) => setRow("projects", i, { client: e.target.value })} maxLength={150} />
            <div>
              <input aria-label={`Project ${i + 1} value in lakhs`} type="number" inputMode="decimal" min="0" step="any" className={ic(errors[`projects.${i}.valueLakh`])} placeholder="Value ₹ lakh" value={p.valueLakh} onChange={(e) => setRow("projects", i, { valueLakh: e.target.value })} />
              <Err>{errors[`projects.${i}.valueLakh`]}</Err>
            </div>
            <div>
              <input aria-label={`Project ${i + 1} completion year`} type="number" inputMode="numeric" className={ic(errors[`projects.${i}.year`])} placeholder="Year" value={p.year} onChange={(e) => setRow("projects", i, { year: e.target.value })} />
              <Err>{errors[`projects.${i}.year`]}</Err>
            </div>
            <button type="button" aria-label={`Remove project ${i + 1}`} onClick={() => delRow("projects", i)} className="p-2 rounded-lg text-red-500 hover:bg-red-50 justify-self-end"><RiDeleteBinLine className="w-4 h-4" /></button>
            <label className="col-span-2 sm:col-span-5 flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={p.similar} onChange={(e) => setRow("projects", i, { similar: e.target.checked })} /> Similar to this tender (my declaration)
            </label>
          </div>
        ))}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-slate-800 mb-1">Documents you already have ready</legend>
        <div className="grid sm:grid-cols-2 gap-1.5">
          {documentTypes.map((d) => (
            <label key={d.value} className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-1" checked={form.documentsHeld.includes(d.value)} onChange={() => toggleDoc(d.value)} /> {d.label}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
};

export default ProfileForm;
