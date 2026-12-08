// "Fight in x laps": how fast the car behind is closing on the car ahead, from the last clean laps.
// Pure logic, no DOM. Rules are in docs/feature-fight-in-x-laps.md.
import type { DriverReplay, Replay } from "./replayData";
import { timingLineGaps } from "./timingGaps";

/** Cars this close (seconds) at the line, two laps running, are in a battle. */
export const BATTLE_GAP_SECONDS = 1.5;
/** A closing rate under this (seconds a lap, either way) counts as level. */
export const LEVEL_RATE_SECONDS = 0.05;
/** Laps to catch are never reported above this. */
export const MAX_LAPS_TO_CATCH = 20;
/** Fewer clean laps than this and there is no forecast. */
const MIN_CLEAN_LAPS = 3;
const MAX_CLEAN_LAPS = 4;
const LAST_LAPS_SHOWN = 4;

export interface BattleInput {
  /** Gap in seconds at the last line crossing: the car behind (A) to the car ahead (B). */
  gapNow: number;
  /** Lap times of the car behind (the chaser), oldest first. */
  lapsA: number[];
  /** Lap times of the car ahead, same laps as `lapsA`. */
  lapsB: number[];
  /** True for each lap that counts: no pit in or out lap, no neutralisation, not lap 1. */
  clean: boolean[];
  lapsRemaining: number;
  /** Official lap numbers of the entries above; defaults to 1, 2, 3... */
  lapNumbers?: number[];
}

export type BattleTrend = "closing" | "extending" | "level" | "unknown";

export interface BattleLap {
  lap: number;
  a: number;
  b: number;
  /** Seconds the car behind gained on this lap (positive) or lost (negative): lap time of B minus lap time of A. */
  delta: number;
  clean: boolean;
}

export interface BattleForecast {
  /** Mean seconds gained a lap by the car behind (negative: losing); null when unknown. */
  closingPerLap: number | null;
  /** Laps until the gap reaches zero, rounded up, at most 20; null unless closing. */
  lapsToCatch: number | null;
  /** The catch happens before the race ends (false when `lapsToCatch` is null). */
  beforeFinish: boolean;
  trend: BattleTrend;
  /** The last 4 laps, for the table; `clean` false means show "-". */
  lastLaps: BattleLap[];
}

function requireFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be a finite number, got ${value}`);
}

export function battleForecast(input: BattleInput): BattleForecast {
  const { gapNow, lapsA, lapsB, clean, lapsRemaining, lapNumbers } = input;
  requireFinite(gapNow, "gapNow");
  requireFinite(lapsRemaining, "lapsRemaining");
  if (lapsA.length !== lapsB.length || lapsA.length !== clean.length || (lapNumbers && lapNumbers.length !== lapsA.length)) {
    throw new RangeError("lapsA, lapsB, clean and lapNumbers must all have the same length");
  }
  lapsA.forEach((time, i) => requireFinite(time, `lapsA[${i}]`));
  lapsB.forEach((time, i) => requireFinite(time, `lapsB[${i}]`));

  const laps: BattleLap[] = lapsA.map((a, i) => ({ lap: lapNumbers?.[i] ?? i + 1, a, b: lapsB[i], delta: lapsB[i] - a, clean: clean[i] }));
  const lastLaps = laps.slice(-LAST_LAPS_SHOWN);
  const used = laps.filter((lap) => lap.clean).slice(-MAX_CLEAN_LAPS);
  if (used.length < MIN_CLEAN_LAPS) return { closingPerLap: null, lapsToCatch: null, beforeFinish: false, trend: "unknown", lastLaps };

  const closingPerLap = used.reduce((sum, lap) => sum + lap.delta, 0) / used.length;
  if (Math.abs(closingPerLap) < LEVEL_RATE_SECONDS - 1e-9) return { closingPerLap, lapsToCatch: null, beforeFinish: false, trend: "level", lastLaps };
  if (closingPerLap < 0) return { closingPerLap, lapsToCatch: null, beforeFinish: false, trend: "extending", lastLaps };

  // The small subtraction keeps 1.2 / 0.3 = 4.000000000000001 from rounding up to 5.
  const exact = Math.max(0, gapNow) / closingPerLap;
  const lapsToCatch = Math.min(MAX_LAPS_TO_CATCH, Math.max(0, Math.ceil(exact - 1e-9)) + 0);
  return { closingPerLap, lapsToCatch, beforeFinish: exact <= lapsRemaining, trend: "closing", lastLaps };
}

/** One lap of one car, with whether it counts for a forecast. */
export interface TimedLap {
  lap: number;
  seconds: number;
  clean: boolean;
}

/** Every completed lap of a car as a lap time, marked clean when it is a fair read of the car's pace. */
export function timedLaps(replay: Replay, driver: DriverReplay): TimedLap[] {
  const overlapsPit = (start: number, end: number) => driver.pitStops.some((stop) => stop.entry <= end && stop.exit >= start);
  const underFlag = (start: number, end: number) =>
    replay.trackStatus.some((s, i) => {
      const until = replay.trackStatus[i + 1]?.start ?? Infinity;
      return s.status !== "GREEN" && s.start < end && until > start;
    });
  const result: TimedLap[] = [];
  let previousHadPit = false;
  for (const lap of driver.laps) {
    if (lap.end == null) continue;
    const pit = overlapsPit(lap.start, lap.end);
    const clean = lap.lap > 1 && !pit && !previousHadPit && !underFlag(lap.start, lap.end);
    previousHadPit = pit;
    result.push({ lap: lap.lap, seconds: lap.end - lap.start, clean });
  }
  return result;
}

export interface Battle {
  /** Position (at the line on `lap`) of the car ahead: "Battle for Nth". */
  place: number;
  ahead: DriverReplay;
  behind: DriverReplay;
  /** Seconds between them at the line on `lap`. */
  gap: number;
  lap: number;
}

/** Adjacent cars inside 1.5 s at the line on `lap` and on the lap before, neither in the pit lane. */
export function findBattles(replay: Replay, lap: number): Battle[] {
  if (lap < 2) return [];
  const previous = new Map(timingLineGaps(replay, lap - 1).map((g) => [g.driver, g]));
  const now = timingLineGaps(replay, lap);
  const battles: Battle[] = [];
  for (let i = 1; i < now.length; i++) {
    const behind = now[i];
    const ahead = now[i - 1];
    if (behind.inPitLane || ahead.inPitLane || behind.interval > BATTLE_GAP_SECONDS) continue;
    const before = previous.get(behind.driver);
    const aheadBefore = previous.get(ahead.driver);
    // Still the pair they were: adjacent last lap too, with the same car in front.
    if (!before || !aheadBefore || before.inPitLane || aheadBefore.inPitLane) continue;
    if (before.place !== aheadBefore.place + 1 || before.interval > BATTLE_GAP_SECONDS) continue;
    battles.push({ place: ahead.place, ahead: ahead.driver, behind: behind.driver, gap: behind.interval, lap });
  }
  return battles;
}

/** The forecast for a battle as it stands at the end of `battle.lap`, from the laps up to then. */
export function forecastBattle(replay: Replay, battle: Battle): BattleForecast {
  const behind = timedLaps(replay, battle.behind).filter((l) => l.lap <= battle.lap);
  const aheadByLap = new Map(timedLaps(replay, battle.ahead).map((l) => [l.lap, l]));
  const shared = behind.filter((l) => aheadByLap.has(l.lap));
  return battleForecast({
    gapNow: battle.gap,
    lapsA: shared.map((l) => l.seconds),
    lapsB: shared.map((l) => aheadByLap.get(l.lap)!.seconds),
    clean: shared.map((l) => l.clean && aheadByLap.get(l.lap)!.clean),
    lapsRemaining: Math.max(0, replay.totalLaps - battle.lap),
    lapNumbers: shared.map((l) => l.lap),
  });
}
