// The Strategy game's race simulation: replay a finished race lap by lap, let the player make the
// team's calls for one driver, and compare the result with what really happened. Pure and
// deterministic: every function returns new objects and never changes the state it is given.
import { expectedPitLoss, measureStopLosses, SAFETY_CAR_SHARE, undercutChance, type PitLossHistory } from "./pitStrategy";
import type { Compound, Replay, TrackStatus } from "./replayData";

export type Difficulty = "beginner" | "reaction";
export type Call = { kind: "stay" } | { kind: "pit"; compound: Compound };
export type DecisionReason = "pit window" | "safety car" | "virtual safety car" | "rain" | "drying" | "rival pitted";

export interface CarState {
  code: string;
  /** Seconds since the lights went out at the end of the last completed lap. */
  raceTime: number;
  compound: Compound;
  /** Laps done on the current set of tyres. */
  tyreAge: number;
  /** One entry per stint in order (the starting tyre first), so entry i + 1 is what stop i fitted. */
  compoundsUsed: Compound[];
  /** Laps pitted on (the in-lap). */
  stops: number[];
  /** The car has no more laps to run (flag or retirement). */
  finished: boolean;
  /** Reaction difficulty: the lap this rival was told to pit on in response to the player; it then runs on the model, not its real laps. */
  forcedStopLap?: number;
}

export interface RaceState {
  /** Laps completed by the field; the next lap to run is lap + 1. */
  lap: number;
  player: string;
  difficulty: Difficulty;
  cars: CarState[];
}

export interface Decision {
  /** The lap about to be run: a pit call is made on this lap (the in-lap). */
  lap: number;
  reason: DecisionReason;
  options: Call[];
  position: number;
  gapAhead: number | null;
  gapBehind: number | null;
  tyreAge: number;
  pitLossSeconds: number;
  rejoinPosition: number;
  undercutChance: number | null;
  note: string;
}

type LapStatus = "GREEN" | "SC" | "VSC" | "RED";

/** What the simulation knows about one real car, indexed by lap number. */
interface CarData {
  code: string;
  number: string;
  /** Seconds after the lights went out when the first racing lap began. */
  startTime: number | null;
  /** The last lap this car really completed. */
  lastLap: number;
  /** Real lap time, or null when the car did not run that lap. */
  time: (number | null)[];
  /** Real race time at the end of each lap, summed exactly as the simulation sums lap times. */
  realEnd: (number | null)[];
  compound: Compound[];
  age: (number | null)[];
  /** Real in-laps of the car's stops, and the compound each stop fitted. */
  stopLaps: number[];
  stopCompounds: Compound[];
}

interface WearLine {
  intercept: number;
  slope: number;
  laps: number;
  error: number;
}

export interface RaceModel {
  replay: Replay;
  firstLap: number;
  totalLaps: number;
  cars: Map<string, CarData>;
  /** Track status per lap, from the winner's lap (index = lap number). */
  lapStatus: LapStatus[];
  /** Whether wet-weather tyres are the right ones on each lap. */
  lapWet: boolean[];
  /** What a stop costs per lap and status (red flag: free). */
  pitLoss: Record<LapStatus, number>[];
  wear: Map<Compound, WearLine>;
  /** Longest real stint (laps) per compound in this race. */
  longestStint: Map<Compound, number>;
  /** Tyre age (laps) at which this race's earliest real stop off each compound was made: the pit window opens. */
  windowOpens: Map<Compound, number>;
  /** Every compound any car used in this race, softest first. */
  compoundsRaced: Compound[];
  /** Decisions forced by the race itself: neutralisations and rain, by lap. */
  events: Map<number, DecisionReason>;
  classified: Set<string>;
  /** No wet-weather tyres were used and it never rained. */
  dryRace: boolean;
  winner: string;
}

export interface Outcome {
  order: string[];
  playerPlace: number;
  realPlace: number;
  playerStops: { lap: number; compound: Compound }[];
  realStops: { lap: number; compound: Compound }[];
  ruleBroken: string | null;
}

const DRY_COMPOUNDS: Compound[] = ["SOFT", "MEDIUM", "HARD"];
const WET_COMPOUNDS: Compound[] = ["INTERMEDIATE", "WET"];
/** A compound needs this many clean laps before its wear is trusted. */
const MIN_WEAR_LAPS = 30;
/** Laps slower than this share of the driver's median are traffic or mistakes, not wear. */
const OUTLIER_SHARE = 1.07;
const NO_DECISION_LAST_LAPS = 3;
const WINDOW_LEAD_LAPS = 3;
const WINDOW_REPEAT_LAPS = 3;
const NEAR_RIVAL_SECONDS = 3;
const RESPONSE_TYRE_SHARE = 0.6;
const TRAFFIC_HOLD_SECONDS = 0.3;
const TRAFFIC_PACE_ADVANTAGE_SECONDS = 1;
/** Green-flag pit loss when nothing is known about any track (never reached with the app's data). */
const LAST_RESORT_PIT_LOSS = 22;
/** Sorts cars missing from the official results after everyone in them. */
const UNPLACED = 1000;
const TWO_COMPOUND_RULE = "In a dry race two different dry compounds must be used (FIA B6.3.6).";

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function simplifyStatus(status: TrackStatus): LapStatus {
  if (status === "SC") return "SC";
  if (status === "VSC" || status === "VSC_ENDING") return "VSC";
  if (status === "RED") return "RED";
  return "GREEN";
}

/** Seconds of each status between start and end. */
function statusSeconds(replay: Replay, start: number, end: number): Record<LapStatus, number> {
  const seconds: Record<LapStatus, number> = { GREEN: 0, SC: 0, VSC: 0, RED: 0 };
  const changes = replay.trackStatus;
  for (let i = 0; i < changes.length; i++) {
    const from = Math.max(changes[i].start, start);
    const to = Math.min(i + 1 < changes.length ? changes[i + 1].start : Infinity, end);
    if (to > from) seconds[simplifyStatus(changes[i].status)] += to - from;
  }
  return seconds;
}

/** A lap counts as neutralised if a red flag touched it or a Safety Car or VSC covered a quarter of it. */
function lapNeutralStatus(replay: Replay, start: number, end: number): LapStatus {
  const seconds = statusSeconds(replay, start, end);
  const quarter = (end - start) / 4;
  if (seconds.RED > 0) return "RED";
  if (seconds.SC >= quarter) return "SC";
  if (seconds.VSC >= quarter) return "VSC";
  return "GREEN";
}

/** Whether a Safety Car, VSC or red flag was out at any moment between start and end. */
function neutralBetween(replay: Replay, start: number, end: number): boolean {
  const changes = replay.trackStatus;
  for (let i = 0; i < changes.length; i++) {
    const from = changes[i].start;
    const to = i + 1 < changes.length ? changes[i + 1].start : Infinity;
    if (from < end && to > start && simplifyStatus(changes[i].status) !== "GREEN") return true;
  }
  return false;
}

function buildCarData(replay: Replay, driver: Replay["drivers"][number], totalLaps: number): CarData {
  const firstLap = replay.firstLap;
  const size = totalLaps + 2;
  const time: (number | null)[] = Array(size).fill(null);
  const compound: Compound[] = Array(size).fill("UNKNOWN");
  const age: (number | null)[] = Array(size).fill(null);
  const starts: (number | null)[] = Array(size).fill(null);
  const ends: (number | null)[] = Array(size).fill(null);
  let lastLap = 0;
  for (const lap of driver.laps) {
    if (lap.lap < firstLap || lap.lap > totalLaps) continue;
    compound[lap.lap] = lap.compound;
    age[lap.lap] = lap.tyreLaps;
    starts[lap.lap] = lap.start;
    if (lap.end != null) {
      ends[lap.lap] = lap.end;
      time[lap.lap] = lap.end - lap.start;
      lastLap = Math.max(lastLap, lap.lap);
    }
  }
  const stopLaps: number[] = [];
  for (const stop of driver.pitStops) {
    if (stop.entry < replay.lightsOut) continue;
    for (let lap = firstLap; lap <= totalLaps; lap++) {
      const start = starts[lap];
      const end = ends[lap];
      if (start != null && end != null && start <= stop.entry && stop.entry < end) {
        if (!stopLaps.includes(lap)) stopLaps.push(lap);
        break;
      }
    }
  }
  // Tyre changes made in the pit lane under a red flag leave no pit stop in the data, only a new set of tyres.
  for (let lap = firstLap; lap < totalLaps; lap++) {
    const before = compound[lap];
    const after = compound[lap + 1];
    if (time[lap] == null || time[lap + 1] == null || before === "UNKNOWN" || after === "UNKNOWN" || stopLaps.includes(lap)) continue;
    const ageBefore = age[lap];
    const ageAfter = age[lap + 1];
    if (before !== after || (ageBefore != null && ageAfter != null && ageAfter < ageBefore)) stopLaps.push(lap);
  }
  stopLaps.sort((a, b) => a - b);
  const stopCompounds = stopLaps.map((lap) => (compound[lap + 1] !== "UNKNOWN" ? compound[lap + 1] : compound[lap]));
  const first = starts[firstLap];
  const startTime = first == null ? null : first - replay.lightsOut;
  const realEnd: (number | null)[] = Array(size).fill(null);
  let clock = startTime ?? 0;
  for (let lap = firstLap; lap <= totalLaps && time[lap] != null; lap++) {
    clock = clock + time[lap]!;
    realEnd[lap] = clock;
  }
  return {
    code: driver.code,
    number: driver.number,
    startTime,
    lastLap,
    time,
    realEnd,
    compound,
    age,
    stopLaps,
    stopCompounds,
  };
}

/**
 * Solves the least-squares fit of lap time against tyre age. Every driver's own median is removed;
 * one fuel constant per lap is fitted for the whole field together with a straight line per compound.
 */
function fitWear(replay: Replay, cars: Map<string, CarData>, firstLap: number, totalLaps: number): Map<Compound, WearLine> {
  interface Sample {
    lap: number;
    compound: Compound;
    age: number;
    y: number;
  }
  const samples: Sample[] = [];
  for (const data of cars.values()) {
    const special = new Set(data.stopLaps.flatMap((lap) => [lap, lap + 1]));
    const own: { lap: number; time: number }[] = [];
    for (let lap = firstLap + 1; lap <= totalLaps; lap++) {
      const time = data.time[lap];
      if (time == null || special.has(lap) || data.age[lap] == null || data.compound[lap] === "UNKNOWN") continue;
      const driver = replay.drivers.find((candidate) => candidate.code === data.code)!;
      const info = driver.laps.find((candidate) => candidate.lap === lap)!;
      if (neutralBetween(replay, info.start, info.end!)) continue;
      own.push({ lap, time });
    }
    if (!own.length) continue;
    const typical = new Map<Compound, number>();
    for (const compound of new Set(own.map((entry) => data.compound[entry.lap]))) {
      typical.set(compound, median(own.filter((entry) => data.compound[entry.lap] === compound).map((entry) => entry.time)));
    }
    const kept = own.filter((entry) => entry.time <= typical.get(data.compound[entry.lap])! * OUTLIER_SHARE);
    if (!kept.length) continue;
    const centre = median(kept.map((entry) => entry.time));
    for (const entry of kept) {
      samples.push({ lap: entry.lap, compound: data.compound[entry.lap], age: data.age[entry.lap]!, y: entry.time - centre });
    }
  }
  const counts = new Map<Compound, number>();
  for (const sample of samples) counts.set(sample.compound, (counts.get(sample.compound) ?? 0) + 1);
  const fitted = [...counts.entries()].filter(([, count]) => count >= MIN_WEAR_LAPS).map(([compound]) => compound);
  const used = samples.filter((sample) => fitted.includes(sample.compound));
  const size = 1 + 2 * fitted.length;
  const matrix = Array.from({ length: size }, () => Array<number>(size + 1).fill(0));
  for (const sample of used) {
    const column = fitted.indexOf(sample.compound);
    const row = Array<number>(size).fill(0);
    row[0] = sample.lap;
    row[1 + 2 * column] = 1;
    row[2 + 2 * column] = sample.age;
    for (let i = 0; i < size; i++) {
      for (let j = 0; j < size; j++) matrix[i][j] += row[i] * row[j];
      matrix[i][size] += row[i] * sample.y;
    }
  }
  for (let i = 0; i < size; i++) matrix[i][i] += 1e-9;
  const solution = solve(matrix, size);
  const lines = new Map<Compound, WearLine>();
  if (!solution) return lines;
  const fuel = solution[0];
  fitted.forEach((compound, column) => {
    const mine = used.filter((sample) => sample.compound === compound);
    let slope = solution[2 + 2 * column];
    let intercept = solution[1 + 2 * column];
    if (slope < 0) {
      // Tyres never get faster with use; the negative slope is fuel and field noise.
      slope = 0;
      intercept = mine.reduce((sum, sample) => sum + sample.y - fuel * sample.lap, 0) / mine.length;
    }
    const squares = mine.reduce((sum, sample) => sum + (sample.y - fuel * sample.lap - intercept - slope * sample.age) ** 2, 0);
    lines.set(compound, { intercept, slope, laps: mine.length, error: Math.sqrt(squares / mine.length) });
  });
  return lines;
}

/** Gaussian elimination with partial pivoting on an augmented matrix; null when singular. */
function solve(matrix: number[][], size: number): number[] | null {
  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let row = column + 1; row < size; row++) if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) pivot = row;
    if (Math.abs(matrix[pivot][column]) < 1e-12) return null;
    [matrix[column], matrix[pivot]] = [matrix[pivot], matrix[column]];
    for (let row = column + 1; row < size; row++) {
      const factor = matrix[row][column] / matrix[column][column];
      for (let k = column; k <= size; k++) matrix[row][k] -= factor * matrix[column][k];
    }
  }
  const result = Array<number>(size).fill(0);
  for (let row = size - 1; row >= 0; row--) {
    let sum = matrix[row][size];
    for (let k = row + 1; k < size; k++) sum -= matrix[row][k] * result[k];
    result[row] = sum / matrix[row][row];
  }
  return result;
}

/** Everything the simulation needs from one real race: lap times, tyre wear, pit losses, track status. */
export function buildRaceModel(replay: Replay, history: PitLossHistory): RaceModel {
  const totalLaps = replay.totalLaps;
  const firstLap = replay.firstLap;
  const cars = new Map<string, CarData>();
  for (const driver of replay.drivers) cars.set(driver.code, buildCarData(replay, driver, totalLaps));
  const byNumber = new Map([...cars.values()].map((data) => [data.number, data.code]));
  const winnerNumber = replay.results.find((result) => result.position === 1)?.number;
  const winner = (winnerNumber && byNumber.get(winnerNumber)) || replay.drivers[0].code;
  const winnerDriver = replay.drivers.find((driver) => driver.code === winner)!;
  const winnerLap = (lap: number) => winnerDriver.laps.find((info) => info.lap === lap);

  const measured = measureStopLosses(replay);
  const lapStatus: LapStatus[] = Array(totalLaps + 2).fill("GREEN");
  const lapWet: boolean[] = Array(totalLaps + 2).fill(false);
  const pitLoss: Record<LapStatus, number>[] = [];
  const weather = replay.weather ?? [];
  for (let lap = 0; lap < totalLaps + 2; lap++) {
    const info = winnerLap(lap);
    if (!info || info.end == null || lap < firstLap) {
      pitLoss.push({ GREEN: LAST_RESORT_PIT_LOSS, SC: 0, VSC: 0, RED: 0 });
      continue;
    }
    lapStatus[lap] = lapNeutralStatus(replay, info.start, info.end);
    const sample = [...weather].reverse().find((entry) => entry.time <= info.start);
    let wetTyres = 0;
    let running = 0;
    for (const data of cars.values()) {
      if (data.time[lap] == null) continue;
      running++;
      if (WET_COMPOUNDS.includes(data.compound[lap])) wetTyres++;
    }
    lapWet[lap] = Boolean(sample?.rain) || wetTyres * 2 > running;
    const green = expectedPitLoss(replay, "GREEN", info.start, history, measured)?.seconds ?? LAST_RESORT_PIT_LOSS;
    const sc = expectedPitLoss(replay, "SC", info.start, history, measured)?.seconds ?? green * SAFETY_CAR_SHARE.SC;
    const vsc = expectedPitLoss(replay, "VSC", info.start, history, measured)?.seconds ?? green * SAFETY_CAR_SHARE.VSC;
    pitLoss.push({ GREEN: green, SC: sc, VSC: vsc, RED: 0 });
  }

  const longestStint = new Map<Compound, number>();
  for (const data of cars.values()) {
    for (let lap = firstLap; lap <= totalLaps; lap++) {
      const age = data.age[lap];
      if (age != null) longestStint.set(data.compound[lap], Math.max(longestStint.get(data.compound[lap]) ?? 0, age));
    }
  }

  const windowOpens = new Map<Compound, number>();
  for (const data of cars.values()) {
    for (const [stint, stopLap] of data.stopLaps.entries()) {
      // The compound the simulation has the car on: its starting tyre, then what each stop fitted.
      const compound = stint === 0 ? data.compound[firstLap] : data.stopCompounds[stint - 1];
      // Tyre age as the simulation counts it at the start of the in-lap (see startState and runLap).
      const age =
        stint === 0 ? Math.max(0, (data.age[firstLap] ?? 1) - 1) + stopLap - firstLap : stopLap - data.stopLaps[stint - 1] - 1;
      windowOpens.set(compound, Math.min(windowOpens.get(compound) ?? Infinity, age));
    }
  }
  const compoundsRaced = [...DRY_COMPOUNDS, ...WET_COMPOUNDS].filter((compound) => longestStint.has(compound));

  const events = new Map<number, DecisionReason>();
  for (let lap = firstLap; lap <= totalLaps; lap++) {
    const status = lapStatus[lap];
    if (status !== "GREEN" && status !== (lap > firstLap ? lapStatus[lap - 1] : "GREEN")) {
      events.set(lap, status === "VSC" ? "virtual safety car" : "safety car");
    }
  }
  let steady = lapWet[firstLap];
  for (let lap = firstLap + 1; lap <= totalLaps; lap++) {
    if (lapWet[lap] !== steady && (lapWet[lap + 1] === lapWet[lap] || lap === totalLaps)) {
      if (!events.has(lap)) events.set(lap, lapWet[lap] ? "rain" : "drying");
      steady = lapWet[lap];
    }
  }

  const classified = new Set(
    replay.results.filter((result) => result.classified).flatMap((result) => byNumber.get(result.number) ?? []),
  );
  const anyWetTyres = [...cars.values()].some((data) => data.compound.some((c) => WET_COMPOUNDS.includes(c)));
  const dryRace = !anyWetTyres && !weather.some((sample) => sample.rain);
  return {
    replay,
    firstLap,
    totalLaps,
    cars,
    lapStatus,
    lapWet,
    pitLoss,
    wear: fitWear(replay, cars, firstLap, totalLaps),
    longestStint,
    windowOpens,
    compoundsRaced,
    events,
    classified,
    dryRace,
    winner,
  };
}

/** Drivers who finished classified: the ones whose whole race can be replayed. */
export function playableDrivers(model: RaceModel): string[] {
  return [...model.classified].filter((code) => model.cars.get(code)!.startTime !== null);
}

/** The wear line of a compound, or null when it has too few clean laps. */
export function wearFit(model: RaceModel, compound: Compound): { secondsPerLap: number; laps: number; error: number } | null {
  const line = model.wear.get(compound);
  return line ? { secondsPerLap: line.slope, laps: line.laps, error: line.error } : null;
}

/** Pace of a compound at an age, relative to the field's typical lap; null for unfitted compounds. */
function pace(model: RaceModel, compound: Compound, age: number): number | null {
  const line = model.wear.get(compound);
  return line ? line.intercept + line.slope * age : null;
}

/** The race as it was at the start: every car on its real tyres, real clock. */
export function startState(model: RaceModel, player: string, difficulty: Difficulty): RaceState {
  const cars: CarState[] = [...model.cars.values()].map((data) => {
    const lap = model.firstLap;
    const runs = data.startTime !== null && data.time[lap] != null;
    return {
      code: data.code,
      raceTime: data.startTime ?? 0,
      compound: data.compound[lap],
      tyreAge: Math.max(0, (data.age[lap] ?? 1) - 1),
      compoundsUsed: [data.compound[lap]],
      stops: [],
      finished: !runs,
    };
  });
  return { lap: model.firstLap - 1, player, difficulty, cars };
}

function carOf(state: RaceState, code: string): CarState {
  return state.cars.find((car) => car.code === code)!;
}

/** Cars still running, nearest the front first. */
function runningOrder(state: RaceState): CarState[] {
  return state.cars.filter((car) => !car.finished).sort((a, b) => a.raceTime - b.raceTime);
}

/** A stop for each compound raced here: the ones that suit the conditions first. */
function pitCalls(model: RaceModel, lap: number): Call[] {
  const suits = (compound: Compound) => WET_COMPOUNDS.includes(compound) === model.lapWet[lap];
  const compounds = [...model.compoundsRaced.filter(suits), ...model.compoundsRaced.filter((compound) => !suits(compound))];
  return compounds.map((compound) => ({ kind: "pit", compound }));
}

/** Whether this rival stops on this lap, by its real schedule or the Reaction call. */
function stopsOnLap(data: CarData, car: CarState, lap: number): boolean {
  return car.forcedStopLap === lap || data.stopLaps[car.stops.length] === lap;
}

/**
 * The stops the player may call on the lap about to be run, whenever they like: from the lap the
 * current tyres' pit window opens (the tyre age of this race's earliest real stop off that compound),
 * and at any time under a Safety Car, VSC or red flag. Empty while the window is shut.
 */
export function pitOptions(model: RaceModel, state: RaceState): Call[] {
  const player = carOf(state, state.player);
  const lap = state.lap + 1;
  if (player.finished || lap > model.totalLaps) return [];
  const opens = model.windowOpens.get(player.compound);
  const open = model.lapStatus[lap] !== "GREEN" || opens === undefined || player.tyreAge >= opens;
  return open ? pitCalls(model, lap) : [];
}

/** Laps until the pit window opens on the current tyres (0 when open). */
export function lapsToWindow(model: RaceModel, state: RaceState): number {
  const player = carOf(state, state.player);
  const opens = model.windowOpens.get(player.compound);
  return opens === undefined ? 0 : Math.max(0, opens - player.tyreAge);
}

/** A car ahead of the player and its stops: what the player would copy to mirror its plan. */
export interface RivalPlan {
  code: string;
  /** Seconds ahead of the player. */
  gap: number;
  compound: Compound;
  tyreAge: number;
  stops: { lap: number; compound: Compound }[];
  /** It comes into the pits on the lap about to be run. */
  pitsThisLap: boolean;
}

/** The nearest cars ahead of the player, nearest first, with the stops each has made. */
export function rivalsAhead(model: RaceModel, state: RaceState, count = 5): RivalPlan[] {
  const order = runningOrder(state);
  const player = carOf(state, state.player);
  const index = order.indexOf(player);
  if (index <= 0) return [];
  const lap = state.lap + 1;
  return order
    .slice(Math.max(0, index - count), index)
    .reverse()
    .map((car) => ({
      code: car.code,
      gap: player.raceTime - car.raceTime,
      compound: car.compound,
      tyreAge: car.tyreAge,
      stops: car.stops.map((stopLap, i) => ({ lap: stopLap, compound: car.compoundsUsed[i + 1] })),
      pitsThisLap: stopsOnLap(model.cars.get(car.code)!, car, lap),
    }));
}

/** The player's calls so far are exactly the team's real ones up to (not including) this lap. */
function followsReal(data: CarData, car: CarState, lap: number): boolean {
  const realSoFar = data.stopLaps.filter((stopLap) => stopLap < lap);
  return (
    car.forcedStopLap === undefined &&
    car.stops.length === realSoFar.length &&
    car.stops.every((stopLap, i) => stopLap === realSoFar[i] && car.compoundsUsed[i + 1] === data.stopCompounds[i])
  );
}

function decisionAt(model: RaceModel, state: RaceState, lap: number): Decision | null {
  const player = carOf(state, state.player);
  const calls = pitCalls(model, lap);
  if (!calls.length) return null;
  const order = runningOrder(state);
  const index = order.indexOf(player);
  const ahead = index > 0 ? order[index - 1] : null;
  const behind = index < order.length - 1 ? order[index + 1] : null;
  const gapAhead = ahead ? player.raceTime - ahead.raceTime : null;
  const gapBehind = behind ? behind.raceTime - player.raceTime : null;

  let reason: DecisionReason | null = model.events.get(lap) ?? null;
  let note = "";
  const status = model.lapStatus[lap];
  if (reason === "safety car" || reason === "virtual safety car") {
    note =
      status === "RED"
        ? "Red flag: tyres can be changed for free while the race is stopped."
        : `${reason === "safety car" ? "Safety Car" : "Virtual Safety Car"} out: a stop costs less than under green flags.`;
  } else if (reason === "rain") {
    note = "Rain has started: intermediates or wets may be quicker.";
  } else if (reason === "drying") {
    note = "The track is drying: slicks may be quicker.";
  }
  if (!reason) {
    const longest = model.longestStint.get(player.compound);
    if (longest !== undefined) {
      const opens = Math.max(1, longest - WINDOW_LEAD_LAPS);
      if (player.tyreAge >= opens && (player.tyreAge - opens) % WINDOW_REPEAT_LAPS === 0) {
        reason = "pit window";
        note = `Tyres are ${player.tyreAge} laps old; the longest real stint on ${player.compound.toLowerCase()} this race was ${longest}.`;
      }
    }
  }
  if (!reason) {
    const boxing = order.find(
      (car) =>
        car !== player &&
        Math.abs(car.raceTime - player.raceTime) <= NEAR_RIVAL_SECONDS &&
        stopsOnLap(model.cars.get(car.code)!, car, lap),
    );
    if (boxing) {
      reason = "rival pitted";
      note = `${boxing.code} is ${boxing.raceTime < player.raceTime ? "ahead" : "behind"} by ${Math.abs(boxing.raceTime - player.raceTime).toFixed(1)} s and pits this lap.`;
    }
  }
  if (!reason) return null;

  const pitLossSeconds = model.pitLoss[lap][status];
  const rejoinPosition = 1 + order.filter((car) => car !== player && car.raceTime < player.raceTime + pitLossSeconds).length;
  return {
    lap,
    reason,
    options: [{ kind: "stay" }, ...calls],
    position: index + 1,
    gapAhead,
    gapBehind,
    tyreAge: player.tyreAge,
    pitLossSeconds,
    rejoinPosition,
    undercutChance: gapAhead === null ? null : undercutChance(gapAhead, 1),
    note,
  };
}

/** Rivals within 3 s whose tyres are well worn and who would really pit later than next lap. */
function respondingRivals(model: RaceModel, state: RaceState, lap: number): Set<string> {
  const player = carOf(state, state.player);
  const responders = new Set<string>();
  for (const car of state.cars) {
    if (car.finished || car.code === state.player || car.forcedStopLap !== undefined) continue;
    if (Math.abs(car.raceTime - player.raceTime) > NEAR_RIVAL_SECONDS) continue;
    const data = model.cars.get(car.code)!;
    const nextStop = data.stopLaps[car.stops.length];
    if (nextStop === undefined || nextStop <= lap + 1) continue;
    const stintLaps = nextStop - (car.stops[car.stops.length - 1] ?? model.firstLap - 1);
    if (car.tyreAge > RESPONSE_TYRE_SHARE * stintLaps) responders.add(car.code);
  }
  return responders;
}

/** Runs one lap for the whole field; the player's call applies on it. */
function runLap(model: RaceModel, state: RaceState, call: Call): RaceState {
  const lap = state.lap + 1;
  const status = model.lapStatus[lap];
  const neutral = status !== "GREEN";
  const responders = call.kind === "pit" && state.difficulty === "reaction" ? respondingRivals(model, state, lap) : new Set<string>();
  const addedTime = new Map<string, number>();
  const nextCars = new Map<string, CarState>();

  /**
   * One lap for a car whose calls are its own (the player, or a Reaction rival told to pit). While its
   * calls match its team's real ones it runs its real lap; once they differ, the real lap is changed
   * only by the differences: a stop the team did not make (or skipped), and tyre pace.
   */
  const ownLap = (car: CarState, data: CarData, pitting: Compound | null): { added: number; next: CarState; real: boolean } => {
    const realLap = data.time[lap]!;
    const realStop = data.stopLaps.indexOf(lap);
    const sameCall = pitting === null ? realStop < 0 : realStop >= 0 && data.stopCompounds[realStop] === pitting;
    const real = sameCall && followsReal(data, car, lap);
    let added = realLap;
    if (!real) {
      const loss = model.pitLoss[lap][status];
      added += (pitting ? loss : 0) - (realStop >= 0 ? loss : 0);
      if (!neutral && data.age[lap] != null) {
        const simulated = pace(model, car.compound, car.tyreAge + 1);
        const realPace = pace(model, data.compound[lap], data.age[lap]!);
        if (simulated !== null && realPace !== null) added += simulated - realPace;
      }
    }
    const next: CarState = {
      ...car,
      raceTime: car.raceTime + added,
      compound: pitting ?? car.compound,
      tyreAge: pitting ? 0 : car.tyreAge + 1,
      compoundsUsed: pitting ? [...car.compoundsUsed, pitting] : car.compoundsUsed,
      stops: pitting ? [...car.stops, lap] : car.stops,
      finished: data.time[lap + 1] == null,
    };
    return { added, next, real };
  };

  for (const car of state.cars) {
    if (car.code === state.player) continue;
    const data = model.cars.get(car.code)!;
    if (car.finished || data.time[lap] == null) {
      nextCars.set(car.code, { ...car, finished: true });
      continue;
    }
    if (car.forcedStopLap !== undefined) {
      const pitting = stopsOnLap(data, car, lap) ? data.stopCompounds[car.stops.length] : null;
      const { added, next } = ownLap(car, data, pitting);
      addedTime.set(car.code, added);
      nextCars.set(car.code, next);
      continue;
    }
    const stopping = data.stopLaps.includes(lap);
    const real = data.time[lap]!;
    addedTime.set(car.code, real);
    const newCompound = stopping ? data.stopCompounds[data.stopLaps.indexOf(lap)] : data.compound[lap];
    nextCars.set(car.code, {
      ...car,
      raceTime: car.raceTime + real,
      compound: newCompound,
      tyreAge: stopping ? 0 : (data.age[lap] ?? car.tyreAge + 1),
      compoundsUsed: stopping ? [...car.compoundsUsed, newCompound] : car.compoundsUsed,
      stops: stopping ? [...car.stops, lap] : car.stops,
      finished: data.time[lap + 1] == null,
    });
  }

  const player = carOf(state, state.player);
  const playerData = model.cars.get(player.code)!;
  if (player.finished || playerData.time[lap] == null) {
    nextCars.set(player.code, { ...player, finished: true });
  } else {
    const pitting = call.kind === "pit" ? call.compound : null;
    const { added, next, real } = ownLap(player, playerData, pitting);
    let raceTime = next.raceTime;
    // Real lap times already hold the real race's traffic. A different strategy is held up only by a
    // car it is behind now but really was ahead of at the end of this lap.
    if (!real && !neutral) {
      const realEnd = playerData.realEnd[lap];
      for (const car of state.cars) {
        if (car.code === player.code || car.finished || !addedTime.has(car.code) || car.raceTime >= player.raceTime) continue;
        const rivalRealEnd = model.cars.get(car.code)!.realEnd[lap];
        const reallyAhead = realEnd != null && rivalRealEnd != null && realEnd < rivalRealEnd;
        if (reallyAhead && addedTime.get(car.code)! - added < TRAFFIC_PACE_ADVANTAGE_SECONDS) {
          raceTime = Math.max(raceTime, nextCars.get(car.code)!.raceTime + TRAFFIC_HOLD_SECONDS);
        }
      }
    }
    nextCars.set(player.code, { ...next, raceTime });
  }

  for (const code of responders) {
    const car = nextCars.get(code)!;
    nextCars.set(code, { ...car, forcedStopLap: lap + 1 });
  }
  return { ...state, lap, cars: state.cars.map((car) => nextCars.get(car.code)!) };
}

/**
 * Runs the race forward, with the player staying out, until the next lap that needs a call.
 * Returns the state just before that lap (the call applies to it), or the finished race with no decision.
 */
export function nextDecision(model: RaceModel, state: RaceState): { state: RaceState; decision: Decision | null } {
  let current = state;
  while (!carOf(current, current.player).finished) {
    const lap = current.lap + 1;
    if (lap <= model.totalLaps - NO_DECISION_LAST_LAPS) {
      const decision = decisionAt(model, current, lap);
      if (decision) return { state: current, decision };
    }
    current = runLap(model, current, { kind: "stay" });
  }
  return { state: current, decision: null };
}

/** The player's call on the lap about to be run, which is then run for the whole field. */
export function applyCall(model: RaceModel, state: RaceState, call: Call): RaceState {
  if (carOf(state, state.player).finished) return state;
  return runLap(model, state, call);
}

/**
 * The order at the flag: the official classification, with each car moved by how much time its
 * simulated race gained or lost on its real one (cars only move among those that ran as many laps).
 * A car whose race matches its real one keeps its official place, penalties included.
 */
function finishingOrder(model: RaceModel, end: RaceState): string[] {
  const resultOf = new Map(model.replay.results.map((result) => [result.number, result]));
  const officialOrder = [...end.cars]
    .map((car) => ({ car, data: model.cars.get(car.code)! }))
    .map((entry) => ({ ...entry, result: resultOf.get(entry.data.number) }))
    .sort((a, b) => (a.result?.position ?? UNPLACED) - (b.result?.position ?? UNPLACED));
  let group = 0;
  let previousLaps: number | null = null;
  let previousTime = 0;
  const keyed = officialOrder.map(({ car, data, result }) => {
    if (data.lastLap !== previousLaps) {
      group++;
      previousLaps = data.lastLap;
      previousTime = 0;
    }
    const realEnd = data.realEnd[data.lastLap];
    // Official time (penalties included), never earlier than the car classified ahead of it.
    const official = Math.max(previousTime, (realEnd ?? previousTime) + (result?.timePenaltySeconds ?? 0));
    previousTime = official;
    const gained = realEnd == null ? 0 : car.raceTime - realEnd;
    return { code: car.code, group, time: official + (Math.abs(gained) < 1e-6 ? 0 : gained) };
  });
  return keyed.sort((a, b) => a.group - b.group || a.time - b.time).map((entry) => entry.code);
}

/** The result at the flag (the race is run to the end with the player staying out if it is not over). */
export function outcome(model: RaceModel, state: RaceState): Outcome {
  let end = state;
  while (!carOf(end, end.player).finished) end = runLap(model, end, { kind: "stay" });
  const player = carOf(end, end.player);
  const order = finishingOrder(model, end);
  const playerData = model.cars.get(player.code)!;
  const asReal = followsReal(playerData, player, model.totalLaps + 1);

  const used = new Set(player.compoundsUsed.filter((compound) => DRY_COMPOUNDS.includes(compound)));
  const ruleBroken = model.dryRace && used.size < 2 && !asReal ? TWO_COMPOUND_RULE : null;
  let placed = order;
  if (ruleBroken) {
    const others = order.filter((code) => code !== player.code);
    let lastClassified = -1;
    others.forEach((code, i) => {
      if (model.classified.has(code)) lastClassified = i;
    });
    placed = [...others.slice(0, lastClassified + 1), player.code, ...others.slice(lastClassified + 1)];
  }

  const data = model.cars.get(player.code)!;
  const realNumber = model.replay.results.find((result) => result.number === data.number);
  return {
    order: placed,
    playerPlace: placed.indexOf(player.code) + 1,
    realPlace: realNumber?.position ?? 0,
    playerStops: player.stops.map((lap, i) => ({ lap, compound: player.compoundsUsed[i + 1] })),
    realStops: data.stopLaps.map((lap, i) => ({ lap, compound: data.stopCompounds[i] })),
    ruleBroken,
  };
}
