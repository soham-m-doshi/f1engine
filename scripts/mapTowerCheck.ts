// Whether the map and the timing tower tell the same story (Soham, 2026-11-29): a race set up as the
// app sets it up, and measured as drawn. Used by scripts/map_tower_agreement.ts and its tests.
import { existsSync, readFileSync } from "node:fs";
import {
  leavesTrack,
  nearestOnPolyline,
  pitLaneRelease,
  standingsAt,
  type DriverReplay,
  type Point,
  type ProgressTimeline,
  type Replay,
  type Standing,
} from "../src/replayData";
import { findRetirements, garageOrderOf, outOfRaceTags, type Retirement } from "../src/retirements";
import { smoothDisplayPositions } from "../src/smoothing";
import { solvedDrawing } from "../src/solver/drawing";
import { buildSharedPlaces } from "../src/solver/sharedPlace";
import type { SolvedStop } from "../src/solver/types";
import { prepareRace } from "../src/testRaces";
import { type CarStates, DRAWN_TRACK_WIDTH, TrackView } from "../src/trackView";
import { SOLVED_DIR } from "./trialRaces";

/** The tower keeps the grid order this long after lights out (standingsAt's GRID_ORDER_SECONDS). */
export const GRID_ORDER_SECONDS = 15;
/** A pit window: from this long before a stop's entry to this long after its exit (the solver's). */
export const AROUND_STOP_SECONDS = 15;
/** A quarter second covering more than this (m) is a jump (pitSpeedCheck's JUMP_METRES). */
export const JUMP_METRES = 30;
/** A drawn place this far (m) behind the last one, on track, is a step backwards. */
export const BACKWARDS_METRES = 3;
/** Two dots in the pit lane closer than this (px, a dot's radius) hide one another. */
export const HIDING_PX = 6;
/** The map's size the measures are taken at (px), as scripts/headlessMap.ts. */
const MAP_WIDTH = 900;
const MAP_HEIGHT = 600;

export type Mode = "old" | "solver";

interface ViewInside {
  cars: CarStates;
  scale: number;
  offset: Point;
  outline: Point[];
  pitLane: { entry: number; exit: number; side: number } | null;
  drawnLane: { point: Point; outward: Point }[];
  carPosition(standing: Standing): Point | null;
  prepareCars(standings: Standing[]): void;
  sideBySideInLane(standings: Standing[]): Map<string, number>;
}

export interface Scene {
  file: string;
  replay: Replay;
  /** The progress the tower is ordered by. */
  progress: ProgressTimeline;
  view: TrackView;
  inside: ViewInside;
  retirements: Retirement[];
  didNotStart: Set<string>;
  /** Pit stops drawn by the new solver, by driver number and entry. */
  solvedStops: SolvedStop[];
  standingsAt(seconds: number): Standing[];
  carStates(seconds: number): CarStates;
  /** Metres per canvas pixel at the measured size. */
  metresPerPixel: number;
  /** Distance round the lap (1/10 m) at each outline point, the full lap at the end. */
  along: number[];
  /** With the new solver the tower's progress counts each lap's share by distance, not outline points. */
  progressByDistance: boolean;
}

/**
 * A race set up as main.ts sets it up, unturned, on a 900 x 600 map. With the new solver, its pit
 * windows are `solved` if given, else read from public/solved/ (npm run bake:solver), else none.
 */
export function buildScene(file: string, mode: Mode, solved?: SolvedStop[]): Scene {
  const { replay, positions, timeline, conditions } = prepareRace(file);
  const retirements = findRetirements(replay, conditions);
  const didNotStart = new Set(retirements.filter((r) => r.label === "DNS").map((r) => r.driverNumber));
  const garageOrder = garageOrderOf(retirements);
  Object.assign(globalThis, { window: { devicePixelRatio: 1 } });
  const context = { setTransform() {}, measureText: (text: string) => ({ width: text.length * 6.5 }), font: "" };
  const canvas = { getContext: () => context, getBoundingClientRect: () => ({ width: MAP_WIDTH, height: MAP_HEIGHT }), width: MAP_WIDTH, height: MAP_HEIGHT };
  const view = new TrackView(canvas as unknown as HTMLCanvasElement, replay, garageOrder);
  // SOLVED_DIR: another bake's windows, to measure an earlier version against the same harness.
  const solvedFile = `${process.env.SOLVED_DIR ?? SOLVED_DIR}/${file}`;
  const solvedStops = mode !== "solver" ? [] : (solved ?? (existsSync(solvedFile) ? (JSON.parse(readFileSync(solvedFile, "utf8")) as SolvedStop[]) : []));
  if (solvedStops.length) view.useSolved(solvedDrawing(solvedStops));
  view.resize();
  smoothDisplayPositions(replay, positions, timeline);
  // The new solver's map and tower read one shared place per car (main.ts does the same). A race baked
  // with no windows at all is drawn the old way (main.ts too).
  const bakedEmpty = !solved && !solvedStops.length && existsSync(solvedFile);
  const shared = mode === "solver" && !bakedEmpty && process.env.TAGGED_SOLVER !== "1" ? buildSharedPlaces(replay, positions, solvedStops) : null;
  if (shared) view.useShared(shared);
  const progress = shared?.progress ?? timeline;
  const inside = view as unknown as ViewInside;
  // To measure one change at a time: the pit lane drawn without cars side by side.
  if (process.env.NO_SIDE_BY_SIDE === "1") inside.sideBySideInLane = () => new Map();
  const outline = replay.track.outline;
  const along = [0];
  for (let i = 1; i <= outline.length; i++) along.push(along[i - 1] + Math.hypot(outline[i % outline.length][0] - outline[i - 1][0], outline[i % outline.length][1] - outline[i - 1][1]));
  const carStates = (seconds: number): CarStates => ({
    focused: [],
    inGarage: new Set(retirements.filter((r) => seconds >= r.inGarageFrom).map((r) => r.driverNumber)),
    parked: new Map(retirements.flatMap((r) => (r.parkedAt && seconds >= r.incidentTime && seconds < r.inGarageFrom ? [[r.driverNumber, r.parkedAt] as const] : []))),
    seconds,
    didNotStart,
  });
  return {
    file,
    replay,
    progress,
    view,
    inside,
    retirements,
    didNotStart,
    solvedStops,
    standingsAt: (seconds) => standingsAt(replay, progress, conditions, seconds, new Set(outOfRaceTags(retirements, seconds).keys())),
    carStates,
    metresPerPixel: 0.1 / inside.scale,
    along,
    progressByDistance: shared !== null,
  };
}

/** Where the map draws one car at a moment, as `drawnSpots` has it, without working out the others'. */
export function drawnSpotOf(scene: Scene, standings: Standing[], states: CarStates, driverNumber: string): Point | null {
  const { inside } = scene;
  inside.cars = states;
  inside.prepareCars(standings);
  const standing = standings.find((found) => found.driver.number === driverNumber);
  return standing ? inside.carPosition(standing) : null;
}

/** Where the map draws every car at a moment, in canvas pixels (null: not drawn). */
export function drawnSpots(scene: Scene, standings: Standing[], states: CarStates): Map<string, Point | null> {
  const { inside } = scene;
  inside.cars = states;
  inside.prepareCars(standings);
  return new Map(standings.map((standing) => [standing.driver.number, inside.carPosition(standing)]));
}

/** Metres round the lap of the tower's progress (its share of a lap in outline points, or by distance). */
export function lapMetres(scene: Scene, share: number): number {
  const wrapped = ((share % 1) + 1) % 1;
  if (scene.progressByDistance) return (wrapped * scene.along[scene.along.length - 1]) / 10;
  const count = scene.replay.track.outline.length;
  const exact = wrapped * count;
  const index = Math.min(Math.floor(exact), count - 1);
  return (scene.along[index] + (exact - index) * (scene.along[index + 1] - scene.along[index])) / 10;
}

/** Metres round the lap where a canvas spot lies, on the drawn track (a pit lane car: the track beside it). */
export function drawnLapMetres(
  scene: Scene,
  spot: Point,
  hint?: number,
  pitting = false,
  laneHint?: number,
): { metres: number; index: number; laneIndex?: number } {
  // In track units (the drawn, pushed-apart track), where the search hint's trust distance is 30 m.
  const point = toTrack(scene, spot);
  const { outline } = scene.inside;
  const { index, t, distance } = nearestOnPolyline(outline, point, true, hint);
  // A car drawn off the track while pitting is on the pit lane, beside the stretch of track that the
  // lane's own point is: not some other part of the lap the lane (or a car drawn beside another in it)
  // passes near (Shanghai's entry runs by the hairpin, Monaco's by the pool). Followed along the lane
  // from where it was a moment ago, as an eye follows a dot round a tight bend in it.
  const lane = laneBeside(scene);
  if (pitting && lane && distance * scene.inside.scale > DRAWN_TRACK_WIDTH / 2) {
    const near = nearestOnPolyline(lane.points, point, false, laneHint);
    const metres = lane.places[near.index] + near.t * (lane.places[near.index + 1] - lane.places[near.index]);
    return { metres: metres % (scene.along[outline.length] / 10), index, laneIndex: near.index };
  }
  return { metres: (scene.along[index] + t * (scene.along[index + 1] - scene.along[index])) / 10, index };
}

/** The place beside each drawn pit lane point is searched from this far (m) behind the one before... */
const LANE_BESIDE_BACK_METRES = 5;
/** ...to this many times the step along the lane, plus a little, ahead of it. */
const LANE_BESIDE_REACH_PER_STEP = 3;
const LANE_BESIDE_REACH_METRES = 20;

const lanesBeside = new WeakMap<Scene, { points: Point[]; places: number[] } | null>();
/**
 * The drawn pit lane (track units) and the metres round the lap of the track beside each of its points,
 * counting on past the line: each found near the one before, so the lane can't seem to jump to another
 * part of the track it passes close to.
 */
function laneBeside(scene: Scene): { points: Point[]; places: number[] } | null {
  if (lanesBeside.has(scene)) return lanesBeside.get(scene)!;
  const { inside } = scene;
  const points = inside.drawnLane.map(({ point }) => toTrack(scene, point));
  let found: { points: Point[]; places: number[] } | null = null;
  if (points.length >= 2) {
    const { outline } = inside;
    const count = outline.length;
    const lap = scene.along[count] / 10;
    const placeOn = (i: number, point: Point) => {
      const [a, b] = [outline[i], outline[(i + 1) % count]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const share = Math.min(Math.max(((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0), 1);
      return { metres: (scene.along[i] + share * (scene.along[i + 1] - scene.along[i])) / 10, away: Math.hypot(a[0] + share * dx - point[0], a[1] + share * dy - point[1]) };
    };
    const first = nearestOnPolyline(outline, points[0], true);
    const places = [(scene.along[first.index] + first.t * (scene.along[first.index + 1] - scene.along[first.index])) / 10];
    for (let k = 1; k < points.length; k++) {
      const previous = places[k - 1];
      const step = Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]) / 10;
      const [from, to] = [previous - LANE_BESIDE_BACK_METRES, previous + step * LANE_BESIDE_REACH_PER_STEP + LANE_BESIDE_REACH_METRES];
      let best = { place: Math.min(Math.max(previous + step, from), to), away: Infinity };
      for (let i = 0; i < count; i++) {
        const { metres, away } = placeOn(i, points[k]);
        const place = previous + ((((metres - previous + lap / 2) % lap) + lap) % lap) - lap / 2;
        if (place >= from && place <= to && away < best.away) best = { place, away };
      }
      places.push(Math.max(best.place, previous));
    }
    found = { points, places };
  }
  lanesBeside.set(scene, found);
  return found;
}

/** A canvas spot back in track coordinates (1/10 m), on the drawn (pushed apart) track. */
function toTrack(scene: Scene, [x, y]: Point): Point {
  const { inside } = scene;
  return [(x - inside.offset[0]) / inside.scale, (inside.offset[1] - y) / inside.scale];
}

const wrap = (metres: number, lap: number) => ((((metres + lap / 2) % lap) + lap) % lap) - lap / 2;

/** Why a car is left out of the comparison at a moment, or null if it's racing. */
function outOfComparison(scene: Scene, standing: Standing, seconds: number, states: CarStates, finishedAt: Map<string, number>): string | null {
  const { driver } = standing;
  if (states.didNotStart.has(driver.number)) return "did not start";
  if (standing.condition === "RETIRED" || states.inGarage.has(driver.number) || states.parked.has(driver.number)) return "out of the race";
  const release = pitLaneRelease(scene.replay, driver);
  if (release !== null && seconds < release + 3) return "pit lane start";
  // The tower settles a finisher as its trace crosses the line, which can be a frame before timing does.
  if (seconds >= (finishedAt.get(driver.number) ?? Infinity) - scene.replay.frameSeconds) return "finished";
  if (unsolvedPitWindow(scene, driver, seconds)) return "pit stop not solved";
  return null;
}

/** Whether the car is in a pit window the new solver doesn't draw. */
export function unsolvedPitWindow(scene: Scene, driver: DriverReplay, seconds: number): boolean {
  return driver.pitStops.some((stop) => {
    if (seconds < stop.entry - AROUND_STOP_SECONDS || seconds > stop.exit + AROUND_STOP_SECONDS) return false;
    const solved = scene.solvedStops.find((s) => s.driver === driver.number && s.entry === stop.entry);
    return !solved || seconds < solved.frames[0].time || seconds > solved.frames[solved.frames.length - 1].time;
  });
}

/** Whether a solved window covers the car now. */
function inSolvedWindow(scene: Scene, driver: DriverReplay, seconds: number): boolean {
  return scene.solvedStops.some((s) => s.driver === driver.number && seconds >= s.frames[0].time && seconds <= s.frames[s.frames.length - 1].time);
}

/** When each classified car took the chequered flag. */
function finishTimes(replay: Replay): Map<string, number> {
  return new Map(
    replay.drivers.flatMap((driver) => {
      const end = driver.laps.at(-1)?.end;
      return end != null && end >= replay.raceFinish - 1 ? [[driver.number, end] as const] : [];
    }),
  );
}

export interface PairDisagreement {
  seconds: number;
  /** Above in the tower, then below. */
  above: string;
  below: string;
  /** How far the map has the car below ahead of the one above (m). */
  drawnAheadMetres: number;
}

export interface RaceMeasure {
  file: string;
  /** Pairs of racing cars near each other on track, and how many the map and tower disagree on, per threshold. */
  pairSteps: number;
  disagreements: Record<number, number>;
  /** The worst disagreements at the main threshold. */
  examples: PairDisagreement[];
  /** Racing car-steps, and how many are drawn this far (m) from their tower place, per threshold. */
  carSteps: number;
  apart: Record<number, number>;
  worstApartMetres: number;
  /** The cars drawn furthest from their tower place: race clock, code, metres (drawn ahead is positive). */
  apartExamples: string[];
  /** Car-steps left out because a pit stop isn't solved. */
  unsolvedPitSteps: number;
  /** Quarter seconds in which two cars in the pit lane hide one another, and examples. */
  hiding: number;
  hidingExamples: string[];
  /** Drawing faults, per driver code: jumps, steps backwards, off the track, not drawn. */
  faults: Record<string, { jumps: number; backwards: number; offTrack: number; vanished: number }>;
}

export const THRESHOLDS = [1, 2, 5, 10, 25];

/** Seconds after an official line crossing by which progress must show it (src/pitCrossings.test.ts). */
const CROSSING_SLACK_SECONDS = 3;
/** The start is left to grid order (src/pitCrossings.test.ts). */
const AFTER_START_SECONDS = 20;

export interface CrossingAccuracy {
  /** Pit lane crossings the tower's progress hasn't shown 3 s later. */
  latePitCrossings: number;
  /** All crossings it hasn't shown 3 s later. */
  lateCrossings: number;
  /** Times a car crossing the line is above one that crossed that lap's line 3 s or more earlier. */
  wrongAtLine: number;
  /** Drivers whose progress steps back during the race. */
  steppedBack: string[];
}

/** The tower's progress against official line crossings, as src/pitCrossings.test.ts measures it. */
export function crossingAccuracy(scene: Scene): CrossingAccuracy {
  const { replay, progress } = scene;
  const accuracy: CrossingAccuracy = { latePitCrossings: 0, lateCrossings: 0, wrongAtLine: 0, steppedBack: [] };
  const crossedAt = new Map(replay.drivers.map((d) => [d.number, new Map(d.laps.map((lap) => [lap.lap, lap.end]))]));
  const first = Math.ceil(replay.lightsOut / replay.frameSeconds) + 1;
  const last = Math.min(Math.floor(replay.raceFinish / replay.frameSeconds), replay.frameCount - 1);
  replay.drivers.forEach((driver, index) => {
    for (const lap of driver.laps) {
      if (lap.end == null || lap.end <= replay.lightsOut || lap.end >= replay.raceFinish) continue;
      const frame = Math.round((lap.end + CROSSING_SLACK_SECONDS) / replay.frameSeconds);
      const late = frame < replay.frameCount && progress[index][frame] < lap.lap - 0.001;
      if (late) accuracy.lateCrossings++;
      if (late && driver.pitStops.some(({ entry, exit }) => entry <= lap.end! && lap.end! <= exit)) accuracy.latePitCrossings++;
      const justAfter = lap.end + 1;
      if (justAfter <= replay.lightsOut + AFTER_START_SECONDS || justAfter >= replay.raceFinish - CROSSING_SLACK_SECONDS) continue;
      const order = scene.standingsAt(justAfter).map((row) => row.driver.number);
      const below = order.slice(order.indexOf(driver.number) + 1);
      accuracy.wrongAtLine += below.filter((other) => (crossedAt.get(other)!.get(lap.lap) ?? Infinity) <= lap.end! - CROSSING_SLACK_SECONDS).length;
    }
    for (let frame = first; frame <= last; frame++) {
      if (progress[index][frame] < progress[index][frame - 1] - 0.001) {
        accuracy.steppedBack.push(driver.code);
        break;
      }
    }
  });
  return accuracy;
}

/**
 * Measures one race: the order rule every half second, the drawing faults every quarter second.
 * `everyPitStop` compares two drawings alike: cars in every pit window are ordered and checked for
 * hiding one another, not only in the windows the new solver draws.
 */
export function measureRace(scene: Scene, mainThreshold = 2, everyPitStop = false): RaceMeasure {
  const { replay } = scene;
  const lap = scene.along[scene.along.length - 1] / 10;
  const finishedAt = finishTimes(replay);
  const measure: RaceMeasure = {
    file: scene.file,
    pairSteps: 0,
    disagreements: Object.fromEntries(THRESHOLDS.map((t) => [t, 0])),
    examples: [],
    carSteps: 0,
    apart: Object.fromEntries(THRESHOLDS.map((t) => [t, 0])),
    worstApartMetres: 0,
    apartExamples: [],
    unsolvedPitSteps: 0,
    hiding: 0,
    hidingExamples: [],
    faults: Object.fromEntries(replay.drivers.map((d) => [d.code, { jumps: 0, backwards: 0, offTrack: 0, vanished: 0 }])),
  };
  const raw = JSON.parse(readFileSync(`public/data/${scene.file}`, "utf8")) as Replay;
  const rawOf = new Map(raw.drivers.map((d) => [d.number, d]));
  const last = new Map<string, { spot: Point; metres: number | null } | null>();
  const hints = new Map<string, number>();
  const laneHints = new Map<string, number>();
  const worstApart: { apart: number; text: string }[] = [];
  const step = 0.25;
  const start = replay.lightsOut;
  // To the last frame before the flag: the tower blends into the classification after it (a car
  // disqualified after the flag drops to its official laps: Shanghai 2025).
  const end = replay.raceFinish - replay.frameSeconds;
  for (let index = 0; start + index * step < end; index++) {
    const seconds = start + index * step;
    const standings = scene.standingsAt(seconds);
    const states = scene.carStates(seconds);
    const spots = drawnSpots(scene, standings, states);
    const racing: { standing: Standing; tower: number; drawn: number }[] = [];
    for (const standing of standings) {
      const { driver } = standing;
      const spot = spots.get(driver.number) ?? null;
      const excluded = outOfComparison(scene, standing, seconds, states, finishedAt);
      const why = everyPitStop && excluded === "pit stop not solved" ? null : excluded;
      const outOfRace = why === "did not start" || why === "out of the race" || why === "finished";
      let drawnMetres: number | null = null;
      // Drawing faults (all racing cars, solved or not).
      if (!outOfRace) {
        const faults = measure.faults[driver.code];
        if (!spot) faults.vanished++;
        const before = last.get(driver.number);
        if (spot) {
          // Around a stop the car may be on the pit lane's own road, off the track and going its own way.
          const inPit = driver.pitStops.some((stop) => seconds >= stop.entry - AROUND_STOP_SECONDS && seconds <= stop.exit + AROUND_STOP_SECONDS);
          const { metres, index: near, laneIndex } = drawnLapMetres(scene, spot, hints.get(driver.number), inPit, laneHints.get(driver.number));
          drawnMetres = metres;
          hints.set(driver.number, near);
          if (laneIndex === undefined) laneHints.delete(driver.number);
          else laneHints.set(driver.number, laneIndex);
          if (before) {
            const moved = Math.hypot(spot[0] - before.spot[0], spot[1] - before.spot[1]) * scene.metresPerPixel;
            if (moved > JUMP_METRES) faults.jumps++;
            if (!inPit && before.metres !== null && wrap(metres - before.metres, lap) < -BACKWARDS_METRES) faults.backwards++;
          }
          if (!inPit && why !== "pit lane start") {
            const frame = Math.round(seconds / replay.frameSeconds);
            const rawDriver = rawOf.get(driver.number);
            const [x, y] = [rawDriver?.x[frame], rawDriver?.y[frame]];
            const readingOnTrack = x != null && y != null && !leavesTrack(replay.track.outline, [x, y]);
            if (readingOnTrack && leavesTrack(scene.inside.outline, toTrack(scene, spot))) faults.offTrack++;
          }
          last.set(driver.number, { spot, metres: inPit ? null : metres });
        } else last.set(driver.number, null);
      } else last.set(driver.number, null);
      if (why === "pit stop not solved") measure.unsolvedPitSteps++;
      // The order rule: every quarter second (between frames too), from the end of the grid order.
      if (why || drawnMetres === null || seconds < replay.lightsOut + GRID_ORDER_SECONDS) continue;
      racing.push({ standing, tower: lapMetres(scene, standing.progress), drawn: drawnMetres });
    }
    for (const car of racing) {
      measure.carSteps++;
      const signed = wrap(car.drawn - car.tower, lap);
      const apart = Math.abs(signed);
      measure.worstApartMetres = Math.max(measure.worstApartMetres, apart);
      for (const t of THRESHOLDS) if (apart > t) measure.apart[t]++;
      if (apart > Number(process.env.APART_EXAMPLE_METRES ?? 25)) worstApart.push({ apart, text: `${(seconds - replay.lightsOut).toFixed(1)} ${car.standing.driver.code} ${signed.toFixed(0)} m${car.standing.inPitLane ? " pit" : ""}` });
    }
    for (let a = 0; a < racing.length; a++) {
      for (let b = a + 1; b < racing.length; b++) {
        const [above, below] = [racing[a], racing[b]];
        const towerGap = wrap(above.tower - below.tower, lap);
        const drawnGap = wrap(above.drawn - below.drawn, lap);
        if (Math.abs(towerGap) > lap / 4 || Math.abs(drawnGap) > lap / 4) continue;
        measure.pairSteps++;
        for (const t of THRESHOLDS) {
          if ((towerGap >= 0 && drawnGap < -t) || (towerGap <= 0 && drawnGap > t)) {
            measure.disagreements[t]++;
            if (t === mainThreshold) {
              measure.examples.push({ seconds, above: above.standing.driver.code, below: below.standing.driver.code, drawnAheadMetres: Math.abs(drawnGap) });
            }
          }
        }
      }
    }
    // Hiding in the pit lane: cars timing has in the lane, drawn on top of one another.
    const inLane = standings.filter((s) => s.inPitLane && spots.get(s.driver.number) && !states.inGarage.has(s.driver.number) && !states.didNotStart.has(s.driver.number));
    for (let a = 0; a < inLane.length; a++) {
      for (let b = a + 1; b < inLane.length; b++) {
        const [p, q] = [spots.get(inLane[a].driver.number)!, spots.get(inLane[b].driver.number)!];
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= HIDING_PX) continue;
        // Only where the solver draws both (the current chain's stops are its own measure).
        if (!everyPitStop && (!inSolvedWindow(scene, inLane[a].driver, seconds) || !inSolvedWindow(scene, inLane[b].driver, seconds))) continue;
        measure.hiding++;
        if (measure.hidingExamples.length < 40) measure.hidingExamples.push(`${(seconds - replay.lightsOut).toFixed(2)} ${inLane[a].driver.code}/${inLane[b].driver.code}`);
      }
    }
  }
  // Keep the worst examples: the furthest ahead first.
  measure.examples.sort((a, b) => b.drawnAheadMetres - a.drawnAheadMetres);
  measure.examples = measure.examples.slice(0, 20);
  measure.apartExamples = worstApart
    .sort((a, b) => b.apart - a.apart)
    .slice(0, 20)
    .map(({ text }) => text);
  return measure;
}
