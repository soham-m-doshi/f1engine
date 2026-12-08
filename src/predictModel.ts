// The Predict screen's logic: which rounds it offers, the predicted order beside the real one, and the
// scores in plain words. Pure: no DOM, no fetching (src/predictView.ts does those).

import { accuracy, HELD_OUT_CHECK, predictQualifying, predictRace, qualifyingOrder, type Accuracy, type PastRound } from "./predict";
import type { SessionIndex, Weekend } from "./sessionData";

/** The season Predict covers: only 2026 has weekend files (docs/data-sources.md). */
export const PREDICT_YEAR = 2026;

/** Which order the screen predicts. */
export type PredictSession = "qualifying" | "race";

/** One round of public/data/results-2026.json. */
export interface ResultsIndexRound {
  event: string;
  location: string;
  results: (PastRound["results"][number] & { gridPosition: number | null; status: string | null })[];
}

/** public/data/results-2026.json: key = round number. */
export type ResultsIndex = Record<string, ResultsIndexRound>;

/** A round the picker lists; `hasPractice` is false when no practice timing was exported for it. */
export interface RoundOption {
  round: number;
  event: string;
  hasPractice: boolean;
}

/** One line of the table: the predicted place, the real one (null before it is run) and the gap. */
export interface PredictionRow {
  place: number;
  code: string;
  team: string;
  realPlace: number | null;
  /** Predicted place minus real place: positive means the driver did better than predicted. */
  placesBetter: number | null;
  reasons: string[];
}

/** The scores under the heading, in plain words. */
export interface ScoreSummary {
  model: Accuracy;
  baseline: Accuracy | null;
  /** "the grid order" or "last round's qualifying order". */
  baselineName: string;
  lines: string[];
}

/** Everything the screen shows for one round and session. */
export interface PredictScreenData {
  session: PredictSession;
  title: string;
  usedLine: string;
  rows: PredictionRow[];
  /** Null until the session has been run. */
  score: ScoreSummary | null;
  /** How the model did over the rounds it was checked on, the same for every round. */
  seasonLine: string;
}

const PRACTICE_SHORT: Record<string, string> = { "Practice 1": "FP1", "Practice 2": "FP2", "Practice 3": "FP3" };

/**
 * The 2026 rounds the picker offers, in order: every round with results or listed sessions. A round
 * has practice when the session index lists FP1, FP2 or FP3 for it.
 */
export function roundOptions(index: SessionIndex | null, results: ResultsIndex): RoundOption[] {
  const byRound = new Map<number, RoundOption>();
  for (const [key, entry] of Object.entries(results)) byRound.set(Number(key), { round: Number(key), event: entry.event, hasPractice: false });
  for (const entry of index?.rounds ?? []) {
    if (entry.year !== PREDICT_YEAR) continue;
    const hasPractice = entry.sessions.some((session) => session.code.startsWith("FP"));
    const known = byRound.get(entry.round);
    byRound.set(entry.round, { round: entry.round, event: known?.event ?? entry.event ?? `Round ${entry.round}`, hasPractice });
  }
  return [...byRound.values()].sort((a, b) => a.round - b.round);
}

/** The round to open: the one asked for if listed, else the latest round with practice, else the latest. */
export function defaultRound(options: RoundOption[], requested: number | null): number | null {
  if (requested !== null && options.some((option) => option.round === requested)) return requested;
  return options.filter((option) => option.hasPractice).at(-1)?.round ?? options.at(-1)?.round ?? null;
}

/** The session in the address (`session=race`), qualifying by default. */
export function sessionFromParam(value: string | null): PredictSession {
  return value === "race" ? "race" : "qualifying";
}

/** The rounds before `round` with results, as the prediction's history. */
export function earlierRounds(results: ResultsIndex, round: number): PastRound[] {
  return Object.entries(results)
    .map(([key, entry]) => ({ round: Number(key), location: entry.location, results: entry.results }))
    .filter((past) => past.round < round)
    .sort((a, b) => a.round - b.round);
}

/** The real race order (driver codes), or null when the round has no results yet. */
export function raceOrder(results: ResultsIndex, round: number): string[] | null {
  const entry = results[String(round)];
  if (!entry || entry.results.length === 0) return null;
  return [...entry.results].sort((a, b) => a.position - b.position).map((row) => row.code);
}

/** The previous round's qualifying order, the qualifying baseline; null for the first round. */
export function previousQualifyingOrder(results: ResultsIndex, round: number): string[] | null {
  const previous = earlierRounds(results, round).at(-1);
  if (!previous) return null;
  const qualified = previous.results.filter((row) => row.qualifyingPosition !== null);
  if (qualified.length === 0) return null;
  return [...qualified].sort((a, b) => (a.qualifyingPosition as number) - (b.qualifyingPosition as number)).map((row) => row.code);
}

const places = (value: number) => `${value.toFixed(1)} ${value.toFixed(1) === "1.0" ? "place" : "places"}`;

function roundsPhrase(rounds: number[]): string {
  if (rounds.length === 0) return "no earlier rounds (this is the first race of the year)";
  if (rounds.length === 1) return `round ${rounds[0]}`;
  const contiguous = rounds.every((round, i) => i === 0 || round === rounds[i - 1] + 1);
  // A non-breaking hyphen keeps "1-15" on one line.
  return contiguous ? `rounds ${rounds[0]}‑${rounds.at(-1)}` : `${rounds.length} earlier rounds`;
}

function listPhrase(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** "From FP1, FP2 and FP3 and rounds 1-15." plus a note on any wet session left out. */
export function usedLine(weekend: Weekend, earlier: PastRound[], session: PredictSession, gridKnown: boolean): string {
  const practice = weekend.sessions.filter((item) => item.name.startsWith("Practice"));
  const dry = practice.filter((item) => !item.weather.rain).map((item) => PRACTICE_SHORT[item.name] ?? item.name);
  const wet = practice.filter((item) => item.weather.rain).map((item) => PRACTICE_SHORT[item.name] ?? item.name);
  const sources = dry.length > 0 ? [listPhrase(dry)] : [];
  if (session === "race") {
    const sprint = weekend.sessions.find((item) => item.name === "Sprint" && !item.weather.rain);
    if (sprint) sources.push("the Sprint");
    sources.push(gridKnown ? "the real grid" : "the predicted grid (qualifying has not been run)");
  }
  sources.push(roundsPhrase(earlier.map((past) => past.round)));
  const wetNote = wet.length > 0 ? ` ${listPhrase(wet)} ${wet.length === 1 ? "was" : "were"} wet, so ${wet.length === 1 ? "it was" : "they were"} left out.` : "";
  return `From ${listPhrase(sources)}.${wetNote}`;
}

/** The predicted order beside the real one (null before the session is run). */
export function predictionRows(predicted: { code: string; team: string; place: number; reasons: string[] }[], actual: string[] | null): PredictionRow[] {
  const realPlace = new Map((actual ?? []).map((code, i) => [code, i + 1]));
  return predicted.map((row) => {
    const real = realPlace.get(row.code) ?? null;
    return { place: row.place, code: row.code, team: row.team, realPlace: real, placesBetter: real === null ? null : row.place - real, reasons: row.reasons };
  });
}

/** The score lines: the model, the baseline, and which was closer, with no rounding in the model's favour. */
export function scoreSummary(predicted: string[], actual: string[], baseline: string[] | null, baselineName: string): ScoreSummary {
  const model = accuracy(predicted, actual);
  const base = baseline ? accuracy(baseline, actual) : null;
  const lines = [
    `The prediction was ${places(model.meanPlaceError)} off on average, with ${model.top3Right} of the top 3 and ${model.top10Right} of the top 10 right.`,
  ];
  if (!base) {
    lines.push(`Nothing to compare with: ${baselineName} is not known for this round.`);
  } else {
    lines.push(`Just using ${baselineName} was ${places(base.meanPlaceError)} off.`);
    const gap = base.meanPlaceError - model.meanPlaceError;
    if (Math.abs(gap) < 0.05) lines.push(`So the prediction did about as well as ${baselineName}.`);
    else if (gap > 0) lines.push(`So the prediction was closer, by ${places(gap)}.`);
    else lines.push(`So ${baselineName} was closer than the prediction, by ${places(-gap)}.`);
  }
  return { model, baseline: base, baselineName, lines };
}

/** How the model did on the rounds it was checked on, stated as it is. */
export function seasonLine(session: PredictSession): string {
  const check = HELD_OUT_CHECK[session];
  const baselineName = session === "race" ? "the grid order" : "last round's qualifying order";
  const verdict = check.model < check.baseline ? "so it beats it" : "so it does not beat it yet";
  return `Checked on rounds ${HELD_OUT_CHECK.rounds}: the ${session} prediction averaged ${check.model.toFixed(2)} places off, ${baselineName} ${check.baseline.toFixed(2)}, ${verdict}.`;
}

/** Everything the screen shows for a weekend: the prediction, the real order and the scores. */
export function buildPrediction(weekend: Weekend, results: ResultsIndex, session: PredictSession): PredictScreenData {
  const earlier = earlierRounds(results, weekend.round);
  const realQualifying = qualifyingOrder(weekend);
  const input = { weekend, earlier };
  const title = `${weekend.event}: ${session === "race" ? "race" : "qualifying"} prediction`;
  if (session === "qualifying") {
    const predicted = predictQualifying(input);
    const baseline = previousQualifyingOrder(results, weekend.round);
    return {
      session,
      title,
      usedLine: usedLine(weekend, earlier, session, realQualifying !== null),
      rows: predictionRows(predicted, realQualifying),
      score: realQualifying ? scoreSummary(predicted.map((row) => row.code), realQualifying, baseline, "last round's qualifying order") : null,
      seasonLine: seasonLine(session),
    };
  }
  const predicted = predictRace(input, realQualifying);
  const actual = raceOrder(results, weekend.round);
  return {
    session,
    title,
    usedLine: usedLine(weekend, earlier, session, realQualifying !== null),
    rows: predictionRows(predicted, actual),
    score: actual ? scoreSummary(predicted.map((row) => row.code), actual, realQualifying, "the grid order") : null,
    seasonLine: seasonLine(session),
  };
}
