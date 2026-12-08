// Position readings for a pit window, straight from the export: the clean-up has already moved
// cleaned ones, so they can't be judged against the timing (docs/pit-core-rewrite.md).
import type { DriverReplay, Replay } from "../replayData";
import { RACE_UNITS_PER_METRE } from "./routeGraph";
import type { Reading } from "./types";

/** Readings this close (m) to the one before are the feed repeating itself, not a car moving. */
const REPEAT_METRES = 0.05;

/** A frozen feed repeats one reading: after the first, a repeat says little about where the car is. */
export const REPEATED_WEIGHT = 0.1;

export interface Observation {
  time: number;
  spot: Reading["spot"];
  /** Same place as the reading before it. */
  repeated: boolean;
  /** How much the reading counts: 0 when missing. */
  weight: number;
}

/** The frames from the first at or after `from` to the last at or before `to`, inside the race's frames. */
export function windowFrames(replay: Replay, from: number, to: number): { first: number; last: number } {
  const first = Math.max(Math.ceil(from / replay.frameSeconds - 1e-9), 0);
  const last = Math.min(Math.floor(to / replay.frameSeconds + 1e-9), replay.frameCount - 1);
  return { first, last };
}

/** One reading per frame (in metres) of a driver's exported positions between two frames. */
export function windowReadings(replay: Replay, driver: DriverReplay, first: number, last: number): Reading[] {
  const readings: Reading[] = [];
  for (let frame = first; frame <= last; frame++) {
    const [x, y] = [driver.x[frame], driver.y[frame]];
    const spot: Reading["spot"] = x === null || y === null ? null : [x / RACE_UNITS_PER_METRE, y / RACE_UNITS_PER_METRE];
    readings.push({ time: frame * replay.frameSeconds, spot });
  }
  return readings;
}

/** The readings with missing and repeated ones marked, and how much each counts. */
export function observe(readings: Reading[]): Observation[] {
  let last: Reading["spot"] = null;
  return readings.map(({ time, spot }) => {
    if (!spot) return { time, spot, repeated: false, weight: 0 };
    const repeated = last !== null && Math.hypot(spot[0] - last[0], spot[1] - last[1]) < REPEAT_METRES;
    last = spot;
    return { time, spot, repeated, weight: repeated ? REPEATED_WEIGHT : 1 };
  });
}

/** The exported reading at a moment between frames, if both frames around it have one (metres). */
export function readingAt(replay: Replay, driver: DriverReplay, seconds: number): Reading["spot"] {
  const exact = seconds / replay.frameSeconds;
  const before = Math.floor(exact);
  if (before < 0 || before + 1 >= replay.frameCount) return null;
  const [x0, y0, x1, y1] = [driver.x[before], driver.y[before], driver.x[before + 1], driver.y[before + 1]];
  if (x0 === null || y0 === null || x1 === null || y1 === null) return null;
  const blend = exact - before;
  return [(x0 + (x1 - x0) * blend) / RACE_UNITS_PER_METRE, (y0 + (y1 - y0) * blend) / RACE_UNITS_PER_METRE];
}
