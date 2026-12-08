// Checks every exported race against its official result, so a track the export handles
// badly shows up as a failing test rather than a replay that quietly looks wrong.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RaceResult } from "./points";
import {
  buildCarConditions,
  buildProgressTimeline,
  buildTrackPositions,
  nearestOnPolyline,
  positionAt,
  standingsAt,
  type Replay,
} from "./replayData";

const DATA_DIR = "public/data";
const roundFiles = readdirSync(DATA_DIR).filter((name) => /^\d{4}-round-\d{2}\.json$/.test(name));
/** Same rule as scripts/build_race_index.py: races with most position data missing aren't replayable. */
const MIN_POSITION_COVERAGE = 0.5;

function positionCoverage(replay: Replay): number {
  const shares = replay.drivers.map((d) => d.x.filter((x) => x !== null).length / d.x.length).sort((a, b) => a - b);
  return shares[Math.floor(shares.length / 2)];
}

const replays = roundFiles
  // The races as the app shows them: cleaned by npm run bake (Monaco 2026 rebuilt from lap times).
  .map((file) => ({ file, replay: JSON.parse(readFileSync(`public/baked/${file}`, "utf8")) as Replay }))
  .filter(({ replay }) => positionCoverage(replay) >= MIN_POSITION_COVERAGE);
const KNOWN_COMPOUNDS = ["SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET", "UNKNOWN"];

describe.each(replays)("$file", ({ file, replay }) => {
  const positions = buildTrackPositions(replay);
  const timeline = buildProgressTimeline(replay, positions);
  const conditions = buildCarConditions(replay, positions);
  const codeOf = (number: string) => replay.drivers.find((d) => d.number === number)!.code;

  it("has the front of the grid at the start line at lights out", () => {
    // The export's start line against its own readings: the clean-up clears confusing start
    // readings (Spa 2025's rolling start), which would leave a car further back to measure.
    const replay = JSON.parse(readFileSync(`${DATA_DIR}/${file}`, "utf8")) as Replay;
    // Mostly filled in from timing by the export (Monaco 2026): its start is checked once cleaned.
    const shares = replay.drivers.map((d) => d.measuredShare ?? 1).sort((m, n) => m - n);
    if (shares[Math.floor(shares.length / 2)] < 0.5) return;
    // The pole-sitter, or the next car on the grid if the pole-sitter has no position then.
    const front = [...replay.drivers]
      .filter((d) => d.gridPosition !== null && positionAt(replay, d, replay.lightsOut - 1) !== null)
      .sort((a, b) => a.gridPosition! - b.gridPosition!)[0];
    if (!front) {
      // No car has a position at the start (China 2026's feed starts 3 s late): check instead
      // that position data begins within a few seconds, so the replay isn't missing the start.
      const firstFix = Math.min(...replay.drivers.map((d) => d.x.findIndex((x) => x !== null)).filter((i) => i >= 0));
      expect(firstFix * replay.frameSeconds - replay.lightsOut).toBeLessThan(5);
      return;
    }
    const [lineX, lineY] = replay.track.startLine!;
    const position = positionAt(replay, front, replay.lightsOut - 1)!;
    // On the track (measured to the line between outline points, which can be 70 m apart on a
    // fast straight), and at the start: pole within 30 m, plus ~9 m per grid slot further back.
    expect(nearestOnPolyline(replay.track.outline, position, true).distance).toBeLessThan(200); // 20 m
    const allowance = 300 + (front.gridPosition! - 1) * 90;
    expect(Math.hypot(position[0] - lineX, position[1] - lineY)).toBeLessThan(allowance);
  });

  it("draws the finish line where cars are when their lap officially ends (timing and positions line up)", () => {
    const [lineX, lineY] = replay.track.outline[0];
    const distances = replay.drivers.flatMap((driver) =>
      driver.laps.flatMap((lap) => {
        if (lap.end == null || lap.end < replay.lightsOut || lap.end > replay.raceFinish) return [];
        const position = positionAt(replay, driver, lap.end);
        return position ? [Math.hypot(position[0] - lineX, position[1] - lineY)] : [];
      }),
    );
    distances.sort((a, b) => a - b);
    expect(distances[Math.floor(distances.length / 2)]).toBeLessThan(500); // median within 50 m
  });

  it("counts the official number of laps for every car", () => {
    const counted = Object.fromEntries(
      // A car that didn't start sits behind the grid, below zero laps: count that as 0.
      replay.drivers.map((d, i) => [d.code, Math.max(Math.floor(timeline[i][replay.frameCount - 1]), 0)]),
    );
    const official = Object.fromEntries(replay.results.map((r) => [codeOf(r.number), r.lapsCompleted]));
    expect(counted).toEqual(official);
  });

  it("finishes in the order cars crossed the line (the official order before post-race penalties)", () => {
    // Undo post-race time penalties among the cars that finished; everyone else stays put.
    const crossedAt = (r: RaceResult) => (r.gapSeconds ?? 0) - (r.timePenaltySeconds ?? 0);
    const finishers = replay.results.filter((r) => r.status === "Finished" || r.status === "Lapped");
    const leadLap = finishers
      .filter((r) => r.lapsCompleted === replay.results[0].lapsCompleted)
      .sort((a, b) => crossedAt(a) - crossedAt(b));
    const roadOrder = [...leadLap, ...replay.results.filter((r) => !leadLap.includes(r))];
    const end = (replay.frameCount - 1) * replay.frameSeconds;
    expect(standingsAt(replay, timeline, conditions, end).map((s) => s.driver.code)).toEqual(
      roadOrder.map((r) => codeOf(r.number)),
    );
  });

  it("hardly ever shows a classified finisher as stopped (no false incidents from a frozen feed)", () => {
    const offenders = replay.drivers
      .map((driver, index) => ({
        driver: driver.code,
        classified: replay.results.find((r) => r.number === driver.number)!.classified,
        status: replay.results.find((r) => r.number === driver.number)!.status,
        stoppedSeconds: conditions[index].filter((condition) => condition === "STOPPED").length * replay.frameSeconds,
      }))
      // Classified finishers only: a car that spent ages in the garage (Stroll, Australia, 43 of
      // 58 laps) really was stopped. A minute or so can be real too (Alonso stopped under a yellow
      // at Zandvoort and carried on); the floods this guards against were 2-35 minutes per car.
      .filter((car) => car.classified && (car.status === "Finished" || car.status === "Lapped") && car.stoppedSeconds > 100);
    expect(offenders).toEqual([]);
  });

  it("has a lap and tyre for every car at any moment, even cars that didn't start", () => {
    for (const share of [0, 0.25, 0.5, 0.75, 1]) {
      const seconds = share * (replay.frameCount - 1) * replay.frameSeconds;
      for (const standing of standingsAt(replay, timeline, conditions, seconds)) {
        expect(KNOWN_COMPOUNDS).toContain(standing.lap.compound);
      }
    }
  });

  it("only has tyre compounds the app can draw", () => {
    for (const driver of replay.drivers) for (const lap of driver.laps) expect(KNOWN_COMPOUNDS).toContain(lap.compound);
  });
});
