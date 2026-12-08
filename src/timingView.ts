// What the Replay session picker offers and what a non-race session's timing table shows.
// Pure, no DOM: src/sessionView.ts draws it.
import { sessionLaps, type SessionIndexEntry, type SessionIndexRound, type WeekendSession } from "./sessionData";
import { qualifyingColumns, sessionLabel, type SessionKind } from "./sessionList";

/** One entry of the session picker. */
export interface SessionPickerOption {
  kind: SessionKind;
  label: string;
  /** Whether car positions exist for a map replay of this session. */
  hasPositions: boolean;
}

/** The exact line shown wherever a session has no car positions. */
export const NO_POSITIONS_MESSAGE = "Car positions not available for this session.";

const KIND_BY_INDEX_CODE: Record<SessionIndexEntry["code"], SessionKind> = {
  FP1: "FP1",
  FP2: "FP2",
  FP3: "FP3",
  SQ: "SQ",
  Sprint: "Sprint",
  Q: "Q",
  R: "Race",
};

const WEEKEND_ORDER: SessionKind[] = ["FP1", "FP2", "FP3", "SQ", "Sprint", "Q", "Race"];

/**
 * The sessions the index lists for a round, in weekend order. A round the index does not list
 * (or no index at all) offers the Race only, which keeps today's map replay.
 */
export function sessionPickerOptions(round: SessionIndexRound | undefined): SessionPickerOption[] {
  const listed = new Map<SessionKind, SessionIndexEntry>();
  for (const entry of round?.sessions ?? []) listed.set(KIND_BY_INDEX_CODE[entry.code], entry);
  if (!listed.has("Race")) return [{ kind: "Race", label: sessionLabel("Race"), hasPositions: true }];
  return WEEKEND_ORDER.filter((kind) => listed.has(kind)).map((kind) => ({
    kind,
    label: sessionLabel(kind),
    // The race replay has its own baked positions; other sessions need the index's P flag.
    hasPositions: kind === "Race" || listed.get(kind)!.has.P,
  }));
}

/** The session named in the address (`&session=Q`) if the picker offers it, else the Race. */
export function chosenSession(param: string | null, options: SessionPickerOption[]): SessionPickerOption {
  return options.find((option) => option.kind === param) ?? options.find((option) => option.kind === "Race") ?? options[0];
}

/** The address query for a session of a round; the Race keeps the old `?year&round` form. */
export function sessionSearch(year: number, round: number, kind: SessionKind): string {
  const params = new URLSearchParams({ year: String(year), round: String(round) });
  if (kind !== "Race") params.set("session", kind);
  return `?${params.toString()}`;
}

/** Seconds as a lap time: 93.305 is "1:33.305", 58.1 is "58.100", null is "–". */
export function formatLapTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "–";
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds - minutes * 60).toFixed(3);
  if (minutes === 0) return rest;
  return `${minutes}:${rest.padStart(6, "0")}`;
}

/** A gap in seconds as "+0.674", or "–" when there is none. */
export function formatGap(seconds: number | null): string {
  return seconds === null || !Number.isFinite(seconds) ? "–" : `+${seconds.toFixed(3)}`;
}

/** A driver's fastest counted lap: the lap time and that lap's three sectors. */
export interface BestLap {
  time: number | null;
  s1: number | null;
  s2: number | null;
  s3: number | null;
  /** Laps the driver started in the session, timed or not. */
  lapsRun: number;
}

/** The fastest lap that was timed and not deleted; all nulls when there is none. */
export function bestLap(session: WeekendSession, code: string): BestLap {
  const laps = sessionLaps(session, code);
  let best: (typeof laps)[number] | null = null;
  for (const lap of laps) {
    if (lap.time === null || lap.deleted) continue;
    if (best === null || best.time === null || lap.time < best.time) best = lap;
  }
  return { time: best?.time ?? null, s1: best?.s1 ?? null, s2: best?.s2 ?? null, s3: best?.s3 ?? null, lapsRun: laps.length };
}

/** One practice row: drivers ordered by their best lap, drivers without a timed lap last. */
export interface PracticeRow extends BestLap {
  position: number | null;
  code: string;
  team: string;
  gap: number | null;
}

function teamOf(session: WeekendSession, code: string): string {
  return session.results.find((result) => result.code === code)?.team ?? "";
}

function byTime(a: number | null, b: number | null): number {
  return (a ?? Infinity) - (b ?? Infinity);
}

/** Practice classification by best lap, with the gap to the fastest and the best lap's sectors. */
export function practiceRows(session: WeekendSession): PracticeRow[] {
  const codes = new Set([...session.results.map((result) => result.code), ...Object.keys(session.drivers)]);
  const rows = [...codes].map((code) => ({ code, team: teamOf(session, code), ...bestLap(session, code) }));
  rows.sort((a, b) => byTime(a.time, b.time) || a.code.localeCompare(b.code));
  const fastest = rows[0]?.time ?? null;
  return rows.map((row, i) => ({
    ...row,
    position: row.time === null ? null : i + 1,
    gap: i === 0 || row.time === null || fastest === null ? null : row.time - fastest,
  }));
}

/** One qualifying row with its Q1-Q3 times, and whether an elimination line follows it. */
export interface QualifyingRow {
  position: number | null;
  code: string;
  team: string;
  q1: number | null;
  q2: number | null;
  q3: number | null;
  reached: "Q1" | "Q2" | "Q3";
  /** True for the last driver through to the next part; a cut line is drawn under the row. */
  cutBelow: boolean;
}

/** The qualifying table, or null when the file has no Q1-Q3 times (2026 sprint qualifying). */
export function qualifyingRows(session: WeekendSession): QualifyingRow[] | null {
  const columns = qualifyingColumns(session);
  if (!columns.some((column) => column.q1 !== null || column.q2 !== null || column.q3 !== null)) return null;
  return columns.map((column, i) => ({
    ...column,
    cutBelow: i < columns.length - 1 && column.reached !== columns[i + 1].reached,
  }));
}

/** One sprint classification row. */
export interface SprintRow {
  position: number | null;
  code: string;
  team: string;
  /** Winner: total time; others: gap to the winner; "–" with a status when not running at the end. */
  result: string;
  bestLap: number | null;
  points: number | null;
}

/** Sprint classification: the winner's time, everyone else's gap or status, points and best lap. */
export function sprintRows(session: WeekendSession): SprintRow[] {
  return [...session.results]
    .sort((a, b) => byTime(a.position, b.position))
    .map((result, i) => {
      const finished = result.time !== null;
      const shown = !finished ? (result.status ?? "–") : i === 0 ? formatLapTime(result.time) : formatGap(result.time);
      return {
        position: result.position,
        code: result.code,
        team: result.team,
        result: shown,
        bestLap: bestLap(session, result.code).time,
        points: result.points,
      };
    });
}

/** "Air 13°C · Track 21.3°C · Dry" for the strip above the table. */
export function weatherLine(session: WeekendSession): string {
  const { airTemp, trackTemp, rain } = session.weather;
  return `Air ${airTemp}°C · Track ${trackTemp}°C · ${rain ? "Rain" : "Dry"}`;
}
