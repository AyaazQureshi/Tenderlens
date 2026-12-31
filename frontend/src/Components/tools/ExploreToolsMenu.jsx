import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { RiToolsLine, RiArrowDownSLine } from "react-icons/ri";
import { EXPLORE_TOOLS, EXPLORE_TOOLS_PATH, toolHref } from "./exploreToolsConfig";

/**
 * Explore Tools navigation.
 *  - variant="desktop": click-to-open dropdown panel (closes on outside click / Escape / navigation)
 *  - variant="mobile":  inline expandable section for use inside the mobile drawer
 * `onNavigate` lets the parent close its own mobile drawer.
 */
const ExploreToolsMenu = ({ variant = "desktop", onNavigate }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open || variant !== "desktop") return undefined;
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, variant]);

  const handleNavigate = () => {
    setOpen(false);
    if (onNavigate) onNavigate();
  };

  if (variant === "mobile") {
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-slate-200 hover:bg-white/8 text-sm font-medium w-full text-left"
        >
          <RiToolsLine className="w-4 h-4" /> Explore Tools
          <RiArrowDownSLine className={`w-4 h-4 ml-auto transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        {open && (
          <div className="ml-4 mt-1 pl-3 border-l border-white/10 flex flex-col gap-0.5">
            {EXPLORE_TOOLS.map((tool) => (
              <Link
                key={tool.id}
                to={toolHref(tool)}
                onClick={handleNavigate}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-slate-300 hover:bg-white/8 text-sm"
              >
                <tool.icon className="w-4 h-4 text-blue-400 flex-shrink-0" /> {tool.title}
              </Link>
            ))}
            <Link
              to={EXPLORE_TOOLS_PATH}
              onClick={handleNavigate}
              className="px-3 py-2 text-xs font-semibold text-blue-400 hover:text-blue-300"
            >
              View all tools →
            </Link>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="true"
        aria-expanded={open}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-white/8 transition"
      >
        <RiToolsLine className="w-4 h-4" /> Explore Tools
        <RiArrowDownSLine className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl border border-slate-100 shadow-modal py-2 animate-fade-in z-50">
          {EXPLORE_TOOLS.map((tool) => (
            <Link
              key={tool.id}
              to={toolHref(tool)}
              onClick={handleNavigate}
              className="flex items-center gap-3 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 transition"
            >
              <span className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center flex-shrink-0">
                <tool.icon className="w-4 h-4 text-blue-600" />
              </span>
              <span className="font-medium">{tool.title}</span>
            </Link>
          ))}
          <div className="border-t border-slate-100 mt-2 pt-2 px-4">
            <Link
              to={EXPLORE_TOOLS_PATH}
              onClick={handleNavigate}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              View all tools →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExploreToolsMenu;
