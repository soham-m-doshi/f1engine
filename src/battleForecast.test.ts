import { describe, expect, it } from "vitest";
import { battleForecast, findBattles, forecastBattle, timedLaps } from "./battleForecast";
import { listedRaceFiles, loadRace } from "./testRaces";
import { timingLineGaps } from "./timingGaps";

const flat = (n: number, value: number) => Array<number>(n).fill(value);
const allClean = (n: number) => Array<boolean>(n).fill(true);

describe("battleForecast", () => {
  it("catches in 4 laps when closing 0.3 s a lap from 1.2 s", () => {
    const result = battleForecast({ gapNow: 1.2, lapsA: flat(4, 90), lapsB: flat(4, 90.3), clean: allClean(4), lapsRemaining: 30 });
    expect(result.trend).toBe("closing");
    expect(result.closingPerLap).toBeCloseTo(0.3, 9);
    expect(result.lapsToCatch).toBe(4);
    expect(result.beforeFinish).toBe(true);
    expect(result.lastLaps).toHaveLength(4);
    expect(result.lastLaps[0].delta).toBeCloseTo(0.3, 9);
  });

  it("says extending when the car behind is slower", () => {
    const result = battleForecast({ gapNow: 1.0, lapsA: flat(4, 90.4), lapsB: flat(4, 90), clean: allClean(4), lapsRemaining: 30 });
    expect(result.trend).toBe("extending");
    expect(result.lapsToCatch).toBeNull();
    expect(result.closingPerLap).toBeCloseTo(-0.4, 9);
  });

  it("is unknown with only two clean laps", () => {
    const result = battleForecast({ gapNow: 1, lapsA: flat(2, 90), lapsB: flat(2, 91), clean: allClean(2), lapsRemaining: 30 });
    expect(result.trend).toBe("unknown");
    expect(result.closingPerLap).toBeNull();
    expect(result.lapsToCatch).toBeNull();
  });

  it("leaves a pit lap out", () => {
    // The pit lap (3 s slower for the car behind) would turn a 0.3 s gain into a loss if it counted.
    const lapsA = [90, 90, 93, 90, 90];
    const lapsB = [90.3, 90.3, 90.3, 90.3, 90.3];
    const clean = [true, true, false, true, true];
    const result = battleForecast({ gapNow: 1.2, lapsA, lapsB, clean, lapsRemaining: 30 });
    expect(result.trend).toBe("closing");
    expect(result.closingPerLap).toBeCloseTo(0.3, 9);
    expect(result.lastLaps[result.lastLaps.length - 3].clean).toBe(false);
  });

  it("leaves a safety car lap out and falls back to unknown when too few remain", () => {
    const result = battleForecast({ gapNow: 1, lapsA: [90, 120, 90], lapsB: [90.3, 125, 90.3], clean: [true, false, true], lapsRemaining: 30 });
    expect(result.trend).toBe("unknown");
  });

  it("uses only the last 4 clean laps", () => {
    const lapsA = [90, 90, 90, 90, 90];
    const lapsB = [95, 90.3, 90.3, 90.3, 90.3];
    const result = battleForecast({ gapNow: 0.6, lapsA, lapsB, clean: allClean(5), lapsRemaining: 30 });
    expect(result.closingPerLap).toBeCloseTo(0.3, 9);
    expect(result.lapsToCatch).toBe(2);
  });

  it("uses 3 laps when only 3 are clean", () => {
    const result = battleForecast({ gapNow: 0.6, lapsA: flat(3, 90), lapsB: flat(3, 90.3), clean: allClean(3), lapsRemaining: 30 });
    expect(result.lapsToCatch).toBe(2);
  });

  it("calls equal pace level", () => {
    const result = battleForecast({ gapNow: 1, lapsA: flat(4, 90), lapsB: flat(4, 90), clean: allClean(4), lapsRemaining: 30 });
    expect(result.trend).toBe("level");
    expect(result.lapsToCatch).toBeNull();
  });

  it("calls a rate just under 0.05 s level and 0.05 s closing", () => {
    expect(battleForecast({ gapNow: 1, lapsA: flat(4, 90), lapsB: flat(4, 90.049), clean: allClean(4), lapsRemaining: 30 }).trend).toBe("level");
    expect(battleForecast({ gapNow: 1, lapsA: flat(4, 90), lapsB: flat(4, 90.05), clean: allClean(4), lapsRemaining: 30 }).trend).toBe("closing");
  });

  it("caps laps to catch at 20", () => {
    const result = battleForecast({ gapNow: 1.4, lapsA: flat(4, 90), lapsB: flat(4, 90.06), clean: allClean(4), lapsRemaining: 60 });
    expect(result.lapsToCatch).toBe(20);
  });

  it("rounds laps to catch up", () => {
    const result = battleForecast({ gapNow: 1, lapsA: flat(4, 90), lapsB: flat(4, 90.3), clean: allClean(4), lapsRemaining: 30 });
    expect(result.lapsToCatch).toBe(4);
  });

  it("gives 0 laps when the gap is already 0", () => {
    const result = battleForecast({ gapNow: 0, lapsA: flat(4, 90), lapsB: flat(4, 90.3), clean: allClean(4), lapsRemaining: 30 });
    expect(result.lapsToCatch).toBe(0);
  });

  it("flags a catch that comes after the flag", () => {
    const result = battleForecast({ gapNow: 1.2, lapsA: flat(4, 90), lapsB: flat(4, 90.3), clean: allClean(4), lapsRemaining: 2 });
    expect(result.lapsToCatch).toBe(4);
    expect(result.beforeFinish).toBe(false);
    expect(battleForecast({ gapNow: 1.2, lapsA: flat(4, 90), lapsB: flat(4, 90.3), clean: allClean(4), lapsRemaining: 0 }).beforeFinish).toBe(false);
  });

  it("handles empty arrays", () => {
    const result = battleForecast({ gapNow: 1, lapsA: [], lapsB: [], clean: [], lapsRemaining: 10 });
    expect(result.trend).toBe("unknown");
    expect(result.lastLaps).toEqual([]);
  });

  it("rejects NaN and infinite input", () => {
    const ok = { gapNow: 1, lapsA: flat(4, 90), lapsB: flat(4, 90.3), clean: allClean(4), lapsRemaining: 10 };
    expect(() => battleForecast({ ...ok, gapNow: NaN })).toThrow(RangeError);
    expect(() => battleForecast({ ...ok, lapsRemaining: NaN })).toThrow(RangeError);
    expect(() => battleForecast({ ...ok, lapsA: [90, NaN, 90, 90] })).toThrow(RangeError);
    expect(() => battleForecast({ ...ok, lapsB: [90, Infinity, 90, 90] })).toThrow(RangeError);
  });

  it("rejects arrays of different lengths", () => {
    expect(() => battleForecast({ gapNow: 1, lapsA: flat(4, 90), lapsB: flat(3, 90), clean: allClean(4), lapsRemaining: 10 })).toThrow(RangeError);
  });

  it("labels the table with official lap numbers when given", () => {
    const result = battleForecast({ gapNow: 1, lapsA: flat(5, 90), lapsB: flat(5, 90.3), clean: allClean(5), lapsRemaining: 10, lapNumbers: [10, 11, 12, 13, 14] });
    expect(result.lastLaps.map((l) => l.lap)).toEqual([11, 12, 13, 14]);
  });
});

describe("findBattles on a real race", () => {
  const file = listedRaceFiles.find((name) => name.startsWith("2026-"))!;
  const replay = loadRace(file);

  it("returns adjacent pairs inside 1.5 s on two laps running", () => {
    let found = 0;
    for (let lap = 2; lap <= replay.totalLaps; lap++) {
      const now = new Map(timingLineGaps(replay, lap).map((g) => [g.driver, g]));
      for (const battle of findBattles(replay, lap)) {
        found++;
        const behind = now.get(battle.behind)!;
        const ahead = now.get(battle.ahead)!;
        expect(behind.place).toBe(ahead.place + 1);
        expect(battle.place).toBe(ahead.place);
        expect(battle.gap).toBeLessThanOrEqual(1.5);
        expect(battle.gap).toBe(behind.interval);
      }
    }
    expect(found).toBeGreaterThan(0);
  });

  it("finds none on lap 1", () => {
    expect(findBattles(replay, 1)).toEqual([]);
  });

  it("forecasts a found battle without throwing", () => {
    for (let lap = 5; lap <= replay.totalLaps; lap++) {
      const battle = findBattles(replay, lap)[0];
      if (!battle) continue;
      const forecast = forecastBattle(replay, battle);
      expect(["closing", "extending", "level", "unknown"]).toContain(forecast.trend);
      expect(forecast.lastLaps.length).toBeLessThanOrEqual(4);
      return;
    }
    throw new Error("no battle found after lap 5");
  });

  it("marks lap 1 and pit laps as not clean", () => {
    const driver = replay.drivers.find((d) => d.pitStops.length > 0)!;
    const laps = timedLaps(replay, driver);
    expect(laps[0].clean).toBe(false);
    const stop = driver.pitStops[0];
    const inLap = driver.laps.find((l) => l.end != null && l.start <= stop.entry && stop.entry <= l.end)!;
    expect(laps.find((l) => l.lap === inLap.lap)!.clean).toBe(false);
  });
});
