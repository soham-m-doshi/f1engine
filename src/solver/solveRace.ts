// Every pit window of a race, solved (docs/pit-core-architecture.md, step 1).
import type { DriverReplay, PitStop } from "../replayData";
import { JUMP_METRES } from "../pitSpeedCheck";
import { pitSpeedLimit } from "../pitSpeedLimits";
import { pitTiming, racePlaces } from "./anchors";
import { solvePitWindow } from "./estimate";
import { windowFrames, windowReadings } from "./observations";
import { buildRoute, pointAt, project } from "./routeGraph";
import type { PitPath, SolvedFrame, SolveRace, SolvedStop } from "./types";

/** The window runs this long before a stop's pit entry and after its pit exit. */
export const AROUND_STOP_SECONDS = 15;
/** The current chain's place at an edge further than this (m) from the path can't be on it. */
const EDGE_OFF_PATH_METRES = 30;

/** Stops the solver leaves to their own rules: the start from the pit lane, and a car retiring in the pits. */
function solvable(driver: DriverReplay, stop: PitStop, lightsOut: number): boolean {
  const lastSeen = driver.laps[driver.laps.length - 1]?.end ?? 0;
  return stop.entry >= lightsOut && stop.exit + AROUND_STOP_SECONDS <= lastSeen;
}

/** Each stop's window (replay seconds), clipped to the race; a car's close stops split the time between them. */
function stopWindows(stops: PitStop[], raceStart: number, raceEnd: number, frameSeconds: number): { stop: PitStop; from: number; to: number }[] {
  const windows = stops.map((stop) => ({
    stop,
    from: Math.max(stop.entry - AROUND_STOP_SECONDS, raceStart),
    to: Math.min(stop.exit + AROUND_STOP_SECONDS, raceEnd),
  }));
  for (let i = 1; i < windows.length; i++) {
    const [earlier, later] = [windows[i - 1], windows[i]];
    if (earlier.to < later.from) continue;
    // Halfway between one stop's exit and the next one's entry, on a frame; the later window starts a frame on.
    const middle = Math.floor((earlier.stop.exit + later.stop.entry) / 2 / frameSeconds) * frameSeconds;
    earlier.to = middle;
    later.from = middle + frameSeconds;
  }
  return windows.filter(({ from, to }) => to > from);
}

/** Where the current chain has the car at an edge, as a distance along the path near `near`. */
function edgeOnPath(path: PitPath, spot: [number, number] | null, near: number): number | null {
  if (!spot) return null;
  const { s, distance } = project(path, spot, near, path.laneStart);
  return distance <= EDGE_OFF_PATH_METRES ? s : null;
}

/** Whether a window's end frame sits where the current chain has the car, so the two meet without a jump. */
function meets(path: PitPath, frame: SolvedFrame, spot: [number, number] | null): boolean {
  if (!spot) return true;
  const [x, y] = pointAt(path, frame.s);
  return Math.hypot(x - spot[0], y - spot[1]) <= JUMP_METRES;
}

export const solveRace: SolveRace = ({ race, sameTrack, currentSpot }) => {
  const { replay } = race;
  const route = buildRoute(replay.track.outline, replay.track.pitLane);
  if (!route) return [];
  const { path } = route;
  const limitKmh = pitSpeedLimit(replay.year, replay.location);
  const placesFor = racePlaces(race, sameTrack, route, limitKmh);
  const raceEnd = (replay.frameCount - 1) * replay.frameSeconds;
  const length = path.along[path.along.length - 1];
  const solved: SolvedStop[] = [];
  for (const driver of replay.drivers) {
    const stops = driver.pitStops.filter((stop) => solvable(driver, stop, replay.lightsOut)).sort((a, b) => a.entry - b.entry);
    for (const { stop, from, to } of stopWindows(stops, replay.lightsOut, raceEnd, replay.frameSeconds)) {
      const { first, last } = windowFrames(replay, from, to);
      if (last < first) continue;
      const readings = windowReadings(replay, driver, first, last);
      const [start, end] = [readings[0].time, readings[readings.length - 1].time];
      const timing = pitTiming(stop, race.lines[driver.number], driver.laps, start, end);
      const [startSpot, endSpot] = [currentSpot(driver.number, start), currentSpot(driver.number, end)];
      const frames = solvePitWindow({
        path,
        places: placesFor(driver.team),
        timing,
        readings,
        limitKmh,
        // Before the lane at the start, after it at the end.
        startS: edgeOnPath(path, startSpot, 0),
        endS: edgeOnPath(path, endSpot, length),
      });
      // Official times can put a car far from where the current chain has it at an edge (a red-flag
      // queue): such a window is left to the current chain rather than joined with a jump.
      if (!meets(path, frames[0], startSpot) || !meets(path, frames[frames.length - 1], endSpot)) continue;
      solved.push({ driver: driver.number, entry: stop.entry, path, frames });
    }
  }
  return solved;
};
