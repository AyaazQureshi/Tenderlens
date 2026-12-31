import React from "react";
import { Bar, Doughnut, Line } from "react-chartjs-2";
import { BRAND, GRID, SERIES_COLORS, STATUS_COLORS, TEXT } from "./chartSetup";
import { formatCount, formatMonth, shorten } from "./format";

const ChartCard = ({ title, hint, children, className = "" }) => (
  <section className={`card p-4 min-w-0 ${className}`}>
    <h3 className="font-semibold text-slate-800 text-sm">{title}</h3>
    {hint && <p className="text-xs text-slate-400 mb-3">{hint}</p>}
    {!hint && <div className="mb-3" />}
    {children}
  </section>
);

/** Fixed-height wrapper: Chart.js needs a sized parent to be responsive on small screens. */
const Frame = ({ height = "h-64", children }) => <div className={`relative w-full ${height}`}>{children}</div>;

const baseScales = (extra = {}) => ({
  x: { grid: { display: false }, ticks: { color: TEXT, maxRotation: 45, autoSkip: true, ...(extra.x ?? {}) } },
  y: {
    beginAtZero: true,
    grid: { color: GRID },
    ticks: { color: TEXT, precision: 0, ...(extra.y ?? {}) },
  },
});

const legendBottom = { position: "bottom", labels: { boxWidth: 12, color: TEXT, usePointStyle: true } };

const pct = (value, total) => (total > 0 ? ` (${((value / total) * 100).toFixed(1)}%)` : "");

const doughnutTooltip = {
  callbacks: {
    label: (ctx) => {
      const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
      return ` ${ctx.label}: ${formatCount(ctx.parsed)} tender${ctx.parsed === 1 ? "" : "s"}${pct(ctx.parsed, total)}`;
    },
  },
};

const StatusChart = ({ data }) => (
  <ChartCard title="Status distribution" hint="Open tenders past their deadline are counted as closed">
    <Frame>
      <Doughnut
        role="img"
        aria-label="Doughnut chart of tender status distribution"
        data={{
          labels: data.map((d) => d.label),
          datasets: [{ data: data.map((d) => d.count), backgroundColor: data.map((d) => STATUS_COLORS[d.key] ?? STATUS_COLORS.other), borderWidth: 2, borderColor: "#fff" }],
        }}
        options={{ responsive: true, maintainAspectRatio: false, cutout: "62%", plugins: { legend: legendBottom, tooltip: doughnutTooltip } }}
      />
    </Frame>
  </ChartCard>
);

const MonthlyChart = ({ monthly }) => (
  <ChartCard
    title="Tenders listed per month"
    hint={`By listing date (the schema has no separate publication date)${monthly.truncated ? " · very large result: trend is partial" : ""}`}
    className="lg:col-span-2"
  >
    <Frame>
      <Bar
        role="img"
        aria-label="Bar chart of tenders listed per month"
        data={{
          labels: monthly.points.map((p) => formatMonth(p.month)),
          datasets: [{ label: "Tenders listed", data: monthly.points.map((p) => p.count), backgroundColor: BRAND, borderRadius: 4, maxBarThickness: 36 }],
        }}
        options={{ responsive: true, maintainAspectRatio: false, scales: baseScales(), plugins: { legend: { display: false } } }}
      />
    </Frame>
  </ChartCard>
);

const ValueChart = ({ dist }) => (
  <ChartCard
    title="Tender value distribution"
    hint={`Reserve (minimum bid) price ranges${dist.withoutValue ? ` · ${formatCount(dist.withoutValue)} tender${dist.withoutValue === 1 ? "" : "s"} without a value excluded` : ""}`}
  >
    <Frame>
      <Bar
        role="img"
        aria-label="Bar chart of tenders by value range"
        data={{
          labels: dist.buckets.map((b) => b.label),
          datasets: [{ label: "Tenders", data: dist.buckets.map((b) => b.count), backgroundColor: "#0891b2", borderRadius: 4, maxBarThickness: 36 }],
        }}
        options={{ responsive: true, maintainAspectRatio: false, scales: baseScales(), plugins: { legend: { display: false } } }}
      />
    </Frame>
  </ChartCard>
);

const DepartmentsChart = ({ rows, total }) => (
  <ChartCard title="Top departments / organisations" hint="By number of tenders">
    <Frame height={rows.length > 5 ? "h-80" : "h-64"}>
      <Bar
        role="img"
        aria-label="Horizontal bar chart of top departments by tender count"
        data={{
          labels: rows.map((r) => shorten(r.name, 26)),
          datasets: [{ label: "Tenders", data: rows.map((r) => r.count), backgroundColor: "#7c3aed", borderRadius: 4, maxBarThickness: 22 }],
        }}
        options={{
          indexAxis: "y",
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { beginAtZero: true, grid: { color: GRID }, ticks: { color: TEXT, precision: 0 } },
            y: { grid: { display: false }, ticks: { color: TEXT } },
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                title: (items) => rows[items[0].dataIndex]?.name ?? "",
                label: (ctx) => ` ${formatCount(ctx.parsed.x)} tender${ctx.parsed.x === 1 ? "" : "s"}${pct(ctx.parsed.x, total)}`,
              },
            },
          },
        }}
      />
    </Frame>
  </ChartCard>
);

const CategoryChart = ({ rows }) => (
  <ChartCard title="Tenders by category" hint="Smaller categories are grouped as “Other”">
    <Frame height="h-72">
      <Doughnut
        role="img"
        aria-label="Doughnut chart of tenders by category"
        data={{
          labels: rows.map((r) => r.name),
          datasets: [{ data: rows.map((r) => r.count), backgroundColor: rows.map((_, i) => SERIES_COLORS[i % SERIES_COLORS.length]), borderWidth: 2, borderColor: "#fff" }],
        }}
        options={{ responsive: true, maintainAspectRatio: false, cutout: "55%", plugins: { legend: legendBottom, tooltip: doughnutTooltip } }}
      />
    </Frame>
  </ChartCard>
);

const AwardsChart = ({ awards }) => (
  <ChartCard
    title="Award trend"
    hint={`Awards per month, dated by when the winning bid was accepted${awards.awardedWithoutDate ? ` · ${formatCount(awards.awardedWithoutDate)} awarded tender${awards.awardedWithoutDate === 1 ? "" : "s"} have no recorded award date` : ""}`}
    className="lg:col-span-2"
  >
    <Frame>
      <Line
        role="img"
        aria-label="Line chart of awards per month"
        data={{
          labels: awards.points.map((p) => formatMonth(p.month)),
          datasets: [{
            label: "Awards", data: awards.points.map((p) => p.count), borderColor: "#7c3aed", backgroundColor: "rgba(124,58,237,.12)",
            fill: true, tension: 0.25, pointRadius: 3, pointBackgroundColor: "#7c3aed",
          }],
        }}
        options={{ responsive: true, maintainAspectRatio: false, scales: baseScales(), plugins: { legend: { display: false } } }}
      />
    </Frame>
  </ChartCard>
);

const DeadlinesChart = ({ deadlines }) => (
  <ChartCard
    title="Upcoming deadlines"
    hint={`Open tenders by time left${deadlines.noDeadline ? ` · ${formatCount(deadlines.noDeadline)} open without a deadline not shown` : ""}`}
  >
    <Frame>
      <Bar
        role="img"
        aria-label="Bar chart of open tenders by time left until their deadline"
        data={{
          labels: deadlines.buckets.map((b) => b.label),
          datasets: [{
            label: "Open tenders", data: deadlines.buckets.map((b) => b.count), borderRadius: 4, maxBarThickness: 36,
            backgroundColor: ["#dc2626", "#f59e0b", "#eab308", "#16a34a", "#0891b2", "#2563eb"],
          }],
        }}
        options={{ responsive: true, maintainAspectRatio: false, scales: baseScales(), plugins: { legend: { display: false } } }}
      />
    </Frame>
  </ChartCard>
);

/**
 * Renders only the charts whose data can be calculated for the current selection; the reasons
 * for any that are left out are listed underneath instead of drawing an empty or misleading chart.
 */
const AnalyticsCharts = ({ analytics }) => {
  const { charts, kpis } = analytics;
  const skipped = [];

  const hasStatus = charts.status.length > 0;
  const hasMonthly = charts.monthly.points.length > 0;
  const hasValue = charts.valueDistribution.available && charts.valueDistribution.buckets.some((b) => b.count > 0);
  const hasDepts = charts.topDepartments.length > 0;
  const hasCats = charts.categories.length > 0;
  const hasAwards = charts.awards.available && charts.awards.points.length > 0;
  const hasDeadlines = charts.deadlines.buckets.some((b) => b.count > 0);

  if (!hasValue) skipped.push("Value distribution: no tender in this selection has a value set.");
  if (!hasDepts) skipped.push("Top departments: no tender in this selection names its issuing organisation.");
  if (!hasAwards) skipped.push("Award trend: no awarded tender in this selection has a recorded award date.");
  if (!hasDeadlines) {
    skipped.push(
      kpis.open === 0
        ? "Upcoming deadlines: there are no open tenders in this selection."
        : "Upcoming deadlines: none of the open tenders in this selection has a deadline.",
    );
  }

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {hasStatus && <StatusChart data={charts.status} />}
        {hasMonthly && <MonthlyChart monthly={charts.monthly} />}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {hasDepts && <div className="lg:col-span-2 min-w-0"><DepartmentsChart rows={charts.topDepartments} total={kpis.total} /></div>}
        {hasCats && <CategoryChart rows={charts.categories} />}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {hasValue && <ValueChart dist={charts.valueDistribution} />}
        {hasAwards && <AwardsChart awards={charts.awards} />}
        {hasDeadlines && <DeadlinesChart deadlines={charts.deadlines} />}
      </div>

      {skipped.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500" data-testid="skipped-charts">
          <p className="font-semibold text-slate-600 mb-1">Not shown for this selection</p>
          <ul className="list-disc pl-4 space-y-0.5">{skipped.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
      )}
    </div>
  );
};

export default AnalyticsCharts;
