// The finish line across the pit lane (fix-log, 2026-12-05): where the lane bypasses the line on the
// track, the solver places it where the readings put cars at their official lap ends in the lane.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Replay } from "../replayData";
import { removeTinyLoops } from "../smoothing";
import { racePlaces } from "./anchors";
import { buildRoute } from "./routeGraph";
import type { RaceLines, RaceWithLines } from "./types";

const read = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;
const lines = read<Record<string, RaceLines>>("solver-data/pit-lines.json");

/** A race as the solver's bake reads it: the export's readings with the bake's laps and stops. */
function withLines(race: string): RaceWithLines {
  const replay = read<Replay>(`public/data/${race}.json`);
  const baked = read<Replay>(`public/baked/${race}.json`);
  Object.assign(replay.track, removeTinyLoops(replay.track.outline, replay.track.heights, replay.track.sectorLines));
  for (const driver of replay.drivers) {
    const timing = baked.drivers.find((other) => other.number === driver.number);
    if (timing) Object.assign(driver, { laps: timing.laps, pitStops: timing.pitStops });
  }
  return { replay, lines: lines[race] ?? {} };
}

function placesOf(race: string, others: string[]) {
  const target = withLines(race);
  const route = buildRoute(target.replay.track.outline, target.replay.track.pitLane)!;
  return { route, places: racePlaces(target, others.map(withLines), route, 80)(target.replay.drivers[0].team) };
}

describe("finish line across the pit lane", () => {
  it("is placed between the timing lines where the lane bypasses the line on the track (Silverstone 2026)", () => {
    const { route, places } = placesOf("2026-round-09", ["2025-round-12"]);
    expect(route.lapToPath(0)).toBeNull();
    expect(places.finishLine).not.toBeNull();
    expect(places.finishLine!).toBeGreaterThan(places.lineIn);
    expect(places.finishLine!).toBeLessThan(places.lineOut);
  });

  it("comes from other seasons when this race has no readings in the lane (Shanghai 2026)", () => {
    const { places } = placesOf("2026-round-02", ["2024-round-05", "2025-round-02"]);
    expect(places.finishLine).not.toBeNull();
  });
});
