import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countOvertakes } from "./overtakes";
import {
  constructorFantasyPoints,
  fantasyPoints,
  fantasyQualifyingPoints,
  pitStopPoints,
  qualifyingBonus,
  resultTimeText,
  type RaceResult,
} from "./points";
import { buildCarConditions, buildProgressTimeline, buildTrackPositions, type Replay } from "./replayData";
import { breakdownText } from "./resultsView";

const sepang = JSON.parse(readFileSync("public/data/2026-round-16.json", "utf8")) as Replay;
const result = (lastName: string): RaceResult => sepang.results.find((r) => r.lastName === lastName)!;
const winnerLaps = sepang.results[0].lapsCompleted;

describe("official results", () => {
  it("has the official classification and points: VER 25, ANT 18, HAM 15, nobody below 10th scores", () => {
    expect(sepang.results.slice(0, 3).map((r) => [r.lastName, r.points])).toEqual([
      ["Verstappen", 25],
      ["Antonelli", 18],
      ["Hamilton", 15],
    ]);
    expect(sepang.results.slice(10).every((r) => r.points === 0)).toBe(true);
  });

  it("shows the winner's race time, gaps for the rest, and DNF for retirements", () => {
    expect(resultTimeText(result("Verstappen"), winnerLaps)).toBe("1:47:14.808");
    expect(resultTimeText(result("Antonelli"), winnerLaps)).toBe("+2.307s");
    expect(resultTimeText(result("Russell"), winnerLaps)).toBe("DNF");
    expect(resultTimeText(result("Bottas"), winnerLaps)).toBe("DNF");
  });

  it("shows DNS for a car that didn't start, and notes a post-race time penalty in the gap", () => {
    expect(resultTimeText({ ...result("Bottas"), status: "Did not start", lapsCompleted: 0 }, winnerLaps)).toBe("DNS");
    const penalised = { ...result("Leclerc"), gapSeconds: 27.258, timePenaltySeconds: 20 };
    expect(resultTimeText(penalised, winnerLaps)).toBe("+27.258s (incl. 20 s pen.)");
  });
});

describe("F1 Fantasy points", () => {
  it("scores qualifying 10 for pole down to 1 for P10, 0 after, -5 with no time", () => {
    expect(fantasyQualifyingPoints(result("Verstappen"))).toBe(10);
    expect(fantasyQualifyingPoints(result("Bortoleto"))).toBe(1); // qualified 10th
    expect(fantasyQualifyingPoints(result("Lawson"))).toBe(0); // qualified 11th
    expect(fantasyQualifyingPoints({ ...result("Lawson"), qualifyingTimeSet: false })).toBe(-5);
  });

  it("gives Verstappen pole, the win and fastest lap: 10 + 25 + 10, plus his overtakes", () => {
    expect(fantasyPoints(result("Verstappen"), 1)).toMatchObject({
      qualifying: 10,
      raceResult: 25,
      positions: 0,
      fastestLap: 10,
      total: 46,
    });
  });

  it("counts places from the starting grid, not qualifying (Lindblad: 22nd to 10th is +12)", () => {
    expect(fantasyPoints(result("Lindblad"), 0).positions).toBe(12);
  });

  it("charges places lost to a classified retirement (Russell, 7th to 20th: -13)", () => {
    expect(fantasyPoints(result("Russell"), 0)).toMatchObject({ positions: -13, notClassified: 0 });
  });

  it("gives an unclassified car -20 and no places gained or lost (Bottas)", () => {
    expect(fantasyPoints(result("Bottas"), 0)).toMatchObject({ raceResult: 0, positions: 0, notClassified: -20 });
  });

  it("describes the breakdown, leaving out anything that scored nothing", () => {
    expect(breakdownText(fantasyPoints(result("Verstappen"), 1))).toBe("Quali +10 · Race +25 · Overtakes +1 · Fastest lap +10");
  });
});

describe("countOvertakes", () => {
  const positions = buildTrackPositions(sepang);
  const overtakes = countOvertakes(sepang, buildProgressTimeline(sepang, positions), buildCarConditions(sepang, positions));

  // The official game counted 27 for Verstappen from P20 at Melbourne 2026, so a real race can go
  // well into the 20s; more than 30 would mean position wobble being counted as passes.
  it("gives realistic counts: nobody over 30, and Bottas (out on lap 9) none", () => {
    for (const count of overtakes.values()) expect(count).toBeLessThanOrEqual(30);
    const bottas = sepang.drivers.find((d) => d.code === "BOT")!.number;
    expect(overtakes.get(bottas)).toBe(0);
  });

  it("finds overtakes in a wet race that mixed up the field", () => {
    const total = [...overtakes.values()].reduce((sum, count) => sum + count, 0);
    expect(total).toBeGreaterThan(30);
  });
});

describe("F1 Fantasy constructor scoring", () => {
  it("scores the team's fastest pit stop in the official bands", () => {
    expect(pitStopPoints(1.99)).toBe(20);
    expect(pitStopPoints(2.0)).toBe(10);
    expect(pitStopPoints(2.19)).toBe(10);
    expect(pitStopPoints(2.2)).toBe(5);
    expect(pitStopPoints(2.5)).toBe(2);
    expect(pitStopPoints(3.0)).toBe(0);
  });

  it("adds the world record bonus only for an official stop under 1.80 s", () => {
    const team = [] as Parameters<typeof constructorFantasyPoints>[0];
    expect(constructorFantasyPoints(team, 22, { seconds: 1.79, official: true }, true).worldRecordStop).toBe(15);
    expect(constructorFantasyPoints(team, 22, { seconds: 1.8, official: true }, true).worldRecordStop).toBe(0);
    expect(constructorFantasyPoints(team, 22, { seconds: 1.7, official: false }, true).worldRecordStop).toBe(0);
  });

  it("gives the qualifying bonus for the furthest either driver got", () => {
    const quali = (position: number) => ({ qualifyingTimeSet: true, qualifyingPosition: position }) as RaceResult;
    expect(qualifyingBonus([quali(1), quali(2)], 22)).toBe(10);
    expect(qualifyingBonus([quali(5), quali(14)], 22)).toBe(5);
    expect(qualifyingBonus([quali(12), quali(16)], 22)).toBe(3);
    expect(qualifyingBonus([quali(15), quali(18)], 22)).toBe(1);
    expect(qualifyingBonus([quali(19), quali(22)], 22)).toBe(-1);
  });
});
