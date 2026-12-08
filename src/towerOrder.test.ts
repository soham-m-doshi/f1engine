import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { standingsAt } from "./replayData";
import { prepareRace } from "./testRaces";

/** Budapest's position feed is wrong for long stretches (cars jump half a lap and back). */
const UNRELIABLE_POSITION_FEED = new Set([11]);

const races = JSON.parse(readFileSync(new URL("../public/data/races.json", import.meta.url), "utf-8")) as {
  round: number;
  file: string;
  location: string;
}[];

describe("the tower matches official timing at the end of every lap", () => {
  for (const race of races) {
    it(`${race.location} (round ${race.round})`, () => {
      const { replay, timeline, conditions } = prepareRace(race.file);

      // Each car's place in the tower just after it crosses the line, against the official one.
      let checked = 0;
      let wrongByTwoOrMore = 0;
      for (const driver of replay.drivers) {
        for (const lap of driver.laps) {
          if (lap.end == null || lap.position == null || lap.lap < replay.firstLap || lap.end > replay.raceFinish) continue;
          const standings = standingsAt(replay, timeline, conditions, lap.end + 0.6);
          const place = standings.findIndex((standing) => standing.driver.number === driver.number) + 1;
          checked++;
          if (Math.abs(place - lap.position) >= 2) wrongByTwoOrMore++;
        }
      }
      // Cars crossing the line together can swap for a moment; whole places adrift can't.
      const allowed = UNRELIABLE_POSITION_FEED.has(race.round) ? 0.12 : 0.06;
      expect(checked).toBeGreaterThan(500);
      expect(wrongByTwoOrMore / checked).toBeLessThan(allowed);
    }, 120000);
  }
});

describe("the start", () => {
  it("opens in grid order at lights out (Pérez, 22nd on the grid, read as the leader at Zandvoort)", () => {
    const { replay, timeline, conditions } = prepareRace("2026-round-12.json");
    const standings = standingsAt(replay, timeline, conditions, replay.lightsOut + 1);
    expect(standings[0].driver.code).toBe("NOR");
    expect(standings.findIndex((s) => s.driver.code === "PER")).toBeGreaterThan(15);
  });
});
