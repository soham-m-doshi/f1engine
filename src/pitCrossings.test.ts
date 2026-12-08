// The timing tower around pit stops: a car is across the line when official timing says it is,
// even where its position feed is silent (Soham, Shanghai 2026 at 16:47).
import { describe, expect, it } from "vitest";
import { inPitLane, standingsAt } from "./replayData";
import { smoothDisplayPositions } from "./smoothing";
import { prepareRace, raceFiles } from "./testRaces";

/** Seconds after an official line crossing by which the car's progress must show it. */
const CROSSING_SLACK_SECONDS = 3;
/**
 * Pit lane crossings still late across every exported race (docs/fix-log.md): feeds that stay silent
 * long past the pit exit. Lower this when one is fixed; it was 45 before.
 */
const LATE_PIT_CROSSINGS_KNOWN = 4;
/**
 * Times across every race that, as a car crossed the line, the tower had it above a car that crossed
 * that lap's line 3 s or more before it. Lower this when some are fixed; it was 1192 before.
 */
const WRONG_AT_LINE_KNOWN = 1134;
/** The start is left to grid order, and checked elsewhere. */
const AFTER_START_SECONDS = 20;

function measured(file: string) {
  const race = prepareRace(file);
  smoothDisplayPositions(race.replay, race.positions, race.timeline);
  return race;
}

describe("progress through pit stops", () => {
  it("orders the Shanghai 2026 tower by the line crossings at 16:47", () => {
    const { replay, timeline, conditions } = measured("2026-round-02.json");
    const order = standingsAt(replay, timeline, conditions, replay.lightsOut + 1007).map((row) => row.driver.code);
    expect(order.slice(0, 6)).toEqual(["ANT", "RUS", "HAM", "LEC", "GAS", "COL"]);
  });

  it("has every race's cars across the line on time after pit lane crossings, never stepping back", () => {
    let latePitCrossings = 0;
    const steppedBack: string[] = [];
    let wrongAtLine = 0;
    for (const file of raceFiles) {
      const { replay, timeline, conditions } = measured(file);
      const crossedAt = new Map(replay.drivers.map((d) => [d.number, new Map(d.laps.map((lap) => [lap.lap, lap.end]))]));
      const first = Math.ceil(replay.lightsOut / replay.frameSeconds) + 1;
      const last = Math.min(Math.floor(replay.raceFinish / replay.frameSeconds), replay.frameCount - 1);
      replay.drivers.forEach((driver, index) => {
        for (const lap of driver.laps) {
          if (lap.end == null || lap.end <= replay.lightsOut || lap.end >= replay.raceFinish) continue;
          const frame = Math.round((lap.end + CROSSING_SLACK_SECONDS) / replay.frameSeconds);
          if (frame < replay.frameCount && inPitLane(driver, lap.end) && timeline[index][frame] < lap.lap - 0.001) latePitCrossings++;
          const justAfter = lap.end + 1;
          if (justAfter <= replay.lightsOut + AFTER_START_SECONDS || justAfter >= replay.raceFinish - CROSSING_SLACK_SECONDS) continue;
          const order = standingsAt(replay, timeline, conditions, justAfter).map((row) => row.driver.number);
          const below = order.slice(order.indexOf(driver.number) + 1);
          wrongAtLine += below.filter((other) => (crossedAt.get(other)!.get(lap.lap) ?? Infinity) <= lap.end! - CROSSING_SLACK_SECONDS).length;
        }
        for (let frame = first; frame <= last; frame++) {
          if (timeline[index][frame] < timeline[index][frame - 1] - 0.001) {
            steppedBack.push(`${file} ${driver.code}`);
            break;
          }
        }
      });
    }
    expect(steppedBack).toEqual([]);
    expect(latePitCrossings).toBeLessThanOrEqual(LATE_PIT_CROSSINGS_KNOWN);
    expect(wrongAtLine).toBeLessThanOrEqual(WRONG_AT_LINE_KNOWN);
  }, 600000);
});
