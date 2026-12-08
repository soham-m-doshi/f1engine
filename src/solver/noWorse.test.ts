// The new pit solver draws a stop only where it is no worse than the old drawing (Soham, 2026-12-01).
import { describe, expect, it } from "vitest";
import { type RaceTotals, type StopMeasure, stopEndedWorse, stopNoWorse, worseTotals } from "./noWorse";

const clean: StopMeasure = { faults: [], flying: false, edgeJump: false };
const faulty: StopMeasure = { faults: ["entry: jumps", "rejoin: jumps"], flying: true, edgeJump: false };

describe("whether a stop's new drawing is no worse", () => {
  it("takes a drawing with the same faults or fewer", () => {
    expect(stopNoWorse(clean, clean)).toBe(true);
    expect(stopNoWorse(faulty, faulty)).toBe(true);
    expect(stopNoWorse({ ...clean, faults: ["entry: jumps"] }, faulty)).toBe(true);
  });

  it("refuses a fault the old drawing doesn't have, even if it has fewer in all", () => {
    expect(stopNoWorse({ ...clean, faults: ["travel in: too fast"] }, faulty)).toBe(false);
  });

  it("refuses a car newly failing the flying car test", () => {
    expect(stopNoWorse({ ...clean, flying: true }, clean)).toBe(false);
  });

  it("refuses a jump at a window edge, whatever the old drawing does there", () => {
    expect(stopNoWorse({ ...clean, edgeJump: true }, { ...faulty, edgeJump: true })).toBe(false);
  });
});

describe("whether a stop ended up worse", () => {
  it("counts a new fault or a new edge jump, not one the old drawing has too", () => {
    const jumping = { ...faulty, edgeJump: true };
    expect(stopEndedWorse(jumping, jumping)).toBe(false);
    expect(stopEndedWorse({ ...clean, edgeJump: true }, clean)).toBe(true);
    expect(stopEndedWorse({ ...clean, faults: ["box: jumps"] }, clean)).toBe(true);
  });
});

describe("whether a race is worse", () => {
  const old: RaceTotals = { faultyStops: 5, flying: 1, edgeJumps: 0, disagreements: 100, hidden: 10, vanished: 4 };

  it("names every total that went up, and only those", () => {
    expect(worseTotals(old, old)).toEqual([]);
    expect(worseTotals({ ...old, faultyStops: 1, hidden: 11, edgeJumps: 1 }, old)).toEqual(["edgeJumps", "hidden"]);
  });
});
