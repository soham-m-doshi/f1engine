// The way a car goes through one pit stop as a single line: the track up to the pit lane, the lane
// as the export traced it, and the track after it (docs/pit-core-architecture.md, step 1).
import type { Point } from "../replayData";
import type { PitPath } from "./types";

/** Race coordinates are tenths of a metre. */
export const RACE_UNITS_PER_METRE = 10;
/** Track kept on each side of the lane: 15 s at racing speed, plus the widened entry and exit (m). */
export const TRACK_EACH_SIDE_METRES = 1500;
/** Lane trace points closer than this (m) to the one kept before them add only noise. */
const MIN_LANE_STEP_METRES = 1;
/**
 * The track meets the lane trace along a straight that runs this many metres per metre the trace
 * starts away from the racing line, so the join is a gentle slant, not a sideways step.
 */
const JOIN_RUN_PER_GAP = 4;
const MIN_JOIN_RUN_METRES = 10;
const MAX_JOIN_RUN_METRES = 120;
/** Without a hint, or when nothing near the hint is this close (m), the whole path is searched. */
const HINT_TRUST_METRES = 30;

/** A path plus where each lap distance (m from the finish line) lands on it. */
export interface Route {
  path: PitPath;
  /** The path distance of a place `lapMetres` round the lap from the finish line; null if bypassed. */
  lapToPath: (lapMetres: number) => number | null;
}

const toMetres = ([x, y]: Point): Point => [x / RACE_UNITS_PER_METRE, y / RACE_UNITS_PER_METRE];

const mod = (value: number, size: number) => ((value % size) + size) % size;

/** Distance to each point of a line, plus the closing segment when it is a loop. */
function cumulative(points: Point[], closed: boolean): number[] {
  const along = [0];
  const count = closed ? points.length + 1 : points.length;
  for (let i = 1; i < count; i++) {
    const [a, b] = [points[i - 1], points[i % points.length]];
    along.push(along[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return along;
}

/** The closest place on segments `from` to `to` (exclusive) of a line: distance along it and away from it. */
function nearestOnSegments(points: Point[], along: number[], point: Point, from: number, to: number) {
  let best = { s: along[from] ?? 0, distance: Infinity };
  for (let i = from; i < to; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared > 0 ? Math.min(Math.max(((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSquared, 0), 1) : 0;
    const distance = Math.hypot(a[0] + t * dx - point[0], a[1] + t * dy - point[1]);
    if (distance < best.distance) best = { s: along[i] + t * (along[i + 1] - along[i]), distance };
  }
  return best;
}

/** The segment of `along` that holds distance `s` (clamped to the line). */
function segmentAt(along: number[], s: number): number {
  let [low, high] = [1, along.length - 1];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (along[middle] < s) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

function pointOnLine(points: Point[], along: number[], s: number): Point {
  if (points.length === 1) return points[0];
  const i = segmentAt(along, s);
  const [a, b] = [points[i], points[i + 1]];
  const t = Math.min(Math.max((s - along[i]) / (along[i + 1] - along[i] || 1), 0), 1);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** The point `s` metres along a path (clamped to its ends). */
export function pointAt(path: PitPath, s: number): Point {
  return pointOnLine(path.points, path.along, s);
}

/**
 * Where on a path a point is nearest: distance along it and how far off it the point lies. With
 * `near`, only the stretch within `reach` metres of it is searched, unless nothing there is close.
 */
export function project(path: PitPath, point: Point, near?: number, reach = 300): { s: number; distance: number } {
  const { points, along } = path;
  if (points.length < 2) return { s: 0, distance: points[0] ? Math.hypot(points[0][0] - point[0], points[0][1] - point[1]) : Infinity };
  if (near !== undefined) {
    const from = segmentAt(along, near - reach);
    const to = segmentAt(along, near + reach) + 1;
    const local = nearestOnSegments(points, along, point, from, to);
    if (local.distance <= HINT_TRUST_METRES) return local;
  }
  return nearestOnSegments(points, along, point, 0, points.length - 1);
}

/**
 * The lane trace in metres without repeated points and without the steps back that a noisy feed
 * leaves in it (a step back would make the path double over itself).
 */
function cleanLane(pitLane: Point[]): Point[] {
  const lane: Point[] = [];
  for (const point of pitLane.map(toMetres)) {
    const last = lane[lane.length - 1];
    if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < MIN_LANE_STEP_METRES) continue;
    const before = lane[lane.length - 2];
    if (last && before && (last[0] - before[0]) * (point[0] - last[0]) + (last[1] - before[1]) * (point[1] - last[1]) < 0) continue;
    lane.push(point);
  }
  return lane;
}

/** Along the lane, a path point's place round the lap moves on at least this share of the path's own length. */
const MIN_LAP_PER_PATH_METRE = 0.05;
/** The place beside a lane point is searched from this far (m) behind the last one... */
const LAP_PLACE_BACK_METRES = 5;
/** ...to this many times the step along the path, plus a little, ahead of it. */
const LAP_PLACE_REACH_PER_STEP = 3;
const LAP_PLACE_REACH_METRES = 20;

/**
 * How far round the lap each point of a path is, in metres from the finish line counting on past it
 * (never decreasing): a track point's own place, and for a lane point the place of the track beside
 * it. Each is searched near the one before, so a lane passing another part of the track (Shanghai's
 * entry runs by the hairpin) can't jump there. `outline` is in race coordinates.
 */
export function pathLapPlaces(path: PitPath, outline: Point[]): number[] {
  const loop = outline.map(toMetres);
  const loopAlong = cumulative(loop, true);
  const lapLength = loopAlong[loop.length];
  const loopPoints = [...loop, loop[0]];
  const places = [nearestOnSegments(loopPoints, loopAlong, path.points[0], 0, loop.length).s];
  for (let k = 1; k < path.points.length; k++) {
    const previous = places[k - 1];
    const step = path.along[k] - path.along[k - 1];
    const [from, to] = [previous - LAP_PLACE_BACK_METRES, previous + step * LAP_PLACE_REACH_PER_STEP + LAP_PLACE_REACH_METRES];
    const point = path.points[k];
    let best = { place: Math.min(Math.max(previous + step, from), to), distance: Infinity };
    for (let i = 0; i < loop.length; i++) {
      const { s, distance } = nearestOnSegments(loopPoints, loopAlong, point, i, i + 1);
      // The same place counted on from the last one, a lap either way.
      const place = previous + mod(s - previous + lapLength / 2, lapLength) - lapLength / 2;
      if (place >= from && place <= to && distance < best.distance) best = { place, distance };
    }
    places.push(Math.max(best.place, previous + MIN_LAP_PER_PATH_METRE * step));
  }
  return places;
}

/** The pit path at a track, from its outline and pit lane trace (race coordinates); null without a lane. */
export function buildRoute(outline: Point[], pitLane: Point[]): Route | null {
  const lane = cleanLane(pitLane);
  if (lane.length < 2 || outline.length < 3) return null;
  const loop = outline.map(toMetres);
  const loopAlong = cumulative(loop, true);
  const lapLength = loopAlong[loop.length];
  const loopPoints = [...loop, loop[0]];
  const loopPoint = (s: number) => pointOnLine(loopPoints, loopAlong, mod(s, lapLength));
  /** `length` metres of the loop from `from` metres round the lap, both ends included. */
  const loopStretch = (from: number, length: number): Point[] => {
    const start = mod(from, lapLength);
    const first = segmentAt(loopAlong, start);
    const stretch: Point[] = [loopPoint(start)];
    for (let step = 1; step <= loop.length; step++) {
      const index = first + step;
      // Past the end of the lap the vertices come round again, a lap further on.
      const vertexAlong = index <= loop.length ? loopAlong[index] : loopAlong[index - loop.length] + lapLength;
      if (vertexAlong - start >= length) break;
      if (vertexAlong > start) stretch.push(loopPoints[index % loop.length]);
    }
    stretch.push(loopPoint(start + length));
    return stretch;
  };

  const entry = nearestOnSegments(loopPoints, loopAlong, lane[0], 0, loop.length);
  const exit = nearestOnSegments(loopPoints, loopAlong, lane[lane.length - 1], 0, loop.length);
  const run = (gap: number) => Math.min(Math.max(gap * JOIN_RUN_PER_GAP, MIN_JOIN_RUN_METRES), MAX_JOIN_RUN_METRES);
  const joinIn = entry.s - run(entry.distance);
  const joinOut = exit.s + run(exit.distance);
  const bypassed = mod(joinOut - joinIn, lapLength);
  // On a short lap the stretches before and after the lane would meet: share what is left of the lap.
  const side = Math.max(Math.min(TRACK_EACH_SIDE_METRES, (lapLength - bypassed) / 2 - 1), 0);

  const before = loopStretch(joinIn - side, side);
  const after = loopStretch(joinOut, side);
  const points = [...before, ...lane, ...after];
  const along = cumulative(points, false);
  const laneStart = along[before.length];
  const laneEnd = along[before.length + lane.length - 1];
  const afterStart = along[before.length + lane.length];
  const path: PitPath = { points, along, laneStart, laneEnd };
  const lapToPath = (lapMetres: number) => {
    const intoBefore = mod(lapMetres - (joinIn - side), lapLength);
    if (intoBefore <= side) return intoBefore;
    const intoAfter = mod(lapMetres - joinOut, lapLength);
    return intoAfter <= side ? afterStart + intoAfter : null;
  };
  return { path, lapToPath };
}
