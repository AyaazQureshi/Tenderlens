import React, { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { RiArrowRightLine } from "react-icons/ri";
import Navbar from "../Components/Navbar";
import { GetMyDetailsQuery } from "../api/user";
import { EXPLORE_TOOLS } from "../Components/tools/exploreToolsConfig";

// Phase 1: navigation + page shell only. Tool cards are placeholders until their phase ships.
const ToolCard = ({ tool, highlighted }) => {
  const Icon = tool.icon;
  const available = Boolean(tool.path);
  return (
    <div
      id={tool.id}
      className={`card-hover p-6 flex flex-col scroll-mt-24 ${
        highlighted ? "ring-2 ring-blue-500" : ""
      }`}
    >
      <div className="flex items-start justify-between mb-4">
        <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center">
          <Icon className="w-6 h-6 text-blue-600" />
        </div>
        {!available && <span className="badge-pending">Coming soon</span>}
      </div>
      <h3 className="text-lg font-bold text-slate-900 mb-2">{tool.title}</h3>
      <p className="text-sm text-slate-500 leading-relaxed mb-6 flex-1">{tool.description}</p>
      {available ? (
        <Link to={tool.path} className="btn-primary btn-md">
          Open tool <RiArrowRightLine className="w-4 h-4" />
        </Link>
      ) : (
        <button type="button" disabled className="btn-secondary btn-md">
          Coming soon
        </button>
      )}
    </div>
  );
};

const ExploreToolsPage = () => {
  const { data: user } = GetMyDetailsQuery();
  const { hash } = useLocation();
  const activeId = hash ? hash.slice(1) : "";

  // Scroll to the card the dropdown linked to (e.g. /explore-tools#deadline-planner)
  useEffect(() => {
    if (!activeId) return;
    document.getElementById(activeId)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeId]);

  return (
    <div className="page-container flex flex-col">
      <Navbar user={user} />
      <main className="content-area w-full py-10">
        <div className="mb-8">
          <span className="text-blue-600 text-sm font-semibold tracking-wide uppercase">
            Explore Tools
          </span>
          <h1 className="section-title mt-1 text-3xl">Tools to help you win tenders</h1>
          <p className="section-sub mt-2 max-w-2xl">
            Six helpers for the bidding process. They are being released in phases — each card
            will become active as its tool goes live.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {EXPLORE_TOOLS.map((tool) => (
            <ToolCard key={tool.id} tool={tool} highlighted={tool.id === activeId} />
          ))}
        </div>
      </main>
    </div>
  );
};

export default ExploreToolsPage;
