// Checks whether a tyre warm-up term fits real 2026 races better than the Strategy game's straight
// wear line, held out one driver at a time, and writes docs/warmup-backtest.md. A study only: the
// app's model (src/strategySim.ts, fitWear) is not changed. Its data preparation is copied here.
//
// Usage: npm run warmup-backtest (needs npm run bake first; reads public/baked).
import { readFileSync, writeFileSync } from "node:fs";
import { keepRound, reportPath, roundsNote } from "./reportRounds";
import { performance } from "node:perf_hooks";
import type { Compound, Replay, TrackStatus } from "../src/replayData";

const YEAR = 2026;
/** Same as strategySim.ts: a compound needs this many clean laps before its wear is fitted. */
const MIN_WEAR_LAPS = 30;
/** Same as strategySim.ts: laps slower than this share of the driver's compound median are dropped. */
const OUTLIER_SHARE = 1.07;
const TAU_GRID = [0.5, 0.75, 1, 1.5, 2, 3, 4];
const K_GRID = [0, 0.5, 1, 2, 3, 5, 8, 13, 20, 40, Infinity];
/** Traffic filter: the car started the lap within this many seconds of the car ahead. */
const TRAFFIC_GAP_SECONDS = 1.0;
/** Stint laps 1 to this are the "fresh tyre" group. */
const WARM_GROUP_LAPS = 3;
/** A race/compound pair needs this many fresh-tyre stints to fit warm-up on its own. */
const MIN_FRESH_STINTS = 3;
const SEASON_PASSES = 3;
/** A race "swings" when its detrended track temperature moves at least this much (°C). */
const TEMPERATURE_SWING = 3;
/** Post-incident step and wear are fitted only for a compound with this many tyre sets that had an incident. */
const MIN_INCIDENT_SETS = 10;
const INCIDENT_EXAMPLES = 10;

type ModelName = "M0" | "M1" | "M2" | "M3" | "M4" | "M5";
const MODELS: ModelName[] = ["M0", "M1", "M2", "M3", "M4", "M5"];
type Group = "all" | "fresh" | "later" | "post";
const GROUPS: Group[] = ["all", "fresh", "later", "post"];

interface Sample {
  race: number;
  driver: string;
  lap: number;
  compound: Compound;
  age: number;
  /** 1 on the first flying lap of a stint (after the out-lap, or lap 2 of the race). */
  stintLap: number;
  /** Which stint of the driver's race (0 = the starting tyres). */
  stint: number;
  /** Lap time minus the driver's own median (seconds). */
  y: number;
  /** Laps since an incident earlier on this set of tyres (null if none). */
  sinceIncident: number | null;
  /** Track temperature at the lap's start minus the race mean (°C). */
  tempRaw: number;
  /** The same with the race's straight-line drift over time removed: the within-race swing (°C). */
  tempSwing: number;
}

interface CarData {
  code: string;
  time: (number | null)[];
  start: (number | null)[];
  compound: Compound[];
  age: (number | null)[];
  position: (number | null)[];
  stopLaps: number[];
}

// ---------- data preparation, copied from src/strategySim.ts ----------

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function isNeutral(status: TrackStatus): boolean {
  return status === "SC" || status === "VSC" || status === "VSC_ENDING" || status === "RED";
}

function neutralBetween(replay: Replay, start: number, end: number): boolean {
  const changes = replay.trackStatus;
  for (let i = 0; i < changes.length; i++) {
    const from = changes[i].start;
    const to = i + 1 < changes.length ? changes[i + 1].start : Infinity;
    if (from < end && to > start && isNeutral(changes[i].status)) return true;
  }
  return false;
}

function buildCarData(replay: Replay, driver: Replay["drivers"][number]): CarData {
  const { firstLap, totalLaps } = replay;
  const size = totalLaps + 2;
  const time: (number | null)[] = Array(size).fill(null);
  const compound: Compound[] = Array(size).fill("UNKNOWN");
  const age: (number | null)[] = Array(size).fill(null);
  const start: (number | null)[] = Array(size).fill(null);
  const end: (number | null)[] = Array(size).fill(null);
  const position: (number | null)[] = Array(size).fill(null);
  for (const lap of driver.laps) {
    if (lap.lap < firstLap || lap.lap > totalLaps) continue;
    compound[lap.lap] = lap.compound;
    age[lap.lap] = lap.tyreLaps;
    start[lap.lap] = lap.start;
    position[lap.lap] = lap.position ?? null;
    if (lap.end != null) {
      end[lap.lap] = lap.end;
      time[lap.lap] = lap.end - lap.start;
    }
  }
  const stopLaps: number[] = [];
  for (const stop of driver.pitStops) {
    if (stop.entry < replay.lightsOut) continue;
    for (let lap = firstLap; lap <= totalLaps; lap++) {
      const from = start[lap];
      const to = end[lap];
      if (from != null && to != null && from <= stop.entry && stop.entry < to) {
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
  return { code: driver.code, time, start, compound, age, position, stopLaps };
}

/** Position change during the lap, and whether the car started it within 1.0 s of the car ahead. */
function trafficOn(cars: CarData[], data: CarData, lap: number): { passed: boolean; close: boolean } {
  const before = data.position[lap - 1];
  const after = data.position[lap];
  const passed = before != null && after != null && before !== after;
  let close = false;
  if (before != null && before > 1) {
    const aheadStart = cars.find((other) => other.position[lap - 1] === before - 1)?.start[lap];
    close = aheadStart != null && data.start[lap]! - aheadStart < TRAFFIC_GAP_SECONDS;
  }
  return { passed, close };
}

/** Green laps that are not in-laps or out-laps (the laps fitWear starts from). */
function greenLaps(replay: Replay, data: CarData): { lap: number; time: number }[] {
  const special = new Set(data.stopLaps.flatMap((lap) => [lap, lap + 1]));
  const laps: { lap: number; time: number }[] = [];
  for (let lap = replay.firstLap + 1; lap <= replay.totalLaps; lap++) {
    const time = data.time[lap];
    if (time == null || special.has(lap) || data.age[lap] == null || data.compound[lap] === "UNKNOWN") continue;
    if (neutralBetween(replay, data.start[lap]!, data.start[lap]! + time)) continue;
    laps.push({ lap, time });
  }
  return laps;
}

function compoundMedians(data: CarData, laps: { lap: number; time: number }[]): Map<Compound, number> {
  const typical = new Map<Compound, number>();
  for (const compound of new Set(laps.map((entry) => data.compound[entry.lap]))) {
    typical.set(compound, median(laps.filter((entry) => data.compound[entry.lap] === compound).map((entry) => entry.time)));
  }
  return typical;
}

interface RaceTemperature {
  /** Raw and detrended track temperature at a replay time. */
  at: (time: number) => { raw: number; swing: number };
  /** Max minus min during the race, raw and detrended (°C). */
  range: number;
  swingRange: number;
}

/** Track temperature over the race from the weather samples (lights out to the flag). */
function raceTemperature(replay: Replay): RaceTemperature {
  const all = replay.weather ?? [];
  const inRace = all.filter((sample) => sample.time >= replay.lightsOut && sample.time <= replay.raceFinish);
  const used = inRace.length >= 2 ? inRace : all;
  if (used.length < 2) return { at: () => ({ raw: 0, swing: 0 }), range: 0, swingRange: 0 };
  const n = used.length;
  const meanTime = used.reduce((sum, sample) => sum + sample.time, 0) / n;
  const meanTemp = used.reduce((sum, sample) => sum + sample.trackTemp, 0) / n;
  const covariance = used.reduce((sum, sample) => sum + (sample.time - meanTime) * (sample.trackTemp - meanTemp), 0);
  const variance = used.reduce((sum, sample) => sum + (sample.time - meanTime) ** 2, 0);
  const drift = variance > 0 ? covariance / variance : 0;
  const tempAt = (time: number) => [...all].reverse().find((sample) => sample.time <= time)?.trackTemp ?? all[0].trackTemp;
  const at = (time: number) => {
    const temp = tempAt(time);
    return { raw: temp - meanTemp, swing: temp - meanTemp - drift * (time - meanTime) };
  };
  const swings = used.map((sample) => at(sample.time).swing);
  const temps = used.map((sample) => sample.trackTemp);
  return { at, range: Math.max(...temps) - Math.min(...temps), swingRange: Math.max(...swings) - Math.min(...swings) };
}

const stintOf = (data: CarData, lap: number) => data.stopLaps.filter((stop) => stop < lap).length;

/**
 * Clean laps of one race as fitWear keeps them, optionally without traffic and overtake laps.
 * Incident laps (driver code → laps) are left out, and later laps on the same set are marked.
 */
function raceSamples(raceIndex: number, replay: Replay, cars: CarData[], dropTraffic: boolean, incidents: Map<string, number[]>): Sample[] {
  const { firstLap } = replay;
  const samples: Sample[] = [];
  const temperature = raceTemperature(replay);
  for (const data of cars) {
    const incidentLaps = incidents.get(data.code) ?? [];
    const own = greenLaps(replay, data).filter((entry) => {
      if (incidentLaps.includes(entry.lap)) return false;
      if (!dropTraffic) return true;
      const { passed, close } = trafficOn(cars, data, entry.lap);
      return !passed && !close;
    });
    if (!own.length) continue;
    const typical = compoundMedians(data, own);
    const kept = own.filter((entry) => entry.time <= typical.get(data.compound[entry.lap])! * OUTLIER_SHARE);
    if (!kept.length) continue;
    const centre = median(kept.map((entry) => entry.time));
    for (const entry of kept) {
      const stopsBefore = data.stopLaps.filter((stop) => stop < entry.lap);
      const stintStart = stopsBefore.length ? stopsBefore[stopsBefore.length - 1] + 1 : firstLap;
      const stint = stopsBefore.length;
      const earlier = incidentLaps.filter((lap) => lap < entry.lap && stintOf(data, lap) === stint && !data.stopLaps.includes(lap));
      samples.push({
        race: raceIndex,
        driver: data.code,
        lap: entry.lap,
        compound: data.compound[entry.lap],
        age: data.age[entry.lap]!,
        stintLap: entry.lap - stintStart,
        stint,
        y: entry.time - centre,
        sinceIncident: earlier.length ? entry.lap - Math.max(...earlier) : null,
        tempRaw: temperature.at(data.start[entry.lap]!).raw,
        tempSwing: temperature.at(data.start[entry.lap]!).swing,
      });
    }
  }
  return samples;
}

type IncidentSource = "race control" | "slow clean lap";
interface Incident {
  race: number;
  driver: string;
  lap: number;
  sources: IncidentSource[];
  detail: string;
}
/** Race-control reasons that are not a driving mistake on track. */
const NOT_ON_TRACK = /YELLOW FLAG|SPEEDING|PIT|START|FALSE|UNSAFE|BLUE FLAG|VSC|SAFETY CAR|RED LIGHT|PENALTY|ERRATIC|SLOWLY|INSTRUCTIONS|BRAKING|CHANGE OF DIRECTION/;

/** (a) race control notes naming the car (on-track reasons only), (b) slow laps in clean air. */
function detectIncidents(raceIndex: number, replay: Replay, cars: CarData[]): { incidents: Incident[]; trackLimits: number } {
  const found = new Map<string, Incident>();
  const add = (driver: string, lap: number, source: IncidentSource, detail: string) => {
    const key = `${driver}|${lap}`;
    const entry = found.get(key) ?? { race: raceIndex, driver, lap, sources: [], detail };
    if (!entry.sources.includes(source)) entry.sources.push(source);
    found.set(key, entry);
  };
  let trackLimits = 0;
  const byNumber = new Map(replay.drivers.map((driver) => [driver.number, driver.code]));
  for (const message of replay.raceControl) {
    if (!("message" in message)) continue;
    const text = message.message;
    if (/TRACK LIMITS/.test(text) && /^CAR \d+/.test(text)) trackLimits++;
    if (!/INCIDENT INVOLVING CARS? /.test(text) || /STEWARDS|UPDATE:/.test(text) || NOT_ON_TRACK.test(text)) continue;
    const involved = text.replace(/ NOTED.*/, "").match(/\d+ \(\w+\)/g) ?? [];
    for (const car of involved) {
      const code = byNumber.get(car.split(" ")[0]);
      const data = cars.find((candidate) => candidate.code === code);
      if (!data) continue;
      // The note comes after the event: count the lap the car was on when it was published.
      const lap = data.start.findIndex((start, index) => start != null && data.time[index] != null && start <= message.time && message.time < start + data.time[index]!);
      if (lap > replay.firstLap) add(data.code, lap, "race control", text.slice(0, 90));
    }
  }
  for (const data of cars) {
    const laps = greenLaps(replay, data);
    const typical = compoundMedians(data, laps);
    for (const entry of laps) {
      if (entry.time <= typical.get(data.compound[entry.lap])! * OUTLIER_SHARE || trafficOn(cars, data, entry.lap).close) continue;
      add(data.code, entry.lap, "slow clean lap", `${entry.time.toFixed(1)} s vs median ${typical.get(data.compound[entry.lap])!.toFixed(1)} s`);
    }
  }
  return { incidents: [...found.values()], trackLimits };
}

// ---------- least squares ----------

function solve(matrix: number[][], size: number): number[] | null {
  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let row = column + 1; row < size; row++) if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) pivot = row;
    if (Math.abs(matrix[pivot][column]) < 1e-12) return null;
    [matrix[column], matrix[pivot]] = [matrix[pivot], matrix[column]];
    for (let row = column + 1; row < size; row++) {
      const factor = matrix[row][column] / matrix[column][column];
      if (factor === 0) continue;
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

/** Least squares with sparse rows ([column, value] pairs); a tiny ridge keeps it solvable. */
function leastSquares(size: number, rows: { cells: [number, number][]; y: number }[]): number[] | null {
  const matrix = Array.from({ length: size }, () => Array<number>(size + 1).fill(0));
  for (const { cells, y } of rows) {
    for (const [i, vi] of cells) {
      for (const [j, vj] of cells) matrix[i][j] += vi * vj;
      matrix[i][size] += vi * y;
    }
  }
  for (let i = 0; i < size; i++) matrix[i][i] += 1e-9;
  return solve(matrix, size);
}

// ---------- models ----------

/** Age of the first flying lap on a new set; set from the data in main (warm-up is measured from it). */
let referenceAge = 2;
/** Capped at 1: a few first flying laps read age 1 (one below the usual), which must not extrapolate. */
const warmShape = (age: number, tau: number) => Math.exp(-Math.max(0, age - referenceAge) / tau);

interface CompoundFit {
  a: number;
  b: number;
  w: number;
  tau: number;
}
interface RaceFit {
  fuel: number;
  compounds: Map<Compound, CompoundFit>;
  sse: number;
}
/** A fixed warm-up curve added to the prediction (season or blended warm-up). */
type Offset = (sample: Sample) => number;
const noOffset: Offset = () => 0;

function fittedCompounds(samples: Sample[]): Compound[] {
  const counts = new Map<Compound, number>();
  for (const sample of samples) counts.set(sample.compound, (counts.get(sample.compound) ?? 0) + 1);
  return [...counts.entries()].filter(([, count]) => count >= MIN_WEAR_LAPS).map(([compound]) => compound);
}

function predict(fit: RaceFit, sample: Sample, offset: Offset): number | null {
  const line = fit.compounds.get(sample.compound);
  if (!line) return null;
  return fit.fuel * sample.lap + line.a + line.b * sample.age + line.w * warmShape(sample.age, line.tau) + offset(sample);
}

/**
 * One race: shared fuel term, per compound a + b·age, and a free warm-up w·shape(age, tau) per
 * compound when tau is given (a negative w drops that compound back to the straight line). b < 0 is
 * clamped to 0 and a refitted, as fitWear does.
 */
function fitRace(samples: Sample[], tau: number | null, offset: Offset): RaceFit | null {
  const compounds = fittedCompounds(samples);
  const used = samples.filter((sample) => compounds.includes(sample.compound));
  if (!compounds.length) return null;
  const free = new Set(tau == null ? [] : compounds);
  for (;;) {
    const aIndex = new Map<Compound, number>();
    const wIndex = new Map<Compound, number>();
    let size = 1;
    for (const compound of compounds) {
      aIndex.set(compound, size);
      size += 2;
      if (free.has(compound)) wIndex.set(compound, size++);
    }
    const rows = used.map((sample) => {
      const cells: [number, number][] = [
        [0, sample.lap],
        [aIndex.get(sample.compound)!, 1],
        [aIndex.get(sample.compound)! + 1, sample.age],
      ];
      const w = wIndex.get(sample.compound);
      if (w != null) cells.push([w, warmShape(sample.age, tau!)]);
      return { cells, y: sample.y - offset(sample) };
    });
    const solution = leastSquares(size, rows);
    if (!solution) return null;
    const negative = [...free].filter((compound) => solution[wIndex.get(compound)!] < 0);
    if (negative.length) {
      for (const compound of negative) free.delete(compound);
      continue;
    }
    const fuel = solution[0];
    const fit: RaceFit = { fuel, compounds: new Map(), sse: 0 };
    for (const compound of compounds) {
      const index = aIndex.get(compound)!;
      const w = wIndex.has(compound) ? solution[wIndex.get(compound)!] : 0;
      const line: CompoundFit = { a: solution[index], b: solution[index + 1], w, tau: tau ?? 1 };
      if (line.b < 0) {
        // Tyres never get faster with use; the negative slope is fuel and field noise.
        const mine = used.filter((sample) => sample.compound === compound);
        line.b = 0;
        line.a = mine.reduce((sum, s) => sum + s.y - offset(s) - fuel * s.lap - w * warmShape(s.age, line.tau), 0) / mine.length;
      }
      fit.compounds.set(compound, line);
    }
    fit.sse = used.reduce((sum, sample) => sum + (sample.y - predict(fit, sample, offset)!) ** 2, 0);
    return fit;
  }
}

/** M1: the free warm-up fit with tau picked from the grid by squared error. */
function fitWarmRace(samples: Sample[]): RaceFit | null {
  let best: RaceFit | null = null;
  for (const tau of TAU_GRID) {
    const fit = fitRace(samples, tau, noOffset);
    if (fit && (!best || fit.sse < best.sse)) best = fit;
  }
  return best;
}

interface SeasonWarm {
  w: Map<Compound, number>;
  tau: Map<Compound, number>;
  sse: number;
}

/** M2: one warm-up (w, tau) per compound for the season; fuel, a and b per race. */
function fitSeason(races: Sample[][], tau: Map<Compound, number>): SeasonWarm {
  const allCompounds = [...new Set(races.flatMap((samples) => fittedCompounds(samples)))];
  const free = new Set(allCompounds);
  for (;;) {
    let size = 0;
    const wIndex = new Map<Compound, number>();
    for (const compound of free) wIndex.set(compound, size++);
    const rows: { cells: [number, number][]; y: number }[] = [];
    for (const samples of races) {
      const compounds = fittedCompounds(samples);
      if (!compounds.length) continue;
      const fuel = size++;
      const aIndex = new Map<Compound, number>();
      for (const compound of compounds) {
        aIndex.set(compound, size);
        size += 2;
      }
      for (const sample of samples) {
        const a = aIndex.get(sample.compound);
        if (a == null) continue;
        const cells: [number, number][] = [
          [fuel, sample.lap],
          [a, 1],
          [a + 1, sample.age],
        ];
        const w = wIndex.get(sample.compound);
        if (w != null) cells.push([w, warmShape(sample.age, tau.get(sample.compound)!)]);
        rows.push({ cells, y: sample.y });
      }
    }
    const solution = leastSquares(size, rows);
    if (!solution) return { w: new Map(), tau, sse: Infinity };
    const negative = [...free].filter((compound) => solution[wIndex.get(compound)!] < 0);
    if (negative.length) {
      for (const compound of negative) free.delete(compound);
      continue;
    }
    let sse = 0;
    for (const { cells, y } of rows) sse += (y - cells.reduce((sum, [i, v]) => sum + solution[i] * v, 0)) ** 2;
    const w = new Map<Compound, number>();
    for (const compound of allCompounds) w.set(compound, free.has(compound) ? solution[wIndex.get(compound)!] : 0);
    return { w, tau, sse };
  }
}

/** Season tau per compound by coordinate descent over the grid. */
function searchSeasonTau(races: Sample[][]): SeasonWarm {
  const compounds = [...new Set(races.flatMap((samples) => fittedCompounds(samples)))];
  const tau = new Map<Compound, number>(compounds.map((compound) => [compound, 1]));
  let best = fitSeason(races, tau);
  for (let pass = 0; pass < SEASON_PASSES; pass++) {
    let changed = false;
    for (const compound of compounds) {
      for (const candidate of TAU_GRID) {
        if (candidate === best.tau.get(compound)) continue;
        const trial = new Map(best.tau);
        trial.set(compound, candidate);
        const fit = fitSeason(races, trial);
        if (fit.sse < best.sse - 1e-9) {
          best = fit;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return best;
}

const seasonOffset = (season: SeasonWarm): Offset => (sample) =>
  (season.w.get(sample.compound) ?? 0) * warmShape(sample.age, season.tau.get(sample.compound) ?? 1);

/** Stints of each compound with at least one clean lap in stint laps 1-3. */
function freshStints(samples: Sample[]): Map<Compound, number> {
  const seen = new Map<Compound, Set<string>>();
  for (const sample of samples) {
    if (sample.stintLap > WARM_GROUP_LAPS) continue;
    if (!seen.has(sample.compound)) seen.set(sample.compound, new Set());
    seen.get(sample.compound)!.add(`${sample.driver}-${sample.stint}`);
  }
  return new Map([...seen.entries()].map(([compound, stints]) => [compound, stints.size]));
}

/** M3: the race's own warm-up curve shrunk toward the season's by n / (n + k). */
function blendedOffset(raceWarm: RaceFit | null, season: SeasonWarm, fresh: Map<Compound, number>, k: number): Offset {
  return (sample) => {
    const n = fresh.get(sample.compound) ?? 0;
    const line = raceWarm?.compounds.get(sample.compound);
    const own = line ? line.w * warmShape(sample.age, line.tau) : 0;
    const pooled = seasonOffset(season)(sample);
    if (k === Infinity) return pooled;
    if (n + k === 0) return own;
    return (n * own + k * pooled) / (n + k);
  };
}

// ---------- scoring ----------

class Score {
  n = 0;
  sse = 0;
  sum = 0;
  sumSquares = 0;
  add(y: number, predicted: number) {
    this.n++;
    this.sse += (y - predicted) ** 2;
    this.sum += y;
    this.sumSquares += y * y;
  }
  get rms() {
    return this.n ? Math.sqrt(this.sse / this.n) : NaN;
  }
  /** R² of lap time minus the driver's median, around the group's own mean. */
  get r2() {
    const total = this.sumSquares - (this.sum * this.sum) / this.n;
    return this.n > 1 && total > 0 ? 1 - this.sse / total : NaN;
  }
}

class Scores {
  private map = new Map<string, Score>();
  get(key: string): Score {
    if (!this.map.has(key)) this.map.set(key, new Score());
    return this.map.get(key)!;
  }
  /** Adds one prediction to the all-laps group and to its stint-lap group. */
  record(prefix: string, sample: Sample, predicted: number) {
    this.get(`${prefix}|all`).add(sample.y, predicted);
    this.get(`${prefix}|${sample.stintLap <= WARM_GROUP_LAPS ? "fresh" : "later"}`).add(sample.y, predicted);
    if (sample.stint > 0 && sample.stintLap <= WARM_GROUP_LAPS) this.get(`${prefix}|post`).add(sample.y, predicted);
  }
}

const fmt = (value: number, digits = 3) => (Number.isFinite(value) ? value.toFixed(digits) : "n/a");
const kLabel = (k: number) => (k === Infinity ? "∞" : String(k));

// ---------- run ----------

const began = performance.now();
interface ListedRace {
  year: number;
  file: string;
  event: string;
  round: number;
  location: string;
}
const listedAll = JSON.parse(readFileSync("public/data/races.json", "utf8")) as ListedRace[];
const loadBaked = (race: ListedRace) => JSON.parse(readFileSync(`public/baked/${race.file}`, "utf8")) as Replay;
const races = listedAll
  .filter((race) => race.year === YEAR && keepRound(race.year, race.round))
  .map((race) => ({ ...race, replay: loadBaked(race) }))
  .filter((race) => race.replay.session === "Race");
const carsByRace = races.map((race) => race.replay.drivers.map((driver) => buildCarData(race.replay, driver)));

// Track history for M5: the same location's 2024 and 2025 races, loaded with the same loader.
const HISTORY_YEARS = [2024, 2025];
const history = races.map((race) =>
  listedAll
    .filter((other) => HISTORY_YEARS.includes(other.year) && other.location === race.location)
    .map((other) => {
      const replay = loadBaked(other);
      return { year: other.year, replay, cars: replay.drivers.map((driver) => buildCarData(replay, driver)) };
    })
    .filter((entry) => entry.replay.session === "Race"),
);

const temperatures = races.map((race) => raceTemperature(race.replay));
const spread = (values: number[], digits: number) => {
  if (values.length < 2) return "n/a";
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const sd = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1));
  return `${fmt(mean, digits)} ± ${fmt(sd, digits)}`;
};

// Incidents: detected once (they do not depend on the traffic filter); telemetry is not used.
const detected = races.map((race, index) => detectIncidents(index, race.replay, carsByRace[index]));
const incidents = detected.flatMap((entry) => entry.incidents);
const incidentLaps = (list: Incident[]) => {
  const map = new Map<string, number[]>();
  for (const incident of list) map.set(incident.driver, [...(map.get(incident.driver) ?? []), incident.lap]);
  return map;
};
const incidentsByRace = races.map((_race, index) => incidentLaps(incidents.filter((incident) => incident.race === index)));
const historyIncidents = history.map((entries) => entries.map((entry) => incidentLaps(detectIncidents(-1, entry.replay, entry.cars).incidents)));

// Were incident stints cut short? Stints that ended in a stop, against that compound's race median.
interface StintRecord {
  race: number;
  driver: string;
  stint: number;
  compound: Compound;
  length: number;
}
const endedStints: StintRecord[] = [];
races.forEach((race, index) => {
  for (const data of carsByRace[index]) {
    data.stopLaps.forEach((stop, stint) => {
      const start = stint === 0 ? race.replay.firstLap : data.stopLaps[stint - 1] + 1;
      if (data.compound[stop] !== "UNKNOWN") endedStints.push({ race: index, driver: data.code, stint, compound: data.compound[stop], length: stop - start + 1 });
    });
  }
});
const stintMedian = new Map<string, number>();
for (const record of endedStints) {
  const key = `${record.race}|${record.compound}`;
  if (!stintMedian.has(key)) stintMedian.set(key, median(endedStints.filter((other) => `${other.race}|${other.compound}` === key).map((other) => other.length)));
}
const isShort = (record: StintRecord) => record.length < stintMedian.get(`${record.race}|${record.compound}`)!;
const incidentStintKeys = new Set(
  incidents.flatMap((incident) => {
    const data = carsByRace[incident.race].find((car) => car.code === incident.driver)!;
    // An incident on the in-lap cannot change when that stop was made.
    return data.stopLaps.includes(incident.lap) ? [] : [`${incident.race}|${incident.driver}|${stintOf(data, incident.lap)}`];
  }),
);
const stintsAfterIncident = endedStints.filter((record) => incidentStintKeys.has(`${record.race}|${record.driver}|${record.stint}`));
const otherStints = endedStints.filter((record) => !incidentStintKeys.has(`${record.race}|${record.driver}|${record.stint}`));
const shortShare = (list: StintRecord[]) => `${list.filter(isShort).length} of ${list.length} (${list.length ? ((100 * list.filter(isShort).length) / list.length).toFixed(0) : "n/a"}%)`;

// Age convention: tyreLaps on the out-lap and first flying lap after each stop.
const outLapAges = new Map<number, number>();
const flyingAges = new Map<number, number>();
const startAges = new Map<number, number>();
const bump = (map: Map<number, number>, value: number | null) => value != null && map.set(value, (map.get(value) ?? 0) + 1);
races.forEach((race, index) => {
  for (const data of carsByRace[index]) {
    bump(startAges, data.age[race.replay.firstLap + 1]);
    for (const stop of data.stopLaps) {
      if (stop + 2 > race.replay.totalLaps || data.time[stop + 2] == null) continue;
      bump(outLapAges, data.age[stop + 1]);
      bump(flyingAges, data.age[stop + 2]);
    }
  }
});
const mode = (map: Map<number, number>) => [...map.entries()].sort((a, b) => b[1] - a[1])[0][0];
referenceAge = mode(flyingAges);
const histogram = (map: Map<number, number>) =>
  [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([age, count]) => `${age}: ${count}`)
    .join(", ");

/** One held-out lap with every model's prediction (M3, M4 and M5 per k). */
interface HeldOutLap {
  sample: Sample;
  m0: number;
  m1: number;
  m2: number;
  m3: number[];
  m5: number[];
}

interface FilterResult {
  label: string;
  heldOut: Scores;
  inSample: Scores;
  season: SeasonWarm;
  bestK: Record<"M3" | "M4" | "M5", number>;
  kTable: string[];
  raceRows: string[];
  lowPairs: { race: number; compound: Compound }[];
  pairsFitted: number;
  pairsUnfitted: number;
  samples: number;
  base: "M3" | "M4";
  incidentRows: string[];
  temperatureRows: string[];
  temperatureRaceRows: string[];
}

const pickK = (rmsFor: (index: number) => number) =>
  K_GRID.reduce((best, _k, index) => (rmsFor(index) < rmsFor(best) ? index : best), 0);

function runFilter(dropTraffic: boolean): FilterResult {
  const label = dropTraffic ? "traffic removed" : "no traffic filter";
  const all = races.map((race, index) => raceSamples(index, race.replay, carsByRace[index], dropTraffic, incidentsByRace[index]));
  const past = history.map((entries, race) =>
    entries.map((entry, index) => raceSamples(-1, entry.replay, entry.cars, dropTraffic, historyIncidents[race][index])),
  );
  const season = searchSeasonTau(all);

  // Pairs with too few fresh stints to fit warm-up alone (judged on the whole race).
  const lowPairs: { race: number; compound: Compound }[] = [];
  let pairsFitted = 0;
  let pairsUnfitted = 0;
  all.forEach((samples, race) => {
    const fitted = fittedCompounds(samples);
    const fresh = freshStints(samples);
    for (const compound of new Set(samples.map((sample) => sample.compound))) {
      if (!fitted.includes(compound)) {
        pairsUnfitted++;
        continue;
      }
      pairsFitted++;
      if ((fresh.get(compound) ?? 0) < MIN_FRESH_STINTS) lowPairs.push({ race, compound });
    }
  });
  const isLow = (sample: Sample) => lowPairs.some((pair) => pair.race === sample.race && pair.compound === sample.compound);

  // Leave one driver out per race.
  const laps: HeldOutLap[] = [];
  all.forEach((samples, race) => {
    for (const driver of new Set(samples.map((sample) => sample.driver))) {
      const train = samples.filter((sample) => sample.driver !== driver);
      const test = samples.filter((sample) => sample.driver === driver);
      const seasonWithout = fitSeason(
        all.map((other, index) => (index === race ? train : other)),
        season.tau,
      );
      const trackWithout = past[race].length ? searchSeasonTau([...past[race], train]) : seasonWithout;
      const m0 = fitRace(train, null, noOffset);
      const m1 = fitWarmRace(train);
      const m2Offset = seasonOffset(seasonWithout);
      const m2 = fitRace(train, null, m2Offset);
      const fresh = freshStints(train);
      const blended = (prior: SeasonWarm) =>
        K_GRID.map((k) => {
          const offset = blendedOffset(m1, prior, fresh, k);
          return { offset, fit: fitRace(train, null, offset) };
        });
      const m3 = blended(seasonWithout);
      const m5 = past[race].length ? blended(trackWithout) : m3;
      for (const sample of test) {
        const base = [m0 && predict(m0, sample, noOffset), m1 && predict(m1, sample, noOffset), m2 && predict(m2, sample, m2Offset)];
        const k3 = m3.map(({ fit, offset }) => fit && predict(fit, sample, offset));
        const k5 = m5.map(({ fit, offset }) => fit && predict(fit, sample, offset));
        // Score only laps every model can predict, so all models see the same laps.
        if ([...base, ...k3, ...k5].some((value) => value == null)) continue;
        laps.push({ sample, m0: base[0]!, m1: base[1]!, m2: base[2]!, m3: k3 as number[], m5: k5 as number[] });
      }
    }
  });

  const rmsOf = (predictions: (lap: HeldOutLap) => number) => {
    const score = new Score();
    for (const lap of laps) score.add(lap.sample.y, predictions(lap));
    return score.rms;
  };
  const k3Index = pickK((index) => rmsOf((lap) => lap.m3[index]));
  const k5Index = pickK((index) => rmsOf((lap) => lap.m5[index]));

  // M4: a per-driver, per-compound warm-up offset from the driver's held-out M3 residuals in their
  // other 2026 races (residual = α + δ·shape), shrunk by m / (m + k), m = that driver's fresh stints.
  type Sums = { n: number; g: number; gg: number; r: number; rg: number; fresh: Set<string> };
  const sums = new Map<string, Sums>();
  const sumKey = (driver: string, compound: Compound, race: number) => `${driver}|${compound}|${race}`;
  const shape = (sample: Sample) => warmShape(sample.age, season.tau.get(sample.compound) ?? 1);
  for (const lap of laps) {
    const { sample } = lap;
    const key = sumKey(sample.driver, sample.compound, sample.race);
    if (!sums.has(key)) sums.set(key, { n: 0, g: 0, gg: 0, r: 0, rg: 0, fresh: new Set() });
    const entry = sums.get(key)!;
    const residual = sample.y - lap.m3[k3Index];
    const g = shape(sample);
    entry.n++;
    entry.g += g;
    entry.gg += g * g;
    entry.r += residual;
    entry.rg += residual * g;
    if (sample.stintLap <= WARM_GROUP_LAPS) entry.fresh.add(`${sample.race}-${sample.stint}`);
  }
  const driverDelta = (sample: Sample): { delta: number; stints: number } => {
    const total = { n: 0, g: 0, gg: 0, r: 0, rg: 0, stints: 0 };
    races.forEach((_race, race) => {
      if (race === sample.race) return;
      const entry = sums.get(sumKey(sample.driver, sample.compound, race));
      if (!entry) return;
      total.n += entry.n;
      total.g += entry.g;
      total.gg += entry.gg;
      total.r += entry.r;
      total.rg += entry.rg;
      total.stints += entry.fresh.size;
    });
    const denominator = total.n * total.gg - total.g * total.g;
    if (total.n < 3 || Math.abs(denominator) < 1e-9) return { delta: 0, stints: 0 };
    return { delta: (total.n * total.rg - total.g * total.r) / denominator, stints: total.stints };
  };
  const m4Offset = (sample: Sample, kIndex: number) => {
    const { delta, stints } = driverDelta(sample);
    const k = K_GRID[kIndex];
    if (k === Infinity || stints + k === 0) return 0;
    return ((stints * delta) / (stints + k)) * shape(sample);
  };
  const deltaCache = new Map<HeldOutLap, number[]>();
  for (const lap of laps) deltaCache.set(lap, K_GRID.map((_k, index) => m4Offset(lap.sample, index)));
  const k4Index = pickK((index) => rmsOf((lap) => lap.m3[k3Index] + deltaCache.get(lap)![index]));

  const prediction = (lap: HeldOutLap): Record<ModelName, number> => ({
    M0: lap.m0,
    M1: lap.m1,
    M2: lap.m2,
    M3: lap.m3[k3Index],
    M4: lap.m3[k3Index] + deltaCache.get(lap)![k4Index],
    M5: lap.m5[k5Index],
  });
  const heldOut = new Scores();
  const perRace = races.map(() => new Scores());
  for (const lap of laps) {
    const values = prediction(lap);
    const withHistory = past[lap.sample.race].length > 0;
    for (const name of MODELS) {
      heldOut.record(name, lap.sample, values[name]);
      perRace[lap.sample.race].record(name, lap.sample, values[name]);
      if (isLow(lap.sample)) heldOut.record(`low-${name}`, lap.sample, values[name]);
      if (withHistory) heldOut.record(`history-${name}`, lap.sample, values[name]);
    }
  }

  // M6: the better of M3/M4 plus, on the same set after an incident, a step s_c and extra wear
  // e_c per lap since it, fitted per compound across the season on that model's held-out residuals.
  const base: "M3" | "M4" = heldOut.get("M4|all").rms < heldOut.get("M3|all").rms ? "M4" : "M3";
  type IncidentSums = { n: number; t: number; tt: number; r: number; rt: number; sets: Set<string> };
  const incidentSums = new Map<string, IncidentSums>();
  for (const lap of laps) {
    const t = lap.sample.sinceIncident;
    if (t == null) continue;
    const key = `${lap.sample.race}|${lap.sample.driver}|${lap.sample.compound}`;
    if (!incidentSums.has(key)) incidentSums.set(key, { n: 0, t: 0, tt: 0, r: 0, rt: 0, sets: new Set() });
    const entry = incidentSums.get(key)!;
    const residual = lap.sample.y - prediction(lap)[base];
    entry.n++;
    entry.t += t;
    entry.tt += t * t;
    entry.r += residual;
    entry.rt += residual * t;
    entry.sets.add(`${lap.sample.race}|${lap.sample.driver}|${lap.sample.stint}`);
  }
  const incidentTerms = (compound: Compound, leaveOut: string | null) => {
    const total = { n: 0, t: 0, tt: 0, r: 0, rt: 0, sets: 0 };
    for (const [key, entry] of incidentSums) {
      if (!key.endsWith(`|${compound}`) || key === leaveOut) continue;
      total.n += entry.n;
      total.t += entry.t;
      total.tt += entry.tt;
      total.r += entry.r;
      total.rt += entry.rt;
      total.sets += entry.sets.size;
    }
    const denominator = total.n * total.tt - total.t * total.t;
    if (total.sets < MIN_INCIDENT_SETS || Math.abs(denominator) < 1e-9) return { step: 0, slope: 0, sets: total.sets, laps: total.n };
    const slope = (total.n * total.rt - total.t * total.r) / denominator;
    return { step: (total.r - slope * total.t) / total.n, slope, sets: total.sets, laps: total.n };
  };
  for (const lap of laps) {
    const { sample } = lap;
    const before = prediction(lap)[base];
    let after = before;
    if (sample.sinceIncident != null) {
      const terms = incidentTerms(sample.compound, `${sample.race}|${sample.driver}|${sample.compound}`);
      after = before + terms.step + terms.slope * sample.sinceIncident;
      heldOut.get("incident-base|after").add(sample.y, before);
      heldOut.get("incident-M6|after").add(sample.y, after);
    }
    heldOut.get("incident-base|all").add(sample.y, before);
    heldOut.get("incident-M6|all").add(sample.y, after);
  }
  // M7: M6 plus, per compound, g_c·ΔT + h_c·age·ΔT (+ u_c·warm shape·ΔT for the warm-up check),
  // ΔT = the within-race swing; pooled across the season on M6's held-out residuals, one race-driver left out.
  const temperatureFeatures = (sample: Sample, withWarm: boolean) => {
    const dt = sample.tempSwing;
    const features = [dt, sample.age * dt];
    if (withWarm) features.push(shape(sample) * dt);
    return features;
  };
  const temperatureFit = (withWarm: boolean) => {
    const size = withWarm ? 3 : 2;
    const blocks = new Map<string, { xtx: number[][]; xty: number[]; n: number }>();
    for (const lap of laps) {
      const key = `${lap.sample.race}|${lap.sample.driver}|${lap.sample.compound}`;
      if (!blocks.has(key)) blocks.set(key, { xtx: Array.from({ length: size }, () => Array<number>(size).fill(0)), xty: Array<number>(size).fill(0), n: 0 });
      const block = blocks.get(key)!;
      const x = temperatureFeatures(lap.sample, withWarm);
      const residual = lap.sample.y - m6Prediction.get(lap)!;
      for (let i = 0; i < size; i++) {
        for (let j = 0; j < size; j++) block.xtx[i][j] += x[i] * x[j];
        block.xty[i] += x[i] * residual;
      }
      block.n++;
    }
    /** Coefficients for a compound from the blocks that pass the filter. */
    const coefficients = (compound: Compound, keep: (key: string) => boolean): number[] | null => {
      const matrix = Array.from({ length: size }, () => Array<number>(size + 1).fill(0));
      let n = 0;
      for (const [key, block] of blocks) {
        if (!key.endsWith(`|${compound}`) || !keep(key)) continue;
        n += block.n;
        for (let i = 0; i < size; i++) {
          for (let j = 0; j < size; j++) matrix[i][j] += block.xtx[i][j];
          matrix[i][size] += block.xty[i];
        }
      }
      if (n < MIN_WEAR_LAPS) return null;
      for (let i = 0; i < size; i++) matrix[i][i] += 1e-6;
      return solve(matrix, size);
    };
    return { coefficients };
  };
  const m6Prediction = new Map<HeldOutLap, number>();
  for (const lap of laps) {
    const before = prediction(lap)[base];
    const t = lap.sample.sinceIncident;
    if (t == null) {
      m6Prediction.set(lap, before);
      continue;
    }
    const terms = incidentTerms(lap.sample.compound, `${lap.sample.race}|${lap.sample.driver}|${lap.sample.compound}`);
    m6Prediction.set(lap, before + terms.step + terms.slope * t);
  }
  const temperatureRaceScores = races.map(() => new Scores());
  for (const withWarm of [false, true]) {
    const fit = temperatureFit(withWarm);
    const name = withWarm ? "M7w" : "M7";
    const cache = new Map<string, number[] | null>();
    for (const lap of laps) {
      const { sample } = lap;
      const key = `${sample.race}|${sample.driver}|${sample.compound}`;
      if (!cache.has(key)) cache.set(key, fit.coefficients(sample.compound, (other) => other !== key));
      const c = cache.get(key);
      const x = temperatureFeatures(sample, withWarm);
      const value = m6Prediction.get(lap)! + (c ? x.reduce((sum, v, i) => sum + v * c[i], 0) : 0);
      heldOut.record(name, sample, value);
      if (!withWarm) {
        heldOut.record("M6", sample, m6Prediction.get(lap)!);
        temperatureRaceScores[sample.race].record("M6", sample, m6Prediction.get(lap)!);
        temperatureRaceScores[sample.race].record("M7", sample, value);
      }
    }
  }
  const temperatureCompounds = [...new Set(laps.map((lap) => lap.sample.compound))];
  const temperatureRows = temperatureCompounds.flatMap((compound) => {
    const pooled = temperatureFit(false).coefficients(compound, () => true);
    const pooledWarm = temperatureFit(true).coefficients(compound, () => true);
    if (!pooled) return [];
    // Spread: the same fit race by race (races with a swing of at least the threshold and 30 laps).
    const perRace = races
      .map((_race, index) => index)
      .filter((index) => temperatures[index].swingRange >= TEMPERATURE_SWING)
      .map((index) => temperatureFit(false).coefficients(compound, (key) => key.startsWith(`${index}|`)))
      .filter((c): c is number[] => c != null);
    const g = perRace.map((c) => c[0]);
    const h = perRace.map((c) => c[1]);
    return [
      `| ${label} | ${compound} | ${fmt(pooled[0])} | ${fmt(pooled[1], 4)} | ${pooledWarm ? fmt(pooledWarm[2]) : "n/a"} | ${perRace.length} | ${spread(g, 3)} | ${spread(h, 4)} |`,
    ];
  });
  const temperatureRaceRows = races
    .map((race, index) => ({
      race,
      index,
      gain: temperatureRaceScores[index].get("M6|all").rms - temperatureRaceScores[index].get("M7|all").rms,
    }))
    .filter((entry) => Number.isFinite(entry.gain))
    .sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain))
    .slice(0, 5)
    .map(
      ({ race, index, gain }) =>
        `| ${label} | ${race.round} ${race.event.replace(" Grand Prix", "")} | ${fmt(temperatures[index].range, 1)} | ${fmt(temperatures[index].swingRange, 1)} | ${fmt(temperatureRaceScores[index].get("M6|all").rms)} | ${fmt(temperatureRaceScores[index].get("M7|all").rms)} | ${fmt(-gain)} |`,
    );
  const incidentRows = [...new Set([...incidentSums.keys()].map((key) => key.split("|")[2] as Compound))].map((compound) => {
    const terms = incidentTerms(compound, null);
    return `| ${label} | ${compound} | ${fmt(terms.step)} | ${fmt(terms.slope)} | ${terms.sets} | ${terms.laps} |`;
  });
  const kTable = K_GRID.map((k, index) => {
    const fresh = (predictions: (lap: HeldOutLap) => number) => {
      const score = new Score();
      for (const lap of laps) if (lap.sample.stintLap <= WARM_GROUP_LAPS) score.add(lap.sample.y, predictions(lap));
      return score.rms;
    };
    const m3 = (lap: HeldOutLap) => lap.m3[index];
    const m4 = (lap: HeldOutLap) => lap.m3[k3Index] + deltaCache.get(lap)![index];
    const m5 = (lap: HeldOutLap) => lap.m5[index];
    return `| ${kLabel(k)} | ${[m3, m4, m5].map((f) => `${fmt(rmsOf(f))} | ${fmt(fresh(f))}`).join(" | ")} |`;
  });

  // In-sample: fit on every driver, score on the same laps (M4's driver offsets come from other races).
  const inSample = new Scores();
  const raceRows: string[] = [];
  all.forEach((samples, race) => {
    const m0 = fitRace(samples, null, noOffset);
    const m1 = fitWarmRace(samples);
    const m2Offset = seasonOffset(season);
    const m2 = fitRace(samples, null, m2Offset);
    const fresh = freshStints(samples);
    const m3Offset = blendedOffset(m1, season, fresh, K_GRID[k3Index]);
    const m3 = fitRace(samples, null, m3Offset);
    const track = past[race].length ? searchSeasonTau([...past[race], samples]) : season;
    const m5Offset = blendedOffset(m1, track, fresh, K_GRID[k5Index]);
    const m5 = fitRace(samples, null, m5Offset);
    for (const sample of samples) {
      const m3Value = m3 && predict(m3, sample, m3Offset);
      const values = [
        m0 && predict(m0, sample, noOffset),
        m1 && predict(m1, sample, noOffset),
        m2 && predict(m2, sample, m2Offset),
        m3Value,
        m3Value == null ? null : m3Value + m4Offset(sample, k4Index),
        m5 && predict(m5, sample, m5Offset),
      ];
      if (values.some((value) => value == null)) continue;
      MODELS.forEach((name, index) => inSample.record(name, sample, values[index]!));
    }
    const scores = perRace[race];
    const warmText = m1
      ? [...m1.compounds.entries()].map(([compound, line]) => `${compound[0]} ${line.w.toFixed(2)}`).join(", ") + ` (τ ${[...m1.compounds.values()][0].tau})`
      : "-";
    const low = lowPairs.filter((pair) => pair.race === race).map((pair) => pair.compound[0]).join(", ") || "-";
    const pastYears = history[race].map((entry) => entry.year).join(", ") || "none";
    raceRows.push(
      `| ${races[race].round} ${races[race].event.replace(" Grand Prix", "")} | ${scores.get("M0|all").n} | ` +
        MODELS.map((name) => fmt(scores.get(`${name}|all`).rms)).join(" | ") +
        " | " +
        MODELS.map((name) => fmt(scores.get(`${name}|fresh`).rms)).join(" | ") +
        ` | ${warmText} | ${low} | ${pastYears} |`,
    );
  });
  return {
    label,
    heldOut,
    inSample,
    season,
    bestK: { M3: K_GRID[k3Index], M4: K_GRID[k4Index], M5: K_GRID[k5Index] },
    kTable,
    raceRows,
    lowPairs,
    pairsFitted,
    pairsUnfitted,
    samples: all.flat().length,
    base,
    incidentRows,
    temperatureRows,
    temperatureRaceRows,
  };
}

// ---------- curved wear shapes, pooled per compound across the season ----------

/** Cliff ages K_c tried for the two-part line. */
const CLIFF_GRID = Array.from({ length: 16 }, (_v, i) => 10 + 2 * i);
/** Stint laps after this count as the late part of a stint. */
const LATE_STINT_LAP = 15;
/** Starting cliff age for the coordinate search. */
const CLIFF_START = 20;

interface ShapeTerm {
  /** The term's value; curve terms get the age clamped to the trained range, the warm-up term the raw age. */
  value: (age: number) => number;
  nonNegative: boolean;
  curve: boolean;
}
interface ShapeSpec {
  name: string;
  /** Pooled terms for one compound (curve terms first, the warm-up term last). */
  terms: (cliff: number, tau: number) => ShapeTerm[];
  usesCliff: boolean;
}
interface PooledShape {
  coef: Map<Compound, number[]>;
  cliff: Map<Compound, number>;
  /** Lowest and highest tyre age each compound was trained on. */
  ages: Map<Compound, [number, number]>;
  sse: number;
}

const warmTerm = (tau: number): ShapeTerm => ({ value: (age) => warmShape(age, tau), nonNegative: true, curve: false });
// Ages are scaled by 10 inside the squared and cubed terms to keep the normal equations well conditioned.
const squareTerm: ShapeTerm = { value: (age) => (age / 10) ** 2, nonNegative: false, curve: true };
const cubeTerm: ShapeTerm = { value: (age) => (age / 10) ** 3, nonNegative: false, curve: true };
const cliffTerm = (cliff: number): ShapeTerm => ({ value: (age) => Math.max(0, age - cliff), nonNegative: true, curve: true });

const SHAPES: ShapeSpec[] = [
  { name: "M0", terms: () => [], usesCliff: false },
  { name: "M2", terms: (_cliff, tau) => [warmTerm(tau)], usesCliff: false },
  { name: "Q", terms: () => [squareTerm], usesCliff: false },
  { name: "Q+W", terms: (_cliff, tau) => [squareTerm, warmTerm(tau)], usesCliff: false },
  { name: "C", terms: (cliff) => [cliffTerm(cliff)], usesCliff: true },
  { name: "C+W", terms: (cliff, tau) => [cliffTerm(cliff), warmTerm(tau)], usesCliff: true },
  { name: "Cubic", terms: () => [squareTerm, cubeTerm], usesCliff: false },
  { name: "Cubic+W", terms: (_cliff, tau) => [squareTerm, cubeTerm, warmTerm(tau)], usesCliff: false },
];
const CURVES = ["Q", "Q+W", "C", "C+W", "Cubic", "Cubic+W"];
type ShapeGroup = "all" | "fresh" | "mid" | "late" | "cliff";
const SHAPE_GROUPS: ShapeGroup[] = ["all", "fresh", "mid", "late", "cliff"];
const SHAPE_GROUP_LABELS: Record<ShapeGroup, string> = {
  all: "all laps",
  fresh: "stint laps 1-3",
  mid: `stint laps 4-${LATE_STINT_LAP}`,
  late: `stint laps beyond ${LATE_STINT_LAP}`,
  cliff: "laps beyond K_c",
};

/** Pooled shape terms per compound with fuel, a and b per race (as fitSeason); negative non-negative terms are dropped. */
function fitPooledShape(spec: ShapeSpec, races: Sample[][], cliff: Map<Compound, number>, tau: Map<Compound, number>): PooledShape {
  const allCompounds = [...new Set(races.flatMap((samples) => fittedCompounds(samples)))];
  const termsOf = new Map(allCompounds.map((compound) => [compound, spec.terms(cliff.get(compound) ?? CLIFF_START, tau.get(compound) ?? 1)]));
  const ages = new Map<Compound, [number, number]>();
  for (const samples of races) {
    const compounds = fittedCompounds(samples);
    for (const sample of samples) {
      if (!compounds.includes(sample.compound)) continue;
      const range = ages.get(sample.compound);
      ages.set(sample.compound, range ? [Math.min(range[0], sample.age), Math.max(range[1], sample.age)] : [sample.age, sample.age]);
    }
  }
  const dropped = new Set<string>();
  for (;;) {
    let size = 0;
    const termIndex = new Map<string, number>();
    for (const compound of allCompounds) {
      termsOf.get(compound)!.forEach((_term, i) => {
        if (!dropped.has(`${compound}|${i}`)) termIndex.set(`${compound}|${i}`, size++);
      });
    }
    const rows: { cells: [number, number][]; y: number }[] = [];
    for (const samples of races) {
      const compounds = fittedCompounds(samples);
      if (!compounds.length) continue;
      const fuel = size++;
      const aIndex = new Map<Compound, number>();
      for (const compound of compounds) {
        aIndex.set(compound, size);
        size += 2;
      }
      for (const sample of samples) {
        const a = aIndex.get(sample.compound);
        if (a == null) continue;
        const cells: [number, number][] = [
          [fuel, sample.lap],
          [a, 1],
          [a + 1, sample.age],
        ];
        termsOf.get(sample.compound)!.forEach((term, i) => {
          const index = termIndex.get(`${sample.compound}|${i}`);
          if (index != null) cells.push([index, term.value(sample.age)]);
        });
        rows.push({ cells, y: sample.y });
      }
    }
    const solution = leastSquares(size, rows);
    if (!solution) return { coef: new Map(), cliff, ages, sse: Infinity };
    const negative = [...termIndex.entries()].filter(([key, index]) => {
      const [compound, i] = key.split("|");
      return termsOf.get(compound as Compound)![Number(i)].nonNegative && solution[index] < 0;
    });
    if (negative.length) {
      for (const [key] of negative) dropped.add(key);
      continue;
    }
    let sse = 0;
    for (const { cells, y } of rows) sse += (y - cells.reduce((sum, [i, v]) => sum + solution[i] * v, 0)) ** 2;
    const coef = new Map<Compound, number[]>();
    for (const compound of allCompounds) {
      coef.set(
        compound,
        termsOf.get(compound)!.map((_term, i) => (termIndex.has(`${compound}|${i}`) ? solution[termIndex.get(`${compound}|${i}`)!] : 0)),
      );
    }
    return { coef, cliff, ages, sse };
  }
}

/** Cliff age per compound by coordinate search over the grid, by squared error. */
function searchCliff(spec: ShapeSpec, races: Sample[][], tau: Map<Compound, number>): PooledShape {
  const compounds = [...new Set(races.flatMap((samples) => fittedCompounds(samples)))];
  let best = fitPooledShape(spec, races, new Map(compounds.map((compound) => [compound, CLIFF_START])), tau);
  for (let pass = 0; pass < SEASON_PASSES; pass++) {
    let changed = false;
    for (const compound of compounds) {
      for (const candidate of CLIFF_GRID) {
        if (candidate === best.cliff.get(compound)) continue;
        const trial = new Map(best.cliff);
        trial.set(compound, candidate);
        const fit = fitPooledShape(spec, races, trial, tau);
        if (fit.sse < best.sse - 1e-9) {
          best = fit;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return best;
}

/** The pooled curve as a fixed offset; curve terms read the age clamped to the compound's trained range. */
function shapeOffset(spec: ShapeSpec, shape: PooledShape, tau: Map<Compound, number>): Offset {
  return (sample) => {
    const coef = shape.coef.get(sample.compound);
    const range = shape.ages.get(sample.compound);
    if (!coef || !range) return 0;
    const clamped = Math.min(Math.max(sample.age, range[0]), range[1]);
    const terms = spec.terms(shape.cliff.get(sample.compound) ?? CLIFF_START, tau.get(sample.compound) ?? 1);
    return terms.reduce((sum, term, i) => sum + coef[i] * term.value(term.curve ? clamped : sample.age), 0);
  };
}

interface ShapeResult {
  label: string;
  heldOut: Scores;
  full: Map<string, PooledShape>;
  all: Sample[][];
  clamped: number;
}

function runShapes(dropTraffic: boolean, tau: Map<Compound, number>): ShapeResult {
  const label = dropTraffic ? "traffic removed" : "no traffic filter";
  const all = races.map((race, index) => raceSamples(index, race.replay, carsByRace[index], dropTraffic, incidentsByRace[index]));
  const full = new Map(
    SHAPES.map((spec) => [spec.name, spec.usesCliff ? searchCliff(spec, all, tau) : fitPooledShape(spec, all, new Map(), tau)]),
  );
  const cliffOf = full.get("C")!.cliff;
  const heldOut = new Scores();
  let clamped = 0;
  all.forEach((samples, race) => {
    for (const driver of new Set(samples.map((sample) => sample.driver))) {
      const train = samples.filter((sample) => sample.driver !== driver);
      const test = samples.filter((sample) => sample.driver === driver);
      const without = all.map((other, index) => (index === race ? train : other));
      // K_c and τ_c are kept from the full fit (as the season τ is above); the pooled coefficients are refitted.
      const fits = SHAPES.map((spec) => {
        if (spec.name === "M0") return { fit: fitRace(train, null, noOffset), offset: noOffset, ages: null };
        const shape = fitPooledShape(spec, without, full.get(spec.name)!.cliff, tau);
        const offset = shapeOffset(spec, shape, tau);
        return { fit: fitRace(train, null, offset), offset, ages: shape.ages };
      });
      for (const sample of test) {
        const values = fits.map(({ fit, offset }) => fit && predict(fit, sample, offset));
        if (values.some((value) => value == null)) continue;
        const range = fits[1].ages?.get(sample.compound);
        if (range && (sample.age < range[0] || sample.age > range[1])) clamped++;
        const groups: ShapeGroup[] = ["all"];
        if (sample.stintLap <= WARM_GROUP_LAPS) groups.push("fresh");
        else if (sample.stintLap <= LATE_STINT_LAP) groups.push("mid");
        else groups.push("late");
        if (sample.age > (cliffOf.get(sample.compound) ?? Infinity)) groups.push("cliff");
        SHAPES.forEach((spec, index) => {
          for (const group of groups) heldOut.get(`${spec.name}|${group}`).add(sample.y, values[index]!);
        });
      }
    }
  });
  return { label, heldOut, full, all, clamped };
}

const results = [runFilter(false), runFilter(true)];
const shapeResults = results.map((result, index) => runShapes(index === 1, result.season.tau));
const seconds = (performance.now() - began) / 1000;

const kNote = (result: FilterResult, name: ModelName) => (name === "M3" || name === "M4" || name === "M5" ? ` (k = ${kLabel(result.bestK[name])})` : "");
const summaryRows = results.flatMap((result) =>
  MODELS.map(
    (name) =>
      `| ${name}${kNote(result, name)} | ${result.label} | ` +
      (["all", "fresh", "later"] as Group[]).map((group) => `${fmt(result.heldOut.get(`${name}|${group}`).rms)} | ${fmt(result.heldOut.get(`${name}|${group}`).r2)}`).join(" | ") +
      ` | ${fmt(result.heldOut.get(`${name}|post`).rms)} | ${fmt(result.inSample.get(`${name}|all`).r2)} |`,
  ),
);
const countRows = results.map(
  (result) =>
    `| ${result.label} | ${result.samples} | ${GROUPS.map((group) => result.heldOut.get(`M0|${group}`).n).join(" | ")} | ${result.pairsFitted} | ${result.pairsUnfitted} | ${result.lowPairs.length} |`,
);
const lowRows = results.flatMap((result) =>
  MODELS.map(
    (name) =>
      `| ${name} | ${result.label} | ` +
      (["all", "fresh", "later"] as Group[]).map((group) => `${fmt(result.heldOut.get(`low-${name}|${group}`).rms)} (${result.heldOut.get(`low-${name}|${group}`).n})`).join(" | ") +
      " |",
  ),
);
const seasonRows = results.flatMap((result) =>
  [...result.season.w.entries()].map(([compound, w]) => `| ${result.label} | ${compound} | ${fmt(w)} | ${result.season.tau.get(compound)} |`),
);
const kTables = results.map(
  (result) =>
    `### ${result.label}\n\n| k | M3 all | M3 1-3 | M4 all | M4 1-3 | M5 all | M5 1-3 |\n|---|---|---|---|---|---|---|\n${result.kTable.join("\n")}`,
);
const raceTables = results.map(
  (result) =>
    `### ${result.label}\n\n| Race | Held-out laps | ${MODELS.map((name) => `${name} all`).join(" | ")} | ${MODELS.map((name) => `${name} 1-3`).join(" | ")} | M1 own warm-up w (s) | Low-data compounds | History (M5) |\n|${"---|".repeat(2 + 2 * MODELS.length + 3)}\n${result.raceRows.join("\n")}`,
);

const rms = (result: FilterResult, name: string, group: Group) => result.heldOut.get(`${name}|${group}`).rms;
const change = (before: number, after: number) => `${after - before >= 0 ? "+" : ""}${fmt(after - before)} s (${fmt(before)} → ${fmt(after)})`;
const verdictA = results
  .map((result) => {
    const best = (["M1", "M2", "M3"] as const).reduce((a, b) => (rms(result, a, "fresh") <= rms(result, b, "fresh") ? a : b));
    return `${result.label}: best of M1-M3 on stint laps 1-3 is ${best}, ${change(rms(result, "M0", "fresh"), rms(result, best, "fresh"))} vs M0; all laps ${change(rms(result, "M0", "all"), rms(result, best, "all"))}`;
  })
  .join("; ");
const verdictB = results
  .map((result) => {
    const order = ["M1", "M2", "M3"].sort((a, b) => result.heldOut.get(`low-${a}|fresh`).rms - result.heldOut.get(`low-${b}|fresh`).rms);
    return `${result.label}: on low-data pairs (stint laps 1-3) best is ${order[0]} at ${fmt(result.heldOut.get(`low-${order[0]}|fresh`).rms)} s vs M0 ${fmt(result.heldOut.get("low-M0|fresh").rms)} s; over all laps M3 picks k = ${kLabel(result.bestK.M3)}`;
  })
  .join("; ");
const verdictC = results
  .map((result) => `${result.label}: M4 vs M3 on stint laps 1-3 ${change(rms(result, "M3", "fresh"), rms(result, "M4", "fresh"))}, k = ${kLabel(result.bestK.M4)}`)
  .join("; ");
const verdictD = results
  .map(
    (result) =>
      `${result.label}: M5 vs M3 on stint laps 1-3 ${change(rms(result, "M3", "fresh"), rms(result, "M5", "fresh"))} over all races, ` +
      `${change(result.heldOut.get("history-M3|fresh").rms, result.heldOut.get("history-M5|fresh").rms)} on the ${races.filter((_r, i) => history[i].length).length} races with history; k = ${kLabel(result.bestK.M5)}`,
  )
  .join("; ");

const sourceCount = (source: IncidentSource) => incidents.filter((incident) => incident.sources.includes(source)).length;
const bothSources = incidents.filter((incident) => incident.sources.length > 1).length;
// Spread the examples over the season: every n-th incident, race control first.
const ordered = [...incidents].sort((a, b) => Number(b.sources.includes("race control")) - Number(a.sources.includes("race control")) || a.race - b.race || a.lap - b.lap);
const exampleRows = Array.from({ length: Math.min(INCIDENT_EXAMPLES, ordered.length) }, (_v, i) => ordered[Math.floor((i * ordered.length) / Math.min(INCIDENT_EXAMPLES, ordered.length))]).map(
  (incident) => `| ${races[incident.race].round} ${races[incident.race].event.replace(" Grand Prix", "")} | ${incident.driver} | ${incident.lap} | ${incident.sources.join(" + ")} | ${incident.detail} |`,
);
const incidentScoreRows = results.flatMap((result) =>
  (["all", "after"] as const).map((group) => {
    const before = result.heldOut.get(`incident-base|${group}`);
    const after = result.heldOut.get(`incident-M6|${group}`);
    return `| ${result.label} | ${group === "all" ? "All laps" : "Laps after an incident, same set"} | ${before.n} | ${result.base} ${fmt(before.rms)} | ${fmt(after.rms)} | ${fmt(after.rms - before.rms)} |`;
  }),
);
const verdictE = results
  .map((result) => `${result.label}: M6 vs ${result.base} on post-incident laps ${change(result.heldOut.get("incident-base|after").rms, result.heldOut.get("incident-M6|after").rms)}`)
  .join("; ");

const rangeRows = races.map(
  (race, index) => `| ${race.round} ${race.event.replace(" Grand Prix", "")} | ${fmt(temperatures[index].range, 1)} | ${fmt(temperatures[index].swingRange, 1)} |`,
);
const swingRaces = temperatures.filter((t) => t.swingRange >= TEMPERATURE_SWING).length;
const rawSwingRaces = temperatures.filter((t) => t.range >= TEMPERATURE_SWING).length;
const temperatureScoreRows = results.flatMap((result) =>
  (["M6", "M7", "M7w"] as const).map(
    (name) => `| ${name} | ${result.label} | ${fmt(rms(result, name, "all"))} | ${fmt(rms(result, name, "fresh"))} | ${fmt(rms(result, name, "later"))} |`,
  ),
);
const verdictF = results
  .map(
    (result) =>
      `${result.label}: M7 vs M6 all laps ${change(rms(result, "M6", "all"), rms(result, "M7", "all"))}, stint laps 1-3 ${change(rms(result, "M6", "fresh"), rms(result, "M7", "fresh"))}; warm-up × ΔT (M7w vs M7) on stint laps 1-3 ${change(rms(result, "M7", "fresh"), rms(result, "M7w", "fresh"))}`,
  )
  .join("; ");

const shapeRms = (result: ShapeResult, name: string, group: ShapeGroup) => result.heldOut.get(`${name}|${group}`).rms;
const shapeScoreRows = shapeResults.flatMap((result) =>
  SHAPES.map(
    (spec) =>
      `| ${spec.name} | ${result.label} | ` +
      SHAPE_GROUPS.map((group) => `${fmt(shapeRms(result, spec.name, group))} | ${fmt(result.heldOut.get(`${spec.name}|${group}`).r2)}`).join(" | ") +
      " |",
  ),
);
const shapeCountRows = shapeResults.map(
  (result) => `| ${result.label} | ${SHAPE_GROUPS.map((group) => result.heldOut.get(`M0|${group}`).n).join(" | ")} | ${result.clamped} |`,
);
const shapeCoefRows = shapeResults.flatMap((result) => {
  const fittedLaps = result.all.flatMap((samples) => {
    const fitted = fittedCompounds(samples);
    return samples.filter((sample) => fitted.includes(sample.compound));
  });
  return CURVES.flatMap((name) => {
    const shape = result.full.get(name)!;
    return [...shape.coef.entries()].map(([compound, coef]) => {
      const laps = fittedLaps.filter((sample) => sample.compound === compound);
      const ages = shape.ages.get(compound);
      const isCliff = name === "C" || name === "C+W";
      const cliff = shape.cliff.get(compound) ?? NaN;
      const beyond = isCliff ? laps.filter((sample) => sample.age > cliff) : [];
      const q = name.startsWith("Q") || name.startsWith("Cubic") ? coef[0] / 100 : NaN;
      const r = name.startsWith("Cubic") ? coef[1] / 1000 : NaN;
      return (
        `| ${result.label} | ${name} | ${compound} | ${fmt(q, 5)} | ${fmt(r, 7)} | ${isCliff ? cliff : "n/a"} | ${isCliff ? fmt(coef[0], 4) : "n/a"} | ` +
        `${laps.length} | ${ages ? `${ages[0]}-${ages[1]}` : "n/a"} | ${isCliff ? beyond.length : "n/a"} | ` +
        `${isCliff ? new Set(beyond.map((sample) => `${sample.race}|${sample.driver}|${sample.stint}`)).size : "n/a"} | ` +
        `${isCliff ? new Set(beyond.map((sample) => sample.race)).size : "n/a"} |`
      );
    });
  });
});
const verdictG = shapeResults
  .map((result) => {
    const best = CURVES.reduce((a, b) => (shapeRms(result, a, "all") <= shapeRms(result, b, "all") ? a : b));
    const byGroup = SHAPE_GROUPS.filter((group) => group !== "all")
      .map((group) => {
        const winner = CURVES.reduce((a, b) => (shapeRms(result, a, group) <= shapeRms(result, b, group) ? a : b));
        return `${SHAPE_GROUP_LABELS[group]} ${winner} ${change(shapeRms(result, "M0", group), shapeRms(result, winner, group))}`;
      })
      .join(", ");
    return (
      `${result.label}: best curve on all laps is ${best}, ${change(shapeRms(result, "M0", "all"), shapeRms(result, best, "all"))} vs M0 ` +
      `and ${change(shapeRms(result, "M2", "all"), shapeRms(result, best, "all"))} vs M2; best curve per part vs M0: ${byGroup}`
    );
  })
  .join("; ");

const doc = `# Tyre warm-up backtest

Generated by \`npm run warmup-backtest\` (\`scripts/warmup_backtest.ts\`) over the ${races.length} listed ${YEAR} races with a race session (rounds ${races.map((race) => race.round).join(", ")}; Mexico City, round 19, is not in the race picker and is left out). Run time ${seconds.toFixed(1)} s. ${roundsNote()} Do not edit by hand. A validation study only: the Strategy model (\`src/strategySim.ts\`) is unchanged.

## Method

- Clean laps as the Strategy model keeps them: lap 1, in-laps and out-laps dropped; laps touched by a Safety Car, VSC or red flag dropped; laps over 1.07 × the driver's median on that compound dropped.
- Traffic variant (Soham's overtake filter): also drop laps the car started within ${TRAFFIC_GAP_SECONDS.toFixed(1)} s of the car ahead (by official position at the end of the previous lap) and laps where its position changed.
- Target y = lap time − the driver's own median. Every model has one fuel/track term f·lap per race.
- M0 (current app): a_c + b_c·age per compound, b_c < 0 clamped to 0; a compound needs ${MIN_WEAR_LAPS} clean laps.
- M1: adds w_c·exp(−(age − ${referenceAge})/τ) per compound (age below ${referenceAge} counts as ${referenceAge}), one τ per race from {${TAU_GRID.join(", ")}} laps by squared error; a negative w_c drops that compound to M0. w is the extra time on the first flying lap of a new set.
- M2: w_c and τ_c per compound shared by the whole season (τ by coordinate search over the same grid); a, b, f still per race.
- M3: the race's own M1 warm-up curve shrunk toward the season's: (n·race + k·season)/(n + k), n = stints of that compound in the race with a clean lap in stint laps 1-3.
- M4: M3 plus a per-driver, per-compound warm-up offset δ·shape(age, season τ_c). δ is fitted (with its own intercept) on the driver's held-out M3 residuals in their other 2026 races, then shrunk by m/(m + k), m = the driver's fresh stints on that compound in those races. τ is not made per driver.
- M5: M3 with the season prior replaced by a track prior: w_c and τ_c pooled over that location's 2024 and 2025 races (same loader, same clean-lap rules) plus the 2026 race. Races with no 2024/2025 race at the location (${races.filter((_r, i) => !history[i].length).map((race) => race.location).join(", ")}) fall back to M3.
- k for M3, M4 and M5 each picked from {${K_GRID.map(kLabel).join(", ")}} by held-out RMS on all laps (so their held-out numbers are slightly optimistic: one tuned number each).
- Held out: for each race and driver D, fit without D (the season and track fits also leave D's laps in that race out; season τ_c is kept from the full fit), then predict D's clean laps as driver median + f·lap + tyre pace. Only laps every model can predict are scored (the compound must have ${MIN_WEAR_LAPS} clean laps without D).
- RMS is in seconds of lap time. R² is of y (lap time − driver median) around the group's mean, so it measures what the tyre and fuel terms explain, not driver differences.
- Stint lap 1 is the first flying lap of a stint: lap 2 of the race, or the lap after the out-lap. "Post-stop 1-3" leaves out the starting stint (whose early laps are also the race start).

## Tyre age convention found

- \`tyreLaps\` counts the current lap: the out-lap after a stop has age ${histogram(outLapAges)} (age: count).
- First flying lap after a stop (in-lap + 2): ${histogram(flyingAges)}. So a new set's first flying lap is age ${referenceAge}.
- Lap 2 of the race (first flying lap of the starting set): ${histogram(startAges)} (higher ages are sets used in qualifying).

## Season summary (held out, leave one driver out)

| Model | Filter | All laps RMS | All laps R² | Stint 1-3 RMS | Stint 1-3 R² | Stint 4+ RMS | Stint 4+ R² | Post-stop 1-3 RMS | In-sample R² (all) |
|---|---|---|---|---|---|---|---|---|---|
${summaryRows.join("\n")}

| Filter | Clean laps | Held-out scored: all | Stint 1-3 | Stint 4+ | Post-stop 1-3 | Race/compound pairs fitted | Pairs under ${MIN_WEAR_LAPS} laps (not fitted) | Pairs with < ${MIN_FRESH_STINTS} fresh stints |
|---|---|---|---|---|---|---|---|---|
${countRows.join("\n")}

## Season warm-up per compound (M2, full fit)

w = extra seconds on the first flying lap of a new set (age ${referenceAge}); 0 means the fit wanted a negative warm-up and it was dropped.

| Filter | Compound | w (s) | τ (laps) |
|---|---|---|---|
${seasonRows.join("\n")}

## Low-data race/compound pairs (< ${MIN_FRESH_STINTS} fresh stints): held-out RMS (laps scored)

| Model | Filter | All laps | Stint laps 1-3 | Stint laps 4+ |
|---|---|---|---|---|
${lowRows.join("\n")}

## Shrinkage k (held-out RMS)

${kTables.join("\n\n")}

## Per race (held-out RMS, seconds)

M1 own warm-up: w per compound (S/M/H/I/W) and the race's τ from the full-race fit.

${raceTables.join("\n\n")}

## Incidents and tyre damage (M6)

- Detected once per race, independent of the traffic filter. Pace telemetry is not used (not available to this script).
- (a) Race control: "INCIDENT INVOLVING CAR(S) ... NOTED" messages naming the car, for on-track reasons (collisions, leaving the track, forcing off, unexplained incidents; yellow-flag, pit-lane, start, blue-flag and similar notes left out). No message in the 2026 data says "spun" or "lock-up". The note is published after the event, so the lap is the one the car was on when it appeared (may be one lap late). Track-limits deletions (${detected.reduce((sum, entry) => sum + entry.trackLimits, 0)} messages) are counted but not used: they are routine and rarely touch the tyres.
- (b) Slow clean lap: a green lap (no SC/VSC/red, not an in- or out-lap) slower than ${OUTLIER_SHARE} × the driver's median on that compound, started at least ${TRAFFIC_GAP_SECONDS.toFixed(1)} s behind the car ahead.
- Found: ${incidents.length} incident laps; race control ${sourceCount("race control")}, slow clean lap ${sourceCount("slow clean lap")}, both ${bothSources}.
- Incident laps are left out of every model's pace fit (slow ones already were, by the 1.07 rule); later laps on the same set are marked with laps-since-incident t.
- M6 = the better of M3/M4 on all laps held out, plus s_c + e_c·t on those later laps, s_c and e_c per compound across the season, fitted on that model's held-out residuals (two-stage, not a joint fit); held out by leaving the driver's own race out of the s_c/e_c fit; a compound needs ${MIN_INCIDENT_SETS} tyre sets with an incident (first run used 3: Intermediates, on 3-4 sets, then made post-incident laps worse, 1.101 → 1.439 s; raised after seeing that, so this guard was chosen on held-out data).

### Examples to check (spread over the season)

| Race | Driver | Lap | Source | Detail |
|---|---|---|---|---|
${exampleRows.join("\n")}

### Post-incident step and wear (full fit)

| Filter | Compound | s_c (s) | e_c (s per lap since) | Tyre sets with an incident | Laps |
|---|---|---|---|---|---|
${results.flatMap((result) => result.incidentRows).join("\n")}

### Held-out RMS with and without the incident terms

| Filter | Laps | Laps scored | Without (model RMS) | M6 RMS | Change |
|---|---|---|---|---|---|
${incidentScoreRows.join("\n")}

### Was the stint cut short?

Stints that ended in a stop, shorter than that compound's median stint in the same race (stops under a Safety Car count too, so this is only a rough sign; incidents are likelier in long stints simply because they have more laps, which biases this toward "not short"):

- Stints with an incident before the in-lap: ${shortShare(stintsAfterIncident)} shorter than the median.
- All other stints: ${shortShare(otherStints)} shorter than the median.

## Track temperature (M7)

- No tyre temperatures in the data: track temperature from the weather samples (about one a minute), read at each lap's start.
- ΔT = track temperature minus the race mean, then the race's straight-line drift over time removed, so only within-race swings are fitted (the drift is what the shared f·lap term already absorbs).
- M7 = M6 + g_c·ΔT + h_c·age·ΔT per compound, straight lines only, pooled across the season and fitted on M6's held-out residuals (two-stage), one race-driver left out at a time.
- Warm-up check (M7w): adds u_c·shape(age)·ΔT, i.e. w_c·(1 + κ·ΔT) with κ = u_c / w_c; u_c < 0 means a hotter track warms the tyres faster. τ by temperature band was not tested: with ${results[0].heldOut.get("M0|fresh").n} stint 1-3 laps over ${races.length} races, a band split would leave too few per compound.
- Races with a detrended swing of at least ${TEMPERATURE_SWING} °C: ${swingRaces} of ${races.length} (raw range at least ${TEMPERATURE_SWING} °C: ${rawSwingRaces}).

### Track temperature range per race (°C)

| Race | Raw range | Swing range (drift removed) |
|---|---|---|
${rangeRows.join("\n")}

### Fitted coefficients (pooled; spread = mean ± sd of the same fit race by race, races swinging ${TEMPERATURE_SWING} °C or more)

| Filter | Compound | g_c (s per °C) | h_c (s per lap of age per °C) | u_c (warm-up s per °C) | Races in spread | g_c spread | h_c spread |
|---|---|---|---|---|---|---|---|
${results.flatMap((result) => result.temperatureRows).join("\n")}

### Held-out RMS with and without temperature terms

| Model | Filter | All laps | Stint laps 1-3 | Stint laps 4+ |
|---|---|---|---|---|
${temperatureScoreRows.join("\n")}

### Races where the temperature terms change held-out RMS most (all laps)

| Filter | Race | Raw range (°C) | Swing range (°C) | M6 RMS | M7 RMS | Change |
|---|---|---|---|---|---|---|
${results.flatMap((result) => result.temperatureRaceRows).join("\n")}

## Curved wear shapes

- Is a straight line in tyre age too simple? Each model keeps the shared f·lap term and a_c + b_c·age per compound per race (b_c < 0 clamped to 0 as in M0), and adds a curve whose shape is pooled per compound across the season:
  - Q: + q_c·age² (q_c pooled).
  - C: two-part line with a cliff, + d_c·max(0, age − K_c), d_c ≥ 0 pooled, K_c from ${CLIFF_GRID[0]} to ${CLIFF_GRID[CLIFF_GRID.length - 1]} laps of age in steps of 2 by coordinate search on squared error.
  - Cubic: + q_c·age² + r_c·age³ (pooled), only to show whether a more flexible curve overfits held out.
  - +W: each also with the pooled warm-up term of M2 (w_c ≥ 0, τ_c from the M2 full fit). M0 and M2 are refitted here by the same code as a check against the summary above.
- Two-stage, like M2: the pooled terms are fitted jointly with fuel, a and b per race; then each race's fuel, a and b are refitted with the pooled curve held fixed.
- Held out: leave one driver out per race; the pooled coefficients are refitted without that driver's laps in that race; K_c and τ_c are kept from the full fit (so C is slightly optimistic).
- Extrapolation guard: the curve terms read the tyre age clamped to the range each compound was trained on that season; the clamped count below is held-out laps whose age fell outside it.
- "Laps beyond K_c" uses the cliff ages of C (without warm-up). Stint lap groups count from the first flying lap of the stint.

### Held-out RMS (s) and R²

| Model | Filter | All RMS | All R² | Stint 1-3 RMS | Stint 1-3 R² | Stint 4-${LATE_STINT_LAP} RMS | Stint 4-${LATE_STINT_LAP} R² | Stint ${LATE_STINT_LAP + 1}+ RMS | Stint ${LATE_STINT_LAP + 1}+ R² | Beyond K_c RMS | Beyond K_c R² |
|---|---|---|---|---|---|---|---|---|---|---|---|
${shapeScoreRows.join("\n")}

| Filter | Held-out scored: all | Stint 1-3 | Stint 4-${LATE_STINT_LAP} | Stint ${LATE_STINT_LAP + 1}+ | Beyond K_c | Held-out laps clamped (age outside the trained range) |
|---|---|---|---|---|---|---|
${shapeCountRows.join("\n")}

### Fitted shapes per compound (full fit)

q_c in s per lap² of age, r_c in s per lap³, d_c in s per lap of age beyond K_c (0 means the fit wanted a faster tyre after the cliff and the term was dropped). Laps and ages are the clean laps of compounds fitted in their race; "beyond K_c" counts laps, stints and races with tyre age above K_c.

| Filter | Model | Compound | q_c | r_c | K_c | d_c | Laps | Trained ages | Laps beyond K_c | Stints beyond K_c | Races beyond K_c |
|---|---|---|---|---|---|---|---|---|---|---|---|
${shapeCoefRows.join("\n")}

## Verdict

- (a) Does warm-up beat the straight line held out? ${verdictA}.
- (b) Best handling of low-data races: ${verdictB}.
- (c) Does a driver level help (M4 vs M3)? ${verdictC}.
- (d) Does track history help (M5 vs M3)? ${verdictD}.
- (e) Do incident terms help on later laps of the same set (M6)? ${verdictE}.
- (f) Do track temperature terms help (M7)? ${verdictF}.
- (g) Does a curved wear shape beat the straight line held out? ${verdictG}.
`;
const REPORT = reportPath("warmup-backtest.md");
writeFileSync(REPORT, doc);
console.log(
  `Warm-up backtest (${seconds.toFixed(1)} s): ` +
    results
      .map((result) => `${result.label}: ` + MODELS.map((name) => `${name} ${fmt(rms(result, name, "fresh"))}/${fmt(rms(result, name, "all"))}`).join(", "))
      .join(" | ") +
    ` (RMS stint 1-3 / all); incidents ${incidents.length}; M6 post-incident ${results.map((r) => `${fmt(r.heldOut.get("incident-base|after").rms)}->${fmt(r.heldOut.get("incident-M6|after").rms)}`).join(", ")}; M7 all ${results.map((r) => `${fmt(rms(r, "M6", "all"))}->${fmt(rms(r, "M7", "all"))}`).join(", ")}; k = ${results.map((r) => `${kLabel(r.bestK.M3)}/${kLabel(r.bestK.M4)}/${kLabel(r.bestK.M5)}`).join(", ")}; curves all M0->best ${shapeResults.map((r) => `${fmt(shapeRms(r, "M0", "all"))}->${fmt(Math.min(...CURVES.map((name) => shapeRms(r, name, "all"))))}`).join(", ")}; wrote ${REPORT}`,
);
