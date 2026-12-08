// Measures a race's pit stops and map as the app draws them, and keeps the new solver's windows only
// where they are no worse than the old drawing (src/solver/noWorse.ts).
import { AROUND_SECONDS, drawnFaults } from "../src/edgeCases";
import { JUMP_METRES, passByBox, passFault, type SpotAt } from "../src/pitSpeedCheck";
import { pitSpeedLimit } from "../src/pitSpeedLimits";
import type { DriverReplay, PitStop, Point } from "../src/replayData";
import { type RaceTotals, type StopMeasure, stopEndedWorse, stopNoWorse, worseTotals } from "../src/solver/noWorse";
import type { SolvedStop } from "../src/solver/types";
import { buildScene, drawnSpotOf, measureRace, type Scene } from "./mapTowerCheck";

/** A window edge is checked this long either side of it (seconds). */
const EDGE_SECONDS = 1;
const STEP = 0.25;

interface JudgedStop {
  driver: DriverReplay;
  stop: PitStop;
  /** The solver's window for the stop, if it solved it. */
  window: SolvedStop | undefined;
}

/** Every stop the edge case scan judges, whether or not the solver covers it. */
function judgedStops(scene: Scene, candidates: SolvedStop[]): JudgedStop[] {
  const { replay } = scene;
  return replay.drivers.flatMap((driver) =>
    driver.pitStops
      .filter((stop) => stop.entry >= replay.lightsOut && (driver.laps.at(-1)?.end ?? 0) >= stop.exit + AROUND_SECONDS)
      .map((stop) => ({ driver, stop, window: candidates.find((found) => found.driver === driver.number && found.entry === stop.entry) })),
  );
}

/** Where the scene draws a car at a replay time, in metres, each moment worked out once. */
function spotsOf(scene: Scene, driverNumber: string): SpotAt {
  const found = new Map<number, Point | null>();
  return (seconds) => {
    let spot = found.get(seconds);
    if (spot === undefined) {
      const drawn = drawnSpotOf(scene, scene.standingsAt(seconds), scene.carStates(seconds), driverNumber);
      spot = drawn && [drawn[0] * scene.metresPerPixel, drawn[1] * scene.metresPerPixel];
      found.set(seconds, spot);
    }
    return spot;
  };
}

/** Whether the drawn car jumps within a second of `edge`. */
function jumpsAt(spotAt: SpotAt, edge: number): boolean {
  for (let t = edge - EDGE_SECONDS; t < edge + EDGE_SECONDS; t += STEP) {
    const [a, b] = [spotAt(t), spotAt(t + STEP)];
    if (a && b && Math.hypot(b[0] - a[0], b[1] - a[1]) > JUMP_METRES) return true;
  }
  return false;
}

/** Every judged stop as the scene draws it, edges checked at the candidate windows' edges. */
function measureStops(scene: Scene, candidates: SolvedStop[]): (JudgedStop & { measure: StopMeasure })[] {
  const limit = pitSpeedLimit(scene.replay.year, scene.replay.location);
  return judgedStops(scene, candidates).map((judged) => {
    const { driver, stop, window } = judged;
    const spotAt = spotsOf(scene, driver.number);
    const pass = passByBox(spotAt, stop);
    const edges = window ? [window.frames[0].time, window.frames[window.frames.length - 1].time] : [];
    const measure: StopMeasure = {
      faults: drawnFaults(spotAt, stop, limit).map(({ phase, fault }) => `${phase}: ${fault}`),
      flying: pass !== null && passFault(pass, limit) !== null,
      edgeJump: edges.some((edge) => jumpsAt(spotAt, edge)),
    };
    return { ...judged, measure };
  });
}

export interface DrawingMeasure {
  totals: RaceTotals;
  /** Stops with each fault, by "phase: fault". */
  faults: Record<string, number>;
  /** Stops with a fault, or a flying car failure, that the old drawing doesn't have. */
  worseStops: number;
}

/** A whole race as drawn by the scene, each stop compared with `old`'s drawing of it. */
function measureDrawing(scene: Scene, stops: { measure: StopMeasure }[], old: { measure: StopMeasure }[]): DrawingMeasure {
  const race = measureRace(scene, 2, true);
  const faults: Record<string, number> = {};
  for (const fault of stops.flatMap(({ measure }) => measure.faults)) faults[fault] = (faults[fault] ?? 0) + 1;
  return {
    totals: {
      faultyStops: stops.filter(({ measure }) => measure.faults.length).length,
      flying: stops.filter(({ measure }) => measure.flying).length,
      edgeJumps: stops.filter(({ measure }) => measure.edgeJump).length,
      disagreements: race.disagreements[2],
      hidden: race.hiding,
      vanished: Object.values(race.faults).reduce((total, { vanished }) => total + vanished, 0),
    },
    faults,
    worseStops: stops.filter(({ measure }, i) => stopEndedWorse(measure, old[i].measure)).length,
  };
}

/** The race drawn the old way and as the app draws it with `windows` (none: the old way). */
export function compareDrawings(file: string, candidates: SolvedStop[], windows: SolvedStop[]) {
  const old = buildScene(file, "old");
  const drawn = windows.length ? buildScene(file, "solver", windows) : old;
  const oldStops = measureStops(old, candidates);
  const before = measureDrawing(old, oldStops, oldStops);
  const after = windows.length ? measureDrawing(drawn, measureStops(drawn, candidates), oldStops) : before;
  return { stops: oldStops.length, before, after };
}

export interface Choice {
  /** The windows the app draws; none means the whole race is drawn the old way. */
  windows: SolvedStop[];
  stops: number;
  solved: number;
  before: DrawingMeasure;
  after: DrawingMeasure;
  /** The totals that made the whole race fall back to the old drawing (empty when it didn't). */
  fellBackOn: string[];
}

/**
 * Keeps each solved window only where its stop, drawn with the other kept windows, is no worse than
 * the old drawing (dropping one can change its neighbours, so until none is dropped). A race still
 * worse in any total is drawn the old way.
 */
export function chooseWindows(file: string, candidates: SolvedStop[]): Choice {
  const old = buildScene(file, "old");
  const oldStops = measureStops(old, candidates);
  const before = measureDrawing(old, oldStops, oldStops);
  const base = { stops: oldStops.length, solved: candidates.length, before };
  const oldOf = new Map(oldStops.map((judged) => [judged.window, judged.measure]));

  let windows = candidates;
  while (windows.length) {
    const scene = buildScene(file, "solver", windows);
    const stops = measureStops(scene, candidates);
    const dropped = new Set(
      stops.flatMap(({ window, measure }) => (window && windows.includes(window) && !stopNoWorse(measure, oldOf.get(window)!) ? [window] : [])),
    );
    // A window for a stop that isn't judged can't be shown to be no worse.
    const unjudged = windows.filter((window) => !oldOf.has(window));
    if (!dropped.size && !unjudged.length) {
      const after = measureDrawing(scene, stops, oldStops);
      const fellBackOn = worseTotals(after.totals, before.totals);
      return fellBackOn.length ? { ...base, windows: [], after: before, fellBackOn } : { ...base, windows, after, fellBackOn };
    }
    windows = windows.filter((window) => oldOf.has(window) && !dropped.has(window));
  }
  return { ...base, windows, after: before, fellBackOn: [] };
}
