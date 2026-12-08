// What the session dropdown offers for a round, and the qualifying columns. Pure, no DOM.
import type { Weekend, WeekendSession } from "./sessionData";

export type SessionKind = "FP1" | "FP2" | "FP3" | "SQ" | "Sprint" | "Q" | "Race";

export interface SessionOption {
  kind: SessionKind;
  label: string;
  available: boolean;
  reason?: string;
  subparts?: string[];
}

const KIND_BY_NAME: Record<string, SessionKind> = {
  "practice 1": "FP1",
  "practice 2": "FP2",
  "practice 3": "FP3",
  "sprint qualifying": "SQ",
  "sprint shootout": "SQ",
  sprint: "Sprint",
  qualifying: "Q",
  race: "Race",
};

const LABELS: Record<SessionKind, string> = {
  FP1: "Practice 1",
  FP2: "Practice 2",
  FP3: "Practice 3",
  SQ: "Sprint Qualifying",
  Sprint: "Sprint",
  Q: "Qualifying",
  Race: "Race",
};

const ORDER_BY_FORMAT: Record<Weekend["format"], SessionKind[]> = {
  conventional: ["FP1", "FP2", "FP3", "Q", "Race"],
  sprint_qualifying: ["FP1", "SQ", "Sprint", "Q", "Race"],
};

const NO_DATA = "No timing data yet";

/** Maps a FastF1 session name to its kind, or null if unknown. */
export function sessionKind(name: string): SessionKind | null {
  return KIND_BY_NAME[name.trim().toLowerCase()] ?? null;
}

/** The name the dropdown shows for a session kind, for example "Sprint Qualifying". */
export function sessionLabel(kind: SessionKind): string {
  return LABELS[kind];
}

/** The session in a weekend of the given kind, if the file has it. */
export function findSession(weekend: Weekend, kind: SessionKind): WeekendSession | undefined {
  return weekend.sessions.find((session) => sessionKind(session.name) === kind);
}

/**
 * The dropdown entries in weekend order. Without a weekend file (every 2021-2025 round) only the Race
 * is listed. Sessions the weekend should have but the file lacks are listed as unavailable.
 */
export function buildSessionOptions(weekend: Weekend | null, hasRaceReplay: boolean): SessionOption[] {
  const kinds: SessionKind[] = weekend ? ORDER_BY_FORMAT[weekend.format] : ["Race"];
  return kinds.map((kind) => {
    const available = kind === "Race" ? hasRaceReplay : weekend !== null && findSession(weekend, kind) !== undefined;
    const option: SessionOption = { kind, label: LABELS[kind], available };
    if (!available) option.reason = NO_DATA;
    if (kind === "Q") option.subparts = ["Q1", "Q2", "Q3"];
    if (kind === "SQ") option.subparts = ["SQ1", "SQ2", "SQ3"];
    return option;
  });
}

export interface QualifyingColumn {
  code: string;
  team: string;
  /** Final classification position, null if none. */
  position: number | null;
  q1: number | null;
  q2: number | null;
  q3: number | null;
  /** The last part the driver reached: a q3 time means Q3, else a q2 time means Q2, else Q1. */
  reached: "Q1" | "Q2" | "Q3";
}

/** Per driver q1/q2/q3 best times and the elimination part, in classification order. */
export function qualifyingColumns(session: WeekendSession): QualifyingColumn[] {
  return session.results
    .map((result) => ({
      code: result.code,
      team: result.team,
      position: result.position,
      q1: result.q1,
      q2: result.q2,
      q3: result.q3,
      reached: (result.q3 !== null ? "Q3" : result.q2 !== null ? "Q2" : "Q1") as QualifyingColumn["reached"],
    }))
    .sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity));
}
