// The F1 Fantasy team planner's logic: player statistics, estimated points from the app's predicted
// order, and a team's cost, points and chip effects. Pure: no DOM, no fetching (src/fantasyView.ts does
// those). Data: public/data/fantasy-2026.json, written by scripts/fetch_fantasy.mjs.

import { emptyOwned, ownPrice, transferCount, type Owned, type Transfers } from "./fantasyOwned";
import { constructorFantasyPoints, fantasyPoints, type FantasyBreakdown, type RaceResult } from "./points";
import { predictQualifying, predictRace, qualifyingOrder, type PastRound } from "./predict";
import type { Weekend } from "./sessionData";

export type PlayerKind = "driver" | "constructor";

export interface FantasyPlayer {
  id: string;
  kind: PlayerKind;
  /** Three letters: the driver's, or the constructor's. */
  code: string;
  name: string;
  team: string;
  /** In millions. */
  price: number;
  /** The last price move, in millions. */
  priceChange: number;
  /** Percentage of teams that picked this player. */
  selected: number;
  /** False for players who can no longer be picked. */
  active: boolean;
  /** Points per finished race, in `rounds` order; null when the player took no part. */
  points: (number | null)[];
  /** The price going into each finished race; null when the game had none. */
  prices: (number | null)[];
  /** Each finished race's points from the categories a running order can't give; null when not entered. */
  history: (RaceCategories | null)[];
}

/** One race's points by category; a missing category scored nothing. */
export interface RaceCategories {
  overtakes?: number;
  fastestLap?: number;
  driverOfTheDay?: number;
  /** Not classified or disqualified, in qualifying or the race (negative). */
  penalty?: number;
  /** Everything scored in the Sprint, and the negative part of it. */
  sprint?: number;
  sprintLost?: number;
  pitStop?: number;
}

export interface FantasyRound {
  round: number;
  name: string;
  sprint: boolean;
}

export interface FantasyData {
  season: number;
  fetchedOn: string;
  rounds: FantasyRound[];
  next: FantasyRound | null;
  players: FantasyPlayer[];
}

export const BUDGET = 100;
export const DRIVER_SLOTS = 5;
export const CONSTRUCTOR_SLOTS = 2;
/** Races counted as recent form. */
export const FORM_RACES = 3;

export interface PlayerStats {
  seasonPoints: number;
  /** Null for a player who has not raced. */
  average: number | null;
  /** Average of the last three races the player took part in. */
  form: number | null;
  /** Average points per race for each million of today's price. */
  perMillion: number | null;
}

const mean = (values: number[]) => (values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length);

export function playerStats(player: FantasyPlayer): PlayerStats {
  const raced = player.points.filter((value): value is number => value !== null);
  const average = mean(raced);
  return {
    seasonPoints: raced.reduce((sum, value) => sum + value, 0),
    average,
    form: mean(raced.slice(-FORM_RACES)),
    perMillion: average === null ? null : average / player.price,
  };
}

/** Sorts by a column; rows without a value go last in either direction, ties by name. */
export function sortRows<Row extends { name: string }>(rows: Row[], value: (row: Row) => number | string | null, descending: boolean): Row[] {
  return [...rows].sort((a, b) => {
    const first = value(a);
    const second = value(b);
    if (first === null || second === null) return Number(first === null) - Number(second === null) || a.name.localeCompare(b.name);
    const order = typeof first === "string" ? first.localeCompare(String(second)) : first - Number(second);
    return (descending ? -order : order) || a.name.localeCompare(b.name);
  });
}

/* ---- Estimated points ---- */

/** One line of an estimate's breakdown. */
export interface EstimatePart {
  label: string;
  points: number;
  /** The points with the No Negative chip. */
  noNegative: number;
  /** How the number was reached, when the label alone doesn't say. */
  detail?: string;
}

export interface Estimate {
  points: number;
  /** The points with every negative scoring category set to zero (the No Negative chip). */
  noNegative: number;
  /** What adds up to `points`. */
  parts?: EstimatePart[];
  /** Sprint finishing points if the Sprint ran in the predicted race order. */
  sprintFromOrder?: number;
}

export interface Estimates {
  /** Key = driver code. */
  drivers: Map<string, Estimate>;
  /** Key = team name. */
  constructors: Map<string, Estimate>;
}

/** A weekend with no sessions run, so the predictor has only season form to go on. */
export function formOnlyWeekend(round: number, event: string, year: number, players: FantasyPlayer[]): Weekend {
  const results = players
    .filter((player) => player.kind === "driver" && player.active)
    .map((player) => ({
      number: player.code,
      code: player.code,
      team: player.team,
      position: null,
      q1: null,
      q2: null,
      q3: null,
      grid: null,
      time: null,
      status: null,
      points: null,
    }));
  const entryList = { name: "Entry list", date: "", results, weather: { airTemp: 0, trackTemp: 0, rain: false }, drivers: {} };
  return { year, round, event, location: "", country: "", format: "conventional", sessions: [entryList] };
}

const CATEGORIES = ["qualifying", "raceResult", "positions", "overtakes", "fastestLap", "driverOfTheDay", "notClassified"] as const;

function withoutNegatives(breakdown: FantasyBreakdown): FantasyBreakdown {
  const kept = { ...breakdown, total: 0 };
  for (const category of CATEGORIES) {
    kept[category] = Math.max(breakdown[category], 0);
    kept.total += kept[category];
  }
  return kept;
}

/** Sprint finishing points, P1 to P8. */
const SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1];

const part = (label: string, points: number, noNegative = Math.max(points, 0)): EstimatePart => ({ label, points, noNegative });

/**
 * Fantasy points if the weekend went as the app predicts: qualifying places from the qualifying
 * prediction, finishing places and places gained from the race prediction (from the real grid once
 * qualifying has been run). Every car is assumed to finish; the categories a running order can't give
 * are added from past races by `addHistory` (src/fantasyHistory.ts).
 */
export function estimatePoints(weekend: Weekend, earlier: PastRound[]): Estimates {
  const input = { weekend, earlier };
  const realGrid = qualifyingOrder(weekend);
  // Drivers who only ran practice are left out once qualifying says who is racing.
  const qualifiers = weekend.sessions.find((session) => session.name === "Qualifying")?.results.map((row) => row.code) ?? [];
  const racing = (code: string) => qualifiers.length === 0 || qualifiers.includes(code);
  const qualifying = predictQualifying(input).filter((row) => racing(row.code));
  const race = predictRace(input, realGrid).filter((row) => racing(row.code));
  const qualifyingPlace = new Map(qualifying.map((row, i) => [row.code, i + 1]));
  const grid = realGrid ?? qualifying.map((row) => row.code);

  const scored = race.map((row, i) => {
    const gridIndex = grid.indexOf(row.code);
    const result: RaceResult = {
      number: row.code,
      firstName: "",
      lastName: row.code,
      team: row.team,
      position: i + 1,
      classified: true,
      status: "Finished",
      lapsCompleted: 0,
      gapSeconds: null,
      raceTimeSeconds: null,
      points: 0,
      gridPosition: gridIndex < 0 ? race.length : gridIndex + 1,
      qualifyingPosition: qualifyingPlace.get(row.code) ?? null,
      qualifyingTimeSet: true,
      fastestLap: false,
    };
    return { result, breakdown: fantasyPoints(result, 0) };
  });

  const sprintFromOrder = (result: RaceResult) => SPRINT_POINTS[result.position - 1] ?? 0;
  const drivers = new Map(
    scored.map(({ result, breakdown }): [string, Estimate] => [
      result.number,
      {
        points: breakdown.total,
        noNegative: withoutNegatives(breakdown).total,
        parts: [
          part("Qualifying place", breakdown.qualifying),
          part("Finishing place", breakdown.raceResult),
          part("Places gained or lost", breakdown.positions),
        ],
        sprintFromOrder: sprintFromOrder(result),
      },
    ]),
  );
  const constructors = new Map<string, Estimate>();
  for (const team of new Set(scored.map(({ result }) => result.team))) {
    const pair = scored.filter(({ result }) => result.team === team);
    const real = constructorFantasyPoints(pair, scored.length, null, false);
    const kept = constructorFantasyPoints(
      pair.map(({ result, breakdown }) => ({ result, breakdown: withoutNegatives(breakdown) })),
      scored.length,
      null,
      false,
    );
    constructors.set(team, {
      points: real.total,
      noNegative: kept.total - kept.qualifyingBonus + Math.max(kept.qualifyingBonus, 0),
      parts: [
        part("Drivers' qualifying places", real.qualifying, kept.qualifying),
        part("Q2 / Q3 bonus", real.qualifyingBonus),
        part("Drivers' finishing places and gains", real.race, kept.race),
      ],
      sprintFromOrder: pair.reduce((sum, { result }) => sum + sprintFromOrder(result), 0),
    });
  }
  return { drivers, constructors };
}

export function estimateFor(player: FantasyPlayer, estimates: Estimates | null): Estimate | null {
  if (!estimates) return null;
  return (player.kind === "driver" ? estimates.drivers.get(player.code) : estimates.constructors.get(player.team)) ?? null;
}

/* ---- The team and its chip ---- */

export type Chip = "wildcard" | "limitless" | "tripleBoost" | "noNegative" | "autopilot" | "finalFix";

/** The 2026 chips, with what each one changes in this planner. */
export const CHIPS: { id: Chip; name: string; effect: string }[] = [
  { id: "wildcard", name: "Wildcard", effect: "Unlimited free transfers, still within the budget: no transfer penalty." },
  { id: "limitless", name: "Limitless", effect: "No budget limit and no transfer penalty for one race, then your old team returns." },
  { id: "tripleBoost", name: "3x Boost", effect: "One driver scores triple, and a different driver still scores double." },
  { id: "noNegative", name: "No Negative", effect: "Negative scoring categories count as zero: places lost, a poor qualifying, retirement risk and Sprint losses." },
  { id: "autopilot", name: "Autopilot", effect: "The 2x goes to whichever of your drivers scores most. Estimated here with the highest predicted one." },
  { id: "finalFix", name: "Final Fix", effect: "One driver change after qualifying. Changes nothing here until you make that change." },
];

export interface Team {
  /** Player ids, one per slot; null for an empty slot. */
  drivers: (string | null)[];
  constructors: (string | null)[];
  doubled: string | null;
  tripled: string | null;
  chip: Chip | null;
}

export function emptyTeam(): Team {
  return {
    drivers: Array<string | null>(DRIVER_SLOTS).fill(null),
    constructors: Array<string | null>(CONSTRUCTOR_SLOTS).fill(null),
    doubled: null,
    tripled: null,
    chip: null,
  };
}

/**
 * A saved or edited team made safe to use: unknown, unpickable and repeated players are dropped, the
 * slot counts are right, and a boost only names a driver who is in the team (never both on one).
 */
export function cleanTeam(saved: unknown, players: FantasyPlayer[]): Team {
  const raw = (typeof saved === "object" && saved !== null ? saved : {}) as Partial<Record<keyof Team, unknown>>;
  const taken = new Set<string>();
  const slots = (value: unknown, kind: PlayerKind, count: number) =>
    Array.from({ length: count }, (_, i) => {
      const id: unknown = Array.isArray(value) ? value[i] : null;
      const player = players.find((candidate) => candidate.id === id && candidate.kind === kind && candidate.active);
      if (!player || taken.has(player.id)) return null;
      taken.add(player.id);
      return player.id;
    });
  const drivers = slots(raw.drivers, "driver", DRIVER_SLOTS);
  const picked = (id: unknown) => (typeof id === "string" && drivers.includes(id) ? id : null);
  const chip = CHIPS.find((candidate) => candidate.id === raw.chip)?.id ?? null;
  const tripled = chip === "tripleBoost" ? picked(raw.tripled) : null;
  const doubled = picked(raw.doubled);
  return {
    drivers,
    constructors: slots(raw.constructors, "constructor", CONSTRUCTOR_SLOTS),
    doubled: doubled === tripled ? null : doubled,
    tripled,
    chip,
  };
}

export interface Pick {
  player: FantasyPlayer;
  /** What the pick costs: the user's own price when set. */
  price: number;
  ownPrice: boolean;
  multiplier: 1 | 2 | 3;
  /** Estimated points with the multiplier and chip applied; null with no estimate. */
  points: number | null;
}

export interface TeamSummary {
  picks: Pick[];
  cost: number;
  /** The budget cap: the user's own when set. */
  budget: number;
  /** Changes from the current team; null until one is marked. */
  transfers: Transfers | null;
  /** Budget minus cost, negative when over (also under Limitless, where it doesn't matter). */
  left: number;
  unlimited: boolean;
  /** Sum of the picks that have an estimate, less any transfer penalty; null when none has one. */
  total: number | null;
  /** Picks left out of the total because there is no estimate for them. */
  unestimated: number;
  /** What still stops the team from being entered, in plain words. */
  problems: string[];
}

/** Millions to one decimal, free of floating-point crumbs. */
const millions = (value: number) => Math.round(value * 10) / 10;

export const priceText = (value: number) => `$${value.toFixed(1)}M`;

const countPhrase = (count: number, noun: string) => `${count} more ${noun}${count === 1 ? "" : "s"}`;

export function summariseTeam(team: Team, players: FantasyPlayer[], estimates: Estimates | null, owned: Owned = emptyOwned()): TeamSummary {
  const byId = new Map(players.map((player) => [player.id, player]));
  const chosen = [...team.drivers, ...team.constructors].flatMap((id) => (id === null ? [] : (byId.get(id) ?? [])));
  const points = (player: FantasyPlayer) => {
    const estimate = estimateFor(player, estimates);
    if (!estimate) return null;
    return team.chip === "noNegative" ? estimate.noNegative : estimate.points;
  };
  let doubled = team.doubled;
  if (team.chip === "autopilot") {
    const best = chosen
      .filter((player) => player.kind === "driver" && points(player) !== null)
      .sort((a, b) => (points(b) as number) - (points(a) as number))[0];
    doubled = best?.id ?? null;
  }
  const picks = chosen.map((player): Pick => {
    const multiplier = team.chip === "tripleBoost" && player.id === team.tripled ? 3 : player.id === doubled ? 2 : 1;
    const base = points(player);
    const own = ownPrice(owned, player.id);
    return { player, price: own ?? player.price, ownPrice: own !== null, multiplier, points: base === null ? null : base * multiplier };
  });
  const cost = millions(picks.reduce((sum, pick) => sum + pick.price, 0));
  const budget = owned.budget ?? BUDGET;
  const unlimited = team.chip === "limitless";
  const left = millions(budget - cost);
  const ids = chosen.map((player) => player.id);
  const transfers = transferCount(owned, ids, unlimited || team.chip === "wildcard");
  const estimated = picks.filter((pick) => pick.points !== null);

  const problems: string[] = [];
  const missingDrivers = team.drivers.filter((id) => id === null).length;
  const missingConstructors = team.constructors.filter((id) => id === null).length;
  if (missingDrivers > 0) problems.push(`Pick ${countPhrase(missingDrivers, "driver")}.`);
  if (missingConstructors > 0) problems.push(`Pick ${countPhrase(missingConstructors, "constructor")}.`);
  if (!unlimited && left < 0) problems.push(`Over budget by ${priceText(-left)}.`);
  if (team.chip === "tripleBoost" && team.tripled === null) problems.push("Choose your 3x driver.");
  if (team.chip !== "autopilot" && team.doubled === null) problems.push("Choose your 2x driver.");

  return {
    picks,
    cost,
    budget,
    transfers,
    left,
    unlimited,
    total: estimated.length === 0 ? null : estimated.reduce((sum, pick) => sum + (pick.points as number), 0) - (transfers?.penalty ?? 0),
    unestimated: picks.length - estimated.length,
    problems,
  };
}

/** The plain list to replicate on the official site. */
export function teamText(team: Team, summary: TeamSummary, raceName: string): string {
  const lines = (kind: PlayerKind) =>
    summary.picks
      .filter((pick) => pick.player.kind === kind)
      .map(({ player, price, ownPrice: own, multiplier }) => {
        const boost = multiplier === 1 ? "" : team.chip === "autopilot" ? "" : ` [${multiplier}x]`;
        const who = kind === "driver" ? `${player.name} (${player.team})` : player.name;
        return `- ${who} ${priceText(price)}${own ? " (my price)" : ""}${boost}`;
      });
  const chip = CHIPS.find((candidate) => candidate.id === team.chip)?.name ?? "none";
  const budget = summary.unlimited ? "no limit (Limitless)" : `${priceText(summary.budget)}, ${priceText(summary.left)} left`;
  return [
    `F1 Fantasy team: ${raceName}`,
    "Drivers:",
    ...lines("driver"),
    "Constructors:",
    ...lines("constructor"),
    `Chip: ${chip}`,
    `Cost: ${priceText(summary.cost)} of ${budget}`,
    ...(summary.transfers ? [`Transfers: ${summary.transfers.made}, penalty ${summary.transfers.penalty} points`] : []),
  ].join("\n");
}

/** The slots after tapping a player: removed if already in one, otherwise in the first empty one (unchanged when full). */
export function toggleSlot(slots: readonly (string | null)[], id: string): (string | null)[] {
  const next = [...slots];
  const at = next.indexOf(id);
  if (at >= 0) next[at] = null;
  else {
    const free = next.indexOf(null);
    if (free >= 0) next[free] = id;
  }
  return next;
}

/** The team with a 2x or 3x on `id`, or with that boost cleared when `id` already has it. One driver never holds both. */
export function toggleBoost(team: Team, key: "doubled" | "tripled", id: string): Partial<Team> {
  const other = key === "doubled" ? "tripled" : "doubled";
  if (team[key] === id) return { [key]: null };
  return { [key]: id, ...(team[other] === id ? { [other]: null } : {}) };
}

/** How many empty slots are drawn on each row: drivers 2 then 3, constructors 2. */
export function slotRows(wanted: PlayerKind): number[] {
  return wanted === "driver" ? [2, 3] : [2];
}
