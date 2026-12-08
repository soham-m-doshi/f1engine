import { describe, expect, it } from "vitest";
import { EVENT_TOLERANCE_SECONDS, LANE_TOLERANCE_KMH, solvePitWindow } from "./estimate";
import { buildRoute, pointAt } from "./routeGraph";
import type { PitPath, PitPlaces, PitTiming, PitWindow, Reading, SolvedFrame } from "./types";

// A made-up straight pit pass (metres): track to 1500, lane to 1900, track after it.
const PATH: PitPath = { points: [[0, 0], [3400, 0]], along: [0, 3400], laneStart: 1500, laneEnd: 1900 };
const PLACES: PitPlaces = { lineIn: 1550, lineOut: 1850, box: 1700, finishLine: null };
const LIMIT_KMH = 80;
const LANE_SPEED = (LIMIT_KMH + LANE_TOLERANCE_KMH) / 3.6;
const FRAME = 0.5;

/** A clean pass: 50 m/s, brake to 20 m/s by the entry line, stop at the box for 3 s, leave. */
function cleanPass() {
  const points: { t: number; s: number }[] = [];
  const events: Partial<Record<"lineIn" | "boxIn" | "boxOut" | "lineOut", number>> = {};
  let [t, s, v, stoppedAt] = [0, 700, 50, -1];
  const dt = 0.005;
  while (t < 60) {
    if (Math.round(t / dt) % Math.round(FRAME / dt) === 0) points.push({ t, s });
    let accel: number;
    if (s < PLACES.box && stoppedAt < 0) {
      // Braking point for the line at 20 m/s², then for the box at 10 m/s².
      const toLine = PLACES.lineIn - s;
      const toBox = PLACES.box - s;
      if (toLine > 0) accel = v > 20 && (v * v - 400) / 40 >= toLine ? -20 : 0;
      else accel = (v * v) / 20 >= toBox ? -10 : 0;
      if (toBox < 0.05 || v <= 0.05) {
        [stoppedAt, v, s] = [t, 0, PLACES.box];
        events.boxIn = t;
      }
    } else if (t - stoppedAt < 3) accel = 0;
    else {
      events.boxOut ??= t;
      accel = s < PLACES.lineOut ? (v < 20 ? 8 : 0) : v < 50 ? 8 : 0;
    }
    const before = s;
    v = Math.max(v + accel * dt, 0);
    if (t - stoppedAt >= 3 || stoppedAt < 0) s += v * dt;
    if (before < PLACES.lineIn && s >= PLACES.lineIn) events.lineIn = t;
    if (before < PLACES.lineOut && s >= PLACES.lineOut) events.lineOut = t;
    t += dt;
  }
  const timing: PitTiming = {
    lineIn: events.lineIn ?? null,
    lineOut: events.lineOut ?? null,
    boxIn: events.boxIn ?? null,
    boxOut: events.boxOut ?? null,
    lapEnds: [],
  };
  return { points, timing };
}

const PASS = cleanPass();
/** Readings of the clean pass, a little off the line as a real feed is. */
const cleanReadings = (): Reading[] => PASS.points.map(({ t, s }, i) => ({ time: t, spot: [s, i % 2 ? 0.8 : -0.8] }));

function windowWith(readings: Reading[], changes: Partial<PitWindow> = {}): PitWindow {
  return {
    path: PATH,
    places: PLACES,
    timing: PASS.timing,
    readings,
    limitKmh: LIMIT_KMH,
    startS: PASS.points[0].s,
    endS: PASS.points[PASS.points.length - 1].s,
    ...changes,
  };
}

/** The checks every answer must pass, whatever the readings were. */
function expectHardRules(frames: SolvedFrame[], window: PitWindow) {
  expect(frames).toHaveLength(window.readings.length);
  for (let k = 1; k < frames.length; k++) {
    expect(frames[k].s).toBeGreaterThanOrEqual(frames[k - 1].s);
    const speed = (frames[k].s - frames[k - 1].s) / FRAME;
    const inLane = frames[k].s > window.places.lineIn && frames[k - 1].s < window.places.lineOut;
    if (inLane) expect(speed).toBeLessThanOrEqual(LANE_SPEED + 1e-9);
  }
  const { boxIn, boxOut } = window.timing;
  if (boxIn !== null && boxOut !== null) {
    const stay = frames.filter((frame) => frame.time >= boxIn + EVENT_TOLERANCE_SECONDS && frame.time <= boxOut - EVENT_TOLERANCE_SECONDS);
    expect(new Set(stay.map((frame) => frame.s)).size).toBe(1);
  }
}

const worstError = (frames: SolvedFrame[]) => Math.max(...frames.map((frame, k) => Math.abs(frame.s - PASS.points[k].s)));

describe("solvePitWindow", () => {
  it("gives a clean pass back", () => {
    const window = windowWith(cleanReadings());
    const frames = solvePitWindow(window);
    expectHardRules(frames, window);
    expect(worstError(frames)).toBeLessThan(3);
    expect(frames.filter((frame) => frame.status === "rejected")).toHaveLength(0);
  });

  it("outvotes readings that jump 200 m for 3 s and rejects them", () => {
    const readings = cleanReadings();
    for (let k = 20; k < 26; k++) readings[k] = { ...readings[k], spot: [readings[k].spot![0] + 200, 60] };
    const window = windowWith(readings);
    const frames = solvePitWindow(window);
    expectHardRules(frames, window);
    expect(worstError(frames)).toBeLessThan(5);
    expect(frames.slice(20, 26).every((frame) => frame.status === "rejected")).toBe(true);
  });

  it("keeps the lane cap when readings in the lane run twice as fast", () => {
    const readings = cleanReadings().map((reading) => {
      const [x, y] = reading.spot!;
      // Time squeezed by two from the entry line: the feed races ahead of the car.
      const ahead = x > PLACES.lineIn && x < PLACES.box ? Math.min(PLACES.lineIn + 2 * (x - PLACES.lineIn), PLACES.box) : x;
      return { ...reading, spot: [ahead, y] as [number, number] };
    });
    const window = windowWith(readings);
    const frames = solvePitWindow(window);
    expectHardRules(frames, window);
    expect(worstError(frames)).toBeLessThan(40);
  });

  it("drives a believable pass with no readings and no edges", () => {
    const readings = cleanReadings().map((reading) => ({ ...reading, spot: null }));
    const window = windowWith(readings, { startS: null, endS: null });
    const frames = solvePitWindow(window);
    expectHardRules(frames, window);
    expect(frames.every((frame) => frame.status === "bridged" || frame.status === "anchored")).toBe(true);
    // Through the lines on time, and driving on afterwards.
    const at = (time: number) => frames.reduce((best, frame) => (Math.abs(frame.time - time) < Math.abs(best.time - time) ? frame : best)).s;
    expect(Math.abs(at(PASS.timing.lineIn!) - PLACES.lineIn)).toBeLessThan(15);
    expect(Math.abs(at(PASS.timing.lineOut!) - PLACES.lineOut)).toBeLessThan(15);
    expect(frames[frames.length - 1].s - PLACES.lineOut).toBeGreaterThan(200);
  });

  it("gives way without throwing when the box can't be reached in time", () => {
    // The box placed far past the exit line: the timing can't all hold, and something must give.
    const window = windowWith(cleanReadings(), { places: { ...PLACES, box: 2600 } });
    const frames = solvePitWindow(window);
    expectHardRules(frames, window);
  });

  it("solves a drive through with no box times and no line times", () => {
    const window = windowWith(cleanReadings(), { timing: { lineIn: null, lineOut: null, boxIn: null, boxOut: null, lapEnds: [] } });
    const frames = solvePitWindow(window);
    expectHardRules(frames, window);
  });
});

describe("buildRoute", () => {
  it("joins the lane to the track without a step", () => {
    // A square lap of 4 km (race units, 1/10 m) with a lane beside its first side, 15 m inside.
    const outline: [number, number][] = [];
    for (let i = 0; i < 40; i++) outline.push([i * 250, 0]);
    for (let i = 0; i < 40; i++) outline.push([10000, i * 250]);
    for (let i = 0; i < 40; i++) outline.push([10000 - i * 250, 10000]);
    for (let i = 0; i < 40; i++) outline.push([0, 10000 - i * 250]);
    const lane: [number, number][] = Array.from({ length: 30 }, (_, i) => [2000 + i * 200, 150]);
    const route = buildRoute(outline, lane)!;
    const { path } = route;
    expect(pointAt(path, path.laneStart)).toEqual([200, 15]);
    expect(pointAt(path, path.laneEnd)).toEqual([780, 15]);
    // Every step along the path is short: no jump where the lane meets the track.
    for (let s = 0; s < path.along[path.along.length - 1]; s += 1) {
      const [a, b] = [pointAt(path, s), pointAt(path, s + 1)];
      expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeLessThanOrEqual(1 + 1e-9);
    }
    // The lap is 4 km, so the track either side shares what the lane doesn't bypass.
    expect(path.laneStart).toBeLessThan(1600);
    expect(route.lapToPath(0)).not.toBeNull();
  });
});
