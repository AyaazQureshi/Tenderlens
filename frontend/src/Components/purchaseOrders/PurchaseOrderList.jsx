import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RiSearchLine, RiAddLine, RiFileList3Line, RiEyeLine, RiEditLine, RiDeleteBinLine, RiDownload2Line, RiCloseLine } from "react-icons/ri";
import { toast } from "react-toastify";
import { GetMyDetailsQuery } from "../../api/user";
import {
  usePurchaseOrdersQuery, useDeletePurchaseOrder, downloadPurchaseOrderPdf,
} from "../../api/purchaseOrder";
import { useDebounce } from "../../hooks/useDebounce";
import Spinner from "../ui/Spinner";
import Pagination from "../utils/Pagination";
import Confirmation from "../utils/ConfirmationModal";
import PoStatusBadge from "./PoStatusBadge";
import DeliveryProgress from "./DeliveryProgress";
import { PO_STATUS_LIST, PO_STATUS_META, ORDER_TYPES, formatMoney, formatDate, errMessage } from "./poUtils";

const LIMIT = 10;

const PurchaseOrderList = () => {
  const { data: user } = GetMyDetailsQuery();
  const [sp, setSp] = useSearchParams();
  const [text, setText] = useState(sp.get("q") ?? "");
  const q = useDebounce(text.trim(), 350);
  const status = sp.get("status") ?? "";
  const orderType = sp.get("orderType") ?? "";
  const sort = sp.get("sort") ?? "newest";
  const tenderId = sp.get("tenderId") ?? "";
  const page = Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1);
  const [toDelete, setToDelete] = useState(null);

  const setParam = (patch) => {
    const next = new URLSearchParams(sp);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (!("page" in patch)) next.delete("page");
    setSp(next, { replace: true });
  };

  // keep ?q= in the URL in step with the debounced search box
  useEffect(() => {
    if ((sp.get("q") ?? "") !== q) setParam({ q });
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const params = { q: q || undefined, status, orderType, tenderId, sort, page, limit: LIMIT };
  const { data, isLoading, isError, error, isFetching } = usePurchaseOrdersQuery(params);
  const del = useDeletePurchaseOrder();
  const canCreate = user?.role === "company" || user?.role === "admin";
  const filtered = !!(q || status || orderType || tenderId);

  const onDelete = async () => {
    const id = toDelete.id;
    setToDelete(null);
    try {
      await del.mutateAsync(id);
      toast.success("Purchase order deleted", { position: "top-center", autoClose: 3000, hideProgressBar: true });
    } catch (e) {
      toast.error(errMessage(e, "Could not delete the purchase order"), { position: "top-center", autoClose: 4000, hideProgressBar: true });
    }
  };

  const onPdf = async (po) => {
    try {
      await downloadPurchaseOrderPdf(po.id, `${po.poNumber}.pdf`);
    } catch (e) {
      toast.error("Could not download the PDF", { position: "top-center", autoClose: 4000, hideProgressBar: true });
    }
  };

  const list = data?.purchaseOrders ?? [];
  const pg = data?.pagination;

  return (
    <main className="content-area w-full py-8">
      <div className="flex flex-wrap items-start gap-3 mb-6">
        <div className="flex-1 min-w-[16rem]">
          <h1 className="section-title flex items-center gap-2"><RiFileList3Line className="w-7 h-7 text-blue-600" /> Purchase Orders</h1>
          <p className="section-sub mt-1">
            {user?.role === "vendor" ? "Orders issued to you for awarded tenders." : "Raise and track purchase orders for your awarded tenders."}
          </p>
        </div>
        {canCreate && (
          <Link to="/purchase-orders/new" className="btn-primary btn-md"><RiAddLine className="w-4 h-4" /> New purchase order</Link>
        )}
      </div>

      <div className="card p-4 mb-4 grid gap-3 md:grid-cols-[1fr_11rem_9rem_11rem_auto] items-end">
        <label className="relative block">
          <span className="label">Search</span>
          <RiSearchLine className="w-4 h-4 absolute left-3 bottom-3 text-slate-400" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="PO number, title, tender or party…" className="input pl-9 w-full" />
        </label>
        <label>
          <span className="label">Status</span>
          <select className="input w-full" value={status} onChange={(e) => setParam({ status: e.target.value })}>
            <option value="">All statuses</option>
            {PO_STATUS_LIST.map((s) => <option key={s} value={s}>{PO_STATUS_META[s].label}</option>)}
          </select>
        </label>
        <label>
          <span className="label">Type</span>
          <select className="input w-full" value={orderType} onChange={(e) => setParam({ orderType: e.target.value })}>
            <option value="">All types</option>
            {ORDER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
        <label>
          <span className="label">Sort by</span>
          <select className="input w-full" value={sort} onChange={(e) => setParam({ sort: e.target.value === "newest" ? "" : e.target.value })}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="total_desc">Total: high to low</option>
            <option value="total_asc">Total: low to high</option>
          </select>
        </label>
        <button type="button" disabled={!filtered && sort === "newest"} className="btn-secondary btn-md" onClick={() => { setText(""); setSp({}, { replace: true }); }}>
          <RiCloseLine className="w-4 h-4" /> Clear
        </button>
      </div>

      {isLoading && <div className="py-16 flex justify-center"><Spinner /></div>}
      {isError && <p role="alert" className="card p-4 text-sm text-red-700">{errMessage(error, "Could not load purchase orders.")}</p>}

      {!isLoading && !isError && list.length === 0 && (
        <div className="card p-10 text-center">
          <p className="font-semibold text-slate-800">{filtered ? "No purchase orders match your filters." : "No purchase orders yet."}</p>
          <p className="text-sm text-slate-500 mt-1">
            {filtered ? "Try a different search or clear the filters."
              : canCreate ? "Award a tender, then raise a purchase order for the winning vendor." : "Orders issued to you will appear here."}
          </p>
        </div>
      )}

      {list.length > 0 && (
        <div className={`card overflow-hidden transition-opacity ${isFetching ? "opacity-70" : ""}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="text-left px-4 py-3">PO number</th>
                  <th className="text-left px-4 py-3">Tender</th>
                  <th className="text-left px-4 py-3">{user?.role === "vendor" ? "Buyer" : "Vendor"}</th>
                  <th className="text-left px-4 py-3">Type</th>
                  <th className="text-left px-4 py-3">Expected delivery</th>
                  <th className="text-left px-4 py-3">Progress</th>
                  <th className="text-right px-4 py-3">Total</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold">
                      <Link to={`/purchase-orders/${po.id}`} className="text-blue-600 hover:text-blue-700">{po.poNumber}</Link>
                      {po.title && <p className="text-xs font-normal text-slate-500 truncate max-w-[14rem]">{po.title}</p>}
                    </td>
                    <td className="px-4 py-3 max-w-[14rem]"><span className="line-clamp-2 break-words">{po.tender?.title}</span></td>
                    <td className="px-4 py-3">{(user?.role === "vendor" ? po.company?.name : po.vendor?.name) || "—"}</td>
                    <td className="px-4 py-3 capitalize">{po.orderType}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDate(po.deliveryDate)}</td>
                    <td className="px-4 py-3">{po.status === "draft" ? <span className="text-slate-400">—</span> : <DeliveryProgress compact value={po.deliveryProgress} />}</td>
                    <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">{formatMoney(po.total)}</td>
                    <td className="px-4 py-3"><PoStatusBadge status={po.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Link to={`/purchase-orders/${po.id}`} title="View" aria-label={`View ${po.poNumber}`} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"><RiEyeLine className="w-4 h-4" /></Link>
                        {po.canEdit && <Link to={`/purchase-orders/${po.id}/edit`} title="Edit" aria-label={`Edit ${po.poNumber}`} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"><RiEditLine className="w-4 h-4" /></Link>}
                        <button type="button" title="Download PDF" aria-label={`Download ${po.poNumber} PDF`} onClick={() => onPdf(po)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"><RiDownload2Line className="w-4 h-4" /></button>
                        {po.canDelete && <button type="button" title="Delete" aria-label={`Delete ${po.poNumber}`} onClick={() => setToDelete(po)} className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"><RiDeleteBinLine className="w-4 h-4" /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pg && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-500">{pg.total} purchase order{pg.total === 1 ? "" : "s"}</p>
          <Pagination page={pg.page} pages={pg.totalPages} onPageChange={(p) => setParam({ page: String(p) })} disabled={isFetching} />
        </div>
      )}

      {toDelete && (
        <Confirmation
          message={`Delete draft ${toDelete.poNumber}? This cannot be undone.`}
          onConfirm={onDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
    </main>
  );
};

export default PurchaseOrderList;
