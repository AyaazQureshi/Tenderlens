import React, { useRef, useState } from "react";
import { RiFilePdf2Line, RiSendPlaneLine, RiUploadLine, RiDeleteBinLine, RiDownloadLine } from "react-icons/ri";
import { toast } from "react-toastify";
import {
  useTenderDocumentQuery,
  useUploadTenderDocument,
  useDeleteTenderDocument,
  useAskTender,
  downloadTenderDocument,
} from "../../api/tender";

const errMsg = (err, fallback) => err?.response?.data?.message || fallback;

/**
 * "Ask This Tender": owner uploads a PDF; anyone who can view the tender asks questions
 * and gets an answer with page-numbered source excerpts. Authorization is enforced by the
 * API — `isOwner` only decides which controls are shown.
 */
const AskTenderPanel = ({ tenderId, isOwner, tenderStatus }) => {
  const fileRef = useRef(null);
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState(null);

  const { data: doc, isLoading } = useTenderDocumentQuery(tenderId);
  const upload = useUploadTenderDocument(tenderId);
  const remove = useDeleteTenderDocument(tenderId);
  const ask = useAskTender(tenderId);

  const canManage = isOwner && ["draft", "open"].includes(tenderStatus);

  const onFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      return toast.error("Please choose a PDF file.");
    }
    if (file.size > 10 * 1024 * 1024) return toast.error("PDF must be 10 MB or smaller.");
    setResult(null);
    upload.mutate(file, {
      onSuccess: () => toast.success("Uploaded. Indexing the document…"),
      onError: (err) => toast.error(errMsg(err, "Upload failed.")),
    });
  };

  const onAsk = (e) => {
    e.preventDefault();
    const q = question.trim();
    if (q.length < 3 || ask.isLoading) return;
    setResult(null);
    ask.mutate(q, {
      onSuccess: (res) => setResult({ q, ...res.data }),
      onError: (err) => toast.error(errMsg(err, "Could not get an answer.")),
    });
  };

  const onDelete = () => {
    if (!window.confirm("Delete this document and its search index?")) return;
    remove.mutate(undefined, {
      onSuccess: () => { setResult(null); toast.success("Document deleted."); },
      onError: (err) => toast.error(errMsg(err, "Delete failed.")),
    });
  };

  if (isLoading) return null;
  // Nothing to show to non-owners when no document was provided.
  if (!doc && !canManage) return null;

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
      <h2 className="text-lg font-semibold text-slate-800">Ask this tender</h2>

      {!doc && canManage && (
        <p className="text-sm text-slate-500">
          Upload the tender document (text-based PDF, up to 10 MB) so bidders can ask questions about it.
        </p>
      )}

      {doc && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
          <RiFilePdf2Line className="text-red-500 text-xl" />
          <span className="font-medium">{doc.fileName}</span>
          <span>
            {doc.status === "ready" && `${doc.pageCount} pages · indexed`}
            {doc.status === "processing" && "Indexing…"}
            {doc.status === "failed" && <span className="text-red-600">Failed: {doc.errorMessage || "unknown error"}</span>}
          </span>
          <button type="button" className="inline-flex items-center gap-1 text-blue-600 hover:underline"
            onClick={() => downloadTenderDocument(tenderId, doc.fileName).catch((e) => toast.error(errMsg(e, "Download failed.")))}>
            <RiDownloadLine /> Download
          </button>
          {canManage && (
            <button type="button" onClick={onDelete} disabled={remove.isLoading}
              className="inline-flex items-center gap-1 text-red-600 hover:underline disabled:opacity-50">
              <RiDeleteBinLine /> Delete
            </button>
          )}
        </div>
      )}

      {canManage && (
        <>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={onFile} />
          <button type="button" onClick={() => fileRef.current?.click()}
            disabled={upload.isLoading || doc?.status === "processing"}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 text-white text-sm disabled:opacity-50">
            <RiUploadLine /> {upload.isLoading ? "Uploading…" : doc ? "Replace PDF" : "Upload PDF"}
          </button>
        </>
      )}

      {doc?.status === "ready" && (
        <form onSubmit={onAsk} className="flex gap-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={500}
            placeholder="e.g. What is the bid security amount?"
            className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />
          <button type="submit" disabled={ask.isLoading || question.trim().length < 3}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm disabled:opacity-50">
            <RiSendPlaneLine /> {ask.isLoading ? "Searching…" : "Ask"}
          </button>
        </form>
      )}

      {result && (
        <div className="space-y-3">
          <p className="text-xs text-slate-500">Q: {result.q}</p>
          <p className={`whitespace-pre-wrap text-sm ${result.grounded ? "text-slate-800" : "text-amber-700"}`}>
            {result.answer}
          </p>
          {result.grounded && result.sources?.length > 0 && (
            <ul className="space-y-2">
              {result.sources.map((s) => (
                <li key={s.ref} className="border-l-4 border-blue-300 bg-slate-50 rounded p-3 text-xs text-slate-600">
                  <div className="font-semibold text-slate-700 mb-1">[{s.ref}] {s.pageLabel}</div>
                  <div className="whitespace-pre-wrap">{s.text}</div>
                </li>
              ))}
            </ul>
          )}
          {!result.grounded && (
            <p className="text-xs text-slate-500">No source is shown because nothing in the document supports an answer.</p>
          )}
        </div>
      )}
    </section>
  );
};

export default AskTenderPanel;
