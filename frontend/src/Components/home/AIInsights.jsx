import React from "react";
import { Link } from "react-router-dom";
import {
  RiSparklingLine, RiTimeLine, RiAlertLine, RiThumbUpLine,
  RiFileTextLine, RiRefreshLine,
} from "react-icons/ri";
import { useInsightsOverviewQuery, useAiInsightsQuery } from "../../api/insights";

const errMsg = (e, fallback) => e?.response?.data?.message ?? fallback;

const LEVEL = {
  high:   "bg-red-50 text-red-700 border-red-100",
  medium: "bg-amber-50 text-amber-700 border-amber-100",
  low:    "bg-emerald-50 text-emerald-700 border-emerald-100",
};
const URGENCY = {
  critical: "bg-red-50 text-red-700",
  soon:     "bg-amber-50 text-amber-700",
  upcoming: "bg-blue-50 text-blue-700",
};

const Section = ({ icon: Icon, title, hint, children, action }) => (
  <section className="card p-5">
    <div className="flex items-start gap-2 mb-3">
      <Icon className="w-5 h-5 text-blue-600 mt-0.5" />
      <div className="flex-1">
        <h2 className="font-semibold text-slate-800">{title}</h2>
        {hint && <p className="text-xs text-slate-400">{hint}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>
);

const Empty = ({ children }) => <p className="text-sm text-slate-400 py-2">{children}</p>;

const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const TenderLink = ({ id, children }) => (
  <Link to={`/tender/${id}`} className="font-medium text-slate-800 hover:text-blue-600">{children}</Link>
);

const AIInsights = () => {
  const overview = useInsightsOverviewQuery();
  const o = overview.data;
  const ai = useAiInsightsQuery(Boolean(o?.aiAvailable));

  if (overview.isLoading) {
    return (
      <div className="p-6 grid gap-5" aria-busy="true">
        {[0, 1, 2].map((i) => <div key={i} className="card h-40 animate-pulse bg-slate-100" />)}
      </div>
    );
  }
  if (overview.isError) {
    return (
      <div className="p-6 text-center py-16">
        <p className="text-slate-700 font-semibold mb-1">Couldn’t load insights</p>
        <p className="text-slate-400 text-sm mb-4">{errMsg(overview.error, "Something went wrong. Please try again.")}</p>
        <button onClick={() => overview.refetch()} className="btn-primary btn-md">Retry</button>
      </div>
    );
  }

  return (
    <div className="p-6 grid gap-5 max-w-5xl">
      <p className="text-sm text-slate-500">
        Based on {o.openTenderCount} open tender{o.openTenderCount === 1 ? "" : "s"} · updated {new Date(o.generatedAt).toLocaleTimeString()}
      </p>

      {/* AI summaries + eligibility / documents */}
      <Section
        icon={RiSparklingLine}
        title="AI tender summaries"
        hint="Summaries come from the tender listing; eligibility and documents come only from uploaded tender PDFs."
        action={o.aiAvailable && (
          <button onClick={() => ai.refetch()} disabled={ai.isFetching}
            className="btn-secondary btn-sm flex items-center gap-1.5">
            <RiRefreshLine className={`w-3.5 h-3.5 ${ai.isFetching ? "animate-spin" : ""}`} /> Refresh
          </button>
        )}
      >
        {!o.aiAvailable ? (
          <Empty>AI is not configured on this server (set OPENAI_API_KEY). The other insights below still work.</Empty>
        ) : ai.isLoading ? (
          <div className="space-y-3 animate-pulse" aria-busy="true">
            {[0, 1, 2].map((i) => <div key={i} className="h-16 rounded-lg bg-slate-100" />)}
          </div>
        ) : ai.isError ? (
          <div>
            <p className="text-sm text-red-500 mb-2">{errMsg(ai.error, "AI insights are unavailable right now.")}</p>
            <button onClick={() => ai.refetch()} className="btn-secondary btn-sm">Try again</button>
          </div>
        ) : ai.data?.tenders.length === 0 ? (
          <Empty>No open tenders to summarise yet.</Empty>
        ) : (
          <div className="grid gap-4">
            {ai.data.tenders.map((t) => (
              <article key={t.id} className="rounded-lg border border-slate-100 p-4">
                <TenderLink id={t.id}>{t.title}</TenderLink>
                <p className="text-sm text-slate-600 mt-1">{t.summary}</p>
                {t.basedOn === "document" ? (
                  <div className="grid sm:grid-cols-2 gap-4 mt-3">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Eligibility</h3>
                      {t.eligibility.length ? (
                        <ul className="list-disc pl-4 text-sm text-slate-600 space-y-0.5">
                          {t.eligibility.map((x, i) => <li key={i}>{x}</li>)}
                        </ul>
                      ) : <p className="text-sm text-slate-400">Not stated in the excerpts.</p>}
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Required documents</h3>
                      {t.requiredDocuments.length ? (
                        <ul className="list-disc pl-4 text-sm text-slate-600 space-y-0.5">
                          {t.requiredDocuments.map((x, i) => <li key={i}>{x}</li>)}
                        </ul>
                      ) : <p className="text-sm text-slate-400">Not stated in the excerpts.</p>}
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-400 flex items-center gap-1">
                    <RiFileTextLine className="w-3.5 h-3.5" />
                    No tender document uploaded, so eligibility and required documents can’t be determined.
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </Section>

      <Section icon={RiTimeLine} title="Upcoming deadlines" hint="Open tenders closing within 14 days">
        {o.deadlines.length === 0 ? <Empty>No open tenders are closing in the next 14 days.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {o.deadlines.map((d) => (
              <li key={d.id} className="py-2 flex items-center gap-3">
                <span className={`text-xs font-semibold px-2 py-1 rounded-full whitespace-nowrap ${URGENCY[d.urgency]}`}>
                  {d.daysLeft} day{d.daysLeft === 1 ? "" : "s"} left
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate"><TenderLink id={d.id}>{d.title}</TenderLink></div>
                  <div className="text-xs text-slate-400">{d.category} · closes {fmtDate(d.deadline)} · {d.bidCount} bid{d.bidCount === 1 ? "" : "s"}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section icon={RiAlertLine} title="Tender risk analysis" hint="Rule-based flags calculated from each tender’s listing data">
        {o.risks.length === 0 ? <Empty>No risk flags found on open tenders.</Empty> : (
          <ul className="grid gap-3">
            {o.risks.map((r) => (
              <li key={r.id} className="rounded-lg border border-slate-100 p-3">
                <div className="flex items-center gap-2">
                  <span className={`text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full border ${LEVEL[r.level]}`}>{r.level} risk</span>
                  <div className="truncate"><TenderLink id={r.id}>{r.title}</TenderLink></div>
                </div>
                <ul className="list-disc pl-5 mt-2 text-sm text-slate-600 space-y-0.5">
                  {r.factors.map((f, i) => <li key={i}>{f}</li>)}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        icon={RiThumbUpLine}
        title="Recommended tenders"
        hint={o.recommendations.personalised
          ? "Based on categories, locations and values of tenders you have bid on"
          : "You haven’t bid yet, so these are open tenders with time left and low competition"}
      >
        {o.recommendations.items.length === 0 ? <Empty>No recommendations right now.</Empty> : (
          <ul className="grid gap-3 md:grid-cols-2">
            {o.recommendations.items.map((r) => (
              <li key={r.id} className="rounded-lg border border-slate-100 p-3">
                <TenderLink id={r.id}>{r.title}</TenderLink>
                <div className="text-xs text-slate-400 mt-0.5">
                  {r.category}{r.state ? ` · ${r.state}` : ""} · ₹ {r.cost} L{r.deadline ? ` · closes ${fmtDate(r.deadline)}` : ""}
                </div>
                <ul className="list-disc pl-5 mt-2 text-sm text-slate-600 space-y-0.5">
                  {r.reasons.map((x, i) => <li key={i}>{x}</li>)}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
};

export default AIInsights;
