// Where a solved pit window puts a car at any replay time, for the map to draw (not with `?solver=old`).
import type { Point } from "../replayData";
import { pointAt } from "./routeGraph";
import type { FrameStatus, SolvedStop } from "./types";

export interface SolvedSpot {
  /** How far through the pit lane the car is: 0 where it leaves the track, 1 where it rejoins. */
  laneShare: number | null;
  /** Where the car is, in metres. */
  spot: Point;
  /** The feed doesn't show this place (rejected or missing readings): drawn as an estimate. */
  estimated: boolean;
  /** The stop: how far through the pit lane the car stood in its box and when it left (null without a stay), and its entry. */
  stop: { boxShare: number | null; boxOut: number | null; entry: number };
}

/** A solved stop's stay in its box: the longest run of frames at one place. */
function stayOf({ path, frames }: SolvedStop): { boxShare: number | null; boxOut: number | null } {
  let [best, bestLength, runStart] = [-1, 1, 0];
  for (let k = 1; k <= frames.length; k++) {
    if (k < frames.length && Math.abs(frames[k].s - frames[runStart].s) < 0.01) continue;
    if (k - runStart > bestLength) [best, bestLength] = [runStart, k - runStart];
    runStart = k;
  }
  if (best < 0) return { boxShare: null, boxOut: null };
  return {
    boxShare: (frames[best].s - path.laneStart) / (path.laneEnd - path.laneStart || 1),
    boxOut: frames[best + bestLength - 1].time,
  };
}

export interface SolvedDrawing {
  /** Where a solved window has a car at a replay time; null outside every window. */
  at(driverNumber: string, seconds: number): SolvedSpot | null;
  /** The pit lane the cars were solved on (metres), for the map to draw; empty with no windows. */
  lane: Point[];
}

const ESTIMATED: ReadonlySet<FrameStatus> = new Set(["rejected", "bridged"]);

/** The part of a path that is pit lane. */
function laneOf(path: SolvedStop["path"]): Point[] {
  const inside = path.points.filter((_, i) => path.along[i] > path.laneStart && path.along[i] < path.laneEnd);
  return [pointAt(path, path.laneStart), ...inside, pointAt(path, path.laneEnd)];
}

export function solvedDrawing(stops: SolvedStop[]): SolvedDrawing {
  const byDriver = new Map<string, (SolvedStop & { stay: ReturnType<typeof stayOf> })[]>();
  for (const stop of stops) byDriver.set(stop.driver, [...(byDriver.get(stop.driver) ?? []), { ...stop, stay: stayOf(stop) }]);
  const at: SolvedDrawing["at"] = (driverNumber, seconds) => {
    for (const { path, frames, stay, entry } of byDriver.get(driverNumber) ?? []) {
      const [first, last] = [frames[0], frames[frames.length - 1]];
      if (!first || seconds < first.time || seconds > last.time) continue;
      const step = frames.length > 1 ? (last.time - first.time) / (frames.length - 1) : 1;
      const exact = (seconds - first.time) / step || 0;
      const before = Math.min(Math.floor(exact), frames.length - 1);
      const after = Math.min(before + 1, frames.length - 1);
      const s = frames[before].s + (frames[after].s - frames[before].s) * (exact - before);
      const share = (s - path.laneStart) / (path.laneEnd - path.laneStart || 1);
      return {
        laneShare: share >= 0 && share <= 1 ? share : null,
        spot: pointAt(path, s),
        estimated: ESTIMATED.has(frames[Math.round(exact)]?.status ?? first.status),
        stop: { ...stay, entry },
      };
    }
    return null;
  };
  return { at, lane: stops.length ? laneOf(stops[0].path) : [] };
}
