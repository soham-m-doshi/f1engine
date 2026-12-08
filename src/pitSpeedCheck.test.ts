// The flying car test must catch what it is for (docs/fix-protocol.md: break the drawing on purpose),
// so it is tried on made-up cars with known speeds before it judges real ones.
import { describe, expect, it } from "vitest";
import { passByBox, passFault, type SpotAt } from "./pitSpeedCheck";
import { pitSpeedLimit } from "./pitSpeedLimits";
import type { PitStop } from "./replayData";

const stop: PitStop = { entry: 100, boxIn: 112, boxOut: 115, exit: 127, laneTime: 27 };

/** A car on a straight lane, standing at 0 m from 112 s to 115 s and driving at `kmh` otherwise. */
const driving =
  (kmh: number): SpotAt =>
  (t) => {
    const metresPerSecond = kmh / 3.6;
    if (t < 112) return [(t - 112) * metresPerSecond, 0];
    return [Math.max(t - 115, 0) * metresPerSecond, 0];
  };

const faultOf = (spotAt: SpotAt, limit = 80) => passFault(passByBox(spotAt, stop)!, limit);

describe("flying car test", () => {
  it("passes a car at the limit", () => {
    expect(passByBox(driving(80), stop)!.peakKmh).toBeCloseTo(80, 0);
    expect(faultOf(driving(80))).toBeNull();
  });

  it("flags a car drawn too fast out of its box", () => {
    expect(faultOf(driving(130))).toMatch(/^130 km\/h by the box/);
    expect(faultOf(driving(100), 60)).toMatch(/limit 60/);
  });

  it("flags a jump near the box, including one that lands far away", () => {
    const jumping: SpotAt = (t) => (t >= 118 ? [driving(80)(t)![0] + 200, 0] : driving(80)(t));
    expect(faultOf(jumping)).toMatch(/^jumps 2\d\d m/);
  });

  it("flags a car that vanishes at its box", () => {
    const vanishing: SpotAt = (t) => (t > 115 && t < 116 ? null : driving(80)(t));
    expect(faultOf(vanishing)).toMatch(/^not drawn/);
  });

  it("ignores speed away from the box, where the limit may have ended", () => {
    const fastLater: SpotAt = (t) => {
      const [x] = driving(80)(t)!;
      return x > 150 ? [150 + (x - 150) * 3, 0] : [x, 0];
    };
    expect(faultOf(fastLater)).toBeNull();
  });

  it("has nothing to say about a stop with no box times", () => {
    expect(passByBox(driving(80), { ...stop, boxIn: null })).toBeNull();
  });

  it("uses 60 km/h only where listed", () => {
    expect(pitSpeedLimit(2026, "Monte Carlo")).toBe(60);
    expect(pitSpeedLimit(2022, "Marina Bay")).toBe(60);
    expect(pitSpeedLimit(2025, "Marina Bay")).toBe(80);
    expect(pitSpeedLimit(2024, "Zandvoort")).toBe(60);
    expect(pitSpeedLimit(2025, "Zandvoort")).toBe(80);
    expect(pitSpeedLimit(2026, "Melbourne")).toBe(80);
    expect(pitSpeedLimit(2026, "Shanghai")).toBe(80);
  });
});
