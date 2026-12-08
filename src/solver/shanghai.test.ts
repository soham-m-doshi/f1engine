// The pit entry stop Soham saw at Shanghai 2026 (2026-11-28), on that race's own export.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Replay } from "../replayData";
import { removeTinyLoops } from "../smoothing";
import { readingAt } from "./observations";
import { solveRace } from "./solveRace";
import type { RaceLines, RaceWithLines } from "./types";

const read = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;
const lines = read<Record<string, RaceLines>>("solver-data/pit-lines.json");

function withLines(race: string): RaceWithLines {
  const replay = read<Replay>(`public/data/${race}.json`);
  Object.assign(replay.track, removeTinyLoops(replay.track.outline, replay.track.heights, replay.track.sectorLines));
  return { replay, lines: lines[race] };
}

describe("Shanghai 2026 pit entries", () => {
  it("drives every car to its box without nearly stopping on the way in", () => {
    const race = withLines("2026-round-02");
    const solved = solveRace({
      race,
      sameTrack: ["2024-round-05", "2025-round-02"].map(withLines),
      currentSpot: (number, seconds) => readingAt(race.replay, race.replay.drivers.find((d) => d.number === number)!, seconds),
    });
    const stopped = solved.filter(({ driver, entry, frames }) => {
      const stop = race.replay.drivers.find((d) => d.number === driver)!.pitStops.find((s) => s.entry === entry)!;
      // Metres covered in the second before each frame, up to where the car brakes for its box.
      return frames.some((frame, i) => i >= 2 && frame.time <= stop.boxIn! - 4 && (frame.s - frames[i - 2].s) * 3.6 < 30);
    });
    expect(solved.length).toBeGreaterThan(15);
    expect(stopped.map(({ driver, entry }) => `${driver} at ${entry}`)).toEqual([]);
  });
});
