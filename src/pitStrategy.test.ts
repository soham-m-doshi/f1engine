// Backtests the Circle of Doom's maths on every exported race (2024-2026): each stop and each real
// undercut attempt is predicted using only what was known at the time, then compared with what
// actually happened.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BELIEVABLE_SHARE,
  expectedPitLoss,
  measureStopLosses,
  pitLossHistory,
  SAFETY_CAR_SHARE,
  UNDERCUT_GAIN_BY_LAPS_LATER,
  undercutChance,
} from "./pitStrategy";
import type { DriverReplay, Replay } from "./replayData";
import { trackStatusAt } from "./replayData";

const DATA_DIR = "public/data";
const replays = readdirSync(DATA_DIR)
  .filter((name) => /^\d{4}-round-\d{2}\.json$/.test(name))
  .map((file) => JSON.parse(readFileSync(`${DATA_DIR}/${file}`, "utf8")) as Replay);

const history = pitLossHistory(replays);

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** A car pitted with the car directly ahead within this many seconds, and that car pitted soon after. */
const UNDERCUT_GAP = 3;
const MAX_LAPS_BETWEEN_STOPS = 3;

interface Attempt {
  race: string;
  behind: string;
  ahead: string;
  gap: number;
  lapsLater: number;
  gainActual: number;
  actual: boolean;
}

function inLapOf(driver: DriverReplay, entry: number) {
  return driver.laps.find((lap) => lap.end != null && lap.start <= entry && entry < lap.end);
}

function undercutAttempts(replay: Replay): Attempt[] {
  const attempts: Attempt[] = [];
  const lapOf = (driver: DriverReplay, n: number) => driver.laps.find((lap) => lap.lap === n);
  for (const behind of replay.drivers) {
    for (const stop of behind.pitStops) {
      const inLap = inLapOf(behind, stop.entry);
      const before = inLap && lapOf(behind, inLap.lap - 1);
      if (!inLap || !before?.position || before.end == null || before.position < 2) continue;
      const ahead = replay.drivers.find((d) => lapOf(d, inLap.lap - 1)?.position === before.position! - 1);
      const aheadBefore = ahead && lapOf(ahead, inLap.lap - 1);
      if (!ahead || aheadBefore?.end == null) continue;
      const gap = before.end - aheadBefore.end;
      if (gap <= 0 || gap > UNDERCUT_GAP) continue;
      const aheadStop = ahead.pitStops.find((s) => s.entry > stop.entry);
      const aheadInLap = aheadStop && inLapOf(ahead, aheadStop.entry);
      if (!aheadInLap) continue;
      const lapsLater = aheadInLap.lap - inLap.lap;
      if (lapsLater < 1 || lapsLater > MAX_LAPS_BETWEEN_STOPS) continue;
      const finalLap = aheadInLap.lap + 1;
      const behindFinal = lapOf(behind, finalLap);
      const aheadFinal = lapOf(ahead, finalLap);
      if (behindFinal?.end == null || aheadFinal?.end == null) continue;
      // Gaps this big mean something else happened (a spin, a penalty, a lapping mix-up).
      if (Math.abs(behindFinal.end - aheadFinal.end) > 20) continue;
      // Only clean attempts: green from the first stop to the end of the second out-lap, and the car
      // behind didn't stop again in between.
      if (replay.trackStatus.some((c) => c.start > stop.entry && c.start < aheadFinal.end! && !["GREEN", "YELLOW"].includes(c.status))) continue;
      if (!["GREEN", "YELLOW"].includes(trackStatusAt(replay, stop.entry))) continue;
      if (behind.pitStops.some((s) => s.entry > stop.entry && s.entry < aheadFinal.end!)) continue;
      attempts.push({
        race: `${replay.year} ${replay.location}`,
        behind: behind.code,
        ahead: ahead.code,
        gap,
        lapsLater,
        gainActual: gap - (behindFinal.end - aheadFinal.end),
        actual: behindFinal.end < aheadFinal.end,
      });
    }
  }
  return attempts;
}

describe("pit strategy backtest", () => {
  // Each green-flag stop predicted from the stops before it (or the same track's earlier season).
  const greenErrors: number[] = [];
  // Each race's estimate at half distance against the median of all its stops: the kind of error
  // that put MultiViewer's ghost 6 s out at Singapore.
  const raceErrors: number[] = [];
  for (const replay of replays) {
    const measured = measureStopLosses(replay);
    const green = measured.filter((loss) => loss.condition === "GREEN");
    for (const loss of green) {
      const estimate = expectedPitLoss(replay, "GREEN", loss.entry, history, measured);
      if (estimate) greenErrors.push(Math.abs(loss.seconds - estimate.seconds));
    }
    const halfway = replay.lightsOut + (replay.raceFinish - replay.lightsOut) / 2;
    const estimate = expectedPitLoss(replay, "GREEN", halfway, history, measured);
    // Measured estimates only: a new track's typical-loss fallback is shown as estimated.
    if (estimate && estimate.source !== "typical" && green.length >= 5) raceErrors.push(Math.abs(estimate.seconds - median(green.map((l) => l.seconds))));
  }
  const share = (list: number[], limit: number) => list.filter((e) => e <= limit).length / list.length;

  it("puts each race's green-flag ghost within 2 s of its real pit loss", () => {
    console.log(`Race-level pit loss within 2 s: ${raceErrors.filter((e) => e <= 2).length}/${raceErrors.length}`);
    expect(share(raceErrors, 2)).toBeGreaterThan(0.9);
  });

  it("puts most single green-flag stops within 3 s of the ghost", () => {
    console.log(`Single stops within 2 s: ${(100 * share(greenErrors, 2)).toFixed(0)}%, within 3 s: ${(100 * share(greenErrors, 3)).toFixed(0)}% of ${greenErrors.length}`);
    expect(share(greenErrors, 3)).toBeGreaterThan(0.75);
  });

  const attempts = replays.flatMap(undercutAttempts);

  it("uses the Safety Car / VSC shares of a green stop that believable races show", () => {
    for (const condition of ["SC", "VSC"] as const) {
      const [low, high] = BELIEVABLE_SHARE[condition];
      const shares = replays.flatMap((replay) => {
        const losses = measureStopLosses(replay);
        const green = losses.filter((l) => l.condition === "GREEN").map((l) => l.seconds);
        const neutral = losses.filter((l) => l.condition === condition).map((l) => l.seconds);
        if (green.length < 3 || neutral.length < 3) return [];
        const share = median(neutral) / median(green);
        return share >= low && share <= high ? [share] : [];
      });
      expect(Math.abs(median(shares) - SAFETY_CAR_SHARE[condition]), condition).toBeLessThan(0.03);
    }
  });

  it("never shows a Safety Car or VSC pit loss that isn't a believable share of the green one", () => {
    for (const replay of replays) {
      const measured = measureStopLosses(replay);
      const green = expectedPitLoss(replay, "GREEN", replay.raceFinish, history, measured);
      if (!green) continue;
      for (const condition of ["SC", "VSC"] as const) {
        const loss = expectedPitLoss(replay, condition, replay.raceFinish, history, measured)!;
        const [low, high] = BELIEVABLE_SHARE[condition];
        expect(loss.seconds / green.seconds, `${replay.year} ${replay.location} ${condition}`).toBeGreaterThanOrEqual(low - 1e-9);
        expect(loss.seconds / green.seconds).toBeLessThanOrEqual(high + 1e-9);
      }
    }
  });

  it("uses the average undercut gains the 2024-2026 races really show", () => {
    UNDERCUT_GAIN_BY_LAPS_LATER.forEach((gain, index) => {
      const same = attempts.filter((a) => a.lapsLater === index + 1);
      const average = same.reduce((sum, a) => sum + a.gainActual, 0) / same.length;
      expect(Math.abs(average - gain)).toBeLessThan(0.3);
    });
  });

  it("gives undercut chances that beat always guessing the usual rate", () => {
    const rate = attempts.filter((a) => a.actual).length / attempts.length;
    // Brier score: the mean squared error of a chance against what happened (lower is better).
    const brier = (chanceOf: (a: Attempt) => number) =>
      attempts.reduce((sum, a) => sum + (chanceOf(a) - (a.actual ? 1 : 0)) ** 2, 0) / attempts.length;
    const model = brier((a) => undercutChance(a.gap, a.lapsLater));
    const usual = brier(() => rate);
    console.log(`Undercut: ${attempts.length} attempts, worked ${(100 * rate).toFixed(0)}%; Brier ${model.toFixed(3)} vs ${usual.toFixed(3)} for always guessing that rate`);
    expect(model).toBeLessThan(usual);
  });
});
