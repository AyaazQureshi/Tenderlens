import React from "react";
import { formatPercent } from "./poUtils";

const DeliveryProgress = ({ value = 0, compact = false }) => {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className={compact ? "min-w-[6rem]" : "w-full"} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} aria-label="Delivery progress">
      <div className="flex items-center gap-2">
        <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
          <div className={`h-full rounded-full transition-all ${v >= 100 ? "bg-emerald-500" : "bg-blue-500"}`} style={{ width: `${v}%` }} />
        </div>
        <span className="text-xs font-semibold text-slate-700 tabular-nums w-12 text-right">{formatPercent(v)}</span>
      </div>
    </div>
  );
};

export default DeliveryProgress;
