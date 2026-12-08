// Predict: pure logic that orders the drivers for a qualifying session and a race from a weekend's
// practice timing and the earlier rounds of the season. No DOM, no fetching, deterministic.
// Only 2026 weekend files exist today, so earlier rounds are 2026 rounds (see docs/data-sources.md).

import { sessionLaps, type Weekend, type WeekendSession } from "./sessionData";

/** One earlier round's final results, as stored in public/data/results-2026.json. */
export interface PastRound {
  round: number;
  location: string;
  results: { code: string; team: string; position: number; classified: boolean; qualifyingPosition: number | null }[];
}

/** What a prediction may use: this weekend's sessions and the rounds before it only. */
export interface PredictInput {
  weekend: Weekend;
  earlier: PastRound[];
}

export interface DriverPrediction {
  code: string;
  team: string;
  place: number;
  score: number;
  reasons: string[];
}

export interface Accuracy {
  meanPlaceError: number;
  top3Right: number;
  top10Right: number;
  drivers: number;
}

/** Weights of the inputs, each between 0 and 1, summing to 1. */
export interface Weights {
  [input: string]: number;
}

/*
 * Weights found by a grid search (steps of 0.1, summing to 1, each input at least 0.1 so none is ignored; the
 * unconstrained race optimum was grid only, which is just the baseline) that minimised the mean place error
 * on rounds 1-8 of 2026, then fixed. Rounds 9-17 (never used to choose them), mean places off:
 *   qualifying: model 2.33, previous round's qualifying order 2.78
 *   race:       model 3.14, grid order 3.08 (the model does not beat the grid)
 */
export const QUALIFYING_WEIGHTS = { singleLap: 0.3, form: 0.7 };
export const RACE_WEIGHTS = { grid: 0.8, longRun: 0.1, form: 0.1 };

/** The held-out check above (rounds 9-17, mean places off), shown on the Predict screen as it is. */
export const HELD_OUT_CHECK = {
  rounds: "9-17",
  qualifying: { model: 2.33, baseline: 2.78 },
  race: { model: 3.14, baseline: 3.08 },
} as const;

const FORM_ROUNDS = 5;
const MIN_STINT_LAPS = 5;
const NO_TIME = Infinity;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** The free practice sessions (not qualifying), without a wet one, which says little about a dry session. */
function dryPractice(weekend: Weekend): WeekendSession[] {
  return weekend.sessions.filter((session) => session.name.startsWith("Practice") && !session.weather.rain);
}

/** Best accurate, not-deleted practice lap per driver, as a percentage off the fastest driver's best. */
export function singleLapPace(weekend: Weekend): Map<string, number> {
  const best = new Map<string, number>();
  for (const session of dryPractice(weekend)) {
    for (const code of Object.keys(session.drivers)) {
      for (const lap of sessionLaps(session, code)) {
        if (lap.time === null || lap.deleted || !lap.accurate) continue;
        if (lap.time < (best.get(code) ?? NO_TIME)) best.set(code, lap.time);
      }
    }
  }
  const fastest = Math.min(...best.values());
  return new Map([...best].map(([code, time]) => [code, ((time - fastest) / fastest) * 100]));
}

interface Stint {
  code: string;
  compound: string;
  medianTime: number;
}

/** Runs of 5+ clean green laps on one compound; each run's first lap is dropped before its median. */
function stintsOf(session: WeekendSession): Stint[] {
  const stints: Stint[] = [];
  for (const code of Object.keys(session.drivers)) {
    let run: number[] = [];
    let compound = "";
    const close = () => {
      if (run.length >= MIN_STINT_LAPS) stints.push({ code, compound, medianTime: median(run.slice(1)) });
      run = [];
    };
    for (const lap of sessionLaps(session, code)) {
      const compoundName = lap.compound ?? "";
      const clean = lap.time !== null && lap.accurate && !lap.deleted && lap.trackStatus === "1" && !lap.pitIn && !lap.pitOut;
      if (!clean || compoundName !== compound) close();
      if (clean) {
        compound = compoundName;
        run.push(lap.time as number);
      }
    }
    close();
  }
  return stints;
}

/** Seconds each compound is slower than the session's most-used one: the median of drivers' own gaps. */
function compoundOffsets(stints: Stint[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const stint of stints) counts.set(stint.compound, (counts.get(stint.compound) ?? 0) + 1);
  const reference = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
  const offsets = new Map<string, number>([[reference, 0]]);
  const bestByDriver = (compound: string) => {
    const map = new Map<string, number>();
    for (const stint of stints) if (stint.compound === compound) map.set(stint.code, Math.min(stint.medianTime, map.get(stint.code) ?? NO_TIME));
    return map;
  };
  const referenceTimes = bestByDriver(reference);
  for (const compound of counts.keys()) {
    if (compound === reference) continue;
    const times = bestByDriver(compound);
    const gaps = [...times].filter(([code]) => referenceTimes.has(code)).map(([code, time]) => time - (referenceTimes.get(code) as number));
    offsets.set(compound, gaps.length > 0 ? median(gaps) : 0);
  }
  return offsets;
}

/**
 * Race pace from long runs in dry practice (and the Sprint on sprint weekends): each driver's best stint
 * median, corrected to the session's common compound, as a percentage off the fastest driver.
 */
export function longRunPace(weekend: Weekend): Map<string, number> {
  const sessions = [...dryPractice(weekend), ...weekend.sessions.filter((session) => session.name === "Sprint" && !session.weather.rain)];
  const bestRelative = new Map<string, number>();
  for (const session of sessions) {
    const stints = stintsOf(session).filter((stint) => !["INTERMEDIATE", "WET", "UNKNOWN", ""].includes(stint.compound));
    if (stints.length === 0) continue;
    const offsets = compoundOffsets(stints);
    const corrected = stints.map((stint) => ({ code: stint.code, time: stint.medianTime - (offsets.get(stint.compound) ?? 0) }));
    // The session's own median is the yardstick, so a session only a few drivers ran long runs in is not "fastest by default".
    const yardstick = median(corrected.map((stint) => stint.time));
    for (const { code, time } of corrected) {
      const relative = ((time - yardstick) / yardstick) * 100;
      if (relative < (bestRelative.get(code) ?? NO_TIME)) bestRelative.set(code, relative);
    }
  }
  const fastest = Math.min(...bestRelative.values());
  return new Map([...bestRelative].map(([code, relative]) => [code, relative - fastest]));
}

/** The earlier rounds' places for one driver, newest first, at most five. */
function recentPlaces(earlier: PastRound[], code: string, kind: "qualifying" | "race"): number[] {
  const places: number[] = [];
  for (const round of [...earlier].sort((a, b) => b.round - a.round).slice(0, FORM_ROUNDS)) {
    const row = round.results.find((result) => result.code === code);
    if (!row) continue;
    if (kind === "race" && row.classified) places.push(row.position);
    if (kind === "qualifying" && row.qualifyingPosition !== null) places.push(row.qualifyingPosition);
  }
  return places;
}

/** Mean place over the last 5 earlier rounds, weighted 5, 4, 3, 2, 1 (newest most); null with no data. Race form counts classified results only. */
export function seasonForm(earlier: PastRound[], code: string, kind: "qualifying" | "race"): number | null {
  const places = recentPlaces(earlier, code, kind);
  if (places.length === 0) return null;
  let total = 0;
  let weights = 0;
  places.forEach((place, i) => {
    const weight = FORM_ROUNDS - i;
    total += place * weight;
    weights += weight;
  });
  return total / weights;
}

/** The real qualifying order (driver codes), or null before qualifying has results. */
export function qualifyingOrder(weekend: Weekend): string[] | null {
  const session = weekend.sessions.find((candidate) => candidate.name === "Qualifying");
  const rows = session?.results.filter((row) => row.position !== null) ?? [];
  if (rows.length === 0) return null;
  return rows.sort((a, b) => (a.position as number) - (b.position as number)).map((row) => row.code);
}

/** Drivers of the weekend with their team, from the weekend file only. */
function weekendDrivers(weekend: Weekend): Map<string, string> {
  const teams = new Map<string, string>();
  for (const session of weekend.sessions) for (const row of session.results) teams.set(row.code, row.team);
  return teams;
}

/** Form for every driver: own form with 2+ rounds, else the team-mate's, else the field median. */
function formByDriver(input: PredictInput, kind: "qualifying" | "race", teams: Map<string, string>): Map<string, number> {
  const earlier = input.earlier.filter((round) => round.round < input.weekend.round);
  const own = new Map<string, number | null>();
  for (const code of teams.keys()) own.set(code, recentPlaces(earlier, code, kind).length >= 2 ? seasonForm(earlier, code, kind) : null);
  const known = [...own.values()].filter((value): value is number => value !== null);
  const fieldMedian = known.length > 0 ? median(known) : (teams.size + 1) / 2;
  const form = new Map<string, number>();
  for (const [code, team] of teams) {
    const mate = [...teams].find(([other, otherTeam]) => other !== code && otherTeam === team && own.get(other) !== null)?.[0];
    form.set(code, own.get(code) ?? (mate ? (own.get(mate) as number) : fieldMedian));
  }
  return form;
}

/** Rank 1 = lowest value; ties share the average rank. Drivers without a value are absent. */
function ranks(values: Map<string, number>): Map<string, number> {
  const sorted = [...values].sort((a, b) => a[1] - b[1]);
  const result = new Map<string, number>();
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1][1] === sorted[i][1]) j++;
    for (let k = i; k <= j; k++) result.set(sorted[k][0], (i + j) / 2 + 1);
    i = j + 1;
  }
  return result;
}

const ordinal = (n: number) => {
  const suffixes = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (suffixes[(v - 20) % 10] ?? suffixes[v] ?? suffixes[0]);
};

interface Input {
  weight: number;
  rank: Map<string, number>;
  phrase: (code: string) => string;
}

/** Combines the inputs' ranks into an ordered list; a missing rank is the driver's mean over the inputs they have. */
function combine(teams: Map<string, string>, inputs: Input[], tieBreak: Map<string, number>): DriverPrediction[] {
  const scored = [...teams].map(([code, team]) => {
    const own = inputs.filter((input) => input.rank.has(code));
    const mean = own.length > 0 ? own.reduce((sum, input) => sum + (input.rank.get(code) as number), 0) / own.length : (teams.size + 1) / 2;
    const score = inputs.reduce((sum, input) => sum + input.weight * (input.rank.get(code) ?? mean), 0);
    const reasons = [...own].sort((a, b) => b.weight - a.weight).slice(0, 2).map((input) => input.phrase(code));
    return { code, team, score, reasons };
  });
  scored.sort((a, b) => a.score - b.score || (tieBreak.get(a.code) ?? 99) - (tieBreak.get(b.code) ?? 99) || a.code.localeCompare(b.code));
  return scored.map((row, i) => ({ ...row, place: i + 1 }));
}

const formPhrase = (form: Map<string, number>) => (code: string) => `form: ${(form.get(code) as number).toFixed(1)} average`;

/** Predicted qualifying order from single-lap practice pace and qualifying form (nothing from qualifying itself). */
export function predictQualifying(input: PredictInput, weights: Weights = QUALIFYING_WEIGHTS): DriverPrediction[] {
  const teams = weekendDrivers(input.weekend);
  const pace = singleLapPace(input.weekend);
  const form = formByDriver(input, "qualifying", teams);
  const paceRank = ranks(pace);
  const inputs: Input[] = [
    { weight: weights.singleLap, rank: paceRank, phrase: (code) => `one lap ${ordinal(paceRank.get(code) as number)} fastest` },
    { weight: weights.form, rank: ranks(form), phrase: formPhrase(form) },
  ];
  return combine(teams, inputs, form);
}

/** Predicted race order from the grid (real qualifying order if it exists, else the given one), long-run pace and race form. */
export function predictRace(input: PredictInput, qualifyingOrderCodes: string[] | null, weights: Weights = RACE_WEIGHTS): DriverPrediction[] {
  const teams = weekendDrivers(input.weekend);
  const grid = qualifyingOrderCodes ?? qualifyingOrder(input.weekend) ?? predictQualifying(input).map((row) => row.code);
  const gridPlace = new Map(grid.map((code, i) => [code, i + 1]));
  const pace = longRunPace(input.weekend);
  const paceRank = ranks(pace);
  const form = formByDriver(input, "race", teams);
  const inputs: Input[] = [
    { weight: weights.grid, rank: ranks(gridPlace), phrase: (code) => `qualified ${ordinal(gridPlace.get(code) as number)}` },
    { weight: weights.longRun, rank: paceRank, phrase: (code) => `long runs ${ordinal(paceRank.get(code) as number)} fastest` },
    { weight: weights.form, rank: ranks(form), phrase: formPhrase(form) },
  ];
  return combine(teams, inputs, form);
}

/**
 * How far a predicted order is from the real one, over the drivers in both (others are skipped):
 * mean places off, and how many of the predicted top 3 and top 10 are really in the top 3 and top 10.
 */
export function accuracy(predicted: string[], actual: string[]): Accuracy {
  const inActual = new Set(actual);
  const inPredicted = new Set(predicted);
  const guess = predicted.filter((code) => inActual.has(code));
  const real = actual.filter((code) => inPredicted.has(code));
  const realPlace = new Map(real.map((code, i) => [code, i]));
  const total = guess.reduce((sum, code, i) => sum + Math.abs(i - (realPlace.get(code) as number)), 0);
  const overlap = (n: number) => guess.slice(0, n).filter((code) => (realPlace.get(code) as number) < n).length;
  return { meanPlaceError: guess.length > 0 ? total / guess.length : 0, top3Right: overlap(3), top10Right: overlap(10), drivers: guess.length };
}
