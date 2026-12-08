import type { Compound } from "./replayData";

export const COMPOUND_STYLE: Record<Compound, { color: string; letter: string }> = {
  SOFT: { color: "#e8002d", letter: "S" },
  MEDIUM: { color: "#ffd12e", letter: "M" },
  HARD: { color: "#f0f0ec", letter: "H" },
  INTERMEDIATE: { color: "#43b02a", letter: "I" },
  WET: { color: "#0067ad", letter: "W" },
  UNKNOWN: { color: "#888888", letter: "?" },
};
