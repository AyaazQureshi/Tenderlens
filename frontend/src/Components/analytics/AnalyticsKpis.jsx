import React from "react";
import {
  RiFileList3Line, RiCheckboxCircleLine, RiTimeLine, RiLockLine,
  RiMoneyDollarCircleLine, RiBarChart2Line, RiAlarmWarningLine, RiAwardLine,
} from "react-icons/ri";
import { formatCount, formatLakhs } from "./format";

const Kpi = ({ icon: Icon, label, value, sub, color, bg, unavailable }) => (
  <div className="card p-4 flex items-start gap-3" data-testid="kpi-card">
    <div className={`w-10 h-10 rounded-xl ${bg} flex items-center justify-center flex-shrink-0`}>
      <Icon className={`w-5 h-5 ${color}`} />
    </div>
    <div className="min-w-0">
      <p className={`text-2xl font-bold leading-none ${unavailable ? "text-slate-300" : "text-slate-900"}`}>{value}</p>
      <p className="text-sm text-slate-500 mt-1">{label}</p>
      {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
    </div>
  </div>
);

/** KPI cards. Money cards say "Not available" instead of showing a made-up zero. */
const AnalyticsKpis = ({ kpis }) => {
  const v = kpis.value;
  const av = kpis.awardedValue;

  const cards = [
    { icon: RiFileList3Line, label: "Total tenders", value: formatCount(kpis.total), color: "text-blue-600", bg: "bg-blue-50" },
    { icon: RiBarChart2Line, label: "Open now", value: formatCount(kpis.open), sub: "Accepting bids", color: "text-green-600", bg: "bg-green-50" },
    { icon: RiCheckboxCircleLine, label: "Awarded", value: formatCount(kpis.awarded), color: "text-violet-600", bg: "bg-violet-50" },
    {
      icon: RiLockLine, label: "Closed / expired", value: formatCount(kpis.closed),
      sub: kpis.cancelled > 0 ? `+ ${formatCount(kpis.cancelled)} cancelled` : undefined, color: "text-sky-600", bg: "bg-sky-50",
    },
    {
      icon: RiAlarmWarningLine, label: "Closing in 7 days", value: formatCount(kpis.closingSoon7d),
      sub: "Open tenders", color: kpis.closingSoon7d > 0 ? "text-amber-600" : "text-slate-400", bg: kpis.closingSoon7d > 0 ? "bg-amber-50" : "bg-slate-50",
    },
    {
      icon: RiMoneyDollarCircleLine, label: "Total reserve value",
      value: v.available ? formatLakhs(v.totalReserve) : "Not available",
      sub: v.available
        ? `Minimum bid prices${v.tendersWithoutValue ? ` · ${formatCount(v.tendersWithoutValue)} without a value` : ""}`
        : "No tender has a value set",
      color: "text-emerald-600", bg: "bg-emerald-50", unavailable: !v.available,
    },
    {
      icon: RiMoneyDollarCircleLine, label: "Average reserve value",
      value: v.available ? formatLakhs(v.averageReserve) : "Not available",
      sub: v.available ? `Across ${formatCount(v.tendersWithValue)} tenders with a value` : undefined,
      color: "text-teal-600", bg: "bg-teal-50", unavailable: !v.available,
    },
    {
      icon: RiAwardLine, label: "Awarded amount",
      value: av.available ? formatLakhs(av.total) : "Not available",
      sub: av.available ? `Accepted bids on ${formatCount(av.awardsCounted)} tenders` : "No accepted bids in view",
      color: "text-purple-600", bg: "bg-purple-50", unavailable: !av.available,
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {cards.map((c) => <Kpi key={c.label} {...c} />)}
    </div>
  );
};

export default AnalyticsKpis;
