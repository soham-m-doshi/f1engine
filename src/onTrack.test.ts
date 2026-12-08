// Cars stay on the drawn track, and a car the feed is silent for at the start is driven from its
// grid slot to its first reading (Soham, Shanghai 2026).
import { describe, expect, it } from "vitest";
import { rotateReplay } from "./mapRotation";
import { blendOnTrack, leavesTrack, ON_TRACK, onOutline, positionAt, standingsAt, type Point } from "./replayData";
import { findRetirements } from "./retirements";
import { smoothDisplayPositions } from "./smoothing";
import { loadRace, prepareRace } from "./testRaces";

/** A square track 400 m a side (1/10 m), a point every 50 m. */
const SQUARE: Point[] = [
  ...Array.from({ length: 8 }, (_, i): Point => [i * 500, 0]),
  ...Array.from({ length: 8 }, (_, i): Point => [4000, i * 500]),
  ...Array.from({ length: 8 }, (_, i): Point => [4000 - i * 500, 4000]),
  ...Array.from({ length: 8 }, (_, i): Point => [0, 4000 - i * 500]),
];

describe("blendOnTrack", () => {
  it("follows the track round a corner the straight line would cut", () => {
    const middle = blendOnTrack(SQUARE, [3000, 0], [4000, 1000], 0.5);
    expect(middle).toEqual([4000, 0]);
  });

  it("keeps the straight line where it stays on the track", () => {
    expect(blendOnTrack(SQUARE, [500, 20], [2500, -20], 0.25)).toEqual([1000, 10]);
  });

  it("leaves readings that are themselves off the track as they are", () => {
    expect(blendOnTrack(SQUARE, [3000, 0], [3000, 2000], 0.5)).toEqual([3000, 1000]);
  });
});

describe("turning the map", () => {
  it("turns the places retimed cars are drawn along with the track", () => {
    const { replay } = prepareRace("2026-round-11.json");
    const driver = replay.drivers.find((d) => d.drawnOnTrack?.length)!;
    rotateReplay(replay, Math.PI / 3);
    // 2 (20 cm) to spare: turned places and outline points are each rounded to whole tenths of a metre.
    for (const [frame, x, y] of driver.drawnOnTrack!) expect(onOutline(replay.track.outline, [x, y]).off, `frame ${frame}`).toBeLessThanOrEqual(ON_TRACK + 2);
  });
});

describe("Shanghai 2026", () => {
  const { replay, positions, timeline, conditions } = prepareRace("2026-round-02.json");
  const raw = loadRace("2026-round-02.json");
  const retirements = findRetirements(replay, conditions);
  smoothDisplayPositions(replay, positions, timeline);
  const didNotStart = new Set(retirements.filter((r) => r.label === "DNS").map((r) => r.driverNumber));
  const projected = replay.drivers.filter((driver) => driver.projectedUntil !== undefined);

  it("draws every starter from lights out, although the feed is silent for 3 to 7 s", () => {
    expect(projected.length).toBeGreaterThanOrEqual(15);
    for (let at = 0; at <= 11; at += 0.5) {
      const missing = standingsAt(replay, timeline, conditions, replay.lightsOut + at)
        .filter((row) => !didNotStart.has(row.driver.number) && !row.position)
        .map((row) => row.driver.code);
      expect(missing, `${at} s`).toEqual([]);
    }
  });

  it("joins each projected car to its first reading without writing over it", () => {
    for (const driver of projected) {
      const frame = Math.round(driver.projectedUntil! / replay.frameSeconds);
      const exported = raw.drivers.find((d) => d.number === driver.number)!;
      expect(driver.projectedUntil!).toBeGreaterThan(replay.lightsOut);
      expect(exported.x[frame], driver.code).not.toBeNull();
    }
  });

  it.each([
    ["OCO", 995],
    ["OCO", 1134],
    ["GAS", 411],
    ["GAS", 1366],
    ["ANT", 5594],
  ])("keeps %s on the track around %i s, where a straight line cut across it", (code, around) => {
    const driver = replay.drivers.find((d) => d.code === code)!;
    for (let at = around - 2; at <= around + 2; at += 0.125) {
      const spot = positionAt(replay, driver, replay.lightsOut + at);
      expect(spot && leavesTrack(replay.track.outline, spot), `${at} s`).toBe(false);
    }
  });
});
