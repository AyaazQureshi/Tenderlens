import React, { useState } from "react";
import { RiCloseLine, RiTruckLine } from "react-icons/ri";
import { toast } from "react-toastify";
import { useAddPoDelivery } from "../../api/purchaseOrder";
import Spinner from "../ui/Spinner";
import { validateDelivery, todayInput, formatQty, errMessage } from "./poUtils";

const AddDeliveryModal = ({ po, onClose }) => {
  const add = useAddPoDelivery(po.id);
  const [form, setForm] = useState({ deliveredAt: todayInput(), notes: "", qty: {} });
  const [tried, setTried] = useState(false);
  const result = validateDelivery(form, po.items);
  const errors = tried ? result.errors : { qty: {} };

  const fillRemaining = () =>
    setForm((f) => ({ ...f, qty: Object.fromEntries(po.items.map((it, i) => [i, it.remainingQty > 0 ? String(it.remainingQty) : ""])) }));

  const submit = async (e) => {
    e.preventDefault();
    setTried(true);
    if (!result.valid) return;
    try {
      await add.mutateAsync({ deliveredAt: form.deliveredAt, notes: form.notes.trim() || null, lines: result.lines });
      toast.success("Delivery recorded", { position: "top-center", autoClose: 3000, hideProgressBar: true });
      onClose();
    } catch (err) {
      toast.error(errMessage(err, "Could not record the delivery"), { position: "top-center", autoClose: 4500, hideProgressBar: true });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="add-delivery-title">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={onClose} />
      <form onSubmit={submit} noValidate className="relative bg-white rounded-2xl shadow-modal w-full max-w-2xl max-h-[90vh] flex flex-col animate-slide-up">
        <div className="flex items-center gap-2 px-6 pt-5 pb-3">
          <RiTruckLine className="w-5 h-5 text-blue-600" />
          <h2 id="add-delivery-title" className="text-lg font-bold text-slate-900 flex-1">Add delivery — {po.poNumber}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"><RiCloseLine className="w-5 h-5" /></button>
        </div>

        <div className="px-6 pb-2 overflow-y-auto space-y-4">
          <div>
            <label className="label" htmlFor="dl-date">Delivery date</label>
            <input id="dl-date" type="date" max={todayInput()} className={`input w-full sm:w-52${errors.deliveredAt ? " input-error" : ""}`} value={form.deliveredAt} onChange={(e) => setForm((f) => ({ ...f, deliveredAt: e.target.value }))} />
            {errors.deliveredAt && <p role="alert" className="text-red-500 text-xs mt-1">{errors.deliveredAt}</p>}
          </div>

          <div>
            <div className="flex items-center mb-1.5">
              <span className="label !mb-0 flex-1">Quantity delivered now</span>
              <button type="button" onClick={fillRemaining} className="text-xs font-medium text-blue-600 hover:text-blue-700">Fill all remaining</button>
            </div>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
              {po.items.map((it, i) => (
                <li key={i} className={`flex items-center gap-3 px-3 py-2 ${it.remainingQty === 0 ? "bg-slate-50 opacity-60" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 break-words">{it.description}</p>
                    <p className="text-xs text-slate-500">Ordered {formatQty(it.orderedQty)} · Delivered {formatQty(it.deliveredQty)} · <span className="font-semibold">Remaining {formatQty(it.remainingQty)}</span> {it.unit || ""}</p>
                  </div>
                  <div className="w-28">
                    <input aria-label={`Quantity delivered for ${it.description}`} type="number" inputMode="decimal" min="0" step="any" disabled={it.remainingQty === 0}
                      className={`input w-full${errors.qty[i] ? " input-error" : ""}`} placeholder="0" value={form.qty[i] ?? ""} onChange={(e) => setForm((f) => ({ ...f, qty: { ...f.qty, [i]: e.target.value } }))} />
                    {errors.qty[i] && <p role="alert" className="text-red-500 text-xs mt-0.5">{errors.qty[i]}</p>}
                  </div>
                </li>
              ))}
            </ul>
            {errors.lines && <p role="alert" className="text-red-500 text-xs mt-1">{errors.lines}</p>}
          </div>

          <div>
            <label className="label" htmlFor="dl-notes">Notes <span className="text-slate-400 font-normal">(optional)</span></label>
            <textarea id="dl-notes" rows={2} maxLength={1000} className={`input w-full${errors.notes ? " input-error" : ""}`} placeholder="Challan / invoice number, condition, shortages…" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            {errors.notes && <p role="alert" className="text-red-500 text-xs mt-1">{errors.notes}</p>}
          </div>
        </div>

        <div className="flex justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button type="button" onClick={onClose} className="btn-secondary btn-md">Cancel</button>
          <button type="submit" disabled={add.isLoading} className="btn-primary btn-md">{add.isLoading && <Spinner />} Record delivery</button>
        </div>
      </form>
    </div>
  );
};

export default AddDeliveryModal;
