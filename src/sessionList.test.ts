import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { indexRound, type SessionIndex, type Weekend } from "./sessionData";
import { buildSessionOptions, findSession, qualifyingColumns, sessionKind } from "./sessionList";

const file = (round: number): Weekend => JSON.parse(readFileSync(`public/data/sessions/2026-round-${String(round).padStart(2, "0")}.json`, "utf8"));
const kinds = (options: ReturnType<typeof buildSessionOptions>) => options.map((option) => option.kind);

describe("sessionKind", () => {
  it("maps FastF1 names and rejects unknown ones", () => {
    const names = ["Practice 1", "Practice 2", "Practice 3", "Sprint Qualifying", "Sprint Shootout", "Sprint", "Qualifying", "Race"];
    expect(names.map(sessionKind)).toEqual(["FP1", "FP2", "FP3", "SQ", "SQ", "Sprint", "Q", "Race"]);
    expect(sessionKind("Warm-up")).toBeNull();
  });
});

describe("buildSessionOptions", () => {
  it("lists a conventional weekend with practice, qualifying and race", () => {
    const options = buildSessionOptions(file(1), true);
    expect(kinds(options)).toEqual(["FP1", "FP2", "FP3", "Q", "Race"]);
    expect(options.every((option) => option.available)).toBe(true);
    expect(options.find((option) => option.kind === "Q")?.subparts).toEqual(["Q1", "Q2", "Q3"]);
  });

  it("lists a sprint weekend with SQ and Sprint and no FP2 or FP3", () => {
    const options = buildSessionOptions(file(2), true);
    expect(kinds(options)).toEqual(["FP1", "SQ", "Sprint", "Q", "Race"]);
    expect(options.find((option) => option.kind === "SQ")?.subparts).toEqual(["SQ1", "SQ2", "SQ3"]);
  });

  it("lists only the Race for a weekend without a file", () => {
    expect(buildSessionOptions(null, true)).toEqual([{ kind: "Race", label: "Race", available: true }]);
  });

  it("greys out sessions with no data", () => {
    expect(buildSessionOptions(null, false)[0]).toMatchObject({ kind: "Race", available: false, reason: "No timing data yet" });
    const missing = file(1);
    missing.sessions = missing.sessions.filter((session) => session.name !== "Practice 3");
    expect(buildSessionOptions(missing, true).find((option) => option.kind === "FP3")).toMatchObject({ available: false, reason: "No timing data yet" });
  });
});

describe("qualifyingColumns", () => {
  it("matches the file for one driver and orders by position", () => {
    const session = findSession(file(2), "Q")!;
    const columns = qualifyingColumns(session);
    const raw = session.results.find((result) => result.code === "ANT")!;
    const ant = columns.find((column) => column.code === "ANT")!;
    expect([ant.q1, ant.q2, ant.q3, ant.reached]).toEqual([raw.q1, raw.q2, raw.q3, "Q3"]);
    const positions = columns.map((column) => column.position ?? 99);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(columns.find((column) => column.q2 === null)?.reached).toBe("Q1");
  });
});

describe("sessions/index.json", () => {
  const index: SessionIndex = JSON.parse(readFileSync("public/data/sessions/index.json", "utf8"));
  const codes = (year: number, round: number) => indexRound(index, year, round)?.sessions.map((session) => session.code);

  it("lists round 1 and round 2 of 2026 as the dropdown expects", () => {
    expect(codes(2026, 1)).toEqual(["FP1", "FP2", "FP3", "Q", "R"]);
    expect(codes(2026, 2)).toEqual(["FP1", "SQ", "Sprint", "Q", "R"]);
    expect(kinds(buildSessionOptions(file(2), true))).toEqual(codes(2026, 2)!.map((code) => (code === "R" ? "Race" : code)));
  });

  it("lists nothing but the Race as publishable for 2025: imported sessions are local", () => {
    const rounds2025 = index.rounds.filter((entry) => entry.year === 2025);
    expect(rounds2025.length).toBeGreaterThan(0);
    // Some rounds have only imported sessions (no race file); whatever is not local is the Race.
    for (const entry of rounds2025) expect(entry.sessions.filter((session) => !session.local && session.code !== "R")).toEqual([]);
    expect(codes(2025, 4)).toContain("R");
    expect(buildSessionOptions(null, true)).toHaveLength(1);
  });

  it("matches the weekend files and never names a file", () => {
    for (const round of index.rounds.filter((entry) => entry.year === 2026 && entry.sessions.some((s) => s.code !== "R"))) {
      const weekend = file(round.round);
      const filed = round.sessions.filter((session) => session.code !== "R").map((session) => session.code);
      expect(filed, `round ${round.round}`).toEqual(buildSessionOptions(weekend, false).filter((o) => o.available).map((o) => o.kind));
    }
    expect(JSON.stringify(index)).not.toMatch(/\.json/);
  });
});
