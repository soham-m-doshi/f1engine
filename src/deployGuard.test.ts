// The public site must never carry a race exported through Soham's F1 TV login.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { holdBackNew, keepMissingListings } from "../scripts/data/replayExport.mjs";
import { buildSessionIndex } from "../scripts/sessionIndex.mjs";
import { assertNoBlockedRaces, blockedRaceFiles, isBlockedName, localOnlyPrefixes, mayInform, publishableRaceFiles, removeBlockedFiles, removeUnlistedSolved, withoutBlockedRaces, withoutBlockedResults } from "../scripts/deployGuard.mjs";

const blocked = new Set(["2026-round-17.json"]);
const folders: string[] = [];
function build(files: Record<string, string>): string {
  const dist = mkdtempSync(join(tmpdir(), "deploy-guard-"));
  folders.push(dist);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dist, path, ".."), { recursive: true });
    writeFileSync(join(dist, path), content);
  }
  return dist;
}
afterEach(() => folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true })));

describe("deploy guard", () => {
  it("drops the login races from the list and keeps the others", () => {
    const races = [{ file: "2026-round-16.json" }, { file: "2026-round-17.json" }];
    expect(withoutBlockedRaces(races, blocked)).toEqual([{ file: "2026-round-16.json" }]);
  });

  it("passes a build with no login race", () => {
    const dist = build({ "data/races.json": '[{"file":"2026-round-16.json"}]', "baked/2026-round-16.json": "{}" });
    expect(() => assertNoBlockedRaces(dist, blocked)).not.toThrow();
  });

  it("refuses a build holding a login race file, wherever it is", () => {
    expect(() => assertNoBlockedRaces(build({ "baked/2026-round-17.json": "{}" }), blocked)).toThrow(/F1 TV login/);
    expect(() => assertNoBlockedRaces(build({ "assets/deep/2026-round-17.json": "{}" }), blocked)).toThrow(/F1 TV login/);
  });

  it("refuses a race list that still names a login race", () => {
    const dist = build({ "data/races.json": '[{"file":"2026-round-17.json"}]' });
    expect(() => assertNoBlockedRaces(dist, blocked)).toThrow(/names F1 TV login races/);
  });

  it("lists the races Soham named, and no build exists to publish by accident", () => {
    expect([...blockedRaceFiles()].sort()).toEqual(["2026-round-17.json", "2026-round-18.json", "2026-round-20.json"]);
    expect(() => assertNoBlockedRaces(join(tmpdir(), "no-such-build"), blocked)).toThrow(/No build/);
  });

  it("catches every file of a blocked round, whatever follows the round number", () => {
    for (const path of ["2026-round-17.json", "2026-round-17-q.json", "sessions/2026-round-17.json", "positions/2026-round-17-q.json"]) {
      expect(() => assertNoBlockedRaces(build({ [path]: "{}" }), blocked, []), path).toThrow(/F1 TV login/);
    }
    expect(() => assertNoBlockedRaces(build({ "sessions/2026-round-03.json": "{}", "2026-round-03.json": "{}" }), blocked, [])).not.toThrow();
    expect(isBlockedName("2026-round-170.json", blocked)).toBe(false);
  });

  it("drops only the blocked rounds' files from the published sessions folder", () => {
    const dist = build({
      "data/sessions/2026-round-03.json": "{}",
      "data/sessions/2026-round-17.json": "{}",
      "data/sessions/2026-round-17-q.json": "{}",
    });
    const removed = removeBlockedFiles(join(dist, "data/sessions"), blocked, []);
    expect(removed).toHaveLength(2);
    expect(() => assertNoBlockedRaces(dist, blocked, [])).not.toThrow();
  });

  it("also blocks the prefixes in the local-only list, and an index that names them", () => {
    expect(() => assertNoBlockedRaces(build({ "positions/2026-round-05-q.json": "{}" }), blocked, ["2026-round-05"])).toThrow(/F1 TV login/);
    const dist = build({ "sessions/index.json": '{"files":["2026-round-17-q.json"]}' });
    expect(() => assertNoBlockedRaces(dist, blocked, [])).toThrow(/local-only/);
  });
});

describe("results index in the deploy", () => {
  const index = { "16": { results: [] }, "17": { results: [] } };

  it("drops a blocked round's results entry and keeps the rest", () => {
    expect(Object.keys(withoutBlockedResults(index, 2026, blocked))).toEqual(["16"]);
    expect(Object.keys(withoutBlockedResults(index, 2025, blocked))).toEqual(["16", "17"]);
  });

  it("refuses a results index that still holds a blocked round, and passes a cleaned one", () => {
    expect(() => assertNoBlockedRaces(build({ "data/results-2026.json": JSON.stringify(index) }), blocked, [])).toThrow(/results index/);
    const clean = JSON.stringify(withoutBlockedResults(index, 2026, blocked));
    expect(() => assertNoBlockedRaces(build({ "data/results-2026.json": clean }), blocked, [])).not.toThrow();
  });
});

describe("session index in the deploy", () => {
  const sessionsDir = (files: Record<string, unknown>) => {
    const dist = build(Object.fromEntries(Object.entries(files).map(([name, body]) => [`data/sessions/${name}`, JSON.stringify(body)])));
    return join(dist, "data/sessions");
  };
  const weekend = { event: "Test GP", sessions: [{ name: "Qualifying", results: [{}], weather: {}, drivers: { AAA: { lap: [1], compound: ["SOFT"] } } }] };
  const races = [{ year: 2026, round: 3, event: "Three" }, { year: 2026, round: 17, event: "Seventeen" }];

  it("lists the sessions per round and marks blocked rounds local only in the local copy", () => {
    const dir = sessionsDir({ "2026-round-03.json": weekend, "2026-round-17.json": weekend });
    const local = buildSessionIndex({ sessionsDir: dir, races, blocked, localOnly: [], includeLocal: true });
    expect(local.rounds.map((r) => [r.round, r.sessions.map((s) => `${s.code}${s.local ? "!" : ""}`)])).toEqual([
      [3, ["Q", "R"]],
      [17, ["Q!", "R!"]],
    ]);
  });

  it("leaves a blocked round out of the deployed index, so the guard passes", () => {
    const dir = sessionsDir({ "2026-round-03.json": weekend, "2026-round-17.json": weekend });
    removeBlockedFiles(dir, blocked, []);    const deployed = buildSessionIndex({ sessionsDir: dir, races, blocked, localOnly: [], includeLocal: false });
    expect(deployed.rounds.map((r) => r.round)).toEqual([3]);
    writeFileSync(join(dir, "index.json"), JSON.stringify(deployed));
    expect(() => assertNoBlockedRaces(join(dir, "../.."), blocked, [])).not.toThrow();
  });

  it("refuses a deploy whose sessions folder still holds a blocked round", () => {
    const dir = sessionsDir({ "2026-round-03.json": weekend, "2026-round-17.json": weekend });
    expect(() => assertNoBlockedRaces(join(dir, "../.."), blocked, [])).toThrow(/F1 TV login/);
  });

  it("keeps the standalone preview pages when it removes blocked files", () => {
    const dist = build({ "previews/walkthrough.html": "<html></html>", "data/2026-round-17.json": "{}" });
    removeBlockedFiles(dist, blocked, []);
    expect(existsSync(join(dist, "previews/walkthrough.html"))).toBe(true);
    expect(existsSync(join(dist, "data/2026-round-17.json"))).toBe(false);
  });
});

describe("pit solver files in the deploy", () => {
  const real = blockedRaceFiles();
  const listed = localOnlyPrefixes();
  const held = ["2026-round-17.json", "2026-round-18.json", "2026-round-20.json", "2026-round-21.json", "2026-round-22.json"];
  const races = JSON.stringify([{ file: "2026-round-16.json" }, { file: "2026-round-19.json" }]);
  const published = { "data/races.json": races, "solved/2026-round-16.json": "[]", "solved/2026-round-19.json": "[]" };

  it("passes a build holding the solver files of listed races only", () => {
    expect(() => assertNoBlockedRaces(build(published), real, listed)).not.toThrow();
  });

  it("refuses the solver file of every blocked and local-only race", () => {
    for (const file of held) {
      expect(() => assertNoBlockedRaces(build({ ...published, [`solved/${file}`]: "[]" }), real, listed), file).toThrow(/Refusing/);
    }
  });

  it("drops the solver file of every race that isn't on the published list, and keeps the rest", () => {
    const extra = [...held, "2026-round-23.json", "notes.txt"];
    const dist = build({ ...published, ...Object.fromEntries(extra.map((file) => [`solved/${file}`, "[]"])) });
    expect(removeUnlistedSolved(dist, new Set(["2026-round-16.json", "2026-round-19.json"])).sort()).toEqual(extra.sort());
    expect(existsSync(join(dist, "solved/2026-round-19.json"))).toBe(true);
    expect(() => assertNoBlockedRaces(dist, real, listed)).not.toThrow();
  });

  it("fails closed: refuses solver files of an unlisted race, and any solver file without a race list", () => {
    expect(() => assertNoBlockedRaces(build({ ...published, "solved/2026-round-23.json": "[]" }), real, listed)).toThrow(/race list/);
    expect(() => assertNoBlockedRaces(build({ "solved/2026-round-16.json": "[]" }), real, listed)).toThrow(/race list/);
    expect(() => assertNoBlockedRaces(build({ ...published, "data/races.json": "not json" }), real, listed)).toThrow();
  });

  it("never lets a held-back race shape a published race's solver file", () => {
    for (const file of held) {
      expect(mayInform(file, "2025-round-18.json", real, listed), file).toBe(false);
      expect(mayInform(file, "2026-round-17.json", real, listed), file).toBe(true);
    }
    expect(mayInform("2026-round-19.json", "2025-round-21.json", real, listed)).toBe(true);
  });
});

describe("races on the local-only list in the deploy", () => {
  const localOnly = ["sessions/2026-round-19", "2026-round-05"];
  const races = ["04", "05", "17", "19"].map((round) => ({ file: `2026-round-${round}.json` }));
  const results = { "4": {}, "5": {}, "17": {}, "19": {} };

  it("drops them with the login races from the race list and results, so the build passes", () => {
    const listed = withoutBlockedRaces(races, blocked, localOnly);
    expect(listed.map((race) => race.file)).toEqual(["2026-round-04.json", "2026-round-19.json"]);
    const index = withoutBlockedResults(results, 2026, blocked, localOnly);
    expect(Object.keys(index)).toEqual(["4", "19"]);
    const dist = build({ "data/races.json": JSON.stringify(listed), "data/results-2026.json": JSON.stringify(index) });
    expect(() => assertNoBlockedRaces(dist, blocked, localOnly)).not.toThrow();
  });

  it("refuses a race list or results index that still names one, even without its race file", () => {
    const list = build({ "data/races.json": '[{"file":"2026-round-05.json"}]' });
    expect(() => assertNoBlockedRaces(list, blocked, localOnly)).toThrow(/race list/);
    const index = build({ "data/results-2026.json": '{"5":{}}' });
    expect(() => assertNoBlockedRaces(index, blocked, localOnly)).toThrow(/results index/);
  });

  it("keeps them and the login races out of files made for the site, such as the pit loss history", () => {
    const files = ["2025-round-18.json", ...[16, 17, 18, 19, 20, 21, 22].map((round) => `2026-round-${round}.json`)];
    expect(publishableRaceFiles(files, blockedRaceFiles())).toEqual(["2025-round-18.json", "2026-round-16.json", "2026-round-19.json"]);
  });
});

describe("replay export and the local-only list", () => {
  const race = (round: number) => ({ year: 2026, round, file: `2026-round-0${round}.json` });

  it("holds back a new race, and never one already on the race list", () => {
    const list = join(build({ "local-only.json": '{"prefixes":[]}' }), "local-only.json");
    holdBackNew("2026-round-01", [race(1)], list);
    expect(localOnlyPrefixes(list)).toEqual([]);
    holdBackNew("2026-round-02", [race(1)], list);
    expect(localOnlyPrefixes(list)).toEqual(["2026-round-02"]);
  });

  it("keeps listed races on the rebuilt list when their files aren't here", () => {
    // Rounds 1 and 3 were listed without a file; round 4's file is here but the rebuild skipped it.
    const data = build({ "races.json": JSON.stringify([race(2)]), "2026-round-02.json": "{}", "2026-round-04.json": "{}" });
    keepMissingListings([race(1), race(3), race(4)], data);
    expect(JSON.parse(readFileSync(join(data, "races.json"), "utf8"))).toEqual([race(1), race(2), race(3)]);
  });
});

describe("local-only session files", () => {
  const listed = localOnlyPrefixes();
  const marked = JSON.stringify({ provenance: { source: "ti", localOnly: true }, sessions: [] });

  it("keeps round 19's session file local while the race files of the same name stay public", () => {
    const dist = build({
      "data/sessions/2026-round-19.json": "{}",
      "data/2026-round-19.json": "{}",
      "baked/2026-round-19.json": "{}",
    });
    expect(() => assertNoBlockedRaces(dist, blocked, listed)).toThrow(/sessions.2026-round-19/);
    expect(removeBlockedFiles(dist, blocked, listed)).toEqual([join(dist, "data/sessions/2026-round-19.json")]);
    expect(existsSync(join(dist, "data/2026-round-19.json"))).toBe(true);
    expect(existsSync(join(dist, "baked/2026-round-19.json"))).toBe(true);
    expect(() => assertNoBlockedRaces(dist, blocked, listed)).not.toThrow();
  });

  it("also catches round 19 when only the sessions folder is cleaned, as the deploy does", () => {
    const dist = build({ "data/sessions/2026-round-19.json": "{}", "data/sessions/2026-round-19-q.json": "{}", "data/sessions/2026-round-16.json": "{}" });
    expect(removeBlockedFiles(join(dist, "data/sessions"), blocked, listed)).toHaveLength(2);
    expect(existsSync(join(dist, "data/sessions/2026-round-16.json"))).toBe(true);
  });

  it("blocks every session file of rounds 18-22, and any file of rounds 21 and 22", () => {
    const real = blockedRaceFiles();
    for (const round of [18, 19, 20, 21, 22]) {
      expect(isBlockedName(`2026-round-${round}.json`, real, listed, "dist/data/sessions"), `round ${round}`).toBe(true);
    }
    for (const round of [21, 22]) expect(isBlockedName(`2026-round-${round}.json`, real, listed, "dist/baked")).toBe(true);
    expect(isBlockedName("2026-round-19.json", real, listed, "dist/data")).toBe(false);
    expect(isBlockedName("2026-round-19.json", real, listed, "dist\\data\\sessions")).toBe(true);
    expect(isBlockedName("2026-round-19.json", real, listed, "dist/old-sessions")).toBe(false);
  });

  it("refuses and removes a session file marked local only, even if no list names it", () => {
    for (const content of [marked, '{"provenance":{"source":"ti"}}', '{"provenance":null}', "not json"]) {
      const dist = build({ "data/sessions/2026-round-05.json": content });
      expect(() => assertNoBlockedRaces(dist, blocked, []), content).toThrow(/local-only/);
      expect(removeBlockedFiles(join(dist, "data/sessions"), blocked, []), content).toHaveLength(1);
    }
  });

  it("publishes a session file with no provenance, or one that says it may be published", () => {
    const dist = build({ "data/sessions/2026-round-05.json": "{}", "data/sessions/2026-round-06.json": '{"provenance":{"localOnly":false}}' });
    expect(removeBlockedFiles(dist, blocked, [])).toEqual([]);
    expect(() => assertNoBlockedRaces(dist, blocked, [])).not.toThrow();
  });

  it("stops rather than treat a missing or broken list as empty", () => {
    const folder = build({ "broken.json": "{}", "blank.json": '{"prefixes":[""]}', "folder.json": '{"prefixes":["sessions/"]}' });
    for (const name of ["missing.json", "broken.json", "blank.json", "folder.json"]) {
      expect(() => localOnlyPrefixes(join(folder, name)), name).toThrow();
    }
  });

  it("lists round 19's race but not its sessions in the deployed index, and refuses the local copy", () => {
    const weekend = { event: "Nineteen", sessions: [{ name: "Qualifying", results: [], drivers: {} }] };
    const dist = build({
      "data/sessions/2026-round-19.json": JSON.stringify(weekend),
      "data/sessions/2026-round-05.json": JSON.stringify({ ...weekend, provenance: { source: "ti", localOnly: true } }),
    });
    const sessions = join(dist, "data/sessions");
    const options = { sessionsDir: sessions, races: [{ year: 2026, round: 19 }], blocked, localOnly: listed };
    const summary = (index: ReturnType<typeof buildSessionIndex>) =>
      index.rounds.map((r) => [r.round, r.sessions.map((s) => `${s.code} ${s.source}${s.local ? " local" : ""}`)]);
    const local = buildSessionIndex({ ...options, includeLocal: true });
    expect(summary(local)).toEqual([
      [5, ["Q TracingInsights local"]],
      [19, ["Q FastF1 local", "R FastF1"]],
    ]);
    const deployed = buildSessionIndex({ ...options, includeLocal: false });
    expect(summary(deployed)).toEqual([[19, ["R FastF1"]]]);

    removeBlockedFiles(sessions, blocked, listed);
    writeFileSync(join(sessions, "index.json"), JSON.stringify(local));
    expect(() => assertNoBlockedRaces(dist, blocked, listed)).toThrow(/lists local-only sessions/);
    writeFileSync(join(sessions, "index.json"), JSON.stringify(deployed));
    expect(() => assertNoBlockedRaces(dist, blocked, listed)).not.toThrow();
  });
});
