// The pit window estimator (docs/pit-core-architecture.md): the distance s(t) along the window's path
// that best fits the readings while keeping every hard rule. Dynamic programming over a grid of s and
// of the step per frame, first coarse over every place the rules allow, then fine near that answer.
import { observe, type Observation } from "./observations";
import { pointAt, project } from "./routeGraph";
import type { FrameStatus, PitPath, PitWindow, SolvedFrame, SolvePitWindow } from "./types";

/** No car on the track goes faster than this (km/h). */
export const TRACK_MAX_KMH = 370;
/** Allowed above the pit lane limit between the lines (km/h), for the feed's and the limiter's slack. */
export const LANE_TOLERANCE_KMH = 10;
/**
 * Off the lane a car is no faster than it could be after leaving the exit line at the cap, or than
 * lets it brake to the cap by the entry line (m/s², about 1.2 g pulling away and 4 g braking).
 */
export const PULL_AWAY_ACCELERATION = 12;
export const BRAKING_DECELERATION = 40;
/** Official line and box times are met within this many seconds. */
export const EVENT_TOLERANCE_SECONDS = 0.25;
/** Lap ends are met within this: the outline's start is only near the timing line. */
export const LAP_END_TOLERANCE_SECONDS = 0.5;
/** Estimated places may be off by this much (m) on top of the grid's own rounding. */
const PLACE_SLACK_METRES = 1;
/** The window's edges meet the current chain's place within this (m). */
export const EDGE_TOLERANCE_METRES = 2;
/**
 * A reading pulls s with a bounded loss (Geman-McClure) of how far along the path it is from s: about
 * this far (m) it stops pulling harder, so readings far from the answer are outvoted however wrong.
 */
const READING_SCALE_METRES = 8;
/** Readings off the path by this much (m) count half: a reading 60 m to the side is a tenth of one on it. */
const OFF_PATH_SCALE_METRES = 20;
/**
 * A reading further off the path than this (m) doesn't pull at all: at Shanghai 2026's pit entry,
 * readings 50-60 m to the side ran ahead of the car, which then waited at the line for its time.
 */
const OFF_PATH_IGNORED_METRES = 30;
/**
 * A car keeps driving: each frame slower than this costs this much per m/s short. With a recorded
 * stay that holds except within these seconds of it (braking or pulling away); without one, outside
 * the lines, since the car may be standing anywhere between them.
 */
const DRIVING_FLOOR_KMH = 30;
const BELOW_FLOOR_COST = 20;
const NEAR_STAY_SECONDS = 4;
/** Cost of a change of step between frames, per (m per frame)²: a little, so readings decide. */
const ACCELERATION_COST = 0.05;
/** A faint pull towards a racing speed on track and the limit in the lane, so a car with no readings drives on. */
const TRACK_PRIOR_KMH = 200;
const PRIOR_COST = 0.002;
/** A softened rule costs this much per metre it is missed by: far more than any reading. */
const SOFT_COST_PER_METRE = 200;
const COARSE_METRES = 4;
const FINE_METRES = 1;
/** The fine pass searches this far (m) either side of the coarse answer. */
const FINE_BAND_METRES = 24;
/** A reading this close (m) to the answer was used; further, downweighted; beyond the next, rejected. */
const USED_METRES = 12;
const REJECTED_METRES = 40;

/**
 * When the rules contradict each other, they are softened in this order, least trusted first: the
 * current chain's place at the edges, the line places (estimated), the lap ends, then the box place.
 * Never softened: s never decreases, the speed caps, and standing still between box in and box out.
 */
type RuleGroup = "edge" | "line" | "lap" | "box";
const SOFTENING_ORDER: RuleGroup[][] = [[], ["edge"], ["edge", "line"], ["edge", "line", "lap"], ["edge", "line", "lap", "box"]];

/** s at `time` (linear between frames) must be at least, or at most, `place`. */
interface Checkpoint {
  time: number;
  place: number;
  atLeast: boolean;
  group: RuleGroup;
}

interface EdgeRule {
  frame: number;
  place: number;
}

interface Problem {
  path: PitPath;
  observations: Observation[];
  times: number[];
  frameSeconds: number;
  checkpoints: Checkpoint[];
  edges: EdgeRule[];
  /** Times between which the car stands in its box. */
  stay: [number, number] | null;
  /** Between the lines (path metres) the lane cap holds. */
  zone: [number, number];
  laneStepMetres: number;
  trackStepMetres: number;
  limitSpeed: number;
  /** How far each reading is from the nearest place on the path (m). */
  offPath: Float64Array;
  /** Official events, for marking frames as anchored. */
  events: { time: number; group: RuleGroup }[];
}

/** The rules of one window, from its timing and places. */
function buildProblem(window: PitWindow): Problem {
  const { path, places, timing, readings } = window;
  const times = readings.map((reading) => reading.time);
  const frameSeconds = times.length > 1 ? (times[times.length - 1] - times[0]) / (times.length - 1) : 1;
  const [first, last] = [times[0], times[times.length - 1]];
  const checkpoints: Checkpoint[] = [];
  const events: Problem["events"] = [];
  const at = (time: number | null, place: number, group: RuleGroup, tolerance: number) => {
    if (time === null) return;
    events.push({ time, group });
    // Met within the tolerance: not past the place before it, and past it after.
    checkpoints.push({ time: time - tolerance, place, atLeast: false, group }, { time: time + tolerance, place, atLeast: true, group });
  };
  at(timing.lineIn, places.lineIn, "line", EVENT_TOLERANCE_SECONDS);
  at(timing.lineOut, places.lineOut, "line", EVENT_TOLERANCE_SECONDS);
  if (places.finishLine !== null) for (const end of timing.lapEnds) at(end, places.finishLine, "lap", LAP_END_TOLERANCE_SECONDS);
  let stay: [number, number] | null = null;
  if (timing.boxIn !== null && timing.boxOut !== null && timing.boxOut >= timing.boxIn) {
    // At the box by box in, still there at box out; s never decreasing does the rest.
    checkpoints.push(
      { time: timing.boxIn + EVENT_TOLERANCE_SECONDS, place: places.box, atLeast: true, group: "box" },
      { time: timing.boxOut - EVENT_TOLERANCE_SECONDS, place: places.box, atLeast: false, group: "box" },
    );
    events.push({ time: timing.boxIn, group: "box" }, { time: timing.boxOut, group: "box" });
    stay = [timing.boxIn + EVENT_TOLERANCE_SECONDS, timing.boxOut - EVENT_TOLERANCE_SECONDS];
  }
  const edges: EdgeRule[] = [];
  if (window.startS !== null) edges.push({ frame: 0, place: window.startS });
  if (window.endS !== null) edges.push({ frame: times.length - 1, place: window.endS });
  const zone: [number, number] = [Math.min(places.lineIn, places.lineOut), Math.max(places.lineIn, places.lineOut)];
  return {
    path,
    observations: observe(readings),
    times,
    frameSeconds,
    checkpoints: checkpoints.filter((checkpoint) => checkpoint.time >= first && checkpoint.time <= last),
    edges,
    stay,
    zone,
    // Whole fine cells, so that both passes keep exactly the same lane cap.
    laneStepMetres: Math.floor((((window.limitKmh + LANE_TOLERANCE_KMH) / 3.6) * frameSeconds) / FINE_METRES) * FINE_METRES,
    trackStepMetres: (TRACK_MAX_KMH / 3.6) * frameSeconds,
    limitSpeed: window.limitKmh / 3.6,
    offPath: Float64Array.from(readings, ({ spot }) => (spot ? project(path, spot).distance : 0)),
    events,
  };
}

/** Whether the step from frame `j` to `j + 1` is spent standing in the box. */
const standing = (problem: Problem, j: number) =>
  problem.stay !== null && problem.times[j] >= problem.stay[0] && problem.times[j + 1] <= problem.stay[1];

/**
 * The places each frame can reach under the hard rules (a quick necessary check): null when they
 * contradict each other, so the next softening is tried without a search.
 */
function reachable(problem: Problem, soft: Set<RuleGroup>): { low: Float64Array; high: Float64Array } | null {
  const count = problem.times.length;
  const length = problem.path.along[problem.path.along.length - 1];
  const low = new Float64Array(count);
  const high = new Float64Array(count).fill(length);
  if (!soft.has("edge"))
    for (const { frame, place } of problem.edges) {
      low[frame] = Math.max(low[frame], place - EDGE_TOLERANCE_METRES);
      high[frame] = Math.min(high[frame], place + EDGE_TOLERANCE_METRES);
    }
  // The fine pass's slack: anything tighter could turn away a window that pass would solve.
  const slack = PLACE_SLACK_METRES + FINE_METRES / 2;
  for (const { time, place, atLeast, group } of problem.checkpoints) {
    if (soft.has(group)) continue;
    for (let k = 0; k < count; k++) {
      if (atLeast && problem.times[k] >= time) low[k] = Math.max(low[k], place - slack);
      if (!atLeast && problem.times[k] <= time) high[k] = Math.min(high[k], place + slack);
    }
  }
  const step = (j: number) => (standing(problem, j) ? 0 : problem.trackStepMetres);
  for (let k = 1; k < count; k++) {
    low[k] = Math.max(low[k], low[k - 1]);
    high[k] = Math.min(high[k], high[k - 1] + step(k - 1));
  }
  for (let k = count - 2; k >= 0; k--) {
    high[k] = Math.min(high[k], high[k + 1]);
    low[k] = Math.max(low[k], low[k + 1] - step(k));
  }
  for (let k = 0; k < count; k++) if (low[k] > high[k] + 1e-9) return null;
  return { low, high };
}

/** The path's points every `step` metres, worked out once per path. */
const grids = new WeakMap<PitPath, Map<number, { xs: Float64Array; ys: Float64Array }>>();
function gridOf(path: PitPath, step: number) {
  const byStep = grids.get(path) ?? new Map<number, { xs: Float64Array; ys: Float64Array }>();
  grids.set(path, byStep);
  const known = byStep.get(step);
  if (known) return known;
  const cells = Math.floor(path.along[path.along.length - 1] / step) + 1;
  const grid = { xs: new Float64Array(cells), ys: new Float64Array(cells) };
  for (let c = 0; c < cells; c++) [grid.xs[c], grid.ys[c]] = pointAt(path, c * step);
  byStep.set(step, grid);
  return grid;
}

/**
 * The lowest of f(q) + a (d - q)² over q, for every d in 0..n-1 (the lower envelope of parabolas,
 * Felzenszwalb and Huttenlocher), in O(n). `f` is read from `offset`; infinite entries are skipped.
 */
function distanceTransform(
  f: Float64Array,
  offset: number,
  n: number,
  a: number,
  out: Float64Array,
  outOffset: number,
  arg: Uint16Array,
  hull: Int32Array,
  bounds: Float64Array,
): void {
  let k = -1;
  for (let q = 0; q < n; q++) {
    const value = f[offset + q];
    if (value === Infinity) continue;
    while (k >= 0) {
      const p = hull[k];
      const meet = (value + a * q * q - (f[offset + p] + a * p * p)) / (2 * a * (q - p));
      if (meet > bounds[k]) {
        k++;
        hull[k] = q;
        bounds[k] = meet;
        break;
      }
      k--;
    }
    if (k < 0) {
      k = 0;
      hull[0] = q;
      bounds[0] = -Infinity;
    }
  }
  if (k < 0) {
    out.fill(Infinity, outOffset, outOffset + n);
    return;
  }
  let j = 0;
  for (let d = 0; d < n; d++) {
    while (j < k && bounds[j + 1] < d) j++;
    const p = hull[j];
    out[outOffset + d] = f[offset + p] + a * (d - p) * (d - p);
    arg[outOffset + d] = p;
  }
}

/** Checkpoints that fall in the step from frame j to j + 1, with how far into the step (0-1). */
function checkpointsBySteps(problem: Problem, soft: Set<RuleGroup>): { checkpoint: Checkpoint; blend: number; soft: boolean }[][] {
  const steps = Math.max(problem.times.length - 1, 0);
  const bySteps: { checkpoint: Checkpoint; blend: number; soft: boolean }[][] = Array.from({ length: steps }, () => []);
  if (!steps) return bySteps;
  for (const checkpoint of problem.checkpoints) {
    const exact = (checkpoint.time - problem.times[0]) / problem.frameSeconds;
    const j = Math.min(Math.max(Math.floor(exact), 0), steps - 1);
    bySteps[j].push({ checkpoint, blend: Math.min(Math.max(exact - j, 0), 1), soft: soft.has(checkpoint.group) });
  }
  return bySteps;
}

/**
 * The best path of s on a grid of `step` metres inside the bands, or null if the hard rules leave
 * none. `capRound` rounds the track speed caps to whole cells: up for the coarse pass, which only has
 * to find where to look, and down for the fine one, which must keep them. The lane cap is whole cells on both.
 */
function search(problem: Problem, soft: Set<RuleGroup>, step: number, low: Float64Array, high: Float64Array, capRound: (cells: number) => number): Float64Array | null {
  const { observations, times, frameSeconds, zone } = problem;
  const count = times.length;
  const { xs, ys } = gridOf(problem.path, step);
  const lastCell = xs.length - 1;
  const maxStep = capRound(problem.trackStepMetres / step);
  const laneStep = Math.round(problem.laneStepMetres / step);
  // Off the lane, the most cells a step may cover, by its middle (in half cells): braking and pulling-away envelopes.
  const laneSpeed = problem.laneStepMetres / frameSeconds;
  const offLaneStep = Int32Array.from({ length: 2 * lastCell + 1 }, (_, half) => {
    const s = (half * step) / 2;
    const fromLane = s < zone[0] ? 2 * BRAKING_DECELERATION * (zone[0] - s) : 2 * PULL_AWAY_ACCELERATION * Math.max(s - zone[1], 0);
    return Math.min(capRound((Math.sqrt(laneSpeed ** 2 + fromLane) * frameSeconds) / step), maxStep);
  });
  const width = maxStep + 1;
  const bySteps = checkpointsBySteps(problem, soft);
  const slack = PLACE_SLACK_METRES + step / 2;
  const accelerate = ACCELERATION_COST * step * step;
  const prior = (speed: number) => Float64Array.from({ length: width }, (_, d) => PRIOR_COST * ((d * step) / frameSeconds - speed) ** 2);
  const [trackPrior, lanePrior] = [prior(TRACK_PRIOR_KMH / 3.6), prior(problem.limitSpeed)];
  const scale = READING_SCALE_METRES ** 2;

  const from = new Int32Array(count);
  const to = new Int32Array(count);
  for (let k = 0; k < count; k++) {
    from[k] = Math.max(Math.floor(low[k] / step), 0);
    to[k] = Math.min(Math.ceil(high[k] / step), lastCell);
    if (from[k] > to[k]) return null;
  }
  /** The cost of being at each cell of frame k: its reading, and the edge rule if it has one. */
  const frameCost = (k: number) => {
    const costs = new Float64Array(to[k] - from[k] + 1);
    const { spot, weight: readingWeight } = observations[k];
    const offPath = problem.offPath[k] ** 2;
    const weight = offPath > OFF_PATH_IGNORED_METRES ** 2 ? 0 : readingWeight / (1 + offPath / OFF_PATH_SCALE_METRES ** 2);
    for (let c = from[k]; c <= to[k]; c++) {
      let cost = 0;
      if (spot && weight > 0) {
        const [dx, dy] = [xs[c] - spot[0], ys[c] - spot[1]];
        // Along the path only: the reading's distance from the path is the same for every s.
        const along = Math.max(dx * dx + dy * dy - offPath, 0);
        cost += (weight * scale * along) / (scale + along);
      }
      for (const edge of problem.edges) {
        if (edge.frame !== k) continue;
        const miss = Math.max(Math.abs(c * step - edge.place) - EDGE_TOLERANCE_METRES, 0);
        cost += soft.has("edge") ? SOFT_COST_PER_METRE * miss : miss > 0 ? Infinity : 0;
      }
      costs[c - from[k]] = cost;
    }
    return costs;
  };

  /** The cost of the step from cell `c` at frame j by `d` cells, or Infinity if a hard rule forbids it. */
  const stepCost = (j: number, c: number, d: number, still: boolean) => {
    if (still && d > 0) return Infinity;
    const [s0, s1] = [c * step, (c + d) * step];
    const inLane = s1 > zone[0] && s0 < zone[1];
    if (d > (inLane ? laneStep : offLaneStep[2 * c + d])) return Infinity;
    let cost = inLane ? lanePrior[d] : trackPrior[d];
    const { stay } = problem;
    const mustDrive = stay ? times[j] < stay[0] - NEAR_STAY_SECONDS || times[j] > stay[1] + NEAR_STAY_SECONDS : !inLane;
    if (mustDrive)
      cost += BELOW_FLOOR_COST * Math.max(DRIVING_FLOOR_KMH / 3.6 - (d * step) / frameSeconds, 0);
    for (const { checkpoint, blend, soft: isSoft } of bySteps[j]) {
      const s = s0 + blend * (s1 - s0);
      const miss = checkpoint.atLeast ? checkpoint.place - slack - s : s - checkpoint.place - slack;
      if (miss > 0) {
        if (!isSoft) return Infinity;
        cost += SOFT_COST_PER_METRE * miss;
      }
    }
    return cost;
  };

  // For each cell of a frame and each step d that arrived there: the lowest total cost so far, and the
  // step before it (`came`), to walk the answer back from the end.
  const first = frameCost(0);
  if (count === 1) {
    const cell = first.indexOf(Math.min(...first));
    return first[cell] === Infinity ? null : Float64Array.of((from[0] + cell) * step);
  }
  const came: Uint16Array[] = [];
  let previousByStep: Float64Array | null = null;
  const widest = to.reduce((most, end, k) => Math.max(most, end - from[k] + 1), 0);
  const smoothed = new Float64Array(widest * width);
  const smoothedArg = new Uint16Array(smoothed.length);
  const hull = new Int32Array(width);
  const bounds = new Float64Array(width + 1);
  for (let k = 1; k < count; k++) {
    const cells = to[k] - from[k] + 1;
    const prevCells = to[k - 1] - from[k - 1] + 1;
    // The cheapest way to arrive at each cell of frame k - 1 for each next step, acceleration included.
    if (previousByStep) for (let i = 0; i < prevCells; i++) distanceTransform(previousByStep, i * width, width, accelerate, smoothed, i * width, smoothedArg, hull, bounds);
    const here = frameCost(k);
    const current = new Float64Array(cells * width).fill(Infinity);
    const arrival = new Uint16Array(cells * width);
    const still = standing(problem, k - 1);
    for (let i = 0; i < cells; i++) {
      const c = from[k] + i;
      if (here[i] === Infinity) continue;
      for (let d = 0; d < width; d++) {
        const before = c - d;
        if (before < from[k - 1]) break;
        if (before > to[k - 1]) continue;
        const p = before - from[k - 1];
        const reached = previousByStep ? smoothed[p * width + d] : first[p];
        if (reached === Infinity) continue;
        const cost = reached + here[i] + stepCost(k - 1, before, d, still);
        if (cost < current[i * width + d]) {
          current[i * width + d] = cost;
          if (previousByStep) arrival[i * width + d] = smoothedArg[p * width + d];
        }
      }
    }
    came.push(arrival);
    previousByStep = current;
  }
  if (!previousByStep) return null;
  // Walk back from the cheapest final state.
  let bestIndex = 0;
  for (let index = 1; index < previousByStep.length; index++) if (previousByStep[index] < previousByStep[bestIndex]) bestIndex = index;
  if (previousByStep[bestIndex] === Infinity) return null;
  const result = new Float64Array(count);
  let cell = from[count - 1] + Math.floor(bestIndex / width);
  let d = bestIndex % width;
  for (let k = count - 1; k >= 1; k--) {
    result[k] = cell * step;
    const arrived = came[k - 1][(cell - from[k]) * width + d];
    cell -= d;
    d = arrived;
  }
  result[0] = cell * step;
  return result;
}

/** How each frame's place was found. */
function statuses(problem: Problem, s: Float64Array, soft: Set<RuleGroup>): FrameStatus[] {
  const half = problem.frameSeconds / 2;
  return problem.times.map((time, k) => {
    const inStay = problem.stay !== null && !soft.has("box") && time >= problem.stay[0] - half && time <= problem.stay[1] + half;
    const atEdge = !soft.has("edge") && problem.edges.some((edge) => edge.frame === k);
    if (inStay || atEdge || problem.events.some((event) => !soft.has(event.group) && Math.abs(event.time - time) <= half)) return "anchored";
    const { spot, repeated } = problem.observations[k];
    if (!spot) return "bridged";
    const [x, y] = pointAt(problem.path, s[k]);
    const off = Math.hypot(x - spot[0], y - spot[1]);
    if (off > REJECTED_METRES) return "rejected";
    return repeated || off > USED_METRES ? "downweighted" : "used";
  });
}

/** One distance per reading: monotonic, inside the speed caps, and meeting the official times. */
export const solvePitWindow: SolvePitWindow = (window) => {
  const problem = buildProblem(window);
  const count = problem.times.length;
  if (!count) return [];
  // A coarse cell that divides the lane cap, so the coarse pass keeps the cap the fine one must keep.
  const coarseStep = problem.laneStepMetres / Math.max(Math.round(problem.laneStepMetres / COARSE_METRES), 1) || COARSE_METRES;
  let fallback: { s: Float64Array; soft: Set<RuleGroup> } | null = null;
  for (const groups of SOFTENING_ORDER) {
    const soft = new Set(groups);
    const band = reachable(problem, soft);
    if (!band) continue;
    const coarse = search(problem, soft, coarseStep, band.low, band.high, Math.ceil);
    if (!coarse) continue;
    fallback ??= { s: coarse, soft };
    const low = band.low.map((value, k) => Math.max(value, coarse[k] - FINE_BAND_METRES));
    const high = band.high.map((value, k) => Math.min(value, coarse[k] + FINE_BAND_METRES));
    const fine = search(problem, soft, FINE_METRES, low, high, Math.floor) ?? search(problem, soft, FINE_METRES, band.low, band.high, Math.floor);
    if (!fine) continue;
    const status = statuses(problem, fine, soft);
    return problem.times.map((time, k) => ({ time, s: fine[k], status: status[k] }));
  }
  // Every rule but the never-softened ones gave way and the fine grid still found nothing: keep the
  // coarse answer, or stand still where the window starts. Either way s never decreases.
  const s = fallback?.s ?? new Float64Array(count).fill(window.startS ?? window.places.lineIn);
  const soft = fallback?.soft ?? new Set(SOFTENING_ORDER[SOFTENING_ORDER.length - 1]);
  const status = statuses(problem, s, soft);
  return problem.times.map((time, k): SolvedFrame => ({ time, s: s[k], status: status[k] }));
};
