// Cars in the pit lane: on the map they move steadily forward, whatever the feed's readings do.
import { describe, expect, it } from "vitest";
import { smoothPitLaneReadings } from "./pitLaneReadings";
import { nearestOnPolyline, type Point, type Replay } from "./replayData";
import { listedRaceFiles, loadRace } from "./testRaces";

/** A straight pit lane along y = 0, with the track well away from it. */
const LANE: Point[] = Array.from({ length: 21 }, (_, i) => [i * 100, 0]);
const OUTLINE: Point[] = [
  [0, 500],
  [2000, 500],
  [2000, 1500],
  [0, 1500],
];

/** One car with one stop covering all of its readings. */
function pitting(points: (Point | null)[], { lightsOut = 0, lane = LANE } = {}) {
  const x = points.map((point) => point?.[0] ?? null);
  const y = points.map((point) => point?.[1] ?? null);
  const stop = { entry: 1, exit: points.length * 0.5 - 1, laneTime: 20, boxIn: null, boxOut: null };
  const replay = {
    lightsOut,
    frameSeconds: 0.5,
    track: { outline: OUTLINE, pitLane: lane, sectorLines: [] },
    drivers: [{ x, y, pitStops: [stop] }],
  } as unknown as Replay;
  smoothPitLaneReadings(replay);
  return { x, y };
}

const along = (xs: number[], y = 0): Point[] => xs.map((x) => [x, y]);
const steps = (values: (number | null)[]) => values.slice(1).map((value, i) => value! - values[i]!);

/** Held for a while, then a jump, then a step back: how the feed reads a crawling car. */
const UNEVEN = [100, 100, 100, 400, 350, 500, 500, 500, 800, 760, 900, 900, 1200, 1300];

describe("pit lane readings", () => {
  it("never moves a car backwards along the lane", () => {
    const { x } = pitting(along(UNEVEN));
    for (const step of steps(x)) expect(step).toBeGreaterThanOrEqual(-1e-6);
  });

  it("spreads held readings and jumps into a steadier movement", () => {
    const { x } = pitting(along(UNEVEN));
    const largest = (values: (number | null)[]) => Math.max(...steps(values).map(Math.abs));
    expect(largest(x)).toBeLessThan(largest(UNEVEN) / 1.5);
  });

  it("leaves steady movement where it was, away from the ends of the run", () => {
    const steady = Array.from({ length: 15 }, (_, i) => 100 + i * 100);
    const { x } = pitting(along(steady));
    for (let frame = 2; frame < steady.length - 2; frame++) expect(x[frame]).toBeCloseTo(steady[frame]);
  });

  it("keeps a car's sideways place, as when it pulls into its box", () => {
    const sideways = UNEVEN.map((_, i) => (i > 4 && i < 9 ? 40 : 10));
    const { y } = pitting(UNEVEN.map((x, i) => [x, sideways[i]]));
    expect(y).toEqual(sideways);
  });

  it("does not move a car that is out on the track", () => {
    const onTrack = along(UNEVEN, 500);
    expect(pitting(onTrack).x).toEqual(UNEVEN);
  });

  it("does not move a reading too far from the lane to be on it", () => {
    expect(pitting(along(UNEVEN, -90)).x).toEqual(UNEVEN);
  });

  it("keeps a missing reading missing, and evens out each side of it separately", () => {
    const points: (Point | null)[] = along(UNEVEN);
    points[7] = null;
    const { x, y } = pitting(points);
    expect([x[7], y[7]]).toEqual([null, null]);
    for (const side of [x.slice(0, 7), x.slice(8)]) {
      for (const step of steps(side)) expect(step).toBeGreaterThanOrEqual(-1e-6);
    }
  });

  it("leaves a pit-lane start alone", () => {
    expect(pitting(along(UNEVEN), { lightsOut: 100 }).x).toEqual(UNEVEN);
  });

  it("changes nothing on a track with no pit lane trace", () => {
    expect(pitting(along(UNEVEN), { lane: [] }).x).toEqual(UNEVEN);
  });

  it("only touches readings around pit stops in a real race", () => {
    const file = listedRaceFiles[0];
    const before = loadRace(file);
    const after = loadRace(file);
    smoothPitLaneReadings(after);
    let moved = 0;
    after.drivers.forEach((driver, index) => {
      const read = before.drivers[index];
      driver.x.forEach((x, frame) => {
        if (x === read.x[frame] && driver.y[frame] === read.y[frame]) return;
        moved++;
        const seconds = frame * after.frameSeconds;
        const aroundStop = driver.pitStops.some((stop) => seconds >= stop.entry - 16 && seconds <= stop.exit + 16);
        expect(aroundStop, `${file} car ${driver.number} frame ${frame}`).toBe(true);
        expect(nearestOnPolyline(after.track.pitLane, [read.x[frame]!, read.y[frame]!], false).distance).toBeLessThanOrEqual(80);
      });
    });
    expect(moved).toBeGreaterThan(0);
  });
});
