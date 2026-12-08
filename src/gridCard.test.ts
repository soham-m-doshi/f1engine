// The starting grid's driver card, worked out from the real 2026 files.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildGridCard,
  championshipBefore,
  formatLapTime,
  gridNotes,
  qualifyingFor,
  type GridCardInput,
  type GridContext,
  type SeasonResults,
  type SessionsFile,
} from "./gridCard";
import { loadRace } from "./testRaces";

const season = JSON.parse(readFileSync("public/data/results-2026.json", "utf8")) as SeasonResults;
const sessionsOf = (round: number) =>
  JSON.parse(readFileSync(`public/data/sessions/2026-round-${String(round).padStart(2, "0")}.json`, "utf8")) as SessionsFile;
const sessions: GridContext["sessions"] = {};
for (let round = 1; round <= 22; round++) sessions[round] = sessionsOf(round);
const context: GridContext = { season, sessions };

/** The card input for `code` on the grid of 2026 round `round`, read from the race file. */
function input(round: number, code: string, extra: Partial<GridCardInput> = {}): GridCardInput {
  const race = loadRace(`2026-round-${String(round).padStart(2, "0")}.json`);
  const driver = race.drivers.find((d) => d.code === code)!;
  const result = race.results.find((r) => r.number === driver.number)!;
  return {
    code,
    team: driver.team,
    year: 2026,
    round,
    gridPosition: driver.gridPosition,
    qualifyingPosition: result.qualifyingPosition,
    status: result.status,
    pitLaneStart: driver.pitLaneStart,
    raceControl: race.raceControl,
    context,
    ...extra,
  };
}

describe("grid card", () => {
  it("formats lap times", () => {
    expect(formatLapTime(72.578)).toBe("1:12.578");
    expect(formatLapTime(60.5)).toBe("1:00.500");
  });

  it("gives the qualifying time and segment that set the grid place (Russell, Canada)", () => {
    expect(qualifyingFor(sessions[5], "RUS")).toEqual({ kind: "time", time: "1:12.578", segment: "Q3", session: "Qualifying" });
  });

  it("says why a driver has no qualifying time (Strolls, Australia) and when the weekend has no session", () => {
    expect(qualifyingFor(sessions[1], "STR")).toEqual({ kind: "no-time", reason: "Set no time in qualifying" });
    expect(qualifyingFor(undefined, "RUS")).toEqual({ kind: "no-session" });
  });

  it("has no points before the first round", () => {
    expect(championshipBefore("RUS", 1, context)).toEqual({ kind: "first-round" });
  });

  it("adds up race and sprint points of the earlier rounds, matching the race files", () => {
    let expected = 0;
    for (let round = 1; round <= 4; round++) {
      const race = loadRace(`2026-round-0${round}.json`);
      expected += race.results.find((r) => r.number === "63")!.points;
      expected += sessions[round].sessions.find((s) => s.name === "Sprint")?.results.find((r) => r.code === "RUS")?.points ?? 0;
    }
    const before = championshipBefore("RUS", 5, context);
    expect(before).toMatchObject({ kind: "points", points: expected });
    expect(before.kind === "points" && before.position).toBeGreaterThanOrEqual(1);
  });

  it("says no data, naming the round, when an earlier round is missing (without round 19's results)", () => {
    const { "19": _missing, ...without } = season;
    expect(championshipBefore("RUS", 20, { season: without, sessions })).toEqual({ kind: "no-data", missingRounds: [19] });
    expect(championshipBefore("RUS", 5, { season: null, sessions })).toEqual({ kind: "no-data", missingRounds: [] });
  });

  it("notes a driver who did not start (Piastri, Australia)", () => {
    expect(gridNotes(input(1, "PIA"))).toContain("Did not start (DNS)");
  });

  it("notes a pit lane start (Perez, round 16) and not as a grid penalty", () => {
    const notes = gridNotes(input(16, "PER"));
    expect(notes).toContain("Starts from the pit lane");
    expect(notes.some((n) => n.startsWith("Grid penalty"))).toBe(false);
  });

  it("notes a grid penalty from the places lost, with the stewards' reason when race control gave one", () => {
    const plain = gridNotes(input(5, "STR"));
    expect(plain[0]).toContain("1 place lost (qualified P21, starts P22)");
    expect(plain[0]).toContain("Reason not in the race control messages");
    const withReason = gridNotes(
      input(5, "STR", {
        raceControl: [{ time: 0, kind: "penalty", message: "FIA STEWARDS: GRID PENALTY FOR CAR 18 (STR) - IMPEDING ANOTHER DRIVER" }],
      }),
    );
    expect(withReason[0]).toContain("Reason: IMPEDING ANOTHER DRIVER");
    expect(gridNotes(input(5, "BOT")).some((n) => n.startsWith("Grid penalty"))).toBe(false);
  });

  it("notes a replacement driver, and the regular they replace (Lawson at Red Bull, round 12)", () => {
    expect(gridNotes(input(12, "LAW"))).toEqual([expect.stringContaining("Replacing HAD")]);
    expect(gridNotes(input(12, "VER")).some((n) => n.startsWith("Replacing"))).toBe(false);
    expect(gridNotes(input(12, "LIN")).some((n) => n.startsWith("Replacing"))).toBe(false);
  });

  it("builds a whole card for the first round of a season with nothing earlier", () => {
    const card = buildGridCard(input(1, "RUS"));
    expect(card.championship).toEqual({ kind: "first-round" });
    expect(card.qualifying.kind).toBe("time");
    expect(card.gridPosition).toBe(1);
  });
});
