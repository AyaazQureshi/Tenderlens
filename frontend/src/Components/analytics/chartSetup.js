import {
  Chart as ChartJS, ArcElement, BarElement, CategoryScale, LinearScale, LineElement, PointElement,
  Filler, Tooltip, Legend,
} from "chart.js";

// Register only what the analytics dashboard uses (keeps the bundle small).
ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, LineElement, PointElement, Filler, Tooltip, Legend);

// Colours follow the tender lifecycle palette in tailwind.config.js.
export const STATUS_COLORS = {
  open: "#16a34a",
  awarded: "#7c3aed",
  closed: "#0284c7",
  cancelled: "#dc2626",
  draft: "#f59e0b",
  other: "#94a3b8",
};

export const SERIES_COLORS = ["#2563eb", "#7c3aed", "#0891b2", "#16a34a", "#f59e0b", "#db2777", "#ea580c", "#4f46e5", "#94a3b8"];

export const BRAND = "#2563eb";
export const GRID = "#e2e8f0";
export const TEXT = "#64748b";
