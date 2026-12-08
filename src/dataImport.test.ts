// The data importer (npm run data, data:setup, data:weekly) and what keeps its output off the public site.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildCalendar, calendarChanges, nextRound } from "../scripts/data/calendar.mjs";
import { importData, parseList } from "../scripts/data/importer.mjs";
import { createNet, parseEnv, SourceDownError } from "../scripts/data/net.mjs";
import { readHistory, writeHistory, writeResultsIndex } from "../scripts/data/results.mjs";
import { setupPlan } from "../scripts/data/setup.mjs";
import { REFRESH_DAYS, weekendLines, weeklyYears } from "../scripts/data/weekly.mjs";
import { assertNoBlockedRaces, blockedRaceFiles, isLocalOnlySession, localOnlyPrefixes, removeBlockedFiles, withoutBlockedResults } from "../scripts/deployGuard.mjs";
import { importWeekend, weekendFile } from "../scripts/import_sessions_ti.mjs";
import { championshipBefore, type SeasonResults, type SessionsFile } from "./gridCard";
import { buildPrediction, type ResultsIndex } from "./predictModel";
import type { Weekend } from "./sessionData";

const folders: string[] = [];
function folder(files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), "data-import-"));
  folders.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}
afterEach(() => folders.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true })));

const answer = (status: number, body: unknown = {}) => ({ status, ok: status === 200, arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(body)).buffer });
const quick = { sleep: async () => {}, gaps: {} };

const qualifyingRow = { position: "1", Driver: { code: "AAA" }, Q1: "1:30.000", Q2: "", Q3: "" };
const lapColumns = {
  drv: ["AAA"], lap: [1], time: [90], s1: [30], s2: [30], s3: [30], compound: ["SOFT"], life: [1], fresh: [true], stint: [1],
  pin: ["None"], pout: ["None"], status: ["1"], del: [false], iacc: [true], ff1G: [false], lSD: ["2024-03-01T16:00:00"],
};
const sources = (url: string): unknown => {
  const path = decodeURIComponent(url);
  if (path.includes("/Practice 1/")) return null;
  if (path.endsWith("session_info.json")) return { session_info: { Name: "Qualifying", StartDate: "2024-03-01T19:00:00", GmtOffset: "03:00:00", Meeting: { Name: "Test Grand Prix", Location: "Testville", Country: { Name: "Testland" } } } };
  if (path.endsWith("session_laptimes.json")) return lapColumns;
  if (path.endsWith("drivers.json")) return { drivers: [{ driver: "AAA", dn: "1", team: "Team" }] };
  if (path.endsWith("weather.json")) return { wAT: [20], wTT: [30], wR: [false] };
  if (path.includes("qualifying.json")) return { MRData: { RaceTable: { Races: [{ round: "1", QualifyingResults: [qualifyingRow] }] } } };
  return null;
};
const event = { year: 2024, round: 1, event: "Test Grand Prix", date: "2024-03-02" };

describe("downloads", () => {
  it("waits and retries on a rate limit, keeps the answer and does not ask twice", async () => {
    const root = folder();
    const statuses = [429, 200];
    const waits: number[] = [];
    const net = createNet({ gaps: {}, sleep: async (ms) => void waits.push(ms), fetchImpl: async () => answer(statuses.shift()!, { a: 1 }) });
    const cacheFile = join(root, "a.json");
    expect(await net.json("https://example.test/a", { cacheFile })).toEqual({ a: 1 });
    expect(await net.json("https://example.test/a", { cacheFile })).toEqual({ a: 1 });
    expect(net.totals).toMatchObject({ requests: 2, cached: 1 });
    expect(waits).toContain(3000);
  });

  it("does not keep an incomplete answer, gives null for nothing there, and says when a source is down", async () => {
    const cacheFile = join(folder(), "a.json");
    const net = createNet({ ...quick, fetchImpl: async (url) => answer(url.endsWith("gone") ? 404 : url.endsWith("down") ? 503 : 200) });
    await net.json("https://example.test/a", { cacheFile, usable: () => false });
    expect(existsSync(cacheFile)).toBe(false);
    expect(await net.json("https://example.test/gone")).toBeNull();
    await expect(net.json("https://example.test/down")).rejects.toBeInstanceOf(SourceDownError);
  });

  it("sends a user's key only to its own service, under a generic name", async () => {
    const sent: Record<string, string>[] = [];
    const net = createNet({ ...quick, env: parseEnv('# note\nOPENF1_ACCESS_TOKEN="abc"\nEMPTY=\n'), fetchImpl: async (_url, init) => (sent.push(init!.headers!), answer(200)) });
    await net.json("https://api.openf1.org/v1/sessions");
    await net.json("https://api.jolpi.ca/ergast/f1/2026.json");
    expect(sent[0]).toEqual({ "User-Agent": "data-check", Authorization: "Bearer abc" });
    expect(sent[1]).toEqual({ "User-Agent": "data-check" });
  });
});

describe("importing a weekend", () => {
  const net = () => createNet({ ...quick, fetchImpl: async (url) => (sources(url) ? answer(200, sources(url)) : answer(404)) });

  it("writes a file the deploy drops, checks it against Jolpica, and does not fetch it again", async () => {
    const root = folder();
    const options = { cacheDir: join(root, "cache"), dataDir: join(root, "data") };
    const first = await importWeekend(event, ["FP1", "Q"], { ...options, net: net() });
    expect(first).toMatchObject({ status: "written", added: ["Q"], missing: ["FP1"], conflicts: [] });
    const path = weekendFile(options.dataDir, 2024, 1);
    expect(JSON.parse(readFileSync(path, "utf8")).provenance.localOnly).toBe(true);
    const again = net();
    expect((await importWeekend(event, ["Q"], { ...options, net: again })).status).toBe("unchanged");
    expect(again.totals.requests).toBe(0);
    expect(() => assertNoBlockedRaces(root, new Set(), [])).toThrow(/local-only/);
    expect(removeBlockedFiles(join(options.dataDir, "sessions"), new Set(), [])).toHaveLength(1);
  });

  it("logs an official time no imported lap matches", async () => {
    const root = folder();
    const wrong = createNet({
      ...quick,
      fetchImpl: async (url) => {
        const body = url.includes("session_laptimes") ? { ...lapColumns, time: [91] } : sources(url);
        return body ? answer(200, body) : answer(404);
      },
    });
    const found = await importWeekend(event, ["Q"], { net: wrong, cacheDir: join(root, "cache"), dataDir: root });
    expect(found.conflicts).toMatchObject([{ code: "AAA", check: "Q1 best lap" }]);
  });

  it("never replaces a FastF1 export", async () => {
    const root = folder({ "sessions/2024-round-01.json": '{"sessions":[]}' });
    expect((await importWeekend(event, ["Q"], { net: net(), cacheDir: join(root, "cache"), dataDir: root, force: true })).status).toBe("kept-fastf1");
  });
});

describe("refreshing what is already imported", () => {
  type Published = { lapTime: number; winner: string };
  const circuit = { circuitId: "t", Location: { lat: "1", long: "2", locality: "Testville", country: "Testland" } };
  const scheduled = { round: "1", raceName: "Test Grand Prix", date: "2024-03-02", time: "15:00:00Z", Circuit: circuit, Qualifying: { date: "2024-03-01", time: "16:00:00Z" } };
  const rounds = (race: unknown) => ({ MRData: { RaceTable: { Races: [race] } } });

  /** Stubbed sources for a one-round season, saying what is `published` now. No real requests. */
  const season = (published: Published) => (url: string) => {
    if (url.endsWith("2024.json?limit=100")) return rounds(scheduled);
    if (url.includes("openf1")) return [];
    if (url.includes("results.json")) {
      const row = { position: "1", positionText: "1", grid: "1", status: "Finished", Driver: { code: published.winner }, Constructor: { constructorId: "x", name: "Team" } };
      return rounds({ round: "1", Results: [row] });
    }
    if (url.includes("session_laptimes")) return { ...lapColumns, time: [published.lapTime] };
    return sources(url);
  };
  const stub = (answers: (url: string) => unknown) =>
    createNet({ ...quick, fetchImpl: async (url) => (answers(url) ? answer(200, answers(url)) : answer(404)) });

  async function run(root: string, published: Published, options: { now: string; force?: boolean; refreshDays?: number }) {
    const dataDir = join(root, "data");
    await importData({
      ...options,
      now: Date.parse(options.now),
      years: [2024],
      kinds: ["q", "results"],
      net: stub(season(published)),
      dataDir,
      cacheDir: join(root, "cache"),
      bakedDir: join(root, "baked"),
      conflictsFile: join(root, "conflicts.json"),
      log: () => {},
    });
    const weekend = JSON.parse(readFileSync(weekendFile(dataDir, 2024, 1), "utf8"));
    return { lapTime: weekend.sessions[0].drivers.AAA.time[0], winner: readHistory(dataDir, 2024)["1"].results[0].code };
  }

  const first = { lapTime: 90, winner: "AAA" };
  const corrected = { lapTime: 91, winner: "BBB" };

  it("keeps what is stored on a plain run, and fetches it again past the cache with force", async () => {
    const root = folder();
    const now = "2024-06-01T00:00:00Z";
    expect(await run(root, first, { now })).toEqual(first);
    expect(await run(root, corrected, { now })).toEqual(first);
    expect(await run(root, corrected, { now, force: true })).toEqual(corrected);
  });

  it("fetches a recent round again in the weekly run, and leaves an older one", async () => {
    const root = folder();
    await run(root, first, { now: "2024-03-03T00:00:00Z" });
    expect(await run(root, corrected, { now: "2024-03-25T00:00:00Z", refreshDays: REFRESH_DAYS })).toEqual(first);
    expect(await run(root, corrected, { now: "2024-03-10T00:00:00Z", refreshDays: REFRESH_DAYS })).toEqual(corrected);
  });

  it("never replaces a complete session with an incomplete answer", async () => {
    const root = folder();
    const options = { cacheDir: join(root, "cache"), dataDir: root };
    await importWeekend(event, ["Q"], { ...options, net: stub(sources) });
    const before = readFileSync(weekendFile(root, 2024, 1), "utf8");
    const gap = stub((url) => (url.includes("qualifying.json") ? null : sources(url)));
    expect((await importWeekend(event, ["Q"], { ...options, net: gap, force: true })).status).toBe("unchanged");
    expect(readFileSync(weekendFile(root, 2024, 1), "utf8")).toBe(before);
  });
});

describe("imported data stays off the public site", () => {
  const entry = { event: "E", location: "L", results: [] };

  it("holds back a session file with no provenance unless it was already published", () => {
    expect(isLocalOnlySession({}, "2026-round-16.json")).toBe(false);
    for (const name of ["2026-round-23.json", "2024-round-05.json", "2025-round-01.json", undefined]) expect(isLocalOnlySession({}, name), name).toBe(true);
  });

  it("marks results without a race file local, drops them from a deploy and refuses them in a build", () => {
    const data = folder({ "races.json": "[]" });
    writeHistory(data, 2026, { "19": entry });
    writeResultsIndex(data, join(data, "baked"), 2026);
    const index = JSON.parse(readFileSync(join(data, "results-2026.json"), "utf8"));
    expect(index["19"].local).toBe(true);
    expect(withoutBlockedResults({ "1": entry, ...index }, 2026, new Set())).toEqual({ "1": entry });
    expect(() => assertNoBlockedRaces(folder({ "data/results-2026.json": JSON.stringify(index) }), new Set(), [])).toThrow(/results index/);
    for (const path of ["data/history/results-2026.json", "data/calendar-2026.json"]) {
      expect(() => assertNoBlockedRaces(folder({ [path]: "{}" }), new Set(), []), path).toThrow(/imported data/);
    }
    expect(() => assertNoBlockedRaces(folder({ "data/pit-loss-history.json": "{}" }), new Set(), [])).not.toThrow();
  });

  it("keeps a published race's entry when its race file isn't on this machine", () => {
    const data = folder({ "races.json": '[{"year":2026,"round":1,"file":"2026-round-01.json"}]', "results-2026.json": JSON.stringify({ "1": entry }) });
    writeResultsIndex(data, join(data, "baked"), 2026);
    expect(JSON.parse(readFileSync(join(data, "results-2026.json"), "utf8"))).toEqual({ "1": entry });
  });

  it("publishes exactly what was published before from the real data: rounds 1 to 16", () => {
    const blocked = blockedRaceFiles();
    const results = JSON.parse(readFileSync("public/data/results-2026.json", "utf8"));
    const rounds = Array.from({ length: 16 }, (_, i) => String(i + 1));
    expect(Object.keys(withoutBlockedResults(results, 2026, blocked))).toEqual(rounds);
    const dist = folder(Object.fromEntries(readdirSync("public/data/sessions").map((name) => [`sessions/${name}`, readFileSync(`public/data/sessions/${name}`, "utf8")])));
    removeBlockedFiles(join(dist, "sessions"), blocked, localOnlyPrefixes());
    expect(readdirSync(join(dist, "sessions")).sort()).toEqual([...rounds.map((round) => `2026-round-${round.padStart(2, "0")}.json`), "index.json"]);
  });
});

describe("the imported 2026 results", () => {
  const results = JSON.parse(readFileSync("public/data/results-2026.json", "utf8")) as ResultsIndex & SeasonResults;
  const weekend = (round: number) => JSON.parse(readFileSync(`public/data/sessions/2026-round-${String(round).padStart(2, "0")}.json`, "utf8"));

  it("fill rounds 19, 21 and 22 for Predict and the championship count, with Qatar's qualifying times", () => {
    for (const round of [19, 21, 22]) expect(results[round].results).toHaveLength(22);
    expect(buildPrediction(weekend(22) as Weekend, results, "race").score).not.toBeNull();
    const sessions = Object.fromEntries(Array.from({ length: 22 }, (_, i) => [i + 1, weekend(i + 1) as SessionsFile]));
    expect(championshipBefore("RUS", 23, { season: results, sessions }).kind).toBe("points");
    const qualifying = (weekend(22) as Weekend).sessions.find((session) => session.name === "Qualifying")!;
    expect(qualifying.results.filter((row) => row.q1 !== null)).toHaveLength(22);
  });
});

describe("calendar, setup and weekly", () => {
  const race = (time: string) => ({ round: "23", raceName: "Abu Dhabi Grand Prix", date: "2026-12-06", time, Circuit: { circuitId: "yas", Location: { lat: "1", long: "2", locality: "Yas", country: "UAE" } }, FirstPractice: { date: "2026-12-04", time: "09:30:00Z" } });

  it("lists a weekend's sessions, and says what moved", () => {
    const before = buildCalendar(2026, [race("13:00:00Z")]);
    expect(before.rounds[0].sessions.map((session) => session.kind)).toEqual(["FP1", "R"]);
    expect(calendarChanges(before, buildCalendar(2026, [race("14:00:00Z")]))).toEqual(["Abu Dhabi Grand Prix: R moved from 2026-12-06T13:00:00Z to 2026-12-06T14:00:00Z"]);
    const now = Date.parse("2026-12-05T00:00:00Z");
    expect(nextRound(before, now)?.round).toBe(23);
    expect(weekendLines(before, now)[1]).toBe("  FP1 2026-12-04 09:30 UTC (over)");
    expect(weeklyYears(Date.parse("2027-01-04"))).toEqual([2026, 2027]);
  });

  it("reads round lists and refuses nonsense", () => {
    expect(parseList("1,3-5", "round")).toEqual([1, 3, 4, 5]);
    for (const text of ["", "a", "5-1", "1;2"]) expect(() => parseList(text, "round")).toThrow(/Unexpected round/);
  });

  it("tells a new user what needs no key and what needs their own access", () => {
    const text = setupPlan({ years: [2026], kinds: ["fp", "results"], dataDir: "x", races: 2, missing: [{ year: 2026, round: 2 }] }).join("\n");
    expect(text).toMatch(/no account or key needed/);
    expect(text).toMatch(/1 of 2 listed races/);
    expect(text).toMatch(/--rounds 2 --replay-export/);
  });
});
