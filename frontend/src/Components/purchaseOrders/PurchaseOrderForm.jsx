import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { RiAddLine, RiDeleteBinLine, RiSaveLine, RiFileList3Line } from "react-icons/ri";
import { toast } from "react-toastify";
import {
  useEligibleTendersQuery, useCreatePurchaseOrder, useUpdatePurchaseOrder, usePurchaseOrderQuery,
} from "../../api/purchaseOrder";
import { GetMyDetailsQuery } from "../../api/user";
import Spinner from "../ui/Spinner";
import {
  ORDER_TYPES, GST_RATES, emptyForm, emptyItem, formFromPo, validateForm, payloadFromForm,
  computeTotals, formatMoney, errMessage,
} from "./poUtils";

const toastErr = (m) => toast.error(m, { position: "top-center", autoClose: 4000, hideProgressBar: true, theme: "light" });
const toastOk = (m) => toast.success(m, { position: "top-center", autoClose: 3000, hideProgressBar: true, theme: "light" });

const Err = ({ children }) => (children ? <p role="alert" className="text-red-500 text-xs mt-1">{children}</p> : null);

/** mode = "create" | "edit". In edit mode `poId` is required. */
const PurchaseOrderForm = ({ mode, poId }) => {
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const editing = mode === "edit";
  const { data: user } = GetMyDetailsQuery();
  const eligible = useEligibleTendersQuery(!editing);
  const existing = usePurchaseOrderQuery(editing ? poId : "");
  const create = useCreatePurchaseOrder();
  const update = useUpdatePurchaseOrder(poId);

  const [form, setForm] = useState(() => emptyForm(sp.get("tenderId") ?? ""));
  const [loaded, setLoaded] = useState(!editing);
  const [errors, setErrors] = useState({ top: {}, items: [] });
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (editing && existing.data && !loaded) { setForm(formFromPo(existing.data)); setLoaded(true); }
  }, [editing, existing.data, loaded]);

  // Re-validate live once the user has tried to save.
  useEffect(() => {
    if (submitted) setErrors(validateForm(form, { requireTender: !editing }));
  }, [form, submitted, editing]);

  const totals = useMemo(() => computeTotals(form.items), [form.items]);
  const tender = !editing ? (eligible.data ?? []).find((t) => t.id === form.tenderId) : null;
  const saving = create.isLoading || update.isLoading;

  const setTop = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setItem = (i, k) => (e) =>
    setForm((f) => ({ ...f, items: f.items.map((it, idx) => (idx === i ? { ...it, [k]: e.target.value } : it)) }));
  const addItem = () => setForm((f) => (f.items.length >= 100 ? f : { ...f, items: [...f.items, emptyItem()] }));
  const removeItem = (i) => setForm((f) => ({ ...f, items: f.items.length > 1 ? f.items.filter((_, idx) => idx !== i) : f.items }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    const v = validateForm(form, { requireTender: !editing });
    setErrors(v);
    if (!v.valid) { toastErr("Please fix the highlighted fields"); return; }
    try {
      const res = editing
        ? await update.mutateAsync(payloadFromForm(form, { includeTender: false }))
        : await create.mutateAsync(payloadFromForm(form));
      toastOk(editing ? "Purchase order updated" : `Draft ${res.data?.poNumber ?? ""} created`);
      navigate(`/purchase-orders/${res.data?.id ?? poId}`);
    } catch (err) {
      toastErr(errMessage(err, "Could not save the purchase order"));
    }
  };

  if (!user || (editing && existing.isLoading) || (!editing && eligible.isLoading))
    return <div className="py-20 flex justify-center"><Spinner /></div>;
  if (user.role === "vendor") return <p className="content-area py-10 text-sm text-slate-600">Only companies can manage purchase orders.</p>;
  if (editing && existing.isError)
    return <div className="content-area py-10"><p role="alert" className="text-red-700 text-sm">{errMessage(existing.error, "Purchase order not found.")}</p><Link to="/purchase-orders" className="text-blue-600 text-sm">← Back to purchase orders</Link></div>;
  if (editing && existing.data && !existing.data.canEdit)
    return <div className="content-area py-10"><p className="text-sm text-slate-700">Only draft purchase orders can be edited.</p><Link to={`/purchase-orders/${poId}`} className="text-blue-600 text-sm">← Back to {existing.data.poNumber}</Link></div>;

  const cell = "input w-full";
  const bad = (cond) => (cond ? " input-error" : "");

  return (
    <main className="content-area w-full py-8">
      <Link to={editing ? `/purchase-orders/${poId}` : "/purchase-orders"} className="text-sm font-medium text-blue-600 hover:text-blue-700">← {editing ? "Back to purchase order" : "Purchase orders"}</Link>
      <h1 className="section-title mt-2 mb-6 flex items-center gap-2">
        <RiFileList3Line className="w-7 h-7 text-blue-600" /> {editing ? `Edit ${existing.data?.poNumber ?? "purchase order"}` : "New purchase order"}
      </h1>

      <form onSubmit={onSubmit} noValidate className="space-y-6">
        <section className="card p-5 space-y-4">
          <h2 className="font-bold text-slate-900">1. Tender &amp; vendor</h2>
          {editing ? (
            <div className="text-sm space-y-1">
              <p><span className="text-slate-500">Tender:</span> <Link to={`/tender/${existing.data.tenderId}`} className="text-blue-600">{existing.data.tender?.title}</Link></p>
              <p><span className="text-slate-500">Vendor:</span> {existing.data.vendor?.name} <span className="text-slate-400">({existing.data.vendor?.email})</span></p>
            </div>
          ) : (
            <div>
              <label className="label" htmlFor="po-tender">Awarded tender</label>
              <select id="po-tender" className={cell + bad(errors.top.tenderId)} value={form.tenderId} onChange={setTop("tenderId")}>
                <option value="">Select an awarded tender…</option>
                {(eligible.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
              <Err>{errors.top.tenderId}</Err>
              {(eligible.data ?? []).length === 0 && (
                <p className="text-sm text-amber-700 mt-2">You have no awarded tenders yet. Accept a bid on one of your tenders first.</p>
              )}
              {tender && (
                <p className="text-sm text-slate-600 mt-2">
                  Winning vendor: <span className="font-semibold">{tender.vendor?.name ?? "—"}</span>
                  {tender.vendor?.email && <span className="text-slate-400"> ({tender.vendor.email})</span>}
                </p>
              )}
            </div>
          )}
          <div className="grid md:grid-cols-[14rem_1fr] gap-4">
            <div>
              <span className="label" id="po-type-label">Order type</span>
              <div className="flex rounded-lg border border-slate-200 overflow-hidden" role="radiogroup" aria-labelledby="po-type-label">
                {ORDER_TYPES.map((t) => (
                  <button key={t.value} type="button" role="radio" aria-checked={form.orderType === t.value}
                    onClick={() => setForm((f) => ({ ...f, orderType: t.value }))}
                    className={`flex-1 px-3 py-2 text-sm font-medium transition ${form.orderType === t.value ? "bg-blue-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label" htmlFor="po-title">Title <span className="text-slate-400 font-normal">(optional)</span></label>
              <input id="po-title" className={cell + bad(errors.top.title)} value={form.title} onChange={setTop("title")} maxLength={150} placeholder="e.g. Supply of office laptops" />
              <Err>{errors.top.title}</Err>
            </div>
          </div>
        </section>

        <section className="card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <h2 className="font-bold text-slate-900 flex-1">2. {form.orderType === "service" ? "Services" : "Products"}</h2>
            <button type="button" onClick={addItem} className="btn-secondary btn-sm"><RiAddLine className="w-4 h-4" /> Add item</button>
          </div>
          <Err>{errors.top.items}</Err>

          <div className="hidden md:grid grid-cols-[1fr_5rem_5.5rem_8rem_5.5rem_8rem_2rem] gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 px-1">
            <span>Description</span><span>Unit</span><span>Qty</span><span>Unit price (₹)</span><span>GST %</span><span className="text-right">Amount</span><span />
          </div>
          <ul className="space-y-3">
            {form.items.map((it, i) => {
              const e = errors.items[i] ?? {};
              return (
                <li key={i} className="grid grid-cols-2 md:grid-cols-[1fr_5rem_5.5rem_8rem_5.5rem_8rem_2rem] gap-2 items-start p-3 md:p-1 rounded-lg bg-slate-50 md:bg-transparent">
                  <div className="col-span-2 md:col-span-1">
                    <input aria-label={`Item ${i + 1} description`} className={cell + bad(e.description)} placeholder={form.orderType === "service" ? "Service description" : "Product description"} value={it.description} onChange={setItem(i, "description")} maxLength={300} />
                    <Err>{e.description}</Err>
                  </div>
                  <div>
                    <input aria-label={`Item ${i + 1} unit`} className={cell + bad(e.unit)} placeholder={form.orderType === "service" ? "hrs" : "nos"} value={it.unit} onChange={setItem(i, "unit")} maxLength={30} />
                  </div>
                  <div>
                    <input aria-label={`Item ${i + 1} quantity`} type="number" inputMode="decimal" min="0" step="any" className={cell + bad(e.quantity)} value={it.quantity} onChange={setItem(i, "quantity")} />
                    <Err>{e.quantity}</Err>
                  </div>
                  <div>
                    <input aria-label={`Item ${i + 1} unit price`} type="number" inputMode="decimal" min="0" step="any" className={cell + bad(e.unitPrice)} value={it.unitPrice} onChange={setItem(i, "unitPrice")} />
                    <Err>{e.unitPrice}</Err>
                  </div>
                  <div>
                    <input aria-label={`Item ${i + 1} GST percent`} type="number" inputMode="decimal" min="0" max="100" step="any" list="po-gst-rates" className={cell + bad(e.gstPercent)} value={it.gstPercent} onChange={setItem(i, "gstPercent")} />
                    <Err>{e.gstPercent}</Err>
                  </div>
                  <div className="text-right font-semibold text-slate-900 py-2 text-sm">{formatMoney(totals.lines[i].total)}</div>
                  <button type="button" onClick={() => removeItem(i)} disabled={form.items.length === 1} aria-label={`Remove item ${i + 1}`} title="Remove item"
                    className="p-2 rounded-lg text-red-500 hover:bg-red-50 disabled:opacity-30 disabled:hover:bg-transparent justify-self-end"><RiDeleteBinLine className="w-4 h-4" /></button>
                </li>
              );
            })}
          </ul>
          <datalist id="po-gst-rates">{GST_RATES.map((r) => <option key={r} value={r} />)}</datalist>

          <dl className="ml-auto max-w-xs space-y-1 text-sm border-t border-slate-100 pt-3">
            <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd>{formatMoney(totals.subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Total GST</dt><dd>{formatMoney(totals.gstTotal)}</dd></div>
            <div className="flex justify-between text-base font-bold text-slate-900 border-t border-slate-200 pt-1"><dt>Grand total</dt><dd>{formatMoney(totals.total)}</dd></div>
          </dl>
        </section>

        <section className="card p-5 space-y-4">
          <h2 className="font-bold text-slate-900">3. Dates, terms &amp; notes</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="po-issue">Issue date</label>
              <input id="po-issue" type="date" className={cell} value={form.issueDate} onChange={setTop("issueDate")} />
              <p className="text-xs text-slate-400 mt-1">Left blank, it is set when you issue the order.</p>
            </div>
            <div>
              <label className="label" htmlFor="po-delivery">Delivery date</label>
              <input id="po-delivery" type="date" className={cell + bad(errors.top.deliveryDate)} value={form.deliveryDate} min={form.issueDate || undefined} onChange={setTop("deliveryDate")} />
              <Err>{errors.top.deliveryDate}</Err>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="po-terms">Payment terms</label>
            <textarea id="po-terms" rows={2} className={cell + bad(errors.top.paymentTerms)} maxLength={500} placeholder="e.g. 50% advance, balance within 30 days of delivery" value={form.paymentTerms} onChange={setTop("paymentTerms")} />
            <Err>{errors.top.paymentTerms}</Err>
          </div>
          <div>
            <label className="label" htmlFor="po-notes">Notes</label>
            <textarea id="po-notes" rows={3} className={cell + bad(errors.top.notes)} maxLength={2000} placeholder="Delivery instructions, special conditions…" value={form.notes} onChange={setTop("notes")} />
            <Err>{errors.top.notes}</Err>
          </div>
        </section>

        <div className="flex justify-end gap-3">
          <Link to={editing ? `/purchase-orders/${poId}` : "/purchase-orders"} className="btn-secondary btn-md">Cancel</Link>
          <button type="submit" disabled={saving} className="btn-primary btn-md">
            {saving ? <Spinner /> : <RiSaveLine className="w-4 h-4" />} {editing ? "Save changes" : "Save as draft"}
          </button>
        </div>
      </form>
    </main>
  );
};

export default PurchaseOrderForm;
