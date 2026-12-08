// The fault harness: damaged pit passes with a known answer (faultHarnessWorld.ts), drawn by any chain
// and scored by fault family and phase. The truth comes only from the made-up world, never from a chain.
import { cleanReadings } from "./cleanReadings";
import { phaseWindows, PHASES, type Phase } from "./edgeCases";
import { allDamageCases, FRAME_SECONDS, pointOnPath, type DamageCase, type DamagedPass, type FaultFamily } from "./faultHarnessWorld";
import { JUMP_METRES, passByBox, SPEED_TOLERANCE_KMH } from "./pitSpeedCheck";
import {
  buildCarConditions,
  buildProgressTimeline,
  buildTrackPositions,
  nearestOnPolyline,
  standingsAt,
  type Point,
  type Replay,
  type Standing,
} from "./replayData";
import { removeTinyLoops, smoothDisplayPositions } from "./smoothing";
import type { PitPath, SolvePitWindow } from "./solver/types";
import { type CarStates, TrackView } from "./trackView";

/** Where a car is drawn: metres along the pit path, a spot in metres, or null for not drawn. */
export type Drawn = number | Point | null;
export type Drawing = (seconds: number) => Drawn;
/** Anything that draws a car through a pit window from what a damaged pass gives it. */
export type Chain = (input: DamagedPass) => Drawing;

/** Drawings are sampled this often, as the app's own pit checks are. */
const STEP_SECONDS = 0.25;
const STEPS_PER_SECOND = 1 / STEP_SECONDS;
/** A car this far (m) behind where it was drawn a second earlier has gone backwards. */
const BACKWARDS_METRES = 5;
/** The map size the app's pit checks draw at. */
const MAP_SIZE = { width: 900, height: 600 };
/** A shifted progress stays shifted this long, then never runs back while the car catches up. */
const SHIFT_HELD_SECONDS = 5;

function distanceAlong(path: PitPath, spot: Point): { s: number; offPath: number } {
  const { index, t, distance } = nearestOnPolyline(path.points, spot, false);
  return { s: path.along[index] + t * (path.along[index + 1] - path.along[index]), offPath: distance };
}

function place(path: PitPath, drawn: Drawn): { spot: Point; s: number; offPath: number } | null {
  if (drawn === null) return null;
  if (typeof drawn === "number") return { spot: pointOnPath(path, drawn), s: drawn, offPath: 0 };
  return { spot: drawn, ...distanceAlong(path, drawn) };
}

/** Moves the timing progress off the readings, as a wrong progress at the pit exit does. */
function shiftProgress(replay: Replay, progress: Float64Array, { metres, at }: NonNullable<DamagedPass["progressShift"]>): void {
  const { outline } = replay.track;
  const lapMetres = outline.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = outline[(i + 1) % outline.length];
    return sum + Math.hypot(nextX - x, nextY - y) / 10;
  }, 0);
  const from = Math.ceil(at / replay.frameSeconds);
  const held = from + SHIFT_HELD_SECONDS / replay.frameSeconds;
  for (let frame = from; frame < progress.length; frame++) {
    if (frame <= held) progress[frame] += metres / lapMetres;
    progress[frame] = Math.max(progress[frame], progress[frame - 1]);
  }
}

/** TrackView needs only a canvas size and text widths. */
function mapFor(replay: Replay) {
  if (typeof window === "undefined") Object.assign(globalThis, { window: { devicePixelRatio: 1 } });
  const context = { setTransform() {}, measureText: (text: string) => ({ width: text.length * 6.5 }), font: "" };
  const canvas = { getContext: () => context, getBoundingClientRect: () => MAP_SIZE, ...MAP_SIZE };
  const view = new TrackView(canvas as unknown as HTMLCanvasElement, replay, []);
  view.resize();
  return view as unknown as { cars: CarStates; scale: number; offset: Point; carPosition(standing: Standing): Point | null };
}

/** The app's chain today: the bake's clean-up, the app's preparation and display smoothing, then the map. */
export const currentChain: Chain = ({ replay: exported, progressShift }) => {
  const replay = structuredClone(exported);
  const loopless = removeTinyLoops(replay.track.outline, replay.track.heights, replay.track.sectorLines);
  replay.track.outline = loopless.outline;
  replay.track.heights = loopless.heights;
  cleanReadings(replay);
  const positions = buildTrackPositions(replay);
  const timeline = buildProgressTimeline(replay, positions);
  const conditions = buildCarConditions(replay, positions);
  const map = mapFor(replay);
  if (progressShift) shiftProgress(replay, timeline[0], progressShift);
  smoothDisplayPositions(replay, positions, timeline);
  return (seconds) => {
    map.cars = { focused: [], inGarage: new Set(), parked: new Map(), seconds, didNotStart: new Set() };
    const spot = map.carPosition(standingsAt(replay, timeline, conditions, seconds)[0]);
    // Canvas pixels back to metres.
    return spot && [(spot[0] - map.offset[0]) / map.scale / 10, (map.offset[1] - spot[1]) / map.scale / 10];
  };
};

/**
 * The new solver as a chain, drawn between its frames as the app blends them. `edgesFrom` says where
 * the car is at the window's edges (the current chain, as in the app), or null to leave them open.
 */
export function solverChain(solve: SolvePitWindow, edgesFrom: Chain | null = currentChain): Chain {
  return (input) => {
    const { path, readings } = input.window;
    const edges = edgesFrom?.(input);
    const edge = (time: number) => (edges ? (place(path, edges(time))?.s ?? null) : null);
    const frames = solve({ ...input.window, startS: edge(readings[0].time), endS: edge(readings[readings.length - 1].time) });
    if (frames.length !== readings.length) throw new Error(`The solver gave ${frames.length} frames for ${readings.length} readings.`);
    return (seconds) => {
      const exact = (seconds - frames[0].time) / FRAME_SECONDS;
      if (exact < 0 || exact > frames.length - 1) return null;
      const before = Math.floor(exact);
      const after = Math.min(before + 1, frames.length - 1);
      return frames[before].s + (frames[after].s - frames[before].s) * (exact - before);
    };
  };
}

export interface Score {
  /** Distance along the path between the drawn car and the true one (m); NaN if never drawn. */
  medianError: number;
  worstError: number;
  /** The furthest the car was drawn from the path (m). */
  offPath: number;
  /** Quarter-second steps over 30 m longer than the true car's. */
  jumps: number;
  /** Passes drawn over the pit lane limit by more than the tolerance by the box. */
  tooFast: number;
  /** Quarter seconds the car is drawn behind where it was a second before. */
  backwards: number;
  /** Quarter seconds the car isn't drawn. */
  notDrawn: number;
}

export interface Row extends Score {
  family: FaultFamily;
  phase: Phase;
}

export interface FamilyScore extends Score {
  family: FaultFamily;
  cases: number;
}

export interface HarnessReport {
  /** By fault family and the phase where the car was measured. */
  rows: Row[];
  /** By fault family over the whole window. */
  families: FamilyScore[];
}

type Count = "jumps" | "tooFast" | "backwards" | "notDrawn";

interface Tally extends Record<Count, number> {
  errors: number[];
  offPath: number;
}

const emptyTally = (): Tally => ({ errors: [], offPath: 0, jumps: 0, tooFast: 0, backwards: 0, notDrawn: 0 });

function score({ errors, ...counts }: Tally): Score {
  const sorted = [...errors].sort((a, b) => a - b);
  return { medianError: sorted[Math.floor(sorted.length / 2)] ?? NaN, worstError: sorted.at(-1) ?? NaN, ...counts };
}

/** Draws one case and adds what is wrong with it to the tallies `into` returns for each phase. */
function scoreCase(chain: Chain, { input, world }: DamageCase, into: (phase: Phase) => Tally[]): void {
  const drawing = chain(input);
  const { path, times } = world;
  const phases = phaseWindows(world.stop);
  const phaseAt = (seconds: number) => (phases.find(({ to }) => seconds < to) ?? phases[phases.length - 1]).phase;
  const count = (phase: Phase, key: Count) => into(phase).forEach((tally) => tally[key]++);
  const samples = Math.round((times[times.length - 1] - times[0]) / STEP_SECONDS) + 1;
  const seen: ReturnType<typeof place>[] = [];
  for (let i = 0; i < samples; i++) {
    const seconds = times[0] + i * STEP_SECONDS;
    const phase = phaseAt(seconds);
    const car = place(path, drawing(seconds));
    seen.push(car);
    if (!car) {
      count(phase, "notDrawn");
      continue;
    }
    for (const tally of into(phase)) {
      tally.errors.push(Math.abs(car.s - world.trueS(seconds)));
      tally.offPath = Math.max(tally.offPath, car.offPath);
    }
    const previous = seen[i - 1];
    if (previous) {
      const step = Math.hypot(car.spot[0] - previous.spot[0], car.spot[1] - previous.spot[1]);
      if (step - (world.trueS(seconds) - world.trueS(seconds - STEP_SECONDS)) > JUMP_METRES) count(phase, "jumps");
    }
    const earlier = seen[i - STEPS_PER_SECOND];
    if (earlier && earlier.s - car.s > BACKWARDS_METRES) count(phase, "backwards");
  }
  const pass = passByBox((seconds) => place(path, drawing(seconds))?.spot ?? null, world.stop);
  if (pass && pass.peakKmh > world.limitKmh + SPEED_TOLERANCE_KMH) count(pass.at <= world.stop.boxIn ? "travel in" : "travel out", "tooFast");
}

/** Draws every case with a chain and scores it against the truth, by fault family and phase. */
export function measureChain(chain: Chain, cases: DamageCase[] = allDamageCases()): HarnessReport {
  const rows = new Map<FaultFamily, Map<Phase, Tally>>();
  const families = new Map<FaultFamily, { tally: Tally; cases: number }>();
  for (const damage of cases) {
    const family = families.get(damage.family) ?? { tally: emptyTally(), cases: 0 };
    families.set(damage.family, family);
    family.cases++;
    const byPhase = rows.get(damage.family) ?? new Map<Phase, Tally>();
    rows.set(damage.family, byPhase);
    scoreCase(chain, damage, (phase) => {
      const tally = byPhase.get(phase) ?? emptyTally();
      byPhase.set(phase, tally);
      return [tally, family.tally];
    });
  }
  return {
    rows: [...rows].flatMap(([family, byPhase]) =>
      PHASES.flatMap((phase) => {
        const tally = byPhase.get(phase);
        return tally ? [{ family, phase, ...score(tally) }] : [];
      }),
    ),
    families: [...families].map(([family, { tally, cases: total }]) => ({ family, cases: total, ...score(tally) })),
  };
}

const metres = (value: number) => (Number.isNaN(value) ? "-" : value < 10 ? value.toFixed(1) : String(Math.round(value)));

const cells = (found: Score | undefined) =>
  found
    ? [
        `${metres(found.medianError)} / ${metres(found.worstError)}`,
        metres(found.offPath),
        `${found.jumps} / ${found.tooFast} / ${found.backwards} / ${found.notDrawn}`,
      ]
    : ["-", "-", "-"];

/** The old and new chains side by side in markdown: whole families first, then by phase. */
export function comparisonTable(old: HarnessReport, next: HarnessReport | null): string {
  const heading = (first: string[]) => {
    const names = [...first, "old error m (median / worst)", "old off path m", "old faults", "new error m (median / worst)", "new off path m", "new faults"];
    return [`| ${names.join(" | ")} |`, `|${"---|".repeat(names.length)}`];
  };
  const line = (first: string[], before: Score, after: Score | undefined) => `| ${[...first, ...cells(before), ...cells(after)].join(" | ")} |`;
  return [
    "Faults are jumps / too fast by the box (passes) / backwards / not drawn (all but passes in quarter seconds).",
    "",
    ...heading(["family", "cases"]),
    ...old.families.map((f) => line([f.family, String(f.cases)], f, next?.families.find((n) => n.family === f.family))),
    "",
    ...heading(["family", "phase"]),
    ...old.rows.map((row) => line([row.family, row.phase], row, next?.rows.find((n) => n.family === row.family && n.phase === row.phase))),
    "",
  ].join("\n");
}
