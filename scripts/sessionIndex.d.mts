export interface SessionIndexEntry {
  code: "FP1" | "FP2" | "FP3" | "SQ" | "Sprint" | "Q" | "R";
  has: { R: boolean; L: boolean; T: boolean; W: boolean; RC: boolean; P: boolean; Q: boolean };
  source: string;
  local: boolean;
}
export interface SessionIndexRound {
  year: number;
  round: number;
  event?: string;
  sessions: SessionIndexEntry[];
}
export function buildSessionIndex(options: {
  sessionsDir: string;
  races: { year: number; round: number; event?: string }[];
  blocked: Set<string>;
  localOnly?: string[];
  includeLocal: boolean;
}): { rounds: SessionIndexRound[] };
