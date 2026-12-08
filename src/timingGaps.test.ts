import { describe, expect, it } from "vitest";
import { prepareRace } from "./testRaces";
import { DETECTION_GAP_SECONDS, overtakeModeCars, timingLineGaps } from "./timingGaps";

describe("Overtake Mode per car (B7.2.3)", () => {
  const { replay } = prepareRace("2026-round-11.json");
  const lap = 20;
  const gaps = timingLineGaps(replay, lap);
  // Just after the last car crossed the line at the end of this lap, before anyone crosses again.
  const seconds = Math.max(...gaps.map((gap) => gap.driver.laps.find((l) => l.lap === lap)!.end!)) + 0.1;

  it("gives it to exactly the cars that crossed the line less than 1 s behind the car ahead", () => {
    const expected = gaps.filter((gap) => gap.place > 1 && !gap.inPitLane && gap.interval < DETECTION_GAP_SECONDS).map((gap) => gap.driver.number);
    expect([...overtakeModeCars(replay, seconds)].sort()).toEqual(expected.sort());
  });

  it("never gives it to the car that crossed first", () => {
    expect(overtakeModeCars(replay, seconds).has(gaps[0].driver.number)).toBe(false);
  });
});
