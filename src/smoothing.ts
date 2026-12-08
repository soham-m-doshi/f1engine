// Keeping the replay smooth where the position data isn't: tiny loops in the traced track,
// gaps where a car has no position, positions that jump backwards, and readings that arrive
// unevenly in time. Incidents (stopped, off track) are worked out from the raw data before any
// of this, so estimates can't create or hide them.
import {
  blendOnTrack,
  inPitLane,
  leavesTrack,
  type DriverReplay,
  type Point,
  type ProgressTimeline,
  type Replay,
  type TrackPositions,
} from "./replayData";

/** A loop in the outline spanning at most this many points is tracing noise, not a crossover. */
const MAX_LOOP_POINTS = 6;
/** Gaps in a racing car's position data up to this long are filled with estimates. */
const MAX_FILL_SECONDS = 30;
/** A car shown even this far behind its own progress (in laps, ~2-3 m, under a pixel) has jumped backwards. */
const BACKWARDS_LAPS = 0.0005;
/**
 * Position readings arrive a little unevenly in time, so a car at a steady 330 km/h appears to
 * move at 430 then 260 km/h on alternate frames: it surges and hesitates. Each pass averages a
 * frame with its neighbours (1-2-1); two passes even it out over about two seconds while cutting
 * a tight hairpin by at most a pixel or so on the map.
 */
const EVEN_OUT_PASSES = 2;

function segmentsCross([a, b]: [Point, Point], [c, d]: [Point, Point]): boolean {
  const orient = (p: Point, q: Point, r: Point) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return orient(a, b, c) !== orient(a, b, d) && orient(c, d, a) !== orient(c, d, b);
}

function segment(outline: Point[], i: number): [Point, Point] {
  return [outline[i], outline[(i + 1) % outline.length]];
}

/**
 * The outline without tiny loops: where it crosses itself within a few points (the traced
 * line zig-zagging, as at Shanghai), the points in between are dropped. Points listed in
 * `keep` (the finish and sector lines) are never dropped. `heights` stays lined up.
 */
export function removeTinyLoops(
  outline: Point[],
  heights: number[] | undefined,
  keep: Point[],
): { outline: Point[]; heights: number[] | undefined } {
  const kept = (point: Point) => keep.some(([x, y]) => x === point[0] && y === point[1]);
  let points = [...outline];
  let levels = heights ? [...heights] : undefined;
  for (let changed = true; changed; ) {
    changed = false;
    search: for (let i = 0; i < points.length; i++) {
      for (let span = 2; span <= MAX_LOOP_POINTS; span++) {
        const j = i + span;
        if (j >= points.length) break;
        if (!segmentsCross(segment(points, i), segment(points, j))) continue;
        const removed = points.slice(i + 1, j + 1);
        if (removed.some(kept)) continue;
        points = [...points.slice(0, i + 1), ...points.slice(j + 1)];
        levels = levels && [...levels.slice(0, i + 1), ...levels.slice(j + 1)];
        changed = true;
        break search;
      }
    }
  }
  return { outline: points, heights: levels };
}

/** Where the track crosses itself (a bridge over another part of it), by outline index. */
export interface Crossing {
  /** The segment that passes over (higher), and the one underneath. */
  upper: number;
  lower: number;
}

/**
 * Places where the track crosses itself, like Suzuka's figure-of-eight bridge. Which road is on
 * top comes from the outline's heights; without heights, the later part of the lap is drawn on top.
 */
export function findCrossings(outline: Point[], heights?: number[]): Crossing[] {
  const crossings: Crossing[] = [];
  for (let i = 0; i < outline.length; i++) {
    for (let j = i + MAX_LOOP_POINTS + 1; j < outline.length; j++) {
      if ((j + 1) % outline.length === i || j - i > outline.length - MAX_LOOP_POINTS - 1) continue;
      if (!segmentsCross(segment(outline, i), segment(outline, j))) continue;
      const jHigher = heights ? heights[j] >= heights[i] : true;
      crossings.push(jHigher ? { upper: j, lower: i } : { upper: i, lower: j });
    }
  }
  return crossings;
}

/** Two stretches of the lap this close (1/10 m) and running in line are side by side. */
const SIDE_BY_SIDE_DISTANCE = 160;
/** ...when they're at least this many outline points apart along the lap. */
const SIDE_BY_SIDE_MIN_APART = 15;
/** ...and stay side by side for at least this many points. */
const SIDE_BY_SIDE_MIN_RUN = 4;
/** |cos| of the angle between the two stretches' directions above which they count as in line. */
const IN_LINE_COS = 0.85;

/**
 * For each outline point, the point on another part of the lap running side by side with it a
 * few metres away (Baku's divided boulevard: Turns 2-3 go one way, the run to the line comes back
 * the other), or null. The map pushes such stretches apart so they read as two roads.
 */
export function sideBySidePartners(outline: Point[]): (number | null)[] {
  const length = outline.length;
  const direction = (i: number): Point => {
    const [a, b] = [outline[i], outline[(i + 1) % length]];
    const size = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / size, (b[1] - a[1]) / size];
  };
  const partners: (number | null)[] = outline.map((a, i) => {
    let nearest: number | null = null;
    let nearestDistance = SIDE_BY_SIDE_DISTANCE;
    for (let j = 0; j < length; j++) {
      const apart = Math.min((i - j + length) % length, (j - i + length) % length);
      if (apart < SIDE_BY_SIDE_MIN_APART) continue;
      const distance = Math.hypot(a[0] - outline[j][0], a[1] - outline[j][1]);
      if (distance > nearestDistance) continue;
      const [di, dj] = [direction(i), direction(j)];
      if (Math.abs(di[0] * dj[0] + di[1] * dj[1]) < IN_LINE_COS) continue;
      [nearest, nearestDistance] = [j, distance];
    }
    return nearest;
  });
  // Drop brief brushes: only runs of SIDE_BY_SIDE_MIN_RUN points or more count.
  for (let i = 0; i < length; i++) {
    if (partners[i] === null || partners[(i - 1 + length) % length] !== null) continue;
    let run = 0;
    while (run < length && partners[(i + run) % length] !== null) run++;
    if (run < SIDE_BY_SIDE_MIN_RUN) for (let k = 0; k < run; k++) partners[(i + k) % length] = null;
  }
  return partners;
}

/** The point `fraction` (0-1) of the way round the outline. */
export function pointAtFraction(outline: Point[], fraction: number): Point {
  const wrapped = ((fraction % 1) + 1) % 1;
  const exact = wrapped * outline.length;
  const index = Math.floor(exact) % outline.length;
  const t = exact - Math.floor(exact);
  const [a, b] = [outline[index], outline[(index + 1) % outline.length]];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/**
 * Fill in each car's display position where its data is missing or jumps backwards, and mark
 * those frames as estimated. A gap of up to MAX_FILL_SECONDS between two real positions is
 * bridged by moving the car along the track at a steady pace; a position behind the car's own
 * progress is replaced by the point on track at that progress. Changes `replay` (the drivers'
 * x / y and `estimated`) and `timeline` (progress through filled gaps) in place.
 */
export function smoothDisplayPositions(replay: Replay, positions: TrackPositions[], timeline: ProgressTimeline): void {
  const outline = replay.track.outline;
  const maxFillFrames = Math.round(MAX_FILL_SECONDS / replay.frameSeconds);
  const raceLaps = replay.results[0]?.lapsCompleted ?? Infinity;

  replay.drivers.forEach((driver, index) => {
    const fraction = positions[index].fraction;
    const progress = timeline[index];
    const estimated = new Uint8Array(replay.frameCount);
    const racing = (frame: number) => {
      const seconds = frame * replay.frameSeconds;
      // Once a car has finished, its progress only orders the finishers: it is no place on the track
      // (the winner was thrown half a lap across the map at the flag).
      return seconds >= replay.lightsOut && seconds < replay.raceFinish && progress[frame] < raceLaps && !inPitLane(driver, seconds);
    };
    const place = (frame: number, laps: number) => {
      const [x, y] = pointAtFraction(outline, laps);
      driver.x[frame] = Math.round(x);
      driver.y[frame] = Math.round(y);
      estimated[frame] = 1;
    };

    for (let frame = 0; frame < replay.frameCount; frame++) {
      if (!racing(frame)) continue;
      if (Number.isNaN(fraction[frame])) {
        // A gap: find where it ends, and bridge it if it's short and the car reappears.
        let end = frame;
        while (end < replay.frameCount && Number.isNaN(fraction[end])) end++;
        const before = frame - 1;
        if (before >= 0 && end < replay.frameCount && end - frame <= maxFillFrames && !Number.isNaN(fraction[before])) {
          for (let gapFrame = frame; gapFrame < end; gapFrame++) {
            if (!racing(gapFrame)) continue;
            const share = (gapFrame - before) / (end - before);
            const laps = progress[before] + (progress[end] - progress[before]) * share;
            progress[gapFrame] = laps;
            place(gapFrame, laps);
          }
        }
        frame = end - 1;
        continue;
      }
      // A position behind the car's own progress has jumped backwards: show it at its progress.
      const lapPart = ((progress[frame] % 1) + 1) % 1;
      let behind = lapPart - fraction[frame];
      if (behind > 0.5) behind -= 1;
      if (behind < -0.5) behind += 1;
      if (behind > BACKWARDS_LAPS) place(frame, progress[frame]);
    }
    for (const [frame, x, y] of driver.drawnOnTrack ?? []) {
      if (racing(frame) && !estimated[frame]) [driver.x[frame], driver.y[frame]] = [x, y];
    }
    evenOutJitter(driver, racing, outline);
    driver.estimated = estimated;
  });
}

/** Average each racing frame's position with its neighbours (1-2-1), `EVEN_OUT_PASSES` times. */
export function evenOutJitter(driver: DriverReplay, racing: (frame: number) => boolean, outline: Point[]): void {
  for (let pass = 0; pass < EVEN_OUT_PASSES; pass++) {
    const [xs, ys] = [[...driver.x], [...driver.y]];
    for (let frame = 1; frame < xs.length - 1; frame++) {
      const [before, here, after] = [frame - 1, frame, frame + 1];
      if (!racing(before) || !racing(here) || !racing(after)) continue;
      if (xs[before] === null || xs[here] === null || xs[after] === null) continue;
      const at = (f: number): Point => [xs[f]!, ys[f]!];
      let [x, y]: Point = [(xs[before]! + 2 * xs[here]! + xs[after]!) / 4, (ys[before]! + 2 * ys[here]! + ys[after]!) / 4];
      // Across a bend or a skip in the feed, the plain average leaves the track: average along it.
      if (leavesTrack(outline, [x, y]) && !leavesTrack(outline, at(here))) {
        [x, y] = blendOnTrack(outline, blendOnTrack(outline, at(before), at(after), 0.5), at(here), 0.5);
      }
      driver.x[here] = Math.round(x);
      driver.y[here] = Math.round(y);
    }
  }
}
