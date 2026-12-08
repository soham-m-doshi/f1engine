import { describe, expect, it } from "vitest";
import { mapLabel, mapMomentKey, mapSummary, type MapMoment } from "./mapDescription";

const racing: MapMoment = {
  event: "Malaysian Grand Prix",
  year: 2017,
  lap: 12,
  totalLaps: 56,
  onGrid: false,
  finished: false,
  order: ["VER", "HAM", "RIC"],
};

describe("track map description (REF-8, was A11Y-10)", () => {
  it("names the race, the lap and the top two", () => {
    expect(mapLabel(racing)).toBe("Malaysian Grand Prix 2017 track map, lap 12 of 56: VER leads, HAM second");
    expect(mapSummary(racing)).toBe("Lap 12 of 56: VER leads, HAM second");
  });

  it("describes the grid and the finish", () => {
    expect(mapSummary({ ...racing, onGrid: true })).toBe("On the grid, VER on pole");
    expect(mapSummary({ ...racing, finished: true })).toBe("Finished: VER first, HAM second");
  });

  it("changes its announcement key only when the lap changes, not when the leader does", () => {
    expect(mapMomentKey({ ...racing, order: ["HAM", "VER"] })).toBe(mapMomentKey(racing));
    expect(mapMomentKey({ ...racing, lap: 13 })).not.toBe(mapMomentKey(racing));
  });
});
