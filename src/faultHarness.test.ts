// The harness must catch what is wrong with a drawing before it can judge a solver (first half), and
// the new pit window solver must meet its stated bounds and never do worse than the current chain.
import { writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { comparisonTable, currentChain, measureChain, solverChain, type Chain, type FamilyScore, type HarnessReport } from "./faultHarness";
import { allDamageCases, cleanPass, cleanWorld, pointOnPath, shiftedProgress, type FaultFamily } from "./faultHarnessWorld";
import { solvePitWindow } from "./solver/estimate";

const world = cleanWorld();
const cases = allDamageCases(world);
const clean = [cleanPass(world)];
const { entry, exit, boxIn, boxOut } = world.stop;

const truth: Chain = () => world.trueS;
/** The true car, changed by `fault`. */
const broken =
  (fault: (seconds: number, s: number) => number | null): Chain =>
  () =>
  (seconds) =>
    fault(seconds, world.trueS(seconds));
const faultsOf = ({ jumps, tooFast, backwards, notDrawn }: FamilyScore) => ({ jumps, tooFast, backwards, notDrawn });
const NO_FAULTS = { jumps: 0, tooFast: 0, backwards: 0, notDrawn: 0 };

describe("the made-up pit pass", () => {
  it("drives the path forwards, at the limit between the timing lines and still in the box", () => {
    const { timing, places, trueS, limitKmh, times } = world;
    for (const time of times.slice(1)) {
      expect(trueS(time)).toBeGreaterThanOrEqual(trueS(time - 0.5) - 1e-9);
      if (time - 0.5 < timing.lineIn! || time > timing.lineOut!) continue;
      expect((trueS(time) - trueS(time - 0.5)) * 2 * 3.6).toBeLessThanOrEqual(limitKmh + 0.01);
    }
    expect(trueS(boxIn)).toBeCloseTo(places.box, 3);
    expect(trueS(boxOut)).toBeCloseTo(places.box, 3);
    expect(trueS(timing.lineIn!)).toBeCloseTo(places.lineIn, 3);
    expect(trueS(timing.lineOut!)).toBeCloseTo(places.lineOut, 3);
    expect(trueS(timing.lapEnds[0])).toBeCloseTo(places.finishLine!, 3);
    expect(trueS(entry)).toBeCloseTo(world.path.laneStart, 3);
    expect(trueS(exit)).toBeCloseTo(world.path.laneEnd, 3);
    expect(trueS(times[0])).toBeGreaterThan(0);
    expect(trueS(times[times.length - 1])).toBeLessThan(world.path.along.at(-1)!);
    expect(world.path.laneEnd - world.path.laneStart).toBeGreaterThan(400);
    expect(world.path.laneEnd - world.path.laneStart).toBeLessThan(700);
  });

  it("exports readings that sit where the true car is", () => {
    for (const { time, spot } of clean[0].input.window.readings) {
      const [x, y] = pointOnPath(world.path, world.trueS(time));
      expect(Math.hypot(spot![0] - x, spot![1] - y)).toBeLessThan(0.1);
    }
  });
});

describe("the damage", () => {
  it("covers every fault family, and each damaged pass differs from the clean one", () => {
    expect(new Set(cases.map((damage) => damage.family)).size).toBe(10);
    const [first, ...damagedCases] = cases;
    expect(first.family).toBe("clean");
    for (const { input, family, hit, detail } of damagedCases) {
      const changed = JSON.stringify([input.window, input.progressShift]) !== JSON.stringify([first.input.window, null]);
      expect(changed, `${family} ${hit} ${detail}`).toBe(true);
    }
  });

  it("is the same every time", () => {
    expect(JSON.stringify(allDamageCases().map((damage) => damage.input))).toBe(JSON.stringify(cases.map((damage) => damage.input)));
  });
});

describe("the error measure", () => {
  it("scores the true car as faultless in every case, as distances or as points", () => {
    const asPoints: Chain = () => (seconds) => pointOnPath(world.path, world.trueS(seconds));
    for (const chain of [truth, asPoints]) {
      for (const family of measureChain(chain, cases).families) {
        expect(family.worstError, family.family).toBeLessThan(1e-6);
        expect(faultsOf(family), family.family).toEqual(NO_FAULTS);
      }
    }
  });

  it("reports a 100 m jump in the phase it happens in", () => {
    const report = measureChain(broken((t, s) => (t > exit + 5 ? s + 100 : s)), clean);
    expect(report.rows.filter((row) => row.jumps).map((row) => [row.phase, row.jumps])).toEqual([["rejoin", 1]]);
    expect(report.families[0].worstError).toBeCloseTo(100);
    expect(report.rows.find((row) => row.phase === "approach")!.worstError).toBeLessThan(1e-6);
  });

  it("reports a car going backwards, hidden, or off the path", () => {
    const backwards = measureChain(broken((t, s) => (t > boxIn && t < boxOut ? s - 20 * (t - boxIn) : s)), clean);
    expect(backwards.rows.find((row) => row.phase === "box")!.backwards).toBeGreaterThan(0);
    const hidden = measureChain(broken((t, s) => (t > boxOut + 1 && t < boxOut + 3 ? null : s)), clean);
    expect(hidden.rows.find((row) => row.phase === "travel out")!.notDrawn).toBe(8);
    const aside: Chain = () => (seconds) => {
      const [x, y] = pointOnPath(world.path, world.trueS(seconds));
      return [x, Math.abs(seconds - boxIn) < 1 ? y + 60 : y];
    };
    const off = measureChain(aside, clean).families[0];
    expect(off.offPath).toBeGreaterThan(50);
    expect(off.jumps).toBe(2);
  });

  it("reports a car over the limit by the box", () => {
    // Waits short of the box, then covers the last 40 m in one second.
    const late = world.trueS(boxIn) - 40;
    const rushing = broken((t, s) => (t < boxIn - 1 ? Math.min(s, late) : t < boxIn ? late + 40 * (t - boxIn + 1) : s));
    const report = measureChain(rushing, clean);
    expect(report.rows.find((row) => row.phase === "travel in")!.tooFast).toBe(1);
  });

  it("writes the old and new tables side by side", () => {
    const report = measureChain(truth, clean);
    expect(comparisonTable(report, report)).toContain("| clean | box | 0.0 / 0.0 | 0.0 | 0 / 0 / 0 / 0 | 0.0 / 0.0 | 0.0 | 0 / 0 / 0 / 0 |");
    expect(comparisonTable(report, null)).toContain("| - | - | - |");
  });
});

describe("the current chain in the harness", () => {
  // Guards the made-up world: sound readings must not look broken just because of how it is built.
  // The 24 m it is out at the lane's ends is its own pit lane averaging of a braking car.
  it("draws the clean pass close to the truth", () => {
    const found = measureChain(currentChain, clean).families[0];
    expect(faultsOf(found)).toEqual(NO_FAULTS);
    expect(found.medianError).toBeLessThan(1);
    expect(found.worstError).toBeLessThan(30);
  });

  it("moves the car when the timing progress runs ahead at the exit", () => {
    const [ahead] = measureChain(currentChain, [shiftedProgress(world, "exit", 250)]).families;
    expect(ahead.jumps).toBeGreaterThan(0);
    expect(ahead.worstError).toBeGreaterThan(100);
  });
});

/** The worst [median, worst] distance (m) allowed to the new solver in each family, with no faults. */
const BOUNDS: Record<FaultFamily, [number, number]> = {
  clean: [3, 10],
  "readings missing": [5, 100],
  "readings frozen": [5, 100],
  "readings jump": [5, 50],
  "readings step back": [5, 40],
  "readings away from the pit lane": [5, 50],
  "readings too fast": [5, 150],
  "display smoothing moved the car": [3, 15],
  // Official times win over readings: up to 5 s wrong at 75 m/s.
  "timing shifted": [20, 375],
  "no readings": [30, 150],
};
/** Errors this close (m) count as equal: readings are rounded and drawings blended between frames. */
const EQUAL_METRES = 1;
const FAULTS = ["jumps", "tooFast", "backwards", "notDrawn"] as const;
const families = Object.keys(BOUNDS) as FaultFamily[];

describe("the new pit window solver", () => {
  let current: HarnessReport;
  let solved: HarnessReport;
  beforeAll(() => {
    current = measureChain(currentChain, cases);
    solved = measureChain(solverChain(solvePitWindow), cases);
    if (process.env.HARNESS_TABLE !== "1") return;
    const table = comparisonTable(current, solved);
    if (process.env.HARNESS_OUT) writeFileSync(process.env.HARNESS_OUT, table);
    else process.stdout.write(`${table}\n`);
    // Both chains run every damage case: about 40 s alone, several times that beside the full suite.
  }, 300000);
  const scoreIn = (report: HarnessReport, family: FaultFamily) => report.families.find((found) => found.family === family)!;

  it.each(families)("stays within its bound: %s", (family) => {
    const found = scoreIn(solved, family);
    const [median, worst] = BOUNDS[family];
    const broken = [
      // Negated so a car never drawn (NaN) fails too.
      !(found.medianError <= median) && `median ${found.medianError.toFixed(1)} m, bound ${median}`,
      !(found.worstError <= worst) && `worst ${found.worstError.toFixed(1)} m, bound ${worst}`,
      ...FAULTS.map((fault) => found[fault] > 0 && `${fault} ${found[fault]}`),
    ].filter(Boolean);
    expect(broken).toEqual([]);
  });

  it.each(families)("is no worse than the current chain: %s", (family) => {
    const [before, after] = [scoreIn(current, family), scoreIn(solved, family)];
    const worse = [
      ...(["medianError", "worstError"] as const).map(
        (key) => !(after[key] <= before[key] + EQUAL_METRES) && `${key} ${after[key].toFixed(1)} m, was ${before[key].toFixed(1)}`,
      ),
      ...FAULTS.map((fault) => after[fault] > before[fault] && `${fault} ${after[fault]}, was ${before[fault]}`),
    ].filter(Boolean);
    expect(worse).toEqual([]);
  });
});
