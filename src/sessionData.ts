// Weekend session files (public/data/sessions/<year>-round-NN.json): practice, qualifying and sprint
// timing for one round. Pure data and loading, no DOM.

export interface SessionResult {
  number: string;
  code: string;
  team: string;
  position: number | null;
  q1: number | null;
  q2: number | null;
  q3: number | null;
  grid: number | null;
  time: number | null;
  status: string | null;
  points: number | null;
}

/** One driver's laps as stored: parallel arrays, one entry per lap. */
export interface ColumnarLaps {
  lap: number[];
  time: (number | null)[];
  s1: (number | null)[];
  s2: (number | null)[];
  s3: (number | null)[];
  compound: string[];
  tyreLife: (number | null)[];
  freshTyre: boolean[];
  stint: number[];
  pitIn: boolean[];
  pitOut: boolean[];
  /** "1" is green. */
  trackStatus: string[];
  deleted: boolean[];
  accurate: boolean[];
}

export interface SessionLap {
  lap: number;
  time: number | null;
  s1: number | null;
  s2: number | null;
  s3: number | null;
  compound: string;
  tyreLife: number | null;
  freshTyre: boolean;
  stint: number;
  pitIn: boolean;
  pitOut: boolean;
  trackStatus: string;
  deleted: boolean;
  accurate: boolean;
}

export interface SessionWeather {
  airTemp: number;
  trackTemp: number;
  rain: boolean;
}

export interface WeekendSession {
  /** FastF1 name, for example "Practice 1" or "Sprint Qualifying". */
  name: string;
  date: string;
  /** Practice rows have a null position. */
  results: SessionResult[];
  weather: SessionWeather;
  /** Key = driver code. */
  drivers: Record<string, ColumnarLaps>;
}

export interface Weekend {
  year: number;
  round: number;
  event: string;
  location: string;
  country: string;
  /** Sprint weekends: Practice 1, Sprint Qualifying, Sprint, Qualifying. Conventional: Practice 1-3, Qualifying. */
  format: "conventional" | "sprint_qualifying";
  sessions: WeekendSession[];
}

export type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Where a weekend file lives, relative to the page. */
export function weekendUrl(year: number, round: number): string {
  return `data/sessions/${year}-round-${String(round).padStart(2, "0")}.json`;
}

const cache = new Map<string, Promise<Weekend | null>>();

/**
 * Fetches a weekend file, once per URL. A 404 means the weekend has no timing data and returns null;
 * any other failure throws (and is not cached, so a retry can succeed).
 */
export function loadWeekend(year: number, round: number, fetchImpl: FetchLike = (url) => fetch(url)): Promise<Weekend | null> {
  const url = weekendUrl(year, round);
  const cached = cache.get(url);
  if (cached) return cached;
  const pending = fetchImpl(url).then(async (response) => {
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
    return (await response.json()) as Weekend;
  });
  cache.set(url, pending);
  pending.catch(() => cache.delete(url));
  return pending;
}

/** Forgets cached weekends (used by tests). */
export function clearWeekendCache(): void {
  cache.clear();
}

/** One driver's laps in a session as row objects; empty when the driver set no laps. */
export function sessionLaps(session: WeekendSession, code: string): SessionLap[] {
  const columns = session.drivers[code];
  if (!columns) return [];
  return columns.lap.map((lap, i) => ({
    lap,
    time: columns.time[i],
    s1: columns.s1[i],
    s2: columns.s2[i],
    s3: columns.s3[i],
    compound: columns.compound[i],
    tyreLife: columns.tyreLife[i],
    freshTyre: columns.freshTyre[i],
    stint: columns.stint[i],
    pitIn: columns.pitIn[i],
    pitOut: columns.pitOut[i],
    trackStatus: columns.trackStatus[i],
    deleted: columns.deleted[i],
    accurate: columns.accurate[i],
  }));
}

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

export interface SessionIndex {
  rounds: SessionIndexRound[];
}

/** Where the session index lives, relative to the page. */
export const SESSION_INDEX_URL = "data/sessions/index.json";

/** Fetches the session index; a 404 (no index built) returns null, other failures throw. */
export async function loadSessionIndex(fetchImpl: FetchLike = (url) => fetch(url)): Promise<SessionIndex | null> {
  const response = await fetchImpl(SESSION_INDEX_URL);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Could not load ${SESSION_INDEX_URL} (${response.status})`);
  return (await response.json()) as SessionIndex;
}

/** The index entry for a round, or undefined when the round has no sessions listed. */
export function indexRound(index: SessionIndex, year: number, round: number): SessionIndexRound | undefined {
  return index.rounds.find((entry) => entry.year === year && entry.round === round);
}
