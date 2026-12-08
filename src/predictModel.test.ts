import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildPrediction,
  defaultRound,
  earlierRounds,
  predictionRows,
  previousQualifyingOrder,
  roundOptions,
  scoreSummary,
  seasonLine,
  sessionFromParam,
  usedLine,
  type ResultsIndex,
} from "./predictModel";
import type { SessionIndex, Weekend } from "./sessionData";

const results = JSON.parse(readFileSync("public/data/results-2026.json", "utf8")) as ResultsIndex;
const sessionIndex = JSON.parse(readFileSync("public/data/sessions/index.json", "utf8")) as SessionIndex;
const loadWeekend = (round: number) => JSON.parse(readFileSync(`public/data/sessions/2026-round-${String(round).padStart(2, "0")}.json`, "utf8")) as Weekend;

describe("round picker", () => {
  const options = roundOptions(sessionIndex, results);

  it("lists 2026 rounds in order and marks the ones without practice data", () => {
    expect(options.map((option) => option.round)).toEqual([...options.map((option) => option.round)].sort((a, b) => a - b));
    expect(options.find((option) => option.round === 16)?.hasPractice).toBe(true);
    // With no session index, no round has practice.
    expect(roundOptions(null, results).some((option) => option.hasPractice)).toBe(false);
  });

  it("opens the asked-for round, else the latest round with practice", () => {
    expect(defaultRound(options, 6)).toBe(6);
    const latest = options.filter((option) => option.hasPractice).at(-1)?.round;
    expect(defaultRound(options, 99)).toBe(latest);
    expect(defaultRound(options, null)).toBe(latest);
    expect(defaultRound([...options, { round: 99, event: "No practice", hasPractice: false }], null)).toBe(latest);
    expect(defaultRound([], null)).toBeNull();
  });

  it("reads the session from the address, qualifying by default", () => {
    expect(sessionFromParam("race")).toBe("race");
    expect(sessionFromParam(null)).toBe("qualifying");
    expect(sessionFromParam("nonsense")).toBe("qualifying");
  });
});

describe("history and baselines", () => {
  it("uses only earlier rounds", () => {
    expect(earlierRounds(results, 5).map((past) => past.round)).toEqual([1, 2, 3, 4]);
  });

  it("has no previous qualifying order for round 1", () => {
    expect(previousQualifyingOrder(results, 1)).toBeNull();
    expect(previousQualifyingOrder(results, 2)?.[0]).toBe(results["1"].results.find((row) => row.qualifyingPosition === 1)?.code);
  });
});

describe("rows and scores", () => {
  it("shows a positive difference when a driver beat the prediction, and none before the session is run", () => {
    const predicted = [
      { code: "A", team: "T", place: 1, reasons: [] },
      { code: "B", team: "T", place: 2, reasons: [] },
    ];
    expect(predictionRows(predicted, ["B", "A"]).map((row) => row.placesBetter)).toEqual([-1, 1]);
    expect(predictionRows(predicted, null).every((row) => row.realPlace === null && row.placesBetter === null)).toBe(true);
  });

  it("says plainly when the baseline was closer", () => {
    const summary = scoreSummary(["B", "A", "C"], ["A", "B", "C"], ["A", "B", "C"], "the grid order");
    expect(summary.lines.at(-1)).toBe("So the grid order was closer than the prediction, by 0.7 places.");
  });

  it("reports the held-out race check without spin", () => {
    expect(seasonLine("race")).toContain("does not beat it yet");
    expect(seasonLine("qualifying")).toContain("so it beats it");
  });
});

describe("a real weekend", () => {
  it("round 16 race: every driver once, a real place each, scored against the grid", () => {
    const data = buildPrediction(loadWeekend(16), results, "race");
    expect(data.rows.length).toBeGreaterThan(18);
    expect(new Set(data.rows.map((row) => row.code)).size).toBe(data.rows.length);
    expect(data.rows.every((row) => row.realPlace !== null)).toBe(true);
    expect(data.score?.baselineName).toBe("the grid order");
    expect(data.score?.baseline).not.toBeNull();
    expect(data.usedLine).toContain("the real grid");
  });

  it("round 6 notes the wet practice it left out", () => {
    const weekend = loadWeekend(6);
    const wet = weekend.sessions.some((session) => session.name.startsWith("Practice") && session.weather.rain);
    const line = usedLine(weekend, earlierRounds(results, 6), "qualifying", true);
    expect(line.includes("wet")).toBe(wet);
    expect(line).toContain("rounds 1‑5");
  });

  it("round 1 qualifying has nothing earlier to compare with", () => {
    const data = buildPrediction(loadWeekend(1), results, "qualifying");
    expect(data.usedLine).toContain("first race of the year");
    expect(data.score?.baseline).toBeNull();
  });
});
