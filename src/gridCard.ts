// What the starting grid's driver card says, worked out from the exported files: the
// championship before the race, the qualifying time that set the grid place, and the notes
// (grid penalty, did not start, replacement driver, pit lane start). Nothing is typed per race.
import type { RaceControlMessage } from "./replayData";

export interface SeasonRaceResult {
  code: string;
  team: string;
  position: number;
  classified: boolean;
  status: string;
  gridPosition: number | null;
  qualifyingPosition: number | null;
}

/** public/data/results-YYYY.json: round number -> that race's classification. */
export type SeasonResults = Record<string, { results: SeasonRaceResult[] }>;

export interface SessionRow {
  code: string;
  q1: number | null;
  q2: number | null;
  q3: number | null;
  points: number | null;
}

/** public/data/sessions/YYYY-round-NN.json (only what the card reads). */
export interface SessionsFile {
  sessions: { name: string; results: SessionRow[] }[];
}

/** Everything the card needs that is not in the race file itself; null means it could not be loaded. */
export interface GridContext {
  season: SeasonResults | null;
  /** Session files by round (this round and earlier ones); a round is absent when its file is missing. */
  sessions: Record<number, SessionsFile>;
}

/** Race points for places 1-10 (the 2026 rules; no point for the fastest lap). */
const RACE_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

export type Championship =
  | { kind: "points"; points: number; position: number }
  | { kind: "first-round" }
  | { kind: "no-data"; missingRounds: number[] };

export type Qualifying =
  | { kind: "time"; time: string; segment: "Q1" | "Q2" | "Q3"; session: string }
  | { kind: "no-time"; reason: string }
  | { kind: "no-session" };

export interface GridCardModel {
  code: string;
  team: string;
  gridPosition: number | null;
  qualifyingPosition: number | null;
  championship: Championship;
  qualifying: Qualifying;
  notes: string[];
}

export interface GridCardInput {
  code: string;
  team: string;
  year: number;
  round: number | undefined;
  gridPosition: number | null;
  qualifyingPosition: number | null;
  /** Race result status of this driver ("Did not start", "Finished", ...). */
  status: string | undefined;
  pitLaneStart: boolean;
  raceControl: RaceControlMessage[];
  context: GridContext;
}

/** 73.953 -> "1:13.953". */
export function formatLapTime(seconds: number): string {
  const whole = Math.floor(seconds / 60);
  const rest = (seconds - whole * 60).toFixed(3).padStart(6, "0");
  return `${whole}:${rest}`;
}

/** The qualifying time that set the grid place: the best lap of the last segment the driver reached. */
export function qualifyingFor(file: SessionsFile | undefined, code: string): Qualifying {
  const session = file?.sessions.find((s) => s.name === "Qualifying");
  if (!session) return { kind: "no-session" };
  const row = session.results.find((r) => r.code === code);
  if (!row) return { kind: "no-time", reason: "Not in the qualifying results" };
  const segments = [
    ["Q3", row.q3],
    ["Q2", row.q2],
    ["Q1", row.q1],
  ] as const;
  const reached = segments.find(([, time]) => time !== null);
  if (!reached) return { kind: "no-time", reason: "Set no time in qualifying" };
  return { kind: "time", time: formatLapTime(reached[1]!), segment: reached[0], session: session.name };
}

/** Race points (from the finishing place) plus sprint points for one driver over `rounds`. */
function pointsInRounds(code: string, season: SeasonResults, sessions: Record<number, SessionsFile>, rounds: number[]): number {
  let total = 0;
  for (const round of rounds) {
    const result = season[round]?.results.find((r) => r.code === code);
    if (result?.classified) total += RACE_POINTS[result.position - 1] ?? 0;
    const sprint = sessions[round]?.sessions.find((s) => s.name === "Sprint");
    total += sprint?.results.find((r) => r.code === code)?.points ?? 0;
  }
  return total;
}

/**
 * Championship points and place before `round`: race points from the season's results plus sprint
 * points from the session files. Any earlier round missing from either gives "no data" rather than a guess.
 */
export function championshipBefore(code: string, round: number | undefined, context: GridContext): Championship {
  if (round === undefined || !context.season) return { kind: "no-data", missingRounds: [] };
  const earlier = Array.from({ length: round - 1 }, (_, i) => i + 1);
  if (earlier.length === 0) return { kind: "first-round" };
  const missing = earlier.filter((r) => !(r in context.season!) || !context.sessions[r]);
  if (missing.length > 0) return { kind: "no-data", missingRounds: missing };
  const codes = new Set(earlier.flatMap((r) => context.season![r].results.map((x) => x.code)));
  codes.add(code);
  const points = pointsInRounds(code, context.season, context.sessions, earlier);
  let ahead = 0;
  for (const other of codes) if (pointsInRounds(other, context.season, context.sessions, earlier) > points) ahead++;
  return { kind: "points", points, position: ahead + 1 };
}

/**
 * The two drivers who raced most often for each team this season are its regulars; anyone else in
 * that team's car is a replacement, standing in for a regular who is not in this race.
 */
export function replacedDriver(code: string, team: string, round: number | undefined, season: SeasonResults | null): string | null {
  if (!season || round === undefined || !season[round]) return null;
  const counts = new Map<string, number>();
  for (const race of Object.values(season))
    for (const r of race.results) if (r.team === team) counts.set(r.code, (counts.get(r.code) ?? 0) + 1);
  const regulars = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c);
  if (regulars.includes(code)) return null;
  const racing = new Set(season[round].results.filter((r) => r.team === team).map((r) => r.code));
  return regulars.find((r) => !racing.has(r)) ?? "a regular driver";
}

/** The stewards' reason for a grid penalty on `code`, if race control said one ("GRID" in a penalty message). */
function gridPenaltyReason(code: string, messages: RaceControlMessage[]): string | null {
  for (const message of messages) {
    if (message.kind !== "penalty") continue;
    const text = message.message;
    if (!text.includes(`(${code})`) || !/GRID/i.test(text) || /SPEEDING|PIT LANE/i.test(text)) continue;
    const dash = text.indexOf(" - ");
    return dash >= 0 ? text.slice(dash + 3) : text;
  }
  return null;
}

/** The notes under the card: did not start, pit lane start, grid penalty with reason, replacement. */
export function gridNotes(input: GridCardInput): string[] {
  const notes: string[] = [];
  if (input.status === "Did not start") notes.push("Did not start (DNS)");
  if (input.pitLaneStart) notes.push("Starts from the pit lane");
  const { gridPosition: grid, qualifyingPosition: quali } = input;
  if (!input.pitLaneStart && input.status !== "Did not start" && grid !== null && quali !== null && grid > quali) {
    const lost = grid - quali;
    const reason = gridPenaltyReason(input.code, input.raceControl);
    notes.push(
      `Grid penalty: ${lost} ${lost === 1 ? "place" : "places"} lost (qualified P${quali}, starts P${grid}). ` +
        (reason ? `Reason: ${reason}.` : "Reason not in the race control messages."),
    );
  }
  const replaced = replacedDriver(input.code, input.team, input.round, input.context.season);
  if (replaced) notes.push(`Replacing ${replaced}: not one of ${input.team}'s two regular drivers this season`);
  return notes;
}

export function buildGridCard(input: GridCardInput): GridCardModel {
  return {
    code: input.code,
    team: input.team,
    gridPosition: input.gridPosition,
    qualifyingPosition: input.qualifyingPosition,
    championship: championshipBefore(input.code, input.round, input.context),
    qualifying:
      input.round === undefined
        ? { kind: "no-session" }
        : qualifyingFor(input.context.sessions[input.round], input.code),
    notes: gridNotes(input),
  };
}

/** Loads the season's results and the session files for rounds 1..round; whatever is missing is left out. */
export async function loadGridContext(year: number, round: number | undefined, baseUrl: string): Promise<GridContext> {
  const getJson = async <T>(url: string): Promise<T | null> => {
    try {
      const response = await fetch(url);
      return response.ok ? ((await response.json()) as T) : null;
    } catch {
      return null;
    }
  };
  const season = await getJson<SeasonResults>(`${baseUrl}data/results-${year}.json`);
  const sessions: Record<number, SessionsFile> = {};
  const rounds = Array.from({ length: round ?? 0 }, (_, i) => i + 1);
  await Promise.all(
    rounds.map(async (r) => {
      const file = await getJson<SessionsFile>(`${baseUrl}data/sessions/${year}-round-${String(r).padStart(2, "0")}.json`);
      if (file) sessions[r] = file;
    }),
  );
  return { season, sessions };
}
