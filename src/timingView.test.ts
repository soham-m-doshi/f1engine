import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { indexRound, type SessionIndex, type Weekend } from "./sessionData";
import { findSession } from "./sessionList";
import {
  bestLap,
  chosenSession,
  formatGap,
  formatLapTime,
  practiceRows,
  qualifyingRows,
  sessionPickerOptions,
  sessionSearch,
  sprintRows,
  weatherLine,
} from "./timingView";

const index: SessionIndex = JSON.parse(readFileSync("public/data/sessions/index.json", "utf8"));
const weekend = (round: number): Weekend =>
  JSON.parse(readFileSync(`public/data/sessions/2026-round-${String(round).padStart(2, "0")}.json`, "utf8"));
const kinds = (year: number, round: number) => sessionPickerOptions(indexRound(index, year, round)).map((option) => option.kind);

describe("sessionPickerOptions", () => {
  it("lists a conventional round's sessions in weekend order", () => {
    expect(kinds(2026, 1)).toEqual(["FP1", "FP2", "FP3", "Q", "Race"]);
  });

  it("lists a sprint round with sprint qualifying and sprint", () => {
    expect(kinds(2026, 2)).toEqual(["FP1", "SQ", "Sprint", "Q", "Race"]);
  });

  it("offers the Race only for a round the index lacks", () => {
    expect(kinds(2025, 99)).toEqual(["Race"]);
    expect(sessionPickerOptions(undefined).map((option) => option.kind)).toEqual(["Race"]);
  });

  it("marks positions missing for every non-race session but keeps the race replay", () => {
    const options = sessionPickerOptions(indexRound(index, 2026, 2));
    expect(options.filter((option) => option.kind !== "Race").every((option) => !option.hasPositions)).toBe(true);
    expect(options.find((option) => option.kind === "Race")?.hasPositions).toBe(true);
  });
});

describe("chosenSession and sessionSearch", () => {
  const options = sessionPickerOptions(indexRound(index, 2026, 1));

  it("takes the session from the address, falling back to the Race", () => {
    expect(chosenSession("Q", options).kind).toBe("Q");
    expect(chosenSession("SQ", options).kind).toBe("Race");
    expect(chosenSession(null, options).kind).toBe("Race");
  });

  it("keeps the old race address and adds the session for others", () => {
    expect(sessionSearch(2026, 1, "Race")).toBe("?year=2026&round=1");
    expect(sessionSearch(2026, 1, "FP2")).toBe("?year=2026&round=1&session=FP2");
  });
});

describe("formatting", () => {
  it("formats lap times and gaps", () => {
    expect(formatLapTime(93.305)).toBe("1:33.305");
    expect(formatLapTime(61.05)).toBe("1:01.050");
    expect(formatLapTime(28.276)).toBe("28.276");
    expect(formatLapTime(null)).toBe("–");
    expect(formatGap(0.6744)).toBe("+0.674");
    expect(formatGap(null)).toBe("–");
  });
});

describe("practiceRows", () => {
  const session = findSession(weekend(1), "FP1")!;
  const rows = practiceRows(session);

  it("orders drivers by best lap with gaps to the fastest", () => {
    const timed = rows.filter((row) => row.time !== null);
    expect(timed.length).toBeGreaterThan(0);
    for (let i = 1; i < timed.length; i++) expect(timed[i].time!).toBeGreaterThanOrEqual(timed[i - 1].time!);
    expect(rows[0]).toMatchObject({ position: 1, gap: null });
    expect(timed[1].gap).toBeCloseTo(timed[1].time! - timed[0].time!, 6);
  });

  it("takes the best lap and its sectors from the file, skipping deleted laps", () => {
    const leader = rows[0];
    const laps = session.drivers[leader.code];
    const i = laps.time.findIndex((time, lap) => time === leader.time && !laps.deleted[lap]);
    expect(i).toBeGreaterThanOrEqual(0);
    expect([leader.s1, leader.s2, leader.s3]).toEqual([laps.s1[i], laps.s2[i], laps.s3[i]]);
    expect(leader.lapsRun).toBe(laps.lap.length);
  });

  it("returns no best lap for a driver with no laps", () => {
    expect(bestLap(session, "XXX")).toEqual({ time: null, s1: null, s2: null, s3: null, lapsRun: 0 });
  });
});

describe("qualifyingRows", () => {
  it("matches the file's Q1-Q3 times and draws the two cut lines", () => {
    const session = findSession(weekend(1), "Q")!;
    const rows = qualifyingRows(session)!;
    const raw = session.results.find((result) => result.code === "ALB")!;
    expect(rows.find((row) => row.code === "ALB")).toMatchObject({ q1: raw.q1, q2: raw.q2, q3: raw.q3, reached: "Q2" });
    expect(rows.filter((row) => row.cutBelow).map((row) => row.reached)).toEqual(["Q3", "Q2"]);
  });

  it("returns null when sprint qualifying has no segment times in the file", () => {
    expect(qualifyingRows(findSession(weekend(2), "SQ")!)).toBeNull();
  });
});

describe("sprintRows", () => {
  it("shows the winner's time, gaps behind and statuses for non-finishers", () => {
    const rows = sprintRows(findSession(weekend(2), "Sprint")!);
    expect(rows[0]).toMatchObject({ position: 1, code: "RUS", result: "33:38.998", points: 8 });
    expect(rows[1].result).toBe("+0.674");
    expect(rows.at(-1)?.result).toBe("Retired");
  });
});

describe("weatherLine", () => {
  it("summarises the session weather", () => {
    expect(weatherLine(findSession(weekend(2), "FP1")!)).toBe("Air 13°C · Track 21.3°C · Dry");
  });
});
