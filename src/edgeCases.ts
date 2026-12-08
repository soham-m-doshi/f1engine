// Edge cases for the pit sequence: what goes wrong (fault), where (phase of the stop) and possibly why
// (what the exported readings show at that moment). `npm run edge-cases` scans every race into
// docs/edge-cases.json, the basis for generating solver tests (docs/edge-cases.md).
import { BOX_ZONE_METRES, JUMP_METRES, passByBox, passFault, type SpotAt } from "./pitSpeedCheck";
import type { PitStop, Point } from "./replayData";

export const PHASES = ["approach", "entry", "travel in", "box", "travel out", "exit", "rejoin", "lane"] as const;
export type Phase = (typeof PHASES)[number];
export type Fault = "jumps" | "too fast" | "goes backwards" | "stalls" | "not drawn" | "moves while stopped";
export type Cause =
  | "display smoothing moved the car"
  | "readings missing"
  | "readings frozen"
  | "readings jump"
  | "readings step back"
  | "readings away from the pit lane"
  | "readings too fast"
  | "readings look sound: drawing step suspected";

export interface Found {
  phase: Phase;
  fault: Fault;
  /** Replay seconds of the worst moment. */
  at: number;
  /** How bad: metres for jumps and movement, km/h for speed, seconds otherwise. */
  size: number;
}

const STEP = 0.25;
/** How long before pit entry and after pit exit a stop is followed (seconds). */
export const AROUND_SECONDS = 15;
/** The first and last seconds in the lane count as entry and exit. */
const END_SECONDS = 3;
/** One-second speed in the lane this many times the limit is impossible anywhere in it. */
const IMPOSSIBLE_SHARE = 2;
/** Under this many metres in three seconds, a car that should be driving down the lane has stalled. */
const STALL_METRES = 4;
const STILL_METRES = 5;
/** Two one-second moves of at least this many metres, pointing nearly opposite ways. */
const REVERSAL_METRES = 5;
const REVERSAL_COSINE = -0.5;

export interface Window {
  phase: Phase;
  from: number;
  to: number;
}

/** The phases of one stop; without box times, the time between entry and exit is one "lane" phase. */
export function phaseWindows({ entry, exit, boxIn, boxOut }: PitStop): Window[] {
  const inside: Window[] =
    boxIn === null || boxOut === null
      ? [{ phase: "lane", from: entry + END_SECONDS, to: exit - END_SECONDS }]
      : [
          { phase: "travel in", from: entry + END_SECONDS, to: boxIn },
          { phase: "box", from: boxIn, to: boxOut },
          { phase: "travel out", from: boxOut, to: exit - END_SECONDS },
        ];
  const windows: Window[] = [
    { phase: "approach", from: entry - AROUND_SECONDS, to: entry },
    { phase: "entry", from: entry, to: entry + END_SECONDS },
    ...inside,
    { phase: "exit", from: exit - END_SECONDS, to: exit },
    { phase: "rejoin", from: exit, to: exit + AROUND_SECONDS },
  ];
  return windows.filter(({ from, to }) => to > from);
}

const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const samples = (spotAt: SpotAt, from: number, to: number) =>
  Array.from({ length: Math.floor((to - from) / STEP) + 1 }, (_, i) => ({ t: from + i * STEP, spot: spotAt(from + i * STEP) }));

/** Whether the move from `a` to `b` is turned back by the move from `b` to `c`. */
function reverses(a: Point, b: Point, c: Point): boolean {
  const [first, second] = [distance(a, b), distance(b, c)];
  if (first < REVERSAL_METRES || second < REVERSAL_METRES) return false;
  const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
  return dot / (first * second) < REVERSAL_COSINE;
}

/** The worst of each fault in each phase of a stop, for a car drawn at `spotAt` (metres). */
export function drawnFaults(spotAt: SpotAt, stop: PitStop, limitKmh: number): Found[] {
  const worst = new Map<string, Found>();
  const add = (phase: Phase, fault: Fault, at: number, size: number) => {
    const key = `${phase}|${fault}`;
    if (size > (worst.get(key)?.size ?? -Infinity)) worst.set(key, { phase, fault, at, size });
  };
  for (const { phase, from, to } of phaseWindows(stop)) {
    const seen = samples(spotAt, from, to);
    const hidden = seen.filter((s) => !s.spot);
    if (hidden.length) add(phase, "not drawn", hidden[0].t, hidden.length * STEP);
    const driving = phase === "travel in" || phase === "travel out" || phase === "lane";
    for (let i = 1; i < seen.length; i++) {
      const [a, b] = [seen[i - 1].spot, seen[i].spot];
      if (a && b && distance(a, b) > JUMP_METRES) add(phase, "jumps", seen[i].t, distance(a, b));
    }
    // One-second moves.
    for (let i = 4; i < seen.length; i++) {
      const second = seen.slice(i - 4, i + 1).map((s) => s.spot);
      if (second.some((s) => !s)) continue;
      const kmh = second.slice(1).reduce((sum, spot, k) => sum + distance(second[k]!, spot!), 0) * 3.6;
      if (driving && kmh > IMPOSSIBLE_SHARE * limitKmh) add(phase, "too fast", seen[i].t, kmh);
      const before = i >= 8 ? seen[i - 8].spot : null;
      if (phase !== "approach" && phase !== "rejoin" && before && reverses(before, second[0]!, second[4]!))
        add(phase, "goes backwards", seen[i].t, distance(second[0]!, second[4]!));
      if (driving && i >= 12 && seen[i - 12].spot && distance(seen[i - 12].spot!, second[4]!) < STALL_METRES)
        add(phase, "stalls", seen[i].t, 3);
    }
    if (phase === "box" && to - from > 1) {
      const still = seen.filter((s) => s.t >= from + 0.5 && s.t <= to - 0.5 && s.spot);
      for (const s of still) {
        const moved = distance(still[0].spot!, s.spot!);
        if (moved > STILL_METRES) add(phase, "moves while stopped", s.t, moved);
      }
    }
  }
  // The flying car test judges a shorter stretch around the box than the lane-wide speed above.
  const pass = passByBox(spotAt, stop);
  if (pass && pass.peakKmh > 0 && passFault({ ...pass, hidden: 0, jumpMetres: 0 }, limitKmh)) {
    const phase: Phase = pass.at <= (stop.boxIn ?? stop.entry) ? "travel in" : "travel out";
    add(phase, "too fast", pass.at, pass.peakKmh);
  }
  return [...worst.values()];
}

/** Readings missing or unchanged for this long (seconds) count as a dropout or a frozen feed. */
const DROPOUT_SECONDS = 1;
const FROZEN_SECONDS = 2;
/** One half-second reading step (m) no car makes (over 430 km/h). */
const READING_JUMP_METRES = 60;
const OFF_LANE_METRES = 40;

/** The display smoothing moving a car's reading further than this (m) near a fault explains it. */
export const SMOOTHING_MOVE_METRES = 30;

/**
 * Why a fault possibly happens: whether the display smoothing had moved the car there
 * (`smoothingMoveAt`, metres), else what the exported readings (metres, one every half second) show,
 * most telling first; "drawing step suspected" when neither shows anything wrong.
 */
export function likelyCause(
  readingAt: SpotAt,
  found: Found,
  limitKmh: number,
  metresFromPitLane: (spot: Point) => number,
  smoothingMoveAt: (seconds: number) => number = () => 0,
): Cause {
  const around = Array.from({ length: 9 }, (_, i) => found.at - 1 + i * STEP);
  if (around.some((t) => smoothingMoveAt(t) > SMOOTHING_MOVE_METRES)) return "display smoothing moved the car";
  const frames = Array.from({ length: 15 }, (_, i) => readingAt(found.at - 5 + i * 0.5));
  const run = (test: (i: number) => boolean) => {
    let [longest, current] = [0, 0];
    frames.forEach((_, i) => {
      current = test(i) ? current + 1 : 0;
      longest = Math.max(longest, current);
    });
    return longest * 0.5;
  };
  if (run((i) => !frames[i]) >= DROPOUT_SECONDS) return "readings missing";
  const driving = found.phase !== "box";
  if (driving && run((i) => i > 0 && !!frames[i] && !!frames[i - 1] && distance(frames[i - 1]!, frames[i]!) === 0) >= FROZEN_SECONDS)
    return "readings frozen";
  const pairs = frames.slice(1).map((spot, i) => [frames[i], spot] as const);
  if (pairs.some(([a, b]) => a && b && distance(a, b) > READING_JUMP_METRES)) return "readings jump";
  if (frames.some((spot, i) => i >= 4 && spot && frames[i - 2] && frames[i - 4] && reverses(frames[i - 4]!, frames[i - 2]!, spot)))
    return "readings step back";
  const inLane = found.phase === "travel in" || found.phase === "travel out" || found.phase === "box" || found.phase === "lane";
  const here = readingAt(found.at);
  if (inLane && here && metresFromPitLane(here) > OFF_LANE_METRES) return "readings away from the pit lane";
  const box = readingAt(found.at);
  const fast = frames.some((spot, i) => {
    const earlier = frames[i - 2];
    return !!spot && !!earlier && !!box && distance(spot, box) <= BOX_ZONE_METRES && distance(earlier, spot) * 3.6 > limitKmh + 30;
  });
  if (inLane && fast) return "readings too fast";
  return "readings look sound: drawing step suspected";
}
