// A car's typical lap caps how fast its drawn progress may catch up after its feed freezes. A car whose
// only laps are a start, a crash or a stoppage must not get one of those as its pace.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { typicalLapSeconds, type Replay } from "./replayData";
import { raceFiles } from "./testRaces";

const bakedRace = (file: string) => JSON.parse(readFileSync(`public/baked/${file}`, "utf8")) as Replay;

/** No car's typical lap may be more than this many times the field's middle one. */
const MOST_BELIEVABLE_SHARE = 1.5;

describe("typical lap", () => {
  it("gives Verstappen, out on lap 1 at Silverstone 2021, a racing lap, not his 2,373 s opening lap", () => {
    const replay = bakedRace("2021-round-10.json");
    const verstappen = replay.drivers.find((driver) => driver.code === "VER")!;
    expect(typicalLapSeconds(replay, verstappen)).toBeLessThan(100);
  });

  it("gives every car out in its first laps, in every race, a pace close to the field's", () => {
    const slow: string[] = [];
    for (const file of raceFiles) {
      const replay = bakedRace(file);
      const reds = replay.trackStatus.filter((change) => change.status === "RED").map((change) => change.start);
      const typicals = replay.drivers.map((driver) => typicalLapSeconds(replay, driver));
      const known = typicals.filter((seconds): seconds is number => seconds !== null).sort((a, b) => a - b);
      const middle = known[Math.floor(known.length / 2)];
      replay.drivers.forEach((driver, i) => {
        // Laps after the opening lap with no red flag shown during them (a lap begun under one is rare enough to count).
        const racingLaps = driver.laps.filter((lap) => lap.end != null && lap.lap > replay.firstLap && !reds.some((red) => red >= lap.start && red < lap.end!));
        const seconds = typicals[i];
        if (racingLaps.length < 2 && (seconds === null || seconds > middle * MOST_BELIEVABLE_SHARE)) slow.push(`${file} ${driver.code} ${seconds?.toFixed(1)} s`);
      });
    }
    expect(slow).toEqual([]);
  });
});
