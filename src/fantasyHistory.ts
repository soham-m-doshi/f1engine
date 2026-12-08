// The parts of an F1 Fantasy score a predicted running order can't give (overtakes, fastest lap, Driver
// of the Day, retirements, Sprints, pit stops), estimated from each player's earlier races, and the
// check of the estimates against the official points. Pure: no DOM, no fetching.

import {
  estimateFor,
  estimatePoints,
  formOnlyWeekend,
  type Estimate,
  type EstimatePart,
  type Estimates,
  type FantasyData,
  type FantasyPlayer,
  type PlayerKind,
  type RaceCategories,
} from "./fantasy";
import { earlierRounds, type ResultsIndex } from "./predictModel";

/** How many races' worth of the field's retirement rate each record starts with. */
const RETIREMENT_PRIOR_RACES = 5;
/** How many Sprints' worth of the predicted order each Sprint record starts with. */
const SPRINT_PRIOR_RACES = 1;

type Category = keyof RaceCategories;

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const playerKey = (player: FantasyPlayer) => (player.kind === "driver" ? player.code : player.team);

/** One entrant's earlier races, and whether each weekend had a Sprint. */
type Races = { sprint: boolean; points: RaceCategories }[];

/** Every driver's (by code) or constructor's (by team) races among the first `count` finished rounds. */
function racesBefore(data: FantasyData, kind: PlayerKind, count: number): Map<string, Races> {
  const found = new Map<string, Races>();
  // A driver who changed teams is listed twice, with each race under one listing.
  for (const player of data.players.filter((candidate) => candidate.kind === kind)) {
    const races = found.get(playerKey(player)) ?? [];
    player.history.slice(0, count).forEach((points, i) => {
      if (points) races.push({ sprint: data.rounds[i].sprint, points });
    });
    found.set(playerKey(player), races);
  }
  return found;
}

function historyParts(own: Races, field: Races, estimate: Estimate, kind: PlayerKind, sprint: boolean): EstimatePart[] {
  const average = (label: string, category: Category): EstimatePart => {
    const points = own.length === 0 ? 0 : sum(own.map((race) => race.points[category] ?? 0)) / own.length;
    return { label, points, noNegative: points, detail: `average of ${own.length} races` };
  };
  const retirements = (races: Races) => races.filter((race) => (race.points.penalty ?? 0) < 0);
  const fieldRetired = retirements(field);
  const rate = field.length === 0 ? 0 : fieldRetired.length / field.length;
  const penalty = fieldRetired.length === 0 ? 0 : sum(fieldRetired.map((race) => race.points.penalty ?? 0)) / fieldRetired.length;
  const chance = (retirements(own).length + RETIREMENT_PRIOR_RACES * rate) / (own.length + RETIREMENT_PRIOR_RACES);

  const parts = [average("Overtakes", "overtakes"), average("Fastest lap", "fastestLap")];
  parts.push(kind === "driver" ? average("Driver of the Day", "driverOfTheDay") : average("Pit stops", "pitStop"));
  parts.push({
    label: "Retirement or disqualification",
    points: chance * penalty,
    noNegative: 0,
    detail: `${Math.round(chance * 100)}% chance of ${Math.round(penalty)}`,
  });
  if (sprint) {
    const sprints = own.filter((race) => race.sprint);
    const prior = SPRINT_PRIOR_RACES * (estimate.sprintFromOrder ?? 0);
    const blend = (values: number[]) => (sum(values) + prior) / (sprints.length + SPRINT_PRIOR_RACES);
    parts.push({
      label: "Sprint",
      points: blend(sprints.map((race) => race.points.sprint ?? 0)),
      noNegative: blend(sprints.map((race) => (race.points.sprint ?? 0) - (race.points.sprintLost ?? 0))),
      detail: `${sprints.length} earlier Sprints and the predicted order`,
    });
  }
  return parts;
}

/** The running-order estimates for `round` with the categories from the races before it added. */
export function addHistory(estimates: Estimates, data: FantasyData, round: number, sprint: boolean): Estimates {
  const count = data.rounds.filter((finished) => finished.round < round).length;
  const add = (kind: PlayerKind, found: Map<string, Estimate>) => {
    const races = racesBefore(data, kind, count);
    const field = [...races.values()].flat();
    return new Map(
      [...found].map(([key, estimate]): [string, Estimate] => {
        const extra = historyParts(races.get(key) ?? [], field, estimate, kind, sprint);
        return [
          key,
          {
            ...estimate,
            points: estimate.points + sum(extra.map((item) => item.points)),
            noNegative: estimate.noNegative + sum(extra.map((item) => item.noNegative)),
            parts: [...(estimate.parts ?? []), ...extra],
          },
        ];
      }),
    );
  };
  return { drivers: add("driver", estimates.drivers), constructors: add("constructor", estimates.constructors) };
}

export interface PastEstimate {
  /** Index into `data.rounds`. */
  index: number;
  /** Those who took part. */
  entrants: FantasyPlayer[];
  /** From the predicted running order alone, and with the history categories added. */
  orderOnly: Estimates;
  full: Estimates;
}

/** What the app would have estimated before each finished race but the first, from season form. */
export function pastEstimates(data: FantasyData, results: ResultsIndex): PastEstimate[] {
  return data.rounds.slice(1).map(({ round, name, sprint }, i) => {
    const index = i + 1;
    const entrants = data.players.filter((player) => player.points[index] !== null);
    const listed = entrants.map((player) => ({ ...player, active: true }));
    const orderOnly = estimatePoints(formOnlyWeekend(round, name, data.season, listed), earlierRounds(results, round));
    return { index, entrants, orderOnly, full: addHistory(orderOnly, data, round, sprint) };
  });
}

export interface PointsError {
  /** Mean distance from the official points, per player per race. */
  orderOnly: number;
  full: number;
  count: number;
}

/** How far the estimates were from the official points, over every past estimate. */
export function pointsError(past: PastEstimate[], kind?: PlayerKind): PointsError {
  const misses = past.flatMap(({ index, entrants, orderOnly, full }) =>
    entrants.flatMap((player) => {
      const actual = player.points[index];
      const before = estimateFor(player, orderOnly);
      const after = estimateFor(player, full);
      if ((kind && player.kind !== kind) || actual === null || !before || !after) return [];
      return [{ orderOnly: Math.abs(before.points - actual), full: Math.abs(after.points - actual) }];
    }),
  );
  const mean = (values: number[]) => (values.length === 0 ? 0 : sum(values) / values.length);
  return { orderOnly: mean(misses.map((miss) => miss.orderOnly)), full: mean(misses.map((miss) => miss.full)), count: misses.length };
}
