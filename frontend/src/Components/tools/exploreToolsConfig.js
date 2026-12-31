import {
  RiShieldCheckLine,
  RiFileList3Line,
  RiScalesLine,
  RiCalculatorLine,
  RiCalendarCheckLine,
  RiSparklingLine,
} from "react-icons/ri";

// Single source of truth for the Explore Tools menu and page.
// `path` is null in Phase 1 (placeholder). Later phases set it to a real route
// and register that route in App.jsx; the card/menu will then link automatically.
export const EXPLORE_TOOLS_PATH = "/explore-tools";

export const EXPLORE_TOOLS = [
  {
    id: "eligibility-checker",
    title: "Tender Eligibility Checker",
    description:
      "Check whether your company meets a tender's eligibility criteria before you invest time in a bid.",
    icon: RiShieldCheckLine,
    path: "/explore-tools/eligibility-checker",
  },
  {
    id: "document-checklist",
    title: "Document Checklist",
    description:
      "Get a checklist of the documents a tender requires and track what you have already prepared.",
    icon: RiFileList3Line,
    path: "/explore-tools/document-checklist",
  },
  {
    id: "tender-comparison",
    title: "Tender Comparison",
    description:
      "Compare multiple tenders side by side on budget, deadline, category and requirements.",
    icon: RiScalesLine,
    path: "/explore-tools/tender-comparison",
  },
  {
    id: "bid-cost-calculator",
    title: "Bid Cost Calculator",
    description:
      "Estimate your total bid cost, margin and taxes so you can quote a competitive price.",
    icon: RiCalculatorLine,
    path: "/explore-tools/bid-cost-calculator",
  },
  {
    id: "deadline-planner",
    title: "Deadline Planner",
    description:
      "Plan milestones backwards from a tender's closing date so no submission step is missed.",
    icon: RiCalendarCheckLine,
    path: "/explore-tools/deadline-planner",
  },
  {
    id: "bid-proposal-assistant",
    title: "AI Bid Proposal Assistant",
    description:
      "Draft a structured bid proposal outline with AI, grounded in the tender's requirements.",
    icon: RiSparklingLine,
    path: null,
  },
];

// Where a tool should link to: its own route when it exists, otherwise its card on the shell page.
export const toolHref = (tool) => tool.path ?? `${EXPLORE_TOOLS_PATH}#${tool.id}`;
