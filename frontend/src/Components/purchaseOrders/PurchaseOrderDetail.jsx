import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { RiFileList3Line, RiEditLine, RiDeleteBinLine, RiDownload2Line, RiTruckLine } from "react-icons/ri";
import { toast } from "react-toastify";
import {
  usePurchaseOrderQuery, useChangePoStatus, useDeletePurchaseOrder, downloadPurchaseOrderPdf,
} from "../../api/purchaseOrder";
import Spinner from "../ui/Spinner";
import Confirmation from "../utils/ConfirmationModal";
import PoStatusBadge from "./PoStatusBadge";
import DeliveryProgress from "./DeliveryProgress";
import AddDeliveryModal from "./AddDeliveryModal";
import { STATUS_ACTION_LABEL, PO_STATUS_META, formatMoney, formatInr, formatDate, formatQty, errMessage } from "./poUtils";

const opts = { position: "top-center", autoClose: 3500, hideProgressBar: true, theme: "light" };
const Fact = ({ k, children }) => (
  <div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{k}</dt><dd className="mt-0.5 text-sm text-slate-900 break-words">{children || "—"}</dd></div>
);

const PurchaseOrderDetail = ({ poId }) => {
  const navigate = useNavigate();
  const { data: po, isLoading, isError, error } = usePurchaseOrderQuery(poId);
  const changeStatus = useChangePoStatus(poId);
  const del = useDeletePurchaseOrder();
  const [confirm, setConfirm] = useState(null); // { type: "delete" } | { type: "status", status }
  const [pdfBusy, setPdfBusy] = useState(false);
  const [deliveryOpen, setDeliveryOpen] = useState(false);

  if (isLoading) return <div className="py-20 flex justify-center"><Spinner /></div>;
  if (isError || !po)
    return (
      <div className="content-area py-10">
        <p role="alert" className="text-red-700 text-sm">{errMessage(error, "Purchase order not found.")}</p>
        <Link to="/purchase-orders" className="text-sm text-blue-600">← Back to purchase orders</Link>
      </div>
    );

  const onPdf = async () => {
    setPdfBusy(true);
    try { await downloadPurchaseOrderPdf(po.id, `${po.poNumber}.pdf`); }
    catch { toast.error("Could not download the PDF", opts); }
    finally { setPdfBusy(false); }
  };

  const runConfirm = async () => {
    const c = confirm;
    setConfirm(null);
    try {
      if (c.type === "delete") {
        await del.mutateAsync(po.id);
        toast.success("Purchase order deleted", opts);
        navigate("/purchase-orders");
      } else {
        await changeStatus.mutateAsync(c.status);
        toast.success(`Status changed to ${PO_STATUS_META[c.status].label}`, opts);
      }
    } catch (e) {
      toast.error(errMessage(e, "That action failed"), opts);
    }
  };

  const askStatus = (status) => setConfirm({ type: "status", status });
  const busy = changeStatus.isLoading || del.isLoading;
  const other = po.myRole === "vendor" ? po.company : po.vendor;

  return (
    <main className="content-area w-full py-8 space-y-5">
      <Link to="/purchase-orders" className="text-sm font-medium text-blue-600 hover:text-blue-700">← Purchase orders</Link>

      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-[16rem]">
          <h1 className="section-title flex flex-wrap items-center gap-3"><RiFileList3Line className="w-7 h-7 text-blue-600" /> {po.poNumber} <PoStatusBadge status={po.status} /></h1>
          {po.title && <p className="text-slate-600 mt-1">{po.title}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onPdf} disabled={pdfBusy} className="btn-secondary btn-md"><RiDownload2Line className="w-4 h-4" /> {pdfBusy ? "Preparing…" : "Download PDF"}</button>
          {po.canAddDelivery && <button type="button" onClick={() => setDeliveryOpen(true)} className="btn-primary btn-md"><RiTruckLine className="w-4 h-4" /> Add delivery</button>}
          {po.canEdit && <Link to={`/purchase-orders/${po.id}/edit`} className="btn-secondary btn-md"><RiEditLine className="w-4 h-4" /> Edit</Link>}
          {po.canDelete && <button type="button" onClick={() => setConfirm({ type: "delete" })} disabled={busy} className="btn-danger btn-md"><RiDeleteBinLine className="w-4 h-4" /> Delete</button>}
        </div>
      </div>

      {po.allowedStatuses.length > 0 && (
        <div className="card p-4 flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600 mr-1">Next step:</span>
          {po.allowedStatuses.map((s) => (
            <button key={s} type="button" disabled={busy} onClick={() => askStatus(s)}
              className={`${s === "cancelled" ? "btn-secondary text-red-600" : "btn-primary"} btn-md`}>
              {STATUS_ACTION_LABEL[s] ?? PO_STATUS_META[s].label}
            </button>
          ))}
        </div>
      )}

      <section className="card p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Fact k="Buyer">{po.company?.name}</Fact>
        <Fact k="Vendor">{po.vendor?.name}</Fact>
        <Fact k="Tender"><Link to={`/tender/${po.tenderId}`} className="text-blue-600 hover:text-blue-700">{po.tender?.title}</Link></Fact>
        <Fact k="Order type"><span className="capitalize">{po.orderType}</span></Fact>
        <Fact k="Issue date">{po.issueDate ? formatDate(po.issueDate) : null}</Fact>
        <Fact k="Expected delivery">{po.deliveryDate ? formatDate(po.deliveryDate) : null}</Fact>
        <Fact k="Actual delivery">{po.actualDeliveryDate ? formatDate(po.actualDeliveryDate) : po.deliveryCount > 0 ? "In progress" : null}</Fact>
        <Fact k="Contact">{other?.email}</Fact>
        <Fact k="Created">{formatDate(po.createdAt)}</Fact>
      </section>

      {po.status !== "draft" && (
        <section className="card p-5 space-y-2" aria-label="Delivery progress">
          <div className="flex items-center gap-2">
            <h2 className="font-bold text-slate-900 flex-1">Delivery progress</h2>
            <span className="text-xs text-slate-500">{po.deliveryCount} deliver{po.deliveryCount === 1 ? "y" : "ies"} recorded</span>
          </div>
          <DeliveryProgress value={po.deliveryProgress} />
          {po.myRole && po.allowedStatuses.length === 0 && !po.fullyDelivered && ["accepted", "in_progress", "partially_delivered"].includes(po.status) && (
            <p className="text-xs text-slate-500">The order can be marked completed once every item is fully delivered.</p>
          )}
        </section>
      )}

      <section className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="text-left px-4 py-3 w-10">#</th>
                <th className="text-left px-4 py-3">Description</th>
                <th className="text-left px-4 py-3">Unit</th>
                <th className="text-right px-4 py-3">Ordered</th>
                {po.status !== "draft" && <th className="text-right px-4 py-3">Delivered</th>}
                {po.status !== "draft" && <th className="text-right px-4 py-3">Remaining</th>}
                <th className="text-right px-4 py-3">Unit price</th>
                <th className="text-right px-4 py-3">GST %</th>
                <th className="text-right px-4 py-3">GST</th>
                <th className="text-right px-4 py-3">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {po.items.map((it, i) => (
                <tr key={i}>
                  <td className="px-4 py-3 text-slate-500">{i + 1}</td>
                  <td className="px-4 py-3 break-words max-w-md">{it.description}</td>
                  <td className="px-4 py-3">{it.unit || "—"}</td>
                  <td className="px-4 py-3 text-right">{formatQty(it.quantity)}</td>
                  {po.status !== "draft" && <td className="px-4 py-3 text-right">{formatQty(it.deliveredQty)}</td>}
                  {po.status !== "draft" && <td className={`px-4 py-3 text-right ${it.remainingQty === 0 ? "text-emerald-600 font-semibold" : ""}`}>{it.remainingQty === 0 ? "Done" : formatQty(it.remainingQty)}</td>}
                  <td className="px-4 py-3 text-right whitespace-nowrap">{formatInr(it.unitPrice)}</td>
                  <td className="px-4 py-3 text-right">{it.gstPercent}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">{formatInr(it.gstAmount)}</td>
                  <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">{formatInr(it.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="ml-auto max-w-xs space-y-1 text-sm p-4 border-t border-slate-100">
          <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd>{formatMoney(po.subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">Total GST</dt><dd>{formatMoney(po.gstTotal)}</dd></div>
          <div className="flex justify-between text-base font-bold text-slate-900 border-t border-slate-200 pt-1"><dt>Grand total</dt><dd>{formatMoney(po.total)}</dd></div>
        </dl>
      </section>

      {po.status !== "draft" && (
        <section className="card p-5" aria-label="Delivery history">
          <h2 className="font-bold text-slate-900 mb-3">Delivery history</h2>
          {po.deliveries.length === 0 ? (
            <p className="text-sm text-slate-500">No deliveries recorded yet.</p>
          ) : (
            <ol className="space-y-3">
              {po.deliveries.map((dl) => (
                <li key={dl.id} className="rounded-lg border border-slate-100 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900">{formatDate(dl.deliveredAt)}</span>
                    <span className="text-xs text-slate-500">· {dl.lines.length} item{dl.lines.length === 1 ? "" : "s"}</span>
                  </div>
                  <ul className="mt-1.5 text-sm text-slate-700 space-y-0.5">
                    {dl.lines.map((l) => (
                      <li key={l.itemIndex} className="flex gap-2">
                        <span className="flex-1 min-w-0 break-words">{po.items[l.itemIndex]?.description ?? `Item ${l.itemIndex + 1}`}</span>
                        <span className="font-semibold tabular-nums">{formatQty(l.quantity)} {po.items[l.itemIndex]?.unit || ""}</span>
                      </li>
                    ))}
                  </ul>
                  {dl.notes && <p className="mt-1.5 text-xs text-slate-500 whitespace-pre-wrap break-words">Note: {dl.notes}</p>}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {(po.paymentTerms || po.notes) && (
        <section className="card p-5 grid md:grid-cols-2 gap-4">
          <Fact k="Payment terms"><span className="whitespace-pre-wrap">{po.paymentTerms}</span></Fact>
          <Fact k="Notes"><span className="whitespace-pre-wrap">{po.notes}</span></Fact>
        </section>
      )}

      {deliveryOpen && <AddDeliveryModal po={po} onClose={() => setDeliveryOpen(false)} />}

      {confirm && (
        <Confirmation
          message={
            confirm.type === "delete" ? `Delete draft ${po.poNumber}? This cannot be undone.`
            : confirm.status === "cancelled" ? `Cancel ${po.poNumber}? This cannot be undone.`
            : `${STATUS_ACTION_LABEL[confirm.status] ?? "Change status"} for ${po.poNumber}?`
          }
          confirmButtonClass={confirm.type === "delete" || confirm.status === "cancelled" ? "btn-danger" : "btn-primary"}
          onConfirm={runConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </main>
  );
};

export default PurchaseOrderDetail;
