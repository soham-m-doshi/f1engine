// The edge case scan must put a known fault in the right phase with the right likely cause.
import { describe, expect, it } from "vitest";
import { drawnFaults, likelyCause, phaseWindows } from "./edgeCases";
import type { SpotAt } from "./pitSpeedCheck";
import type { PitStop } from "./replayData";

const stop: PitStop = { entry: 100, boxIn: 112, boxOut: 115, exit: 127, laneTime: 27 };
/** A car at 79 km/h along a straight pit lane, standing at 0 m from 112 s to 115 s. */
const clean: SpotAt = (t) => [t < 112 ? (t - 112) * 22 : Math.max(t - 115, 0) * 22, 0];
const names = (spotAt: SpotAt) => drawnFaults(spotAt, stop, 80).map((f) => `${f.phase}: ${f.fault}`);

describe("pit sequence edge cases", () => {
  it("splits a stop into its phases, or one lane phase without box times", () => {
    expect(phaseWindows(stop).map((w) => w.phase)).toEqual(["approach", "entry", "travel in", "box", "travel out", "exit", "rejoin"]);
    expect(phaseWindows({ ...stop, boxIn: null }).map((w) => w.phase)).toEqual(["approach", "entry", "lane", "exit", "rejoin"]);
  });

  it("finds nothing wrong with a car at the limit", () => {
    expect(names(clean)).toEqual([]);
  });

  it("places a jump, a movement while stopped and a vanishing car in their phases", () => {
    expect(names((t) => (t >= 130 ? [clean(t)![0] + 100, 0] : clean(t)))).toContain("rejoin: jumps");
    expect(names((t) => (t > 113 && t < 115 ? [8, 0] : clean(t)))).toContain("box: moves while stopped");
    expect(names((t) => (t > 120 && t < 121 ? null : clean(t)))).toContain("travel out: not drawn");
  });

  it("finds a car stalling and one going backwards in the lane", () => {
    expect(names((t) => (t > 117 && t < 122 ? clean(117) : clean(t)))).toContain("travel out: stalls");
    expect(names((t) => (t > 119 ? [clean(119)![0] - (t - 119) * 22, 0] : clean(t)))).toContain("travel out: goes backwards");
  });

  it("blames missing or frozen readings before the drawing", () => {
    const found = { phase: "travel out", fault: "too fast", at: 120, size: 200 } as const;
    const onLane = () => 0;
    expect(likelyCause((t) => (t > 117 && t < 119 ? null : clean(t)), found, 80, onLane)).toBe("readings missing");
    expect(likelyCause((t) => (t > 116 && t < 119 ? clean(116) : clean(t)), found, 80, onLane)).toBe("readings frozen");
    expect(likelyCause(clean, found, 80, onLane)).toBe("readings look sound: drawing step suspected");
    expect(likelyCause(clean, found, 80, () => 100)).toBe("readings away from the pit lane");
    expect(likelyCause(clean, found, 80, onLane, () => 200)).toBe("display smoothing moved the car");
  });
});
