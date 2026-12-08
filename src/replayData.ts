// Types for the exported replay JSON and the pure logic the Replay tab needs.

import type { RaceResult } from "./points";

export type Compound = "SOFT" | "MEDIUM" | "HARD" | "INTERMEDIATE" | "WET" | "UNKNOWN";

export interface LapInfo {
  lap: number;
  /** Seconds after the replay starts when this lap began. */
  start: number;
  compound: Compound;
  /** Laps this set of tyres has done, counting the current lap. */
  tyreLaps: number | null;
  /** Seconds after the replay starts when this lap ended, if it was completed. */
  end?: number | null;
  /** Official race position at the end of this lap. */
  position?: number | null;
}

export interface DriverReplay {
  number: string;
  code: string;
  team: string;
  color: string;
  gridPosition: number | null;
  /** Started the race from the pit lane instead of the grid. */
  pitLaneStart: boolean;
  pitStops: PitStop[];
  laps: LapInfo[];
  /** Position at every frame; null while the car has no position fix. */
  x: (number | null)[];
  y: (number | null)[];
  /** Share of frames with a real position reading; the export fills the rest from timing. */
  measuredShare?: number;
  /** Set when the replay loads: 1 for frames whose position was estimated (see smoothing.ts). */
  estimated?: Uint8Array;
  /** Before this (replay seconds) the car's start is projected, not read (see retimeLaps.ts). */
  projectedUntil?: number;
  /**
   * Frames of retimed laps drawn here ([frame, x, y]) because their place in x / y is off the
   * track. Drawing only: progress and incidents are still worked out from x / y.
   */
  drawnOnTrack?: [number, number, number][];
}

export type Point = [number, number];

export interface PitStop {
  /** Seconds after the replay starts when the car left the track for the pit road, and rejoined. */
  entry: number;
  exit: number;
  /** Official pit lane time (timing line to timing line), in seconds. */
  laneTime: number;
  /** When the car stopped in its pit box and when it left it, if known. */
  boxIn: number | null;
  boxOut: number | null;
}

export type SectorFlag = "YELLOW" | "DOUBLE YELLOW";

export type RaceControlMessage =
  | { time: number; kind: "flag"; flag: string; sector: number }
  | { time: number; kind: "penalty" | "incident" | "weather" | "safetyCar"; message: string }
  | { time: number; kind: "overtake"; enabled: boolean }
  | { time: number; kind: "slippery"; sector: number };

/** The official weather reading, about once a minute. */
export interface WeatherSample {
  time: number;
  rain: boolean;
  airTemp: number;
  trackTemp: number;
  humidity: number;
  windSpeed: number;
}

/** What a car is doing, if it's something to watch out for. */
export type CarCondition = "OK" | "CRAWLING" | "STOPPED" | "OFF_TRACK" | "RETIRED";

export type TrackStatus = "GREEN" | "YELLOW" | "SC" | "VSC" | "VSC_ENDING" | "RED";

export interface Replay {
  event: string;
  year: number;
  /** Championship round, race date (YYYY-MM-DD) and country; older exports don't have them. */
  round?: number;
  date?: string;
  country?: string;
  location: string;
  session: string;
  /** Official number of the first racing lap (laps before it were lost to a failed formation lap). */
  firstLap: number;
  lapCount: number;
  /** Seconds after the replay starts when the leader took the chequered flag. */
  raceFinish: number;
  totalLaps: number;
  /** Seconds after the replay starts when the lights go out. */
  lightsOut: number;
  frameSeconds: number;
  frameCount: number;
  /** `heights` (Z, 1/10 m) lines up with `outline`; older exports don't have it. */
  /** `startLine` is where the pole-sitter sits on the grid: often not the finish line (Shanghai). */
  track: { outline: Point[]; sectorLines: Point[]; pitLane: Point[]; heights?: number[]; startLine?: Point };
  trackStatus: { start: number; status: TrackStatus }[];
  /** Race control names flag zones by marshal sector, 1 to this number around the lap. */
  marshalSectorCount: number;
  /** Where each marshal sector starts, in order (missing for circuits FastF1 has no map of). */
  marshalSectors?: Point[] | null;
  raceControl: RaceControlMessage[];
  /** Older exports don't have weather. */
  weather?: WeatherSample[];
  /** Official classification, with official points (see points.ts). */
  results: RaceResult[];
  drivers: DriverReplay[];
}

/** Time behind another car, or whole laps behind when lapped. */
export type Gap = { seconds: number } | { laps: number };

export interface Standing {
  driver: DriverReplay;
  lap: LapInfo;
  position: Point | null;
  inPitLane: boolean;
  /** The position shown is an estimate (the data was missing or jumped). */
  estimated: boolean;
  /** Where the car is in its pit stop, while it's in the pit lane. */
  pitPhase: PitPhase | null;
  condition: CarCondition;
  progress: number;
  /** Undefined for the leader. */
  gapToLeader?: Gap;
  /** Undefined for the leader. */
  interval?: Gap;
}

/** Each driver's race progress (laps completed + fraction of the current lap) at every frame. */
export type ProgressTimeline = Float64Array[];

/** The lap a driver is on `seconds` into the replay (the last lap that has started). */
/** For a car with no laps at all (it didn't start): no tyre information to show. */
const NO_LAP: LapInfo = { lap: 0, start: 0, compound: "UNKNOWN", tyreLaps: null };

export function currentLap(driver: DriverReplay, seconds: number): LapInfo {
  let current = driver.laps[0] ?? NO_LAP;
  for (const lap of driver.laps) {
    if (lap.start > seconds) break;
    current = lap;
  }
  return current;
}

function frameAt(replay: Replay, seconds: number): number {
  return Math.min(Math.max(seconds / replay.frameSeconds, 0), replay.frameCount - 1);
}

/** A place the app computes may sit this far from the track (1/10 m): inside the drawn road. */
export const ON_TRACK = 80;
/**
 * A track-following blend never goes further round the lap than this (1/10 m): a longer skip is
 * jumped, from one end to the other, not drawn across the infield.
 */
const LONGEST_FOLLOWED = 6000;

const alongCache = new WeakMap<Point[], number[]>();

/** Distance round the lap at each outline point, and the full lap at the end. */
function outlineDistances(outline: Point[]): number[] {
  let along = alongCache.get(outline);
  if (!along) {
    along = [0];
    for (let i = 1; i <= outline.length; i++) {
      const [[ax, ay], [bx, by]] = [outline[i - 1], outline[i % outline.length]];
      along.push(along[i - 1] + Math.hypot(bx - ax, by - ay));
    }
    alongCache.set(outline, along);
  }
  return along;
}

/** Square cells (1/10 m) listing the outline segments that come within ON_TRACK of them. */
const CELL = 400;
const cellCache = new WeakMap<Point[], Map<string, number[]>>();

function segmentCells(outline: Point[]): Map<string, number[]> {
  let cells = cellCache.get(outline);
  if (cells) return cells;
  cells = new Map();
  for (let i = 0; i < outline.length; i++) {
    const [[ax, ay], [bx, by]] = [outline[i], outline[(i + 1) % outline.length]];
    const cellsAcross = (a: number, b: number) => {
      const [from, to] = [Math.floor((Math.min(a, b) - ON_TRACK) / CELL), Math.floor((Math.max(a, b) + ON_TRACK) / CELL)];
      return Array.from({ length: to - from + 1 }, (_, step) => from + step);
    };
    for (const x of cellsAcross(ax, bx)) {
      for (const y of cellsAcross(ay, by)) cells.set(`${x},${y}`, [...(cells.get(`${x},${y}`) ?? []), i]);
    }
  }
  cellCache.set(outline, cells);
  return cells;
}

/** Whether a point is further than ON_TRACK from the outline. Quick: asked for most drawn cars. */
export function leavesTrack(outline: Point[], [x, y]: Point): boolean {
  const near = segmentCells(outline).get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) ?? [];
  return !near.some((i) => {
    const [[ax, ay], [bx, by]] = [outline[i], outline[(i + 1) % outline.length]];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0), 1);
    return Math.hypot(x - ax - dx * t, y - ay - dy * t) <= ON_TRACK;
  });
}

/** The nearest place on the outline: how far round the lap, the point there, and how far off it is. */
export function onOutline(outline: Point[], point: Point): { distance: number; spot: Point; off: number } {
  const { index, t } = nearestOnPolyline(outline, point, true);
  const along = outlineDistances(outline);
  const [[ax, ay], [bx, by]] = [outline[index], outline[(index + 1) % outline.length]];
  const spot: Point = [ax + (bx - ax) * t, ay + (by - ay) * t];
  return { distance: along[index] + (along[index + 1] - along[index]) * t, spot, off: Math.hypot(point[0] - spot[0], point[1] - spot[1]) };
}

/** The point `distance` round the outline (wrapping). */
function pointRound(outline: Point[], distance: number): Point {
  const along = outlineDistances(outline);
  const lap = along[outline.length];
  const target = ((distance % lap) + lap) % lap;
  let [low, high] = [0, outline.length - 1];
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (along[middle] <= target) low = middle;
    else high = middle - 1;
  }
  const t = (target - along[low]) / Math.max(along[low + 1] - along[low], 1e-9);
  const [[ax, ay], [bx, by]] = [outline[low], outline[(low + 1) % outline.length]];
  return [ax + (bx - ax) * t, ay + (by - ay) * t];
}

/**
 * The place a share `t` of the way from `a` to `b`. Feeds skip hundreds of metres between
 * readings, and a straight line across a bend cut the corner (Gasly and Ocon, Shanghai 2026): where
 * both ends are on the track but the line between them leaves it, the place follows the track.
 */
export function blendOnTrack(outline: Point[], a: Point, b: Point, t: number): Point {
  const straight = (share: number): Point => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
  if (t <= 0 || t >= 1 || Math.hypot(b[0] - a[0], b[1] - a[1]) <= 2 * ON_TRACK) return straight(t);
  // Judged for the whole stretch, not just at t, so the place doesn't flip between the two ways.
  if (![0.25, 0.5, 0.75].some((share) => leavesTrack(outline, straight(share)))) return straight(t);
  const [from, to] = [onOutline(outline, a), onOutline(outline, b)];
  if (from.off > ON_TRACK || to.off > ON_TRACK) return straight(t);
  const lap = outlineDistances(outline)[outline.length];
  const travelled = ((((to.distance - from.distance) % lap) + 1.5 * lap) % lap) - 0.5 * lap;
  if (Math.abs(travelled) > LONGEST_FOLLOWED) return straight(Math.round(t));
  const [x, y] = pointRound(outline, from.distance + travelled * t);
  // Each end keeps its own place beside the track.
  return [
    x + (a[0] - from.spot[0]) * (1 - t) + (b[0] - to.spot[0]) * t,
    y + (a[1] - from.spot[1]) * (1 - t) + (b[1] - to.spot[1]) * t,
  ];
}

/** A driver's position `seconds` into the replay, blending between the two nearest frames. */
export function positionAt(replay: Replay, driver: DriverReplay, seconds: number): Point | null {
  const exactFrame = frameAt(replay, seconds);
  const before = Math.floor(exactFrame);
  const after = Math.min(before + 1, replay.frameCount - 1);
  const [x0, y0, x1, y1] = [driver.x[before], driver.y[before], driver.x[after], driver.y[after]];
  if (x0 === null || y0 === null) return null;
  if (x1 === null || y1 === null) return [x0, y0];
  return blendOnTrack(replay.track.outline, [x0, y0], [x1, y1], exactFrame - before);
}

/** The closest spot on a line through `points`: segment index plus how far along it (0-1). */
/** With a hint, segments checked on each side of it before falling back to the whole line. */
const HINT_WINDOW = 12;
/** A match within this distance of the hint is trusted (1/10 m units, so 30 m). */
const HINT_TRUST_DISTANCE = 300;

function nearestInRange(
  points: Point[],
  point: Point,
  closed: boolean,
  from: number,
  to: number,
): { index: number; t: number; distance: number } {
  const count = points.length;
  let [bestIndex, bestT, bestDistance] = [0, 0, Infinity];
  for (let step = from; step < to; step++) {
    const i = closed ? ((step % count) + count) % count : step;
    if (!closed && (i < 0 || i >= count - 1)) continue;
    const a = points[i];
    const b = points[(i + 1) % count];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy || 1;
    const t = Math.min(Math.max(((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSquared, 0), 1);
    const ex = a[0] + t * dx - point[0];
    const ey = a[1] + t * dy - point[1];
    const distance = ex * ex + ey * ey;
    if (distance < bestDistance) [bestIndex, bestT, bestDistance] = [i, t, distance];
  }
  return { index: bestIndex, t: bestT, distance: Math.sqrt(bestDistance) };
}

/**
 * The closest spot on a line through `points`: segment index, how far along it (0-1), and the
 * distance. `hint` (e.g. where the car was a frame ago) makes it much faster: only nearby
 * segments are checked, unless nothing near the hint is close.
 */
export function nearestOnPolyline(
  points: Point[],
  point: Point,
  closed: boolean,
  hint?: number,
): { index: number; t: number; distance: number } {
  const segments = closed ? points.length : points.length - 1;
  if (hint !== undefined) {
    const near = nearestInRange(points, point, closed, hint - HINT_WINDOW, hint + HINT_WINDOW + 1);
    if (near.distance <= HINT_TRUST_DISTANCE) return near;
  }
  return nearestInRange(points, point, closed, 0, segments);
}

/** Where every car is relative to the track at every frame, worked out once and shared. */
export interface TrackPositions {
  /** How far round the lap (0-1); NaN when the car has no position fix. */
  fraction: Float64Array;
  /** Nearest outline point. */
  outlineIndex: Int32Array;
  /** Distance from the racing line, in 1/10 m. */
  distance: Float64Array;
}

/** No car moves along the track faster than this; a reading that would need more is a bad match. */
const MAX_TRACK_KMH = 400;

/**
 * Each car's place round the lap at every frame. `reuse` keeps earlier results for the cars not in
 * `changed` (only the cars whose readings were edited since need working out again).
 */
export function buildTrackPositions(replay: Replay, reuse?: TrackPositions[], changed?: Set<DriverReplay>): TrackPositions[] {
  const outline = replay.track.outline;
  // Distance along the lap at each outline point, to check how far a car moved between frames.
  const along = [0];
  for (let i = 1; i <= outline.length; i++) {
    const [a, b] = [outline[i - 1], outline[i % outline.length]];
    along.push(along[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const lapLength = along[outline.length];
  const fastestStep = (MAX_TRACK_KMH / 3.6) * 10 * replay.frameSeconds; // 1/10 m per frame
  return replay.drivers.map((driver, index) => {
    if (reuse && changed && !changed.has(driver)) return reuse[index];
    const positions: TrackPositions = {
      fraction: new Float64Array(replay.frameCount).fill(NaN),
      outlineIndex: new Int32Array(replay.frameCount),
      distance: new Float64Array(replay.frameCount),
    };
    let hint: number | undefined;
    let lastAlong: number | null = null;
    let lastFrame = -1;
    for (let frame = 0; frame < replay.frameCount; frame++) {
      const [x, y] = [driver.x[frame], driver.y[frame]];
      if (x === null || y === null) continue;
      const { index, t, distance } = nearestOnPolyline(outline, [x, y], true, hint);
      // Faster along the lap than any car can go since the last good reading: matched to the
      // wrong stretch where the track runs close to itself (Suzuka), so skip it.
      const here = along[index] + t * (along[index + 1] - along[index]);
      if (lastAlong !== null) {
        let moved = here - lastAlong;
        if (moved > lapLength / 2) moved -= lapLength;
        if (moved < -lapLength / 2) moved += lapLength;
        if (Math.abs(moved) > fastestStep * (frame - lastFrame)) continue;
      }
      lastAlong = here;
      lastFrame = frame;
      hint = index;
      positions.fraction[frame] = (index + t) / outline.length;
      positions.outlineIndex[frame] = t < 0.5 ? index : (index + 1) % outline.length;
      positions.distance[frame] = distance;
    }
    return positions;
  });
}

/** How far around the lap a point is, from 0 (finish line) to 1, measured along the outline. */
export function lapFraction(outline: Point[], point: Point): number {
  const { index, t } = nearestOnPolyline(outline, point, true);
  return (index + t) / outline.length;
}

export function inPitLane(driver: DriverReplay, seconds: number): boolean {
  return driver.pitStops.some(({ entry, exit }) => entry <= seconds && seconds <= exit);
}

/** Where a car is in its pit stop: heading to its box, stopped in it, or leaving. */
export type PitPhase =
  | { phase: "pit-lane-start" }
  | { phase: "to-box" }
  | { phase: "stopped"; stoppedFor: number }
  | { phase: "leaving"; stoppedFor: number | null };

/**
 * Where a car is in its pit stop. A pit-lane starter's wait at the pit exit during the
 * start procedure isn't a pit stop, so it has no timer.
 */
export function pitPhase(driver: DriverReplay, seconds: number, lightsOut: number): PitPhase | null {
  const stop = driver.pitStops.find(({ entry, exit }) => entry <= seconds && seconds <= exit);
  if (!stop) return null;
  if (driver.pitLaneStart && stop.entry < lightsOut) return { phase: "pit-lane-start" };
  if (stop.boxIn === null || stop.boxOut === null) return { phase: "leaving", stoppedFor: null };
  if (seconds < stop.boxIn) return { phase: "to-box" };
  if (seconds < stop.boxOut) return { phase: "stopped", stoppedFor: seconds - stop.boxIn };
  return { phase: "leaving", stoppedFor: stop.boxOut - stop.boxIn };
}

/** Yellow flags out at `seconds`, by marshal sector (a CLEAR message takes a sector's flag in). */
export function activeSectorFlags(replay: Replay, seconds: number): Map<number, SectorFlag> {
  const active = new Map<number, SectorFlag>();
  for (const message of replay.raceControl) {
    if (message.time > seconds) break;
    if (message.kind !== "flag") continue;
    if (message.flag === "YELLOW" || message.flag === "DOUBLE YELLOW") active.set(message.sector, message.flag);
    else active.delete(message.sector);
  }
  return active;
}

/** Outline index where each timing sector (1, 2, 3) begins. */
export function sectorStartIndexes(replay: Replay): number[] {
  return replay.track.sectorLines.map(([lx, ly]) => replay.track.outline.findIndex(([x, y]) => x === lx && y === ly));
}

/** The weather reading in force at `seconds`, if the export has weather. */
export function weatherAt(replay: Replay, seconds: number): WeatherSample | null {
  let current: WeatherSample | null = null;
  for (const sample of replay.weather ?? []) {
    if (sample.time > seconds) break;
    current = sample;
  }
  return current;
}

/** A slippery patch is assumed gone after this long if race control never clears it. */
const SLIPPERY_LASTS_SECONDS = 15 * 60;

/**
 * Marshal sectors reported "TRACK SURFACE SLIPPERY" at `seconds` (rain or oil). A sector's
 * CLEAR message, or SLIPPERY_LASTS_SECONDS without one, ends it.
 */
export function slipperySectors(replay: Replay, seconds: number): Set<number> {
  const since = new Map<number, number>();
  for (const message of replay.raceControl) {
    if (message.time > seconds) break;
    if (message.kind === "slippery") since.set(message.sector, message.time);
    else if (message.kind === "flag" && message.flag === "CLEAR") since.delete(message.sector);
  }
  return new Set([...since].filter(([, time]) => seconds - time < SLIPPERY_LASTS_SECONDS).map(([sector]) => sector));
}

/**
 * Outline indexes [first, after) covered by marshal sector `sector` (1-based). From the circuit's
 * own flag-zone markers when the export has them (zones vary a lot in length); otherwise the lap
 * is split into equal shares by distance, the best guess for new circuits like Sepang.
 */
export function marshalSectorIndexRange(replay: Replay, sector: number): [number, number] {
  const outline = replay.track.outline;
  const markers = replay.marshalSectors;
  if (markers && markers.length >= sector) {
    const indexOf = (point: Point) => nearestOnPolyline(outline, point, true).index;
    return [indexOf(markers[sector - 1]), indexOf(markers[sector % markers.length])];
  }
  const shares = distanceShares(outline);
  const [start, end] = [(sector - 1) / replay.marshalSectorCount, sector / replay.marshalSectorCount];
  const first = Math.max(shares.findIndex((share) => share >= start), 0);
  const after = shares.findIndex((share) => share > end);
  return [first, after === -1 ? shares.length - 1 : after];
}

/** Which timing sector (1-3) outline point `index` is in. */
export function timingSectorOfIndex(starts: number[], index: number): number {
  let sector = 1;
  starts.forEach((start, i) => {
    if (i > 0 && index >= start) sector = i + 1;
  });
  return sector;
}

/** Distance along the track from the finish line to each outline point, as a share of the lap. */
const distanceSharesCache = new WeakMap<Point[], number[]>();

function distanceShares(outline: Point[]): number[] {
  const cached = distanceSharesCache.get(outline);
  if (cached) return cached;
  const cumulative = [0];
  for (let i = 1; i < outline.length; i++) {
    const [[ax, ay], [bx, by]] = [outline[i - 1], outline[i]];
    cumulative.push(cumulative[i - 1] + Math.hypot(bx - ax, by - ay));
  }
  const [lx, ly] = outline[outline.length - 1];
  const lap = cumulative[outline.length - 1] + Math.hypot(outline[0][0] - lx, outline[0][1] - ly);
  const shares = cumulative.map((distance) => distance / lap);
  distanceSharesCache.set(outline, shares);
  return shares;
}

/**
 * Which timing sector (1-3) marshal sector `sector` is in. FastF1 has no marshal sector map
 * for Sepang, so marshal sectors are taken as equal lengths of track, counted from the line.
 * (Checked against race control: zones 4-5 came with marshals at turn 3, in sector 1, and
 * zones 17-18 with marshals at turn 15, in sector 3.)
 */
export function timingSectorOfMarshalSector(replay: Replay, sector: number): number {
  // The timing sector the middle of the flag zone is in (zones can wrap past the finish line).
  const length = replay.track.outline.length;
  const [first, after] = marshalSectorIndexRange(replay, sector);
  const middle = (first + Math.floor(((after - first + length) % length) / 2)) % length;
  return timingSectorOfIndex(sectorStartIndexes(replay), middle);
}

/** The timing sectors under a yellow flag at `seconds`, and the strongest flag among them. */
export function flaggedTimingSectors(replay: Replay, seconds: number): { flag: SectorFlag; sectors: number[] } | null {
  const flags = activeSectorFlags(replay, seconds);
  if (flags.size === 0) return null;
  const sectors = new Set([...flags.keys()].map((sector) => timingSectorOfMarshalSector(replay, sector)));
  const flag: SectorFlag = [...flags.values()].includes("DOUBLE YELLOW") ? "DOUBLE YELLOW" : "YELLOW";
  return { flag, sectors: [...sectors].sort() };
}

const FRAMES_PER_SPEED_SAMPLE = 4; // speed measured over one second at 0.25 s frames
const STOPPED_KMH = 5;
/** In a flagged sector, a car below this share of the usual speed at that spot is crawling. */
const CRAWLING_SHARE = 0.35;
const OFF_TRACK_DISTANCE = 400; // 40 m from the racing line, in 1/10 m units: clearly into a run-off
/** Cars pulling away from the grid are slow for a while; ignore that. */
const START_GRACE_SECONDS = 15;
/** A car stopped on track this long is out of the race. */
export const RETIRED_AFTER_SECONDS = 60;
/** This many cars stopped around the same time means a start / restart procedure or suspension. */
const MASS_STOP_CARS = 6;
/** "Around the same time": within this many seconds either side. */
const MASS_STOP_WINDOW_SECONDS = 20;
/** A stopped or retired car has only driven off again once it's going faster than this. */
const DRIVES_OFF_KMH = 30;
/** This many cars off track at the same moment means the position feed glitched. */
const MASS_OFF_TRACK_CARS = 5;
/** This many cars slow under the same yellow around the same time is the field obeying it, not an incident. */
const MASS_CRAWL_CARS = 4;
/**
 * A real stop on track brings out a yellow flag or safety car within about a minute, or lasts.
 * A brief "stop" with neither is the position feed freezing (Budapest has a dozen).
 */
const REAL_STOP_SECONDS = 10;
const STOP_FLAG_BEFORE_SECONDS = 10;
const STOP_FLAG_AFTER_SECONDS = 60;
/** Under these, every car drives slowly by rule, so a slow car isn't news. */
const NEUTRALISED: TrackStatus[] = ["SC", "VSC", "VSC_ENDING", "RED"];

function speedKmh(driver: DriverReplay, frame: number, frameSeconds: number): number | null {
  const earlier = frame - FRAMES_PER_SPEED_SAMPLE;
  const [x, y] = [driver.x[frame], driver.y[frame]];
  if (earlier < 0 || x === null || y === null) return null;
  const [ex, ey] = [driver.x[earlier], driver.y[earlier]];
  if (ex === null || ey === null) return null;
  return (Math.hypot(x - ex, y - ey) / 10 / (FRAMES_PER_SPEED_SAMPLE * frameSeconds)) * 3.6;
}

/** Whether a yellow flag, safety car or VSC came out around `seconds` (as a stopped car causes). */
export function flagNear(replay: Replay, seconds: number): boolean {
  const [from, to] = [seconds - STOP_FLAG_BEFORE_SECONDS, seconds + STOP_FLAG_AFTER_SECONDS];
  return (
    replay.raceControl.some((m) => m.kind === "flag" && m.flag !== "CLEAR" && m.time >= from && m.time <= to) ||
    replay.trackStatus.some((change) => change.status !== "GREEN" && change.start >= from && change.start <= to)
  );
}

/** Turn brief stops that no flag followed back into OK: they're the position feed freezing. */
function ignoreBriefUnflaggedStops(replay: Replay, conditions: CarCondition[]): CarCondition[] {
  const realStopFrames = REAL_STOP_SECONDS / replay.frameSeconds;
  let frame = 0;
  while (frame < conditions.length) {
    if (conditions[frame] !== "STOPPED") {
      frame++;
      continue;
    }
    const from = frame;
    while (frame < conditions.length && conditions[frame] === "STOPPED") frame++;
    if (frame - from < realStopFrames && !flagNear(replay, from * replay.frameSeconds)) {
      conditions.fill("OK", from, frame);
    }
  }
  return conditions;
}

/**
 * Each driver's condition at every frame. A car is flagged when it has STOPPED on track,
 * gone OFF_TRACK (a run-off), or is CRAWLING through a sector under a yellow flag (far
 * below the usual speed there, so slow corners don't count). Cars in the pit lane, on the
 * grid, just after the start, or under a red flag are left alone; nobody is CRAWLING behind a
 * safety car or VSC, and a brief stop no flag followed is ignored as a feed glitch.
 */
export function buildCarConditions(
  replay: Replay,
  positions: TrackPositions[] = buildTrackPositions(replay),
): CarCondition[][] {
  const outline = replay.track.outline;
  const watchFrom = replay.lightsOut + START_GRACE_SECONDS;

  // First pass: where each car is around the lap and how fast it's going.
  const samples = replay.drivers.map((driver, driverIndex) =>
    Array.from({ length: replay.frameCount }, (_, frame) => {
      const seconds = frame * replay.frameSeconds;
      const track = positions[driverIndex];
      if (seconds < watchFrom || Number.isNaN(track.fraction[frame]) || inPitLane(driver, seconds)) return null;
      const kmh = speedKmh(driver, frame, replay.frameSeconds);
      if (kmh === null) return null;
      return { outlineIndex: track.outlineIndex[frame], distance: track.distance[frame], kmh };
    }),
  );

  // The usual speed at each point of the lap: the median of every car that passed it.
  const speedsAtPoint: number[][] = outline.map(() => []);
  for (const frames of samples) for (const sample of frames) if (sample) speedsAtPoint[sample.outlineIndex].push(sample.kmh);
  const usualSpeed = speedsAtPoint.map((speeds) => {
    const sorted = speeds.sort((a, b) => a - b);
    return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  });

  const starts = sectorStartIndexes(replay);
  const flaggedByFrame = Array.from({ length: replay.frameCount }, (_, frame) =>
    flaggedTimingSectors(replay, frame * replay.frameSeconds),
  );
  const pitLane = replay.track.pitLane;
  /** In the pit lane or garages (closer to the pit lane than to the track), so not "on track". */
  const nearPitLane = (driverIndex: number, frame: number, distanceFromTrack: number): boolean => {
    if (pitLane.length < 2) return false;
    const [x, y] = [replay.drivers[driverIndex].x[frame]!, replay.drivers[driverIndex].y[frame]!];
    return nearestOnPolyline(pitLane, [x, y], false).distance < distanceFromTrack;
  };
  const conditionAt = (
    sample: (typeof samples)[number][number],
    frame: number,
    driverIndex: number,
  ): CarCondition => {
    if (!sample || frame * replay.frameSeconds >= replay.raceFinish) return "OK";
    // Under a red flag every car stops (lined up in the pit lane): that's expected, not an incident.
    const status = trackStatusAt(replay, frame * replay.frameSeconds);
    if (status === "RED") return "OK";
    const offTrack = sample.distance > OFF_TRACK_DISTANCE;
    const stopped = sample.kmh < STOPPED_KMH;
    if ((offTrack || stopped) && nearPitLane(driverIndex, frame, sample.distance)) return "OK";
    if (offTrack) return "OFF_TRACK";
    if (stopped) return "STOPPED";
    const inFlaggedSector = flaggedByFrame[frame]?.sectors.includes(timingSectorOfIndex(starts, sample.outlineIndex));
    // Behind the safety car or under a VSC everyone is slow; only a yellow alone singles a car out.
    if (NEUTRALISED.includes(status)) return "OK";
    if (inFlaggedSector && sample.kmh < usualSpeed[sample.outlineIndex] * CRAWLING_SHARE) return "CRAWLING";
    return "OK";
  };

  // When many cars are stopped at once it's a procedure (lining up for a start or restart,
  // or a suspension), not an incident, so none of them are flagged.
  const base = samples.map((frames, driverIndex) =>
    ignoreBriefUnflaggedStops(
      replay,
      frames.map((sample, frame) => conditionAt(sample, frame, driverIndex)),
    ),
  );
  // Likewise many cars "off track" at once, all round the lap, is the position feed glitching.
  const countAt = (condition: CarCondition) =>
    Array.from({ length: replay.frameCount }, (_, frame) =>
      base.reduce((count, conditions) => count + (conditions[frame] === condition ? 1 : 0), 0),
    );
  // Cars line up for a start one by one, so look for the busiest moment within a window.
  const windowFrames = Math.round(MASS_STOP_WINDOW_SECONDS / replay.frameSeconds);
  const stoppedNow = countAt("STOPPED");
  const stoppedAtFrame = stoppedNow.map((_, frame) =>
    Math.max(...stoppedNow.slice(Math.max(frame - windowFrames, 0), frame + windowFrames + 1)),
  );
  const offTrackAtFrame = countAt("OFF_TRACK");
  const crawlingNow = countAt("CRAWLING");
  const crawlingAtFrame = crawlingNow.map((_, frame) =>
    Math.max(...crawlingNow.slice(Math.max(frame - windowFrames, 0), frame + windowFrames + 1)),
  );

  // A car stopped on track for RETIRED_AFTER_SECONDS is out: RETIRED from then on, unless it
  // drives off again (frames with no position fix don't bring it back).
  const retiredAfterFrames = RETIRED_AFTER_SECONDS / replay.frameSeconds;
  return samples.map((frames, driverIndex) => {
    let stoppedFrames = 0;
    let retired = false;
    return frames.map((sample, frame): CarCondition => {
      const raw = base[driverIndex][frame];
      const massStop = raw === "STOPPED" && stoppedAtFrame[frame] >= MASS_STOP_CARS;
      const feedGlitch = raw === "OFF_TRACK" && offTrackAtFrame[frame] >= MASS_OFF_TRACK_CARS;
      const fieldSlowing = raw === "CRAWLING" && crawlingAtFrame[frame] >= MASS_CRAWL_CARS;
      const condition = massStop || feedGlitch || fieldSlowing ? "OK" : raw;
      // Wobbles in a parked car's position can read as a few km/h; only real driving counts.
      const drivingOff = sample !== null && sample.kmh > DRIVES_OFF_KMH;
      if (condition === "STOPPED") stoppedFrames++;
      else if (drivingOff) stoppedFrames = 0;
      const afterFinish = frame * replay.frameSeconds >= replay.raceFinish;
      if (stoppedFrames > retiredAfterFrames) retired = true;
      else if (drivingOff && !afterFinish) retired = false; // still out after the flag
      return retired ? "RETIRED" : condition;
    });
  });
}

/**
 * Whether Overtake Mode (2026's DRS replacement) is enabled at `seconds`. Race control
 * announces "OVERTAKE ENABLED" / "OVERTAKE DISABLED" (it's off in Low Grip Conditions),
 * and it is always off while the Safety Car or VSC is out, the race is red-flagged (FIA B7.2.2), or
 * the restart yellow after a red flag is still showing (no overtaking under yellow; the feed's
 * "enabled" message there is overruled, Soham 2026-11-25).
 */
export function overtakeEnabledAt(replay: Replay, seconds: number): boolean {
  const status = trackStatusAt(replay, seconds);
  if (status === "SC" || status === "VSC" || status === "VSC_ENDING" || status === "RED") return false;
  if (status === "YELLOW" && yellowFollowsRedFlag(replay, seconds)) return false;
  let enabled = false;
  for (const message of replay.raceControl) {
    if (message.time > seconds) break;
    if (message.kind === "overtake") enabled = message.enabled;
  }
  return enabled;
}

/** A green shorter than this between a red flag and a yellow is feed noise, not a real restart. */
const REAL_GREEN_SECONDS = 10;

/** Whether the yellow at `seconds` is the one that follows a red flag, with no real green since. */
function yellowFollowsRedFlag(replay: Replay, seconds: number): boolean {
  const changes = replay.trackStatus.filter((change) => change.start <= seconds);
  let sawRed = false;
  for (let index = 0; index < changes.length; index++) {
    const { status, start } = changes[index];
    if (status === "RED") sawRed = true;
    else if (status === "GREEN") {
      const end = changes[index + 1]?.start ?? Infinity;
      if (end - start >= REAL_GREEN_SECONDS) sawRed = false;
    }
  }
  return sawRed;
}

/** Race control's Safety Car message can come this long before the track status changes. */
const SAFETY_CAR_MESSAGE_LEAD_SECONDS = 10;

/**
 * The Safety Car or VSC board to show (as race control's own boards do) and what race control
 * last said about it: "Deployed", "In this lap" (the Safety Car comes in at the end of this lap)
 * or "Ending" (the VSC is about to end). Null under green, yellow or red.
 */
export function safetyCarBoardAt(replay: Replay, seconds: number): { board: "SC" | "VSC"; phase: string } | null {
  const status = trackStatusAt(replay, seconds);
  if (status !== "SC" && status !== "VSC" && status !== "VSC_ENDING") return null;
  const board = status === "SC" ? "SC" : "VSC";
  // Only messages about this Safety Car period (they can come a moment before the status changes).
  let periodStart = 0;
  let neutralisedBefore = false;
  for (const change of replay.trackStatus) {
    if (change.start > seconds) break;
    const neutralised = change.status === "SC" || change.status === "VSC" || change.status === "VSC_ENDING";
    if (neutralised && !neutralisedBefore) periodStart = change.start;
    neutralisedBefore = neutralised;
  }
  let phase = "Deployed";
  for (const message of replay.raceControl) {
    if (message.time > seconds) break;
    if (message.kind !== "safetyCar" || message.time < periodStart - SAFETY_CAR_MESSAGE_LEAD_SECONDS) continue;
    if (message.message.includes("DEPLOYED")) phase = "Deployed";
    else if (message.message.includes("IN THIS LAP")) phase = "In this lap";
    else if (message.message.includes("ENDING")) phase = "Ending";
  }
  return { board, phase: status === "VSC_ENDING" ? "Ending" : phase };
}

/** The flag / safety car status in force `seconds` into the replay. */
export function trackStatusAt(replay: Replay, seconds: number): TrackStatus {
  let current: TrackStatus = "GREEN";
  for (const change of replay.trackStatus) {
    if (change.start > seconds) break;
    current = change.status;
  }
  return current;
}

/** Result statuses for cars that took the chequered flag. */
const FINISHED_STATUSES = new Set(["Finished", "Lapped"]);

/** A gap in a car's position data longer than this means its lap count is re-synced with timing. */
const RESYNC_AFTER_GAP_SECONDS = 10;
/** Near the line, timing and position can disagree by a few seconds about which lap it is. */
const NEAR_LINE_SECONDS = 20;

/**
 * Laps completed according to the lap timing, for a car `fraction` of the way round the lap
 * at `seconds`. Near the line the two can disagree briefly: if timing has just started a
 * new lap but the car is still before the line, it hasn't completed it yet, and the other
 * way round.
 */
/**
 * Laps completed at `seconds` by official timing, which never miscounts (position data can:
 * it freezes and drops out, and Shanghai and Budapest gained or lost whole laps that way).
 * The position data's `fraction` of the lap still decides the moment the count goes up, since
 * the timing line and the drawn finish line can be a little apart. Null when timing doesn't
 * cover this moment: before the car's first timed lap, or on a lap it never completed.
 */
export function lapsCompletedFromOfficialTiming(replay: Replay, driver: DriverReplay, seconds: number, fraction: number): number | null {
  const lap = driver.laps.find((timed) => timed.start <= seconds && timed.end != null && seconds < timed.end);
  if (!lap) return null;
  const duration = lap.end! - lap.start;
  const typical = typicalLapSeconds(replay, driver);
  // A lap that includes a red-flag stoppage (Zandvoort's lap 3 lasted 28 minutes) wasn't driven
  // at an even pace: the car only drove its last stretch, at about its usual speed.
  const timingFraction =
    typical !== null && duration > STOPPAGE_LAP_SHARE * typical
      ? Math.max(1 - (lap.end! - seconds) / typical, 0)
      : (seconds - lap.start) / duration;
  // Normally 0; +1 / -1 when the car is a moment either side of the line by one clock but not the
  // other. Only right at the line: a car parked just past it (Baku's turn 1 crash) mustn't gain a lap.
  const justCrossedByPosition = fraction < AT_LINE_LAPS && timingFraction > 1 - AT_LINE_LAPS;
  const justCrossedByTiming = fraction > 1 - AT_LINE_LAPS && timingFraction < AT_LINE_LAPS;
  const correction = justCrossedByPosition ? 1 : justCrossedByTiming ? -1 : 0;
  return lap.lap - 1 + correction;
}

/** "At the line": within this share of a lap of it, by position or by timing. */
const AT_LINE_LAPS = 0.15;
/** A lap this many times a car's usual lap time had a red-flag stoppage in it. */
const STOPPAGE_LAP_SHARE = 3;
const typicalLapCache = new WeakMap<DriverReplay, number | null>();

/** Laps more than this many times a car's quickest aren't part of its typical pace. */
const TYPICAL_LAP_SPREAD = 1.5;
/** A car with fewer clean laps than this (not the opening lap, no red flag) has no pace of its own to measure. */
const MIN_CLEAN_LAPS = 2;
const fieldTypicalLapCache = new WeakMap<Replay, number | null>();

/**
 * Completed laps that show a car's pace: after the replay's opening lap (the start; a replay that begins
 * at a restart, firstLap 3, also has the laps before it, Budapest 2021) and not touching a red flag.
 */
function cleanLapCount(replay: Replay, driver: DriverReplay): number {
  const red = replay.trackStatus.flatMap((change, i) =>
    change.status === "RED" ? [{ start: change.start, end: replay.trackStatus[i + 1]?.start ?? Infinity }] : [],
  );
  return driver.laps.filter(
    (lap) => lap.end != null && lap.lap > replay.firstLap && !red.some((stop) => lap.start < stop.end && lap.end! > stop.start),
  ).length;
}

/** The field's typical lap: the median of the typical laps of cars with enough clean laps, or null. */
function fieldTypicalLapSeconds(replay: Replay): number | null {
  if (fieldTypicalLapCache.has(replay)) return fieldTypicalLapCache.get(replay)!;
  const typicals = replay.drivers
    .filter((driver) => cleanLapCount(replay, driver) >= MIN_CLEAN_LAPS)
    .map(ownTypicalLapSeconds)
    .filter((seconds): seconds is number => seconds !== null)
    .sort((a, b) => a - b);
  const typical = typicals.length ? typicals[Math.floor(typicals.length / 2)] : null;
  fieldTypicalLapCache.set(replay, typical);
  return typical;
}

/**
 * A car's typical lap time in seconds, or null if no car has one. A car with fewer than two clean laps
 * takes the field's: its own laps are all a start, a crash or a stoppage (Verstappen, Silverstone 2021,
 * out on lap 1, had only that 2,373 s lap, so his drawn progress could catch up at no more than 3 m/s).
 */
export function typicalLapSeconds(replay: Replay, driver: DriverReplay): number | null {
  if (typicalLapCache.has(driver)) return typicalLapCache.get(driver)!;
  const typical = cleanLapCount(replay, driver) >= MIN_CLEAN_LAPS ? ownTypicalLapSeconds(driver) : fieldTypicalLapSeconds(replay);
  typicalLapCache.set(driver, typical);
  return typical;
}

/** A car's median completed lap time (leaving out stoppages), in seconds, or null if it completed none. */
function ownTypicalLapSeconds(driver: DriverReplay): number | null {
  const all = driver.laps
    .filter((lap) => lap.end != null)
    .map((lap) => lap.end! - lap.start)
    .sort((a, b) => a - b);
  // Laps far slower than the car's quickest include a stoppage or a long stop: with few laps they
  // made the "typical" lap 853 s (Leclerc, Monza 2026, out on lap 2 into the red flag), so his
  // normal pace read as impossibly fast and was smeared out, dropping him to last in the tower.
  const durations = all.filter((seconds) => seconds <= all[0] * TYPICAL_LAP_SPREAD);
  return durations.length ? durations[Math.floor(durations.length / 2)] : null;
}

/** Gaps in a car's readings up to this long are bridged at a steady pace in its progress. */
const BRIDGE_GAP_SECONDS = 30;

/**
 * Where a car's readings are missing (or were skipped as impossible), its progress would freeze
 * and then jump: everyone near it seems to pass it and then be passed back. Move it steadily
 * from the last reading to the next instead, during the race.
 */
function bridgeShortGaps(replay: Replay, fraction: Float64Array, timeline: Float64Array): void {
  const first = Math.ceil(replay.lightsOut / replay.frameSeconds);
  const last = Math.min(Math.floor(replay.raceFinish / replay.frameSeconds), timeline.length - 1);
  let before = -1;
  for (let frame = first; frame <= last; frame++) {
    if (Number.isNaN(fraction[frame])) continue;
    const gap = frame - before - 1;
    if (before >= first && gap > 0 && gap * replay.frameSeconds <= BRIDGE_GAP_SECONDS && timeline[frame] >= timeline[before]) {
      for (let missing = before + 1; missing < frame; missing++) {
        const share = (missing - before) / (frame - before);
        timeline[missing] = timeline[before] + (timeline[frame] - timeline[before]) * share;
      }
    }
    before = frame;
  }
}

/**
 * How long past a pit exit to look for the readings that show a car across the line it crossed in
 * the pit lane. A longer silence is left alone: spreading one stretch over it would be a guess.
 */
const PIT_REJOIN_SEARCH_SECONDS = 30;

/**
 * While a car is in the pit lane, its place round the lap can't be judged by projecting it onto
 * the track: the pit lane has its own timing line, and in a busy stop under the safety car
 * (Baku, lap 36) the queue got shuffled. Instead its progress moves steadily from where it was
 * on track going in to where it is coming out.
 */
function evenOutPitStops(replay: Replay, driver: DriverReplay, timeline: Float64Array): void {
  for (const stop of driver.pitStops) {
    if (stop.entry < replay.lightsOut || stop.exit >= replay.raceFinish) continue;
    let before = Math.floor(stop.entry / replay.frameSeconds) - 1;
    let after = Math.ceil(stop.exit / replay.frameSeconds) + 1;
    // A feed that froze on the way in (Budapest): start from where the car was last moving.
    while (before > 0 && timeline[before - 1] === timeline[before]) before--;
    // A feed still silent as the car rejoins (Shanghai) leaves it short of a line that official
    // timing has it across, behind cars it is ahead of: end where the readings show it across.
    // The latest line the car hasn't reached going in: the window can start before an earlier one.
    const crossing = driver.laps
      .filter((lap) => lap.end != null && lap.end > before * replay.frameSeconds && lap.end < stop.exit && lap.lap > timeline[before])
      .pop();
    if (crossing) {
      const latest = Math.min(after + Math.round(PIT_REJOIN_SEARCH_SECONDS / replay.frameSeconds), Math.floor(replay.raceFinish / replay.frameSeconds));
      let across = after;
      while (across < latest && timeline[across] <= crossing.lap) across++;
      if (timeline[across] > crossing.lap) after = across;
    }
    if (before < 0 || after >= timeline.length || timeline[after] <= timeline[before]) continue;
    // Steady from going in to coming out, through the official line crossing if it's on the way
    // (the pit lane has its own timing line): Hamilton at Barcelona 2026 crossed at 15:18, mid-stop,
    // and an even spread put him behind cars he was ahead of.
    const points: [number, number][] = [[before, timeline[before]]];
    for (const lap of driver.laps) {
      const frame = lap.end != null ? lap.end / replay.frameSeconds : NaN;
      if (frame > before && frame < after && lap.lap > timeline[before] && lap.lap < timeline[after]) points.push([frame, lap.lap]);
    }
    points.push([after, timeline[after]]);
    for (let i = 1; i < points.length; i++) {
      const [[fromFrame, fromProgress], [toFrame, toProgress]] = [points[i - 1], points[i]];
      // Up to and including toFrame: a crossing landing exactly on a frame was left at its old value.
      for (let frame = Math.floor(fromFrame) + 1; frame <= toFrame && frame < after; frame++) {
        timeline[frame] = fromProgress + ((toProgress - fromProgress) * (frame - fromFrame)) / (toFrame - fromFrame);
      }
    }
  }
}

/** The fastest believable pace, as a share of the car's typical lap: quicker moves are spread out. */
const FASTEST_PACE_SHARE = 0.85;

/**
 * Where a car's progress moves faster than is believable (its feed froze, then caught up), spread
 * that move over the frozen stretches either side of it, so the car travels at a steady pace
 * instead of standing still and then lapping at 800 km/h (Budapest lap 13: Hamilton and
 * Verstappen around their stops).
 */
/** A position trace crossing the line further than this (seconds) from the official time isn't pinned to it: something else is wrong. */
export const MAX_CROSSING_SHIFT_SECONDS = 4;

/**
 * Retimes a car's progress so it crosses the line exactly when official timing says it did, each
 * lap, shifting the stretch between two crossings smoothly. Position traces cross a little early
 * or late, which swapped cars at the line and put intervals out by a second or two (Budapest
 * 2026: 15% of crossings more than 1 s off).
 */
function pinToOfficialCrossings(replay: Replay, driver: DriverReplay, timeline: Float64Array): void {
  const { frameSeconds } = replay;
  const last = Math.min(Math.floor(replay.raceFinish / frameSeconds), timeline.length - 1);
  /** When the timeline reaches `progress` (seconds), searching from `from`, or null. */
  const reaches = (progress: number, from: number) => {
    for (let frame = Math.max(from, 1); frame <= last; frame++) {
      if (timeline[frame] >= progress && timeline[frame - 1] < progress) {
        const span = timeline[frame] - timeline[frame - 1];
        return (frame - 1 + (progress - timeline[frame - 1]) / span) * frameSeconds;
      }
    }
    return null;
  };
  // Each crossing: when it really happened, and how far later the timeline has it.
  const anchors: { time: number; shift: number }[] = [];
  let searchFrom = 0;
  for (const lap of driver.laps) {
    if (lap.end == null || lap.end >= replay.raceFinish) continue;
    const traced = reaches(lap.lap, searchFrom);
    if (traced === null) continue;
    searchFrom = Math.floor(traced / frameSeconds);
    if (Math.abs(traced - lap.end) <= MAX_CROSSING_SHIFT_SECONDS) anchors.push({ time: lap.end, shift: traced - lap.end });
  }
  if (anchors.length === 0) return;
  // No shift at lights out or the flag, ramping to the first and from the last crossing, so the
  // pinned stretch joins the rest without a jump.
  anchors.unshift({ time: replay.lightsOut, shift: 0 });
  anchors.push({ time: replay.raceFinish, shift: 0 });
  const original = timeline.slice();
  const from = Math.ceil(anchors[0].time / frameSeconds);
  const to = Math.floor(anchors[anchors.length - 1].time / frameSeconds);
  let next = 1;
  for (let frame = from; frame <= to; frame++) {
    const seconds = frame * frameSeconds;
    while (next < anchors.length - 1 && anchors[next].time < seconds) next++;
    const [a, b] = [anchors[next - 1], anchors[next]];
    const share = (seconds - a.time) / (b.time - a.time);
    // Read the original timeline as much later (or earlier) as the trace was off here.
    const at = (seconds + a.shift + (b.shift - a.shift) * share) / frameSeconds;
    const whole = Math.min(Math.max(Math.floor(at), 0), original.length - 2);
    const t = Math.min(Math.max(at - whole, 0), 1);
    timeline[frame] = original[whole] + (original[whole + 1] - original[whole]) * t;
  }
}

function spreadFrozenCatchUps(replay: Replay, driver: DriverReplay, timeline: Float64Array): void {
  const typical = typicalLapSeconds(replay, driver);
  if (!typical) return;
  const fastestPerFrame = replay.frameSeconds / (typical * FASTEST_PACE_SHARE);
  const first = Math.ceil(replay.lightsOut / replay.frameSeconds) + 1;
  const last = Math.min(Math.floor(replay.raceFinish / replay.frameSeconds), timeline.length - 1);
  const step = (frame: number) => timeline[frame] - timeline[frame - 1];
  for (let frame = first; frame <= last; frame++) {
    if (step(frame) <= fastestPerFrame) continue;
    let [from, to] = [frame - 1, frame];
    while (to + 1 <= last && step(to + 1) > fastestPerFrame) to++;
    // Take in the frozen stretches either side, then widen until the average pace is believable.
    while (from > first && timeline[from - 1] === timeline[from]) from--;
    while (to + 1 <= last && timeline[to + 1] === timeline[to]) to++;
    while (to < last && (timeline[to] - timeline[from]) / (to - from) > fastestPerFrame) to++;
    for (let between = from + 1; between < to; between++) {
      timeline[between] = timeline[from] + ((timeline[to] - timeline[from]) * (between - from)) / (to - from);
    }
    frame = to;
  }
}

export function lapsCompletedFromTiming(driver: DriverReplay, seconds: number, fraction: number): number {
  const lap = currentLap(driver, seconds);
  const nextLapStart = driver.laps.find((next) => next.lap === lap.lap + 1)?.start;
  if (fraction > 0.75 && seconds - lap.start < NEAR_LINE_SECONDS) return lap.lap - 2;
  if (fraction < 0.25 && nextLapStart !== undefined && nextLapStart - seconds < NEAR_LINE_SECONDS) return lap.lap;
  return lap.lap - 1;
}

/** A pit-lane starter waits at firstLap minus this: behind the grid (firstLap - 1.1 before its readings start), same lap. */
const PIT_LANE_START_BEHIND = 1.15;

/** Progress for a car that didn't start: behind the whole grid (which sits at firstLap - 1.1). */
const DID_NOT_START_PROGRESS = -5;

/** A tiny penalty per grid slot so cars at exactly the same spot keep their grid order. */
function gridTieBreak(driver: DriverReplay): number {
  return (driver.gridPosition ?? 99) * 1e-6;
}

/**
 * Laps completed so far, from where a car is first seen: cars on the grid sit just behind
 * the line (high fraction) and haven't started the first racing lap yet; a car first seen
 * past the line (low fraction) has.
 */
export function lapsCompletedAtFirstSight(firstLap: number, fraction: number): number {
  return fraction > 0.5 ? firstLap - 2 : firstLap - 1;
}

/**
 * When a car crossed the line between the previous frame and `frame`, to a fraction of a
 * frame: how far it was from the line on each side tells how far through the frame it crossed.
 */
export function lineCrossingTime(frame: number, previousFraction: number, fraction: number, frameSeconds: number): number {
  const toLine = 1 - previousFraction;
  const share = toLine / (toLine + fraction || 1);
  return (frame - 1 + share) * frameSeconds;
}

/** +1 when a car crosses the line going forward (fraction wraps from near 1 to near 0), -1 back. */
export function lineCrossings(previousFraction: number, fraction: number): number {
  const change = fraction - previousFraction;
  if (change < -0.5) return 1;
  if (change > 0.5) return -1;
  return 0;
}

/**
 * Progress taken off per place in the crossing order, so finishers keep the order they
 * crossed the line (22 places x 1e-3 = 0.022 laps). It must be far bigger than the grid
 * tie-break (1e-6 per grid slot).
 */
const FINISH_ORDER_PER_PLACE = 1e-3;

/**
 * Work out every driver's progress (laps completed + fraction of the current lap) at every
 * frame, once, when the replay loads. Laps are counted from the position data alone, each
 * time the car crosses the line, so the lap timing's clock offset can't throw it off.
 * Progress never goes backwards, which keeps gaps steady and lets them be found by binary
 * search. Frames without a position fix carry the last known progress.
 */
/**
 * Each finisher's place in the order they actually crossed the line, from the official
 * timing: lead-lap cars by their gap with any post-race penalty taken back off, then lapped
 * cars in official order. Timing is exact to a thousandth, so it settles close finishes the
 * half-second position frames can't.
 */
export function crossingOrder(results: RaceResult[]): Map<string, number> {
  const finishers = results.filter((r) => FINISHED_STATUSES.has(r.status));
  const winnerLaps = results[0]?.lapsCompleted ?? 0;
  const crossedAt = (r: RaceResult) => (r.gapSeconds ?? 0) - (r.timePenaltySeconds ?? 0);
  const leadLap = finishers.filter((r) => r.lapsCompleted === winnerLaps).sort((a, b) => crossedAt(a) - crossedAt(b));
  const lapped = finishers.filter((r) => r.lapsCompleted < winnerLaps);
  return new Map([...leadLap, ...lapped].map((r, rank) => [r.number, rank]));
}

export function buildProgressTimeline(
  replay: Replay,
  positions: TrackPositions[] = buildTrackPositions(replay),
  /**
   * `pinToCrossings: false` leaves each car's progress where its readings put it at the line: the
   * new solver pins it to official timing near each crossing only (src/solver/sharedPlace.ts).
   */
  { pinToCrossings = true }: { pinToCrossings?: boolean } = {},
): ProgressTimeline {
  const finishRank = crossingOrder(replay.results);
  const winnerLaps = replay.results[0]?.lapsCompleted ?? 0;
  /**
   * Where a finisher settles once the race is over. Lead-lap cars keep the order they crossed the line
   * (timing settles close finishes); a lapped car is placed by the official classification, among the
   * cars that retired on its lap, since the classification orders them all by laps and then time
   * (Schumacher's Gearbox retirement sat between two lapped finishers, Imola 2021).
   */
  const settledProgress = (result: RaceResult | undefined, laps: number, rank: number) =>
    result && result.lapsCompleted < winnerLaps ? laps + 0.4 - result.position * FINISH_ORDER_PER_PLACE : laps + 0.5 - rank * FINISH_ORDER_PER_PLACE;
  return replay.drivers.map((driver, driverIndex) => {
    const timeline = new Float64Array(replay.frameCount);
    // A car that didn't start stays behind everyone all race, in the official order.
    const result = replay.results.find((r) => r.number === driver.number);
    if (result?.status === "Did not start") return timeline.fill(DID_NOT_START_PROGRESS - result.position * 1e-6);
    // Before the first fix: hold the car just behind the line, in grid order.
    let last = replay.firstLap - 1.1 - gridTieBreak(driver);
    let lapsCompleted: number | null = null;
    let previousFraction = 0;
    let lastFixFrame = -1;
    // After the chequered flag, each car's position is fixed the moment it crosses the line.
    let finished = false;
    let finishedAtFrame: number | null = null;
    // Pit-lane starters sit at the pit exit (past the line) but start behind the whole grid.
    const leavesPitLaneAt = driver.pitLaneStart ? (driver.pitStops[0]?.exit ?? 0) : 0;
    for (let frame = 0; frame < replay.frameCount; frame++) {
      if (frame * replay.frameSeconds < leavesPitLaneAt) {
        // Just behind the grid, on the same lap: a whole lap back (as before) left a lap to make up
        // on release, and catching it up at a believable pace took minutes (Pérez, Budapest 2026).
        timeline[frame] = replay.firstLap - PIT_LANE_START_BEHIND - gridTieBreak(driver);
        last = timeline[frame];
        continue;
      }
      const fraction = positions[driverIndex].fraction[frame];
      if (!finished && !Number.isNaN(fraction)) {
        // After a gap in the position data a line crossing may have been missed, so take the
        // lap count from the lap timing instead of counting crossings.
        const seconds = frame * replay.frameSeconds;
        const afterGap = lastFixFrame >= 0 && (frame - lastFixFrame) * replay.frameSeconds > RESYNC_AFTER_GAP_SECONDS;
        lastFixFrame = frame;
        const crossed: number = lapsCompleted === null || afterGap ? 0 : lineCrossings(previousFraction, fraction);
        const completed: number =
          lapsCompletedFromOfficialTiming(replay, driver, seconds, fraction) ??
          (lapsCompleted === null
            ? lapsCompletedAtFirstSight(replay.firstLap, fraction)
            : afterGap
              ? Math.max(lapsCompleted, lapsCompletedFromTiming(driver, seconds, fraction))
              : lapsCompleted + crossed);
        lapsCompleted = completed;
        const crossedAt = lineCrossingTime(frame, previousFraction, fraction, replay.frameSeconds);
        previousFraction = fraction;
        if (crossed > 0 && crossedAt >= replay.raceFinish - replay.frameSeconds) {
          // Finished: half a lap past the line, less a little per place in the official
          // crossing order, so finishers on the same lap keep the order they crossed the line.
          finished = true;
          finishedAtFrame = frame;
          const rank = finishRank.get(driver.number) ?? finishRank.size;
          last = Math.max(last, settledProgress(result, completed, rank));
        } else {
          last = Math.max(last, completed + fraction);
        }
      }
      timeline[frame] = last;
    }
    // A car that retired into the pit lane completes its last lap at the pit lane timing
    // line, which its position data (stopping in the garage) never reaches. Once the race
    // is over, give it the official lap count.
    // A finisher whose last crossing was lost in a data gap, or whose count is off by one at
    // the flag, settles on its official laps and crossing order once it has finished (or at
    // the very end, if its finish was never seen).
    const rank = finishRank.get(driver.number);
    if (result && rank !== undefined) {
      const official = settledProgress(result, result.lapsCompleted, rank);
      const fromFrame = finishedAtFrame ?? replay.frameCount - 1;
      if (finishedAtFrame === null || Math.floor(timeline[fromFrame]) !== result.lapsCompleted) {
        timeline.fill(official, fromFrame);
      }
    }
    bridgeShortGaps(replay, positions[driverIndex].fraction, timeline);
    evenOutPitStops(replay, driver, timeline);
    spreadFrozenCatchUps(replay, driver, timeline);
    if (pinToCrossings) pinToOfficialCrossings(replay, driver, timeline);
    // Retirements can also be off by a lap around the start or a stop on track. Once the race is
    // over, a car that didn't finish shows exactly its official laps, in official order.
    if (result && !FINISHED_STATUSES.has(result.status)) {
      const fromFrame = Math.min(Math.ceil(replay.raceFinish / replay.frameSeconds), replay.frameCount);
      // Just above the lap count (so it reads as those laps), but below a finisher's +0.5.
      timeline.fill(result.lapsCompleted + 0.4 - result.position * FINISH_ORDER_PER_PLACE, fromFrame);
    }
    return timeline;
  });
}

/**
 * Seconds since the car ahead (with timeline `ahead`) was where this car is now. If that was before
 * `raceStartFrame` (lights out), nobody had raced yet, so the gap is 0: otherwise grid cars read as
 * seconds behind (+7.2 at lights out; Montréal 2025's back rows still rolling into their slots).
 */
export function secondsBehind(ahead: Float64Array, progress: number, frame: number, frameSeconds: number, raceStartFrame = 0): number {
  let [low, high] = [0, Math.floor(frame)];
  if (ahead[high] < progress) return 0;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (ahead[middle] >= progress) high = middle;
    else low = middle + 1;
  }
  if (low <= raceStartFrame) return 0;
  // Blend between frames for sub-frame precision.
  const previous = Math.max(low - 1, 0);
  const span = ahead[low] - ahead[previous];
  const blend = span > 0 ? (progress - ahead[previous]) / span : 1;
  return Math.max(frame - (previous + blend), 0) * frameSeconds;
}

function gapBetween(
  timeline: ProgressTimeline,
  aheadIndex: number,
  progress: number,
  frame: number,
  frameSeconds: number,
  raceStartFrame: number,
): Gap {
  const lapsDown = Math.floor(timeline[aheadIndex][Math.floor(frame)] - progress);
  if (lapsDown >= 1) return { laps: lapsDown };
  return { seconds: secondsBehind(timeline[aheadIndex], progress, frame, frameSeconds, raceStartFrame) };
}

/**
 * When a car that starts from the pit lane is released: the end of the pit-lane spell it's in at
 * lights out (whether or not the data flags it as a pit-lane starter), or null for a grid starter.
 */
export function pitLaneRelease(replay: Replay, driver: DriverReplay): number | null {
  return driver.pitStops.find((stop) => stop.entry <= replay.lightsOut && stop.exit > replay.lightsOut)?.exit ?? null;
}

/**
 * A stop measured shorter than this (seconds stationary) was under-measured by the speed trace
 * (the fastest real stop ever is 1.80 s, McLaren, Qatar 2023), so no time is shown for it.
 */
export const MIN_REAL_STOP_SECONDS = 1.5;

/** A stop at least this long (seconds) is time in the garage (repairs), shown in minutes. */
export const GARAGE_STOP_SECONDS = 60;

/** A garage stay as minutes and seconds, e.g. "15:24". */
export function garageTime(seconds: number): string {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** The tower keeps grid order for this long after lights out (seconds). */
const GRID_ORDER_SECONDS = 15;

/**
 * Every driver at `seconds` into the replay, leader first, with gaps. `outOfRace`: the cars out of
 * the race now by their retirement (retirements.ts outOfRaceTags), which includes cars that retired
 * into the pits and so never read RETIRED.
 */
export function standingsAt(
  replay: Replay,
  timeline: ProgressTimeline,
  conditions: CarCondition[][],
  seconds: number,
  outOfRace: ReadonlySet<string> = new Set(),
): Standing[] {
  const frame = frameAt(replay, seconds);
  const before = Math.floor(frame);
  const after = Math.min(before + 1, replay.frameCount - 1);
  const blend = frame - before;
  const beforeLightsOut = seconds < replay.lightsOut;
  // In the first seconds off the line the feed is at its least reliable (pit-lane readings beside
  // the grid, gaps) and nobody has passed anyone yet, so the grid order stands.
  const gridOrder = seconds < replay.lightsOut + GRID_ORDER_SECONDS;

  const rows = replay.drivers.map((driver, index) => ({
    index,
    driver,
    lap: currentLap(driver, seconds),
    position: positionAt(replay, driver, seconds),
    inPitLane: inPitLane(driver, seconds),
    estimated: driver.estimated?.[Math.round(frame)] === 1,
    pitPhase: pitPhase(driver, seconds, replay.lightsOut),
    condition: conditions[index][Math.round(frame)],
    progress: timeline[index][before] + (timeline[index][after] - timeline[index][before]) * blend,
  }));
  // While the race runs, cars out of it drop behind every car still racing, as on the official
  // timing screen, so no running car's interval is measured to a retired one (Albon "+7 Laps" behind
  // Bearman, who had retired into the pits, Barcelona 2026). After the flag every non-finisher is
  // already in its official place, except that a disqualified car goes to the bottom however far it
  // got (Russell won Spa 2024 on the road).
  const racing = seconds < replay.raceFinish;
  const disqualified = new Set(replay.results.filter((r) => r.status === "Disqualified").map((r) => r.number));
  const out = (row: (typeof rows)[number]) =>
    (racing ? row.condition === "RETIRED" || outOfRace.has(row.driver.number) : disqualified.has(row.driver.number)) ? 1 : 0;
  // A pit-lane starter is behind the whole grid until it leaves the pit lane, even though the pit
  // exit is further round the lap than the grid (Pérez at Zandvoort read as leading at lights out).
  const waiting = (row: (typeof rows)[number]) => (seconds < (pitLaneRelease(replay, row.driver) ?? -Infinity) ? 1 : 0);
  rows.sort((a, b) =>
    beforeLightsOut
      ? (a.driver.gridPosition ?? 99) - (b.driver.gridPosition ?? 99)
      : gridOrder
      ? out(a) - out(b) || waiting(a) - waiting(b) || (a.driver.gridPosition ?? 99) - (b.driver.gridPosition ?? 99)
      : out(a) - out(b) || waiting(a) - waiting(b) || b.progress - gridTieBreak(b.driver) - (a.progress - gridTieBreak(a.driver)),
  );

  const raceStartFrame = Math.round(replay.lightsOut / replay.frameSeconds);
  return rows.map(({ index: _index, ...row }, place) => {
    // A pit-lane starter waiting to be released has no gap yet (not "+1 lap" to the grid).
    if (place === 0 || beforeLightsOut || waiting(rows[place])) return row;
    return {
      ...row,
      gapToLeader: gapBetween(timeline, rows[0].index, row.progress, frame, replay.frameSeconds, raceStartFrame),
      interval: gapBetween(timeline, rows[place - 1].index, row.progress, frame, replay.frameSeconds, raceStartFrame),
    };
  });
}

export function replayDuration(replay: Replay): number {
  return (replay.frameCount - 1) * replay.frameSeconds;
}
