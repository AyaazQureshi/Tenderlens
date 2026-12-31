import React from "react";
import { Link } from "react-router-dom";
import StatusBadge from "../ui/StatusBadge";
import { daysLeftLabel, formatCount, formatDate, formatLakhs } from "./format";

const Panel = ({ title, hint, children }) => (
  <section className="card p-4 min-w-0">
    <h3 className="font-semibold text-slate-800 text-sm">{title}</h3>
    {hint && <p className="text-xs text-slate-400">{hint}</p>}
    <div className="mt-3 overflow-x-auto">{children}</div>
  </section>
);

const Empty = ({ children }) => <p className="text-sm text-slate-400 py-3">{children}</p>;

const Th = ({ children, right }) => (
  <th className={`py-2 pr-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400 whitespace-nowrap ${right ? "text-right" : "text-left"}`}>{children}</th>
);
const Td = ({ children, right, className = "" }) => (
  <td className={`py-2 pr-3 text-sm text-slate-600 align-top ${right ? "text-right whitespace-nowrap" : ""} ${className}`}>{children}</td>
);

const TenderLink = ({ id, children }) => (
  <Link to={`/tender/${id}`} className="font-medium text-slate-800 hover:text-blue-600 line-clamp-2">{children}</Link>
);

const URGENCY = (d) =>
  d === null ? "bg-slate-100 text-slate-500" : d <= 3 ? "bg-red-50 text-red-700" : d <= 7 ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-700";

export const DepartmentsTable = ({ data, onSelect, selected }) => (
  <Panel
    title="Top departments / organisations"
    hint={`${formatCount(data.distinctDepartments)} in view${data.withoutDepartment ? ` · ${formatCount(data.withoutDepartment)} tender${data.withoutDepartment === 1 ? "" : "s"} without a department` : ""}`}
  >
    {data.rows.length === 0 ? <Empty>No department information for this selection.</Empty> : (
      <table className="w-full min-w-[420px]">
        <thead><tr><Th>Department</Th><Th right>Tenders</Th><Th right>Share</Th><Th right>Reserve value</Th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {data.rows.map((r) => (
            <tr key={r.name}>
              <Td>
                <button type="button" onClick={() => onSelect?.(r.name)} title="Filter the dashboard by this department"
                  className={`text-left font-medium hover:text-blue-600 ${selected?.toLowerCase() === r.name.toLowerCase() ? "text-blue-600" : "text-slate-800"}`}>
                  {r.name}
                </button>
              </Td>
              <Td right>{formatCount(r.count)}</Td>
              <Td right>{r.share}%</Td>
              <Td right>{r.totalValue > 0 ? formatLakhs(r.totalValue) : "—"}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </Panel>
);

export const RecentTable = ({ rows }) => (
  <Panel title="Recent tenders" hint="Newest listings in this selection">
    {rows.length === 0 ? <Empty>No tenders to show.</Empty> : (
      <table className="w-full min-w-[560px]">
        <thead><tr><Th>Tender</Th><Th>Department</Th><Th>Status</Th><Th right>Reserve</Th><Th right>Listed</Th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((t) => (
            <tr key={t.id}>
              <Td className="max-w-[260px]"><TenderLink id={t.id}>{t.title}</TenderLink><span className="text-xs text-slate-400">{t.category}{t.state ? ` · ${t.state}` : ""}</span></Td>
              <Td>{t.department ?? <span className="text-slate-300">—</span>}</Td>
              <Td><StatusBadge status={t.status} /></Td>
              <Td right>{t.cost > 0 ? formatLakhs(t.cost) : "—"}</Td>
              <Td right>{formatDate(t.createdAt)}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </Panel>
);

export const UpcomingTable = ({ rows }) => (
  <Panel title="Upcoming deadlines" hint="Open tenders closing soonest">
    {rows.length === 0 ? <Empty>No open tenders with an upcoming deadline in this selection.</Empty> : (
      <table className="w-full min-w-[520px]">
        <thead><tr><Th>Tender</Th><Th>Department</Th><Th right>Closes</Th><Th right>Time left</Th><Th right>Bids</Th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((t) => (
            <tr key={t.id}>
              <Td className="max-w-[240px]"><TenderLink id={t.id}>{t.title}</TenderLink><span className="text-xs text-slate-400">{t.category}</span></Td>
              <Td>{t.department ?? <span className="text-slate-300">—</span>}</Td>
              <Td right>{formatDate(t.deadline)}</Td>
              <Td right><span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${URGENCY(t.daysLeft)}`}>{daysLeftLabel(t.daysLeft)}</span></Td>
              <Td right>{formatCount(t.bidCount)}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </Panel>
);

export const AwardedTable = ({ rows }) => (
  <Panel title="Awarded tenders" hint="Most recently awarded; amount is the accepted bid">
    {rows.length === 0 ? <Empty>No awarded tenders in this selection.</Empty> : (
      <table className="w-full min-w-[520px]">
        <thead><tr><Th>Tender</Th><Th>Department</Th><Th right>Reserve</Th><Th right>Awarded amount</Th><Th right>Awarded</Th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((t) => (
            <tr key={t.id}>
              <Td className="max-w-[240px]"><TenderLink id={t.id}>{t.title}</TenderLink><span className="text-xs text-slate-400">{t.category}</span></Td>
              <Td>{t.department ?? <span className="text-slate-300">—</span>}</Td>
              <Td right>{t.cost > 0 ? formatLakhs(t.cost) : "—"}</Td>
              <Td right>{t.awardedAmount != null ? formatLakhs(t.awardedAmount) : "—"}</Td>
              <Td right>{formatDate(t.awardedAt)}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </Panel>
);
