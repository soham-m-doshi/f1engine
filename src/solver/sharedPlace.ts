// One place per car over time that both the map and the timing tower read, so they never disagree
// (Soham, 2026-11-29). Where the position feed contradicts official timing, timing wins for both, and a
// car drawn away from its reading is drawn see-through. Used for races with pit windows from the new
// solver; the current chain (the tower's progress timeline and the map's own drawing, ?solver=old) is
// untouched.
//
// - On track: the car's progress is its readings' progress, moved in time near each official line
//   crossing just enough to cross the line when timing says, by at most PIN_RATE seconds a second.
//   It is drawn no faster than the solver's top speed: a skip in the readings is spread over the frames
//   around it.
// - In a pit window the new solver drew: the solver's distance along its path, as a place round the lap,
//   held at the line until official timing has the car cross it there.
// - Drawn by the current chain (the tower reads the readings' progress, unmoved): the start while the
//   tower keeps grid order, a pit-lane starter's wait, a stop the solver didn't draw, a car's cool-down
//   lap after its chequered flag, and a car once the race is over and it drops to its official laps
//   (disqualified after the flag). The map blends between the two over HANDOVER_SECONDS either side.
import {
  buildProgressTimeline,
  MAX_CROSSING_SHIFT_SECONDS,
  nearestOnPolyline,
  pitLaneRelease,
  type Point,
  type ProgressTimeline,
  type Replay,
  type TrackPositions,
} from "../replayData";
import { TRACK_MAX_KMH } from "./estimate";
import { pathLapPlaces } from "./routeGraph";
import type { SolvedStop } from "./types";

/** The tower keeps grid order this long after lights out (standingsAt), so the map does too. */
const GRID_ORDER_SECONDS = 15;
/**
 * A car is moved in time by at most this many seconds a second to meet an official crossing: it is
 * drawn at most 10% faster or slower than its readings, for 10 s per second the feed is out.
 */
export const PIN_RATE = 0.1;
/** The current chain draws a stop it alone solves from its pit entry to this long after its exit (its lane blend's longest). */
const UNSOLVED_STOP_AFTER_SECONDS = 9;
const UNSOLVED_STOP_BEFORE_SECONDS = 1;
/** A pit-lane starter eases from its queue onto the track for this long after its release (trackView). */
const PIT_LANE_RELEASE_SECONDS = 3;
/**
 * A car drawn further than this (m) along the track from its reading is drawn see-through: a dot is
 * about 20 m across on a 900 px map, so half a dot is where the difference starts to show.
 */
export const SEE_THROUGH_METRES = 10;
/** A reading this many frames either side stands in for a missing one (a second at 0.5 s frames). */
const READING_REACH_FRAMES = 2;
/** The reading's place beside the track is kept fully within this distance (m) of it, and faded out by... */
const SIDE_KEPT_METRES = 5;
/** ...this many metres further on, so a car drawn away from its reading runs down the middle of the track. */
const SIDE_FADE_METRES = 20;
/** See-through and solid spells shorter than this many frames are absorbed, so a dot doesn't flicker. */
const MIN_SPELL_FRAMES = 3;
/** A car eases from beside the track onto its centre line over this long (s) before a solved window, and back after. */
const SIDE_TO_WINDOW_SECONDS = 2;
/** Where the current chain takes over a car (or hands it back), the two drawings are blended over this long (s) either side. */
const HANDOVER_SECONDS = 2;
/** Passes of 1-2-1 averaging over the readings' progress, as the display positions get (smoothing.ts). */
const EVEN_OUT_PASSES = 2;
/** Progress this much lower (laps) than a frame before is a step back (src/pitCrossings.test.ts's tolerance). */
const STEP_BACK_LAPS = 0.001;
/** A pit-lane starter's progress has caught up with its readings once within this much (laps, about 10 m). */
const CAUGHT_UP_LAPS = 0.002;
/** The timeline is looked for meeting a car's readings this long (s) after the start. */
const CATCH_UP_SEARCH_SECONDS = 60;
/** Before its official crossing, a car in a solved window is held this short of the line (laps, a few mm). */
const CROSSING_EPSILON_LAPS = 1e-6;
/** An outline point where the line turns by more than this (150°) doubles back on itself. */
const DOUBLES_BACK_RADIANS = (150 * Math.PI) / 180;
/** A step in progress of this much (laps) or more is a lap recount, not a car moving, and isn't spread. */
const LAP_RECOUNT_LAPS = 0.5;
/** A solved window further than this (laps) from the line at an official crossing in it is left alone: something else is wrong. */
const MAX_LANE_CROSSING_LAPS = 0.05;

/** Who draws a car at a frame. */
export const enum Source {
  /** The current chain: the map's own drawing and the old tower progress. */
  CurrentChain = 0,
  /** On track at its shared progress. */
  Track = 1,
  /** A pit window the new solver drew. */
  Solved = 2,
}

export interface SharedCar {
  /**
   * Laps completed plus the share of the lap by distance (the progress timeline counts the share in
   * outline points): between frames the tower and the map then move a car the same way.
   */
  progress: Float64Array;
  source: Uint8Array;
  /** How far left of the track's centre line its reading ran (race units), to draw the car there. */
  side: Float32Array;
  /** Drawn away from its reading (or with none near). */
  estimated: Uint8Array;
}

export interface SharedPlaces {
  /** Every car's progress, for the tower (in replay.drivers order). */
  progress: ProgressTimeline;
  /** The lap's length (m) the progress's shares are of. */
  lapMetres: number;
  /** A share of the lap in outline points as the progress counts it (by distance). */
  shareOfLap(pointsShare: number): number;
  cars: SharedCar[];
  /**
   * Where a car is on track at a replay time (race units) and whether it is drawn see-through; null
   * when a solved window or the current chain draws it then. Within HANDOVER_SECONDS of the current
   * chain taking over (or handing back), `chainShare` (0-1) is how much of the drawing is the chain's.
   */
  trackSpot(driverIndex: number, seconds: number): { spot: Point; estimated: boolean; chainShare: number } | null;
}

/** Metres round the lap at each outline point, the full lap at the end. */
function lapDistances(outline: Point[]): number[] {
  const along = [0];
  for (let i = 1; i <= outline.length; i++) {
    const [a, b] = [outline[i - 1], outline[i % outline.length]];
    along.push(along[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]) / 10);
  }
  return along;
}

/** Metres round the lap (counting on past the line) of laps counted in outline points, and the point at a distance. */
function lapUnits(outline: Point[]) {
  const along = lapDistances(outline);
  const count = outline.length;
  const lap = along[count];
  const toMetres = (laps: number) => {
    const whole = Math.floor(laps);
    const exact = (laps - whole) * count;
    const index = Math.min(Math.floor(exact), count - 1);
    return whole * lap + along[index] + (exact - index) * (along[index + 1] - along[index]);
  };
  // Across the track at each outline point (to its left), turning smoothly from point to point, so a car
  // kept beside the track doesn't step sideways at a corner.
  const normals = outline.map((_, k): Point => {
    const [a, b] = [outline[(k - 1 + count) % count], outline[(k + 1) % count]];
    const size = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / size, (b[0] - a[0]) / size];
  });
  const across = (index: number, t: number): Point => {
    const [m, n] = [normals[index], normals[(index + 1) % count]];
    const [x, y] = [m[0] + (n[0] - m[0]) * t, m[1] + (n[1] - m[1]) * t];
    const size = Math.hypot(x, y) || 1;
    return [x / size, y / size];
  };
  // Drawn along: an outline point the line doubles back at (a spike in the trace: Paul Ricard 2022 has
  // one 8 m long) is put on the way from the point before to the one after, so a car never runs backwards.
  const drawnOutline = outline.map((point, k): Point => {
    const [before, after] = [outline[(k - 1 + count) % count], outline[(k + 1) % count]];
    const [inX, inY, outX, outY] = [point[0] - before[0], point[1] - before[1], after[0] - point[0], after[1] - point[1]];
    const turn = Math.acos(Math.min(Math.max((inX * outX + inY * outY) / (Math.hypot(inX, inY) * Math.hypot(outX, outY) || 1), -1), 1));
    if (turn < DOUBLES_BACK_RADIANS || k === 0) return point;
    const share = (along[k] - along[k - 1]) / (along[k + 1] - along[k - 1] || 1);
    return [before[0] + (after[0] - before[0]) * share, before[1] + (after[1] - before[1]) * share];
  });
  /** The point `metres` round the lap, `side` (race units) to the left of the track's centre line. */
  const pointAtMetres = (metres: number, side = 0): Point => {
    const into = ((metres % lap) + lap) % lap;
    let [low, high] = [0, count - 1];
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (along[middle] <= into) low = middle;
      else high = middle - 1;
    }
    const t = Math.min(Math.max((into - along[low]) / (along[low + 1] - along[low] || 1), 0), 1);
    const [a, b] = [drawnOutline[low], drawnOutline[(low + 1) % count]];
    const [nx, ny] = side ? across(low, t) : [0, 0];
    return [a[0] + (b[0] - a[0]) * t + nx * side, a[1] + (b[1] - a[1]) * t + ny * side];
  };
  /** How far (race units) to the left of the track's centre line a point is, beside outline segment `index` at `t`. */
  const sideOf = (point: Point, index: number, t: number): number => {
    const [a, b] = [drawnOutline[index], drawnOutline[(index + 1) % count]];
    const [nx, ny] = across(index, t);
    return (point[0] - (a[0] + (b[0] - a[0]) * t)) * nx + (point[1] - (a[1] + (b[1] - a[1]) * t)) * ny;
  };
  return { lap, toMetres, pointAtMetres, sideOf };
}

/** A timeline's value at a time between frames (clamped to its ends). */
function valueAt(timeline: Float64Array, seconds: number, frameSeconds: number): number {
  const exact = Math.min(Math.max(seconds / frameSeconds, 0), timeline.length - 1);
  const before = Math.floor(exact);
  const after = Math.min(before + 1, timeline.length - 1);
  return timeline[before] + (timeline[after] - timeline[before]) * (exact - before);
}

/** When a timeline first reaches `progress`, searching from frame `from`; null if it never does before `last`. */
function reaches(timeline: Float64Array, progress: number, from: number, last: number, frameSeconds: number): number | null {
  for (let frame = Math.max(from, 1); frame <= last; frame++) {
    if (timeline[frame] >= progress && timeline[frame - 1] < progress) {
      const span = timeline[frame] - timeline[frame - 1];
      return (frame - 1 + (progress - timeline[frame - 1]) / span) * frameSeconds;
    }
  }
  return null;
}

/**
 * How far in time to move a car's progress at each frame: each anchor's shift exactly at its time, and
 * otherwise as near to none as changing by at most PIN_RATE a second allows (straight between two
 * anchors too far apart in shift for that).
 */
export function shiftsBetween(anchors: { time: number; shift: number }[], frameCount: number, frameSeconds: number): Float64Array {
  const shifts = new Float64Array(frameCount);
  if (!anchors.length) return shifts;
  const sorted = [...anchors].sort((a, b) => a.time - b.time);
  let next = 0;
  for (let frame = 0; frame < frameCount; frame++) {
    const t = frame * frameSeconds;
    while (next < sorted.length && sorted[next].time < t) next++;
    const [before, after] = [sorted[next - 1], sorted[next]];
    const fromBefore = before ? { low: before.shift - PIN_RATE * (t - before.time), high: before.shift + PIN_RATE * (t - before.time) } : null;
    const fromAfter = after ? { low: after.shift - PIN_RATE * (after.time - t), high: after.shift + PIN_RATE * (after.time - t) } : null;
    const low = Math.max(fromBefore?.low ?? -Infinity, fromAfter?.low ?? -Infinity);
    const high = Math.min(fromBefore?.high ?? Infinity, fromAfter?.high ?? Infinity);
    if (low <= high) shifts[frame] = Math.min(Math.max(0, low), high);
    else shifts[frame] = before!.shift + ((after!.shift - before!.shift) * (t - before!.time)) / (after!.time - before!.time);
  }
  return shifts;
}

/**
 * The first frame (from `from`) at which a progress timeline steps back: where the race is over and a
 * car is set to its official laps (a car disqualified after the flag drops to them); the timeline's
 * length if it never does.
 */
function settledFrame(timeline: Float64Array, from: number): number {
  for (let frame = Math.max(from, 1); frame < timeline.length; frame++) if (timeline[frame] < timeline[frame - 1] - STEP_BACK_LAPS) return frame;
  return timeline.length;
}

/** When a car took the chequered flag, or Infinity if it didn't finish. */
function finishTime(replay: Replay, driver: Replay["drivers"][number]): number {
  const finish = driver.laps.at(-1)?.end;
  return finish != null && finish >= replay.raceFinish - 1 ? finish : Infinity;
}

/**
 * A car from `seconds` on (lights out, or a pit-lane starter's release): where its readings put it. The
 * progress timeline holds a car behind the line (a pit-lane starter behind the grid) until then and
 * spreads the catch-up to its readings over the next seconds, which drew cars over 100 m behind where
 * the current chain hands them over (Hamilton and Ocon, Baku 2024; the grid at 0:15). Its laps are
 * counted back from where the timeline meets the readings; never decreasing, never below the timeline.
 */
function onReadingsFrom(seconds: number, frameSeconds: number, fraction: Float64Array, timeline: Float64Array): void {
  const first = Math.ceil(seconds / frameSeconds);
  const last = Math.min(first + Math.round(CATCH_UP_SEARCH_SECONDS / frameSeconds), timeline.length - 1);
  const lapShare = (value: number) => value - Math.floor(value);
  let met = first;
  while (met <= last && (Number.isNaN(fraction[met]) || Math.abs(lapShare(timeline[met] - fraction[met] + 0.5) - 0.5) > CAUGHT_UP_LAPS)) met++;
  if (met > last) return;
  let laps = Math.round(timeline[met] - fraction[met]);
  let next = fraction[met];
  for (let frame = met - 1; frame >= first; frame--) {
    const reading = fraction[frame];
    if (Number.isNaN(reading)) {
      timeline[frame] = Math.min(timeline[frame + 1], Math.max(timeline[frame], laps + next));
      continue;
    }
    // Crossing the line between this frame and the next: a lap fewer here.
    if (reading > next + 0.5) laps--;
    next = reading;
    timeline[frame] = Math.max(timeline[frame], Math.min(laps + reading, timeline[frame + 1]));
  }
}

/**
 * Every car's readings' progress (the progress timeline left unpinned), its share of the lap counted
 * by distance, and evened out over about two seconds as the display positions are (smoothing.ts):
 * readings arrive unevenly, so a car at a steady speed seems to surge and hesitate.
 */
function readingsProgress(replay: Replay, positions: TrackPositions[], units: ReturnType<typeof lapUnits>): Float64Array[] {
  const { frameSeconds, lightsOut, raceFinish } = replay;
  const unpinned = buildProgressTimeline(replay, positions, { pinToCrossings: false });
  const from = Math.ceil((lightsOut + GRID_ORDER_SECONDS) / frameSeconds);
  return replay.drivers.map((driver, index) => {
    onReadingsFrom(pitLaneRelease(replay, driver) ?? lightsOut, frameSeconds, positions[index].fraction, unpinned[index]);
    const own = Float64Array.from(unpinned[index], (laps) => units.toMetres(laps) / units.lap);
    // A finisher up to its flag (where it settles in its finishing order), anyone else to the race's end,
    // and never across the official laps a disqualified or retired car drops back to at the end.
    const flag = finishTime(replay, driver);
    const to = Math.min(Math.floor((flag === Infinity ? raceFinish : flag) / frameSeconds) - 2, own.length - 2, settledFrame(own, from) - 2);
    for (let pass = 0; pass < EVEN_OUT_PASSES; pass++) {
      const before = own.slice();
      for (let frame = from + 1; frame <= to; frame++) own[frame] = (before[frame - 1] + 2 * before[frame] + before[frame + 1]) / 4;
    }
    return own;
  });
}

/**
 * Where the shared places have a car at a solved window's edges (metres, for the solver): its
 * readings' progress, which no official crossing moves there (an edge is never shifted).
 */
export function sharedEdges({ replay, positions }: { replay: Replay; positions: TrackPositions[] }): {
  edgeSpot: (driverNumber: string, seconds: number) => Point | null;
} {
  const units = lapUnits(replay.track.outline);
  const readings = readingsProgress(replay, positions, units);
  return {
    edgeSpot: (driverNumber, seconds) => {
      const index = replay.drivers.findIndex((driver) => driver.number === driverNumber);
      if (index < 0) return null;
      const [x, y] = units.pointAtMetres(valueAt(readings[index], seconds, replay.frameSeconds) * units.lap);
      return [x / 10, y / 10];
    },
  };
}

/**
 * Spreads any step along a run of on-track frames faster than `capPerFrame` (laps) over the frames
 * around it, keeping where the run starts and ends: readings that skip ahead (a feed glitch, or a lap
 * counted a frame late at the line) would otherwise be drawn faster than any car goes.
 */
function capSpeed(progress: Float64Array, source: Uint8Array, capPerFrame: number): void {
  for (let start = 0; start < progress.length; ) {
    if (source[start] !== Source.Track) {
      start++;
      continue;
    }
    // A run ends where another source draws the car, or at a step of half a lap or more: a lap count
    // corrected from official timing (a car that retired into the pit lane gets its last lap at the end).
    let end = start;
    while (end + 1 < progress.length && source[end + 1] === Source.Track && Math.abs(progress[end + 1] - progress[end]) < LAP_RECOUNT_LAPS) end++;
    // The frame before the run (another source's, or the run's own first) stays where it is.
    const first = Math.max(start - 1, 0);
    for (let frame = first + 1; frame <= end; frame++) {
      if (progress[frame] - progress[frame - 1] <= capPerFrame) continue;
      let [from, to] = [frame - 1, frame];
      // Widen ahead and behind in turn, until the average pace is possible (or the run is used up): the
      // car is drawn as far ahead of its readings before the skip as behind them after it.
      while ((progress[to] - progress[from]) / (to - from) > capPerFrame && (to < end || from > first)) {
        if (to < end && (to - frame <= frame - 1 - from || from <= first)) to++;
        else from--;
      }
      for (let between = from + 1; between < to; between++) {
        progress[between] = progress[from] + ((progress[to] - progress[from]) * (between - from)) / (to - from);
      }
      frame = to;
    }
    start = end + 1;
  }
}

/** Drops spells of 1 (or 0) shorter than MIN_SPELL_FRAMES, so a flag doesn't flicker. */
function steady(flags: Uint8Array): void {
  for (const value of [0, 1]) {
    let start = -1;
    for (let frame = 0; frame <= flags.length; frame++) {
      const inSpell = frame < flags.length && flags[frame] === value;
      if (inSpell && start < 0) start = frame;
      if (!inSpell && start >= 0) {
        // A short spell between two of the other value takes that value.
        if (frame - start < MIN_SPELL_FRAMES && start > 0 && frame < flags.length) flags.fill(1 - value, start, frame);
        start = -1;
      }
    }
  }
}

/**
 * Every car's shared place. `positions` are the cleaned readings' places (before the display smoothing);
 * `replay` holds the display positions (after smoothDisplayPositions), used for where beside the track
 * each car runs.
 */
export function buildSharedPlaces(replay: Replay, positions: TrackPositions[], solved: SolvedStop[]): SharedPlaces {
  const { frameSeconds, frameCount, lightsOut } = replay;
  const outline = replay.track.outline;
  const units = lapUnits(outline);
  const readings = readingsProgress(replay, positions, units);
  const firstShared = Math.ceil((lightsOut + GRID_ORDER_SECONDS) / frameSeconds);
  const lastFrame = frameCount - 1;

  const cars = replay.drivers.map((driver, index): SharedCar => {
    const own = readings[index];
    const source = new Uint8Array(frameCount);
    const progress = Float64Array.from(own);
    const side = new Float32Array(frameCount);
    const estimated = new Uint8Array(frameCount);
    // Spans the current chain keeps, and the solved windows: no shift inside, none at their edges.
    const kept: [number, number][] = [];
    const release = pitLaneRelease(replay, driver);
    if (release !== null) kept.push([0, release + PIT_LANE_RELEASE_SECONDS]);
    const windows = solved.filter((stop) => stop.driver === driver.number && stop.frames.length > 1);
    for (const stop of driver.pitStops) {
      if (stop.entry < lightsOut) continue;
      const window = windows.find((w) => w.entry === stop.entry);
      if (window) kept.push([window.frames[0].time, window.frames[window.frames.length - 1].time]);
      else kept.push([stop.entry - UNSOLVED_STOP_BEFORE_SECONDS, stop.exit + UNSOLVED_STOP_AFTER_SECONDS]);
    }
    const finishedAt = finishTime(replay, driver);
    const isKept = (t: number) => kept.some(([from, to]) => t >= from && t <= to);

    // Anchors: each official crossing outside the kept spans, where the readings cross near it.
    const anchors: { time: number; shift: number }[] = [{ time: lightsOut + GRID_ORDER_SECONDS, shift: 0 }];
    for (const [from, to] of kept) anchors.push({ time: from, shift: 0 }, { time: to, shift: 0 });
    let searchFrom = 0;
    for (const lap of driver.laps) {
      if (lap.end == null || lap.end <= lightsOut + GRID_ORDER_SECONDS) continue;
      const traced = reaches(own, lap.lap, searchFrom, lastFrame, frameSeconds);
      if (traced === null) continue;
      searchFrom = Math.floor(traced / frameSeconds);
      if (isKept(lap.end) || Math.abs(traced - lap.end) > MAX_CROSSING_SHIFT_SECONDS) continue;
      anchors.push({ time: lap.end, shift: traced - lap.end });
    }
    // Once the race is over and the car is set to its official laps, it isn't moved in time.
    const settled = settledFrame(own, firstShared);
    if (settled < frameCount) anchors.push({ time: (settled - 1) * frameSeconds, shift: 0 });
    const shifts = shiftsBetween(anchors, frameCount, frameSeconds);
    let movedTo = -Infinity;
    for (let frame = firstShared; frame < settled; frame++) {
      const t = frame * frameSeconds;
      // Never earlier than the frame before: progress only goes forward.
      movedTo = Math.min(Math.max(t + shifts[frame], movedTo), (settled - 1) * frameSeconds);
      progress[frame] = valueAt(own, movedTo, frameSeconds);
    }

    // The solved windows: the solver's distance along its path as a place round the lap.
    for (const window of windows) {
      const lapPlaces = pathLapPlaces(window.path, outline);
      const placeAt = (s: number) => {
        let i = 1;
        while (i < window.path.along.length - 1 && window.path.along[i] < s) i++;
        const [a, b] = [window.path.along[i - 1], window.path.along[i]];
        const share = Math.min(Math.max((s - a) / (b - a || 1), 0), 1);
        return lapPlaces[i - 1] + (lapPlaces[i] - lapPlaces[i - 1]) * share;
      };
      const firstFrame = Math.round(window.frames[0].time / frameSeconds);
      // The whole laps that put the window's first place nearest the progress it starts from.
      const laps = Math.round(progress[firstFrame] - placeAt(window.frames[0].s) / units.lap);
      window.frames.forEach((solvedFrame, k) => {
        const frame = firstFrame + k;
        if (frame >= frameCount) return;
        progress[frame] = laps + placeAt(solvedFrame.s) / units.lap;
        source[frame] = Source.Solved;
      });
      // An official line crossing in the window is when the tower shows it: the lane's place beside the
      // track is only as good as the lane trace (Monaco 2026's boxes sit a few metres either side of it).
      const [firstTime, lastTime] = [window.frames[0].time, window.frames[window.frames.length - 1].time];
      const lastWindowFrame = Math.min(firstFrame + window.frames.length - 1, lastFrame);
      for (const lap of driver.laps) {
        if (lap.end == null || lap.end < firstTime || lap.end > lastTime) continue;
        if (Math.abs(valueAt(progress, lap.end, frameSeconds) - lap.lap) > MAX_LANE_CROSSING_LAPS) continue;
        for (let frame = firstFrame; frame <= lastWindowFrame; frame++) {
          if (frame * frameSeconds < lap.end) progress[frame] = Math.min(progress[frame], lap.lap - CROSSING_EPSILON_LAPS);
          else progress[frame] = Math.max(progress[frame], lap.lap);
        }
      }
    }

    // On track: drawn at its progress, no faster than a car goes, beside the track where its reading ran.
    for (let frame = firstShared; frame < frameCount; frame++) {
      const t = frame * frameSeconds;
      if (source[frame] !== Source.Solved && !isKept(t) && t < finishedAt - frameSeconds && frame < settled) source[frame] = Source.Track;
    }
    capSpeed(progress, source, (TRACK_MAX_KMH / 3.6) * frameSeconds / units.lap);
    let hint: number | undefined;
    for (let frame = firstShared; frame < frameCount; frame++) {
      if (source[frame] !== Source.Track) continue;
      const [x, y] = [driver.x[frame], driver.y[frame]];
      const drawnAt = progress[frame] * units.lap;
      // The nearest cleaned reading: this frame's, or the closest within a second.
      let readingLaps: number | null = null;
      for (let reach = 0; reach <= READING_REACH_FRAMES && readingLaps === null; reach++) {
        for (const near of [frame - reach, frame + reach]) {
          const fraction = positions[index].fraction[near];
          if (near >= 0 && near < frameCount && !Number.isNaN(fraction)) {
            readingLaps = fraction;
            break;
          }
        }
      }
      const apart =
        readingLaps === null
          ? Infinity
          : Math.abs(((((units.toMetres(readingLaps) - drawnAt) % units.lap) + 1.5 * units.lap) % units.lap) - 0.5 * units.lap);
      estimated[frame] = apart > SEE_THROUGH_METRES ? 1 : 0;
      if (x === null || y === null) continue;
      // Where beside the track the car runs: its display position's distance from the centre line.
      const { index: near, t: along } = nearestOnPolyline(outline, [x, y], true, hint);
      hint = near;
      const keep = Math.min(Math.max(1 - (apart - SIDE_KEPT_METRES) / SIDE_FADE_METRES, 0), 1);
      side[frame] = units.sideOf([x, y], near, along) * keep;
    }
    // A solved window draws the car on the track's centre line: ease onto it, and back off it.
    for (const window of windows) {
      const edges = [window.frames[0].time, window.frames[window.frames.length - 1].time];
      for (const edge of edges) {
        const from = Math.max(Math.ceil((edge - SIDE_TO_WINDOW_SECONDS) / frameSeconds), 0);
        const to = Math.min(Math.floor((edge + SIDE_TO_WINDOW_SECONDS) / frameSeconds), lastFrame);
        for (let frame = from; frame <= to; frame++) {
          if (source[frame] === Source.Track) side[frame] *= Math.abs(frame * frameSeconds - edge) / SIDE_TO_WINDOW_SECONDS;
        }
      }
    }
    steady(estimated);
    return { progress, source, side, estimated };
  });

  const trackSpot: SharedPlaces["trackSpot"] = (driverIndex, seconds) => {
    const car = cars[driverIndex];
    if (!car) return null;
    const exact = Math.min(Math.max(seconds / frameSeconds, 0), lastFrame);
    const before = Math.floor(exact);
    const after = Math.min(before + 1, lastFrame);
    const blend = exact - before;
    const [from, to] = [car.source[before], car.source[after]];
    // Into or out of a solved window, the window's first place is on the track too; next to the
    // current chain's frames, the nearer frame says who draws the car.
    const onTrack = (from === Source.Track && to !== Source.CurrentChain) || (to === Source.Track && from !== Source.CurrentChain) || (blend < 0.5 ? from : to) === Source.Track;
    // Handing over to or from the current chain, the two drawings are blended, half each at the handover.
    let handover = Infinity;
    const reach = Math.ceil(HANDOVER_SECONDS / frameSeconds) + 1;
    for (let k = Math.max(before - reach, 0); k < Math.min(after + reach, lastFrame); k++) {
      const pair = [car.source[k], car.source[k + 1]];
      if (pair.includes(Source.Track) && pair.includes(Source.CurrentChain)) handover = Math.min(handover, Math.abs(seconds - (k + 0.5) * frameSeconds));
    }
    const near = Math.max(1 - handover / HANDOVER_SECONDS, 0) / 2;
    const chainNow = from !== Source.Solved && to !== Source.Solved && !onTrack;
    if (!(onTrack && (from === Source.Track || to === Source.Track)) && !(chainNow && near > 0)) return null;
    const laps = car.progress[before] + (car.progress[after] - car.progress[before]) * blend;
    return {
      spot: units.pointAtMetres(laps * units.lap, car.side[before] + (car.side[after] - car.side[before]) * blend),
      estimated: car.estimated[Math.round(exact)] === 1,
      chainShare: onTrack ? near : 1 - near,
    };
  };
  return {
    progress: cars.map((car) => car.progress),
    lapMetres: units.lap,
    shareOfLap: (pointsShare) => units.toMetres(pointsShare) / units.lap,
    cars,
    trackSpot,
  };
}
