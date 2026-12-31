import React from "react";
import { RiArrowLeftSLine, RiArrowRightSLine } from "react-icons/ri";

// 1 … 4 5 [6] 7 8 … 20
const pageItems = (page, pages) => {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const items = new Set([1, 2, pages - 1, pages, page - 1, page, page + 1]);
  const sorted = [...items].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
  const out = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push("…");
    out.push(p);
  });
  return out;
};

const Pagination = ({ page, pages, onPageChange, disabled = false }) => {
  if (!pages || pages <= 1) return null;
  const btn = "min-w-[2.25rem] h-9 px-2 rounded-lg text-sm font-medium transition-colors";

  return (
    <nav aria-label="Pagination" className="flex items-center justify-center gap-1 flex-wrap mt-8">
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={disabled || page <= 1}
        className={`${btn} flex items-center text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent`}
        aria-label="Previous page"
      >
        <RiArrowLeftSLine className="w-5 h-5" />
      </button>

      {pageItems(page, pages).map((item, i) =>
        item === "…" ? (
          <span key={`gap-${i}`} className="px-1 text-slate-400">…</span>
        ) : (
          <button
            key={item}
            type="button"
            onClick={() => onPageChange(item)}
            disabled={disabled}
            aria-current={item === page ? "page" : undefined}
            className={`${btn} ${item === page ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}
          >
            {item}
          </button>
        )
      )}

      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={disabled || page >= pages}
        className={`${btn} flex items-center text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-transparent`}
        aria-label="Next page"
      >
        <RiArrowRightSLine className="w-5 h-5" />
      </button>
    </nav>
  );
};

export default Pagination;