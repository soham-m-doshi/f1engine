import { describe, expect, it } from "vitest";
import type { Replay } from "./replayData";
import { normaliseResultStatuses } from "./resultStatuses";
import { loadRace, raceFiles } from "./testRaces";

const replayWith = (...statuses: string[]) => ({ results: statuses.map((status) => ({ status })) }) as unknown as Replay;

describe("result statuses", () => {
  it("calls every lapped finisher Lapped, however the season wrote it", () => {
    const replay = replayWith("+1 Lap", "+2 Laps", "+10 Laps", "Finished", "Lapped", "Retired", "Collision", "Did not start");
    normaliseResultStatuses(replay);
    expect(replay.results.map((r) => r.status)).toEqual(["Lapped", "Lapped", "Lapped", "Finished", "Lapped", "Retired", "Collision", "Did not start"]);
  });

  it("leaves no season's results with a lapped status the app does not know (every exported race)", () => {
    const unknown = new Set<string>();
    for (const file of raceFiles) {
      const replay = loadRace(file);
      normaliseResultStatuses(replay);
      for (const result of replay.results) if (/^\+\d/.test(result.status)) unknown.add(`${file} ${result.status}`);
    }
    expect([...unknown]).toEqual([]);
  });
});
