import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { boxesTouch, distanceToBox, type LabelBox } from "./labelPlacement";
import { cleanReadings } from "./cleanReadings";
import { buildCarConditions, standingsAt, type DriverReplay, type Point, type Replay, type Standing } from "./replayData";
import { findRetirements } from "./retirements";
import { removeTinyLoops } from "./smoothing";
import { markPitLaneStarters } from "./startReadings";
import { prepareRace } from "./testRaces";
import { type CarStates, desaturate, DRAWN_PIT_LANE_WIDTH, DRAWN_TRACK_WIDTH, faded, TrackView } from "./trackView";

/** Seconds between samples when following a car on the map. */
const STEP_SECONDS = 0.25;

describe("car colours", () => {
  it("leaves a colour alone at 0 and turns it black and white at 1", () => {
    expect(desaturate("#e8002d", 0)).toBe("#e8002d");
    expect(desaturate("#e8002d", 1)).toMatch(/^#([0-9a-f]{2})\1\1$/);
  });

  it("fades a retired car's colour without losing which team it is", () => {
    // Aston Martin green and Mercedes teal stay different, and both stay greener than they are red.
    const [aston, mercedes] = [faded("#229971"), faded("#27f4d2")];
    expect(aston).not.toBe(mercedes);
    for (const colour of [aston, mercedes]) {
      const [r, g] = [1, 3].map((i) => parseInt(colour.slice(i, i + 2), 16));
      expect(g).toBeGreaterThan(r);
    }
  });

  it("desaturates part of the way, keeping a hint of the team colour", () => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(desaturate("#e8002d", 0.6).slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(g);
    expect(r).toBeLessThan(0xe8);
    expect(g).toBeGreaterThan(0); // green and blue are pulled up towards the grey level
    expect(b).toBeGreaterThan(0x2d);
  });
});

describe("sector labels", () => {
  // A stand-in for the browser canvas: only the size and text measuring matter for placement.
  function viewAt(replay: Replay, width: number, height: number, garageOrder: string[] = []): TrackView {
    const context = { setTransform() {}, measureText: (text: string) => ({ width: text.length * 6.5 }), font: "" };
    const canvas = { getContext: () => context, getBoundingClientRect: () => ({ width, height }), width, height };
    vi.stubGlobal("window", { devicePixelRatio: 1 });
    const cleaned = removeTinyLoops(replay.track.outline, replay.track.heights, replay.track.sectorLines);
    replay.track.outline = cleaned.outline;
    replay.track.heights = cleaned.heights;
    const view = new TrackView(canvas as unknown as HTMLCanvasElement, replay, garageOrder);
    view.resize();
    return view;
  }

  /** Pixels between a label and the nearest edge of a drawn road, checked every pixel along it. */
  function gapToRoad(box: LabelBox, path: Point[], roadWidth: number): number {
    let nearest = Infinity;
    path.slice(1).forEach(([bx, by], i) => {
      const [ax, ay] = path[i];
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay)) || 1;
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        nearest = Math.min(nearest, distanceToBox([ax + (bx - ax) * t, ay + (by - ay) * t], box));
      }
    });
    return nearest - roadWidth / 2;
  }

  const rounds = (JSON.parse(readFileSync(new URL("../public/data/races.json", import.meta.url), "utf-8")) as {
    file: string;
  }[]).map((race) => race.file);

  for (const file of rounds) {
    it(`keeps every sector label and the PIT label off the track and pit lane (${file})`, () => {
      for (const [width, height] of [[900, 600], [1200, 760], [600, 700]]) {
        const replay = JSON.parse(readFileSync(new URL(`../public/data/${file}`, import.meta.url), "utf-8")) as Replay;
        const view = viewAt(replay, width, height);
        const { track: open, pitLane } = view.drawnPaths();
        const track = [...open, open[0]]; // the lap closes back to the line
        // Labels never sit on a path (Soham, 2026-11-09): the PIT label is held to it too.
        for (const box of [...view.sectorLabelBoxes(), ...(pitLane.length ? [view.pitLabelBox()] : [])]) {
          expect(gapToRoad(box, track, DRAWN_TRACK_WIDTH), `${width}x${height}`).toBeGreaterThan(0);
          if (pitLane.length) expect(gapToRoad(box, pitLane, DRAWN_PIT_LANE_WIDTH)).toBeGreaterThan(0);
        }
      }
    });

    it(`draws pit-lane starters inside the pit lane, not on the track (${file})`, () => {
      const replay = JSON.parse(readFileSync(new URL(`../public/data/${file}`, import.meta.url), "utf-8")) as Replay;
      cleanReadings(replay); // finds the pit-lane starters the timing data doesn't flag
      const starters = replay.drivers.filter((driver) => driver.pitLaneStart);
      if (starters.length === 0) return;
      const view = viewAt(replay, 900, 600);
      const { track: open } = view.drawnPaths();
      const track = [...open, open[0]];
      const gridSlot = (driver: DriverReplay) => (view as unknown as { gridSlot(d: DriverReplay): Point | null }).gridSlot(driver);
      for (const driver of starters) {
        const [x, y] = gridSlot(driver)!;
        const box = { x, y, width: 0, height: 0 };
        expect(gapToRoad(box, track, DRAWN_TRACK_WIDTH), driver.code).toBeGreaterThan(0);
      }
    });

    it(`moves pit-lane starters smoothly from the pit lane onto the track, never jumping or vanishing (${file})`, () => {
      // Preparing a race is slow, so only races with pit-lane starters are prepared.
      const quick = JSON.parse(readFileSync(new URL(`../public/data/${file}`, import.meta.url), "utf-8")) as Replay;
      markPitLaneStarters(quick);
      if (!quick.drivers.some((driver) => driver.pitLaneStart)) return;
      const { replay, timeline, conditions } = prepareRace(file);
      const starters = replay.drivers.filter((driver) => driver.pitLaneStart);
      if (starters.length === 0) return;
      const view = viewAt(replay, 900, 600);
      const internals = view as unknown as { cars: CarStates; scale: number; carPosition(standing: Standing): Point | null };
      for (const driver of starters) {
        const release = driver.pitStops.find((stop) => stop.entry < replay.lightsOut)?.exit ?? replay.lightsOut;
        let previous: Point | null = null;
        let worst = { metres: 0, at: 0 };
        const vanished: number[] = [];
        for (let seconds = replay.lightsOut - 2; seconds < release + 30; seconds += STEP_SECONDS) {
          internals.cars = { focused: [], inGarage: new Set(), parked: new Map(), seconds, didNotStart: new Set() };
          const standing = standingsAt(replay, timeline, conditions, seconds).find((s) => s.driver === driver)!;
          const spot = internals.carPosition(standing);
          if (spot && previous) {
            const metres = Math.hypot(spot[0] - previous[0], spot[1] - previous[1]) / internals.scale / 10;
            if (metres > worst.metres) worst = { metres, at: seconds - replay.lightsOut };
          }
          if (!spot) vanished.push(Number((seconds - replay.lightsOut).toFixed(1)));
          previous = spot ?? previous;
        }
        // No faster than any car (120 m/s, 430 km/h): their first lap is retimed from leaving the pit
        // lane to the official line crossing, so they no longer race to catch where the feed had them
        // (Lawson and Alonso, Monza 2026). The jumps this caught were 220-970 m/s.
        expect(worst.metres, `${driver.code} at ${worst.at.toFixed(1)} s after lights out`).toBeLessThan(120 * STEP_SECONDS);
        expect(vanished, `${driver.code} not drawn (seconds after lights out)`).toEqual([]);
      }
    });

    if (file === "2026-round-20.json") {
      it(`follows Hamilton's lap 15 stop into, along and out of the pit lane without jumping or going backwards (${file})`, () => {
        // Soham, São Paulo 2026: it overshot the entry, jumped onto the lane, went back and forth,
        // missed the bend at the end and jumped at the rejoin.
        const { replay, timeline, conditions } = prepareRace(file);
        const view = viewAt(replay, 900, 600);
        const internals = view as unknown as { cars: CarStates; scale: number; carPosition(standing: Standing): Point | null };
        const hamilton = replay.drivers.find((driver) => driver.code === "HAM")!;
        const stop = hamilton.pitStops[0];
        const { pitLane } = view.drawnPaths();
        const alongLane = ([x, y]: Point) => {
          let [best, bestAt] = [Infinity, 0];
          pitLane.forEach(([px, py], i) => {
            const distance = Math.hypot(px - x, py - y);
            if (distance < best) [best, bestAt] = [distance, i];
          });
          return bestAt;
        };
        let previous: Point | null = null;
        let worst = { metres: 0, at: 0 };
        let backwards = { points: 0, at: 0 };
        let furthest = -1;
        for (let seconds = stop.entry - 15; seconds < stop.exit + 15; seconds += STEP_SECONDS) {
          internals.cars = { focused: [], inGarage: new Set(), parked: new Map(), seconds, didNotStart: new Set() };
          const standing = standingsAt(replay, timeline, conditions, seconds).find((s) => s.driver === hamilton)!;
          const spot = internals.carPosition(standing);
          if (!spot) continue;
          if (previous) {
            const metres = Math.hypot(spot[0] - previous[0], spot[1] - previous[1]) / internals.scale / 10;
            if (metres > worst.metres) worst = { metres, at: seconds };
          }
          if (seconds >= stop.entry && seconds <= stop.exit) {
            const along = alongLane(spot);
            if (furthest - along > backwards.points) backwards = { points: furthest - along, at: seconds };
            furthest = Math.max(furthest, along);
          }
          previous = spot;
        }
        // No faster than a car at full speed (120 m/s), and never more than a point back along the lane.
        expect(worst.metres, `jump at ${worst.at.toFixed(1)} s`).toBeLessThan(120 * STEP_SECONDS);
        expect(backwards.points, `went back along the lane at ${backwards.at.toFixed(1)} s`).toBeLessThanOrEqual(1);
      });
    }

    it(`keeps every sector label clear of the pit boxes (${file})`, () => {
      const load = () => JSON.parse(readFileSync(new URL(`../public/data/${file}`, import.meta.url), "utf-8")) as Replay;
      // Working out the retirements is the slow part, and doesn't depend on the map size.
      const retired = load();
      const garageOrder = findRetirements(retired, buildCarConditions(retired)).map((r) => r.driverNumber);
      for (const [width, height] of [[900, 600], [1200, 760], [600, 700]]) {
        const replay = load();
        const view = viewAt(replay, width, height, garageOrder);
        for (const label of view.sectorLabelBoxes()) {
          for (const box of view.pitBoxAreas()) expect(boxesTouch(label, box, 0), `${width}x${height}`).toBe(false);
        }
      }
    });
  }
});
