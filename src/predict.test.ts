import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { accuracy, longRunPace, predictQualifying, predictRace, qualifyingOrder, seasonForm, singleLapPace, type PastRound } from "./predict";
import type { Weekend } from "./sessionData";

const index = JSON.parse(readFileSync("public/data/results-2026.json", "utf8")) as Record<string, { location: string; results: PastRound["results"] }>;
const pastRound = (round: number): PastRound => ({ round, location: index[round].location, results: index[round].results });
const loadWeekend = (round: number) => JSON.parse(readFileSync(`public/data/sessions/2026-round-${String(round).padStart(2, "0")}.json`, "utf8")) as Weekend;
const earlierThan = (round: number) => Array.from({ length: round - 1 }, (_, i) => pastRound(i + 1));
const realRaceOrder = (round: number) => [...index[round].results].sort((a, b) => a.position - b.position).map((row) => row.code);

describe("accuracy", () => {
  it("is zero for identical orders and 2 for a reversed order of four", () => {
    expect(accuracy(["A", "B", "C"], ["A", "B", "C"]).meanPlaceError).toBe(0);
    expect(accuracy(["A", "B", "C", "D"], ["D", "C", "B", "A"]).meanPlaceError).toBe(2);
  });

  it("skips a driver missing from the real order and counts top-3 overlap", () => {
    const result = accuracy(["A", "X", "B", "C"], ["B", "A", "C"]);
    expect(result.drivers).toBe(3);
    expect(result.top3Right).toBe(3);
  });
});

describe("pace and form", () => {
  const weekend = loadWeekend(16);

  it("single-lap pace puts the fastest driver at 0 and everyone else above it", () => {
    const pace = singleLapPace(weekend);
    expect(Math.min(...pace.values())).toBe(0);
    expect(pace.size).toBeGreaterThan(15);
  });

  it("long-run pace is measured for most of the field", () => {
    expect(longRunPace(weekend).size).toBeGreaterThan(10);
  });

  it("weights the newest round most and ignores unclassified race results", () => {
    const earlier: PastRound[] = [
      { round: 1, location: "A", results: [{ code: "X", team: "T", position: 1, classified: true, qualifyingPosition: 1 }] },
      { round: 2, location: "B", results: [{ code: "X", team: "T", position: 20, classified: false, qualifyingPosition: 3 }] },
      { round: 3, location: "C", results: [{ code: "X", team: "T", position: 4, classified: true, qualifyingPosition: 2 }] },
    ];
    expect(seasonForm(earlier, "X", "race")).toBeCloseTo((4 * 5 + 1 * 4) / 9);
    expect(seasonForm(earlier, "X", "qualifying")).toBeCloseTo((2 * 5 + 3 * 4 + 1 * 3) / 12);
    expect(seasonForm([], "X", "race")).toBeNull();
  });
});

describe("predictions", () => {
  it("place every driver once, deterministically, with reasons, in 200 ms", () => {
    const weekend = loadWeekend(16);
    const started = performance.now();
    const quali = predictQualifying({ weekend, earlier: earlierThan(16) });
    const race = predictRace({ weekend, earlier: earlierThan(16) }, qualifyingOrder(weekend));
    expect(performance.now() - started).toBeLessThan(200);
    for (const order of [quali, race]) {
      expect(order.map((row) => row.code).sort()).toEqual(Object.keys(weekend.sessions[0].drivers).sort());
      expect(order.map((row) => row.place)).toEqual(order.map((_, i) => i + 1));
      expect(order.every((row) => row.reasons.length >= 1 && row.reasons.length <= 2)).toBe(true);
    }
    expect(predictQualifying({ weekend, earlier: earlierThan(16) })).toEqual(quali);
  });

  it("ignores rounds that are not earlier, and a sprint weekend returns 22 drivers", () => {
    const weekend = loadWeekend(2);
    const withFuture = predictQualifying({ weekend, earlier: [...earlierThan(2), pastRound(10)] });
    expect(withFuture).toEqual(predictQualifying({ weekend, earlier: earlierThan(2) }));
    expect(withFuture).toHaveLength(22);
  });

  it("copes with a wet practice and with no earlier rounds", () => {
    expect(() => predictRace({ weekend: loadWeekend(6), earlier: [] }, null)).not.toThrow();
  });

  it("backtests rounds 9-17 against the baselines (reported, not asserted to win)", () => {
    const rows: string[] = [];
    const errors = { quali: [] as number[], qualiBase: [] as number[], race: [] as number[], raceGrid: [] as number[] };
    for (let round = 9; round <= 17; round++) {
      const weekend = loadWeekend(round);
      const earlier = earlierThan(round);
      const realQ = qualifyingOrder(weekend) as string[];
      const previousQ = [...index[round - 1].results].sort((a, b) => (a.qualifyingPosition ?? 99) - (b.qualifyingPosition ?? 99)).map((row) => row.code);
      const q = accuracy(predictQualifying({ weekend, earlier }).map((row) => row.code), realQ).meanPlaceError;
      const qBase = accuracy(previousQ, realQ).meanPlaceError;
      const r = accuracy(predictRace({ weekend, earlier }, realQ).map((row) => row.code), realRaceOrder(round)).meanPlaceError;
      const rBase = accuracy(realQ, realRaceOrder(round)).meanPlaceError;
      errors.quali.push(q); errors.qualiBase.push(qBase); errors.race.push(r); errors.raceGrid.push(rBase);
      rows.push(`${round}: quali ${q.toFixed(2)} (prev round ${qBase.toFixed(2)}), race ${r.toFixed(2)} (grid ${rBase.toFixed(2)})`);
    }
    const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
    console.log(`${rows.join("\n")}\nMEAN quali ${mean(errors.quali).toFixed(2)} vs ${mean(errors.qualiBase).toFixed(2)}; race ${mean(errors.race).toFixed(2)} vs ${mean(errors.raceGrid).toFixed(2)}`);
    expect(Number.isFinite(mean(errors.quali))).toBe(true);
    expect(Number.isFinite(mean(errors.race))).toBe(true);
  });
});
