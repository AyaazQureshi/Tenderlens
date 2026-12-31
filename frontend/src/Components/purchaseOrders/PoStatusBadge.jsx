import React from "react";
import { PO_STATUS_META } from "./poUtils";

const PoStatusBadge = ({ status, className = "" }) => {
  const m = PO_STATUS_META[status] ?? { label: status ?? "—", cls: "bg-slate-100 text-slate-600 border-slate-200" };
  return (
    <span className={`badge ${m.cls} ${className}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
      {m.label}
    </span>
  );
};

export default PoStatusBadge;
