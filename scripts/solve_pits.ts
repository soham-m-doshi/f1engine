// Runs the new pit solver on every race, keeps each stop's window only where it is no worse than the
// old drawing (scripts/pitMeasure.ts), and writes them to public/solved/, which the app and the built
// site draw (?solver=old shows the old drawing). A race is solved again only when its inputs or this
// code change. Run: npm run bake:solver (also before npm run dev and build). RACES=a,b limits it; the
// before and after table is written to .bake-solver-report/report.md.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { Replay } from "../src/replayData";
import { removeTinyLoops } from "../src/smoothing";
import { sharedEdges } from "../src/solver/sharedPlace";
import { solveRace } from "../src/solver/solveRace";
import type { RaceLines, RaceWithLines, SolvedStop } from "../src/solver/types";
import { prepareRace } from "../src/testRaces";
import { blockedRaceFiles, localOnlyPrefixes, mayInform } from "./deployGuard.mjs";
import { chooseWindows } from "./pitMeasure";
import { inWorkers, type RaceRecord, reportOf, workerRaces } from "./pitReport";
import { SOLVED_DIR, solverRaces } from "./trialRaces";

const REPORT_DIR = ".bake-solver-report";
const LINES = "solver-data/pit-lines.json";
const read = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;
const recordFile = (race: string) => `${REPORT_DIR}/${race}.json`;

/** A fingerprint of everything a race's windows depend on: this code, the lines, the lists and every race. */
function inputsKey(): string {
  const hash = createHash("sha256");
  for (const path of [process.argv[1], LINES, "scripts/f1tv-races.json", "scripts/local-only.json"]) hash.update(readFileSync(path));
  for (const folder of ["public/data", "public/baked"]) {
    for (const name of readdirSync(folder).filter((file) => /^\d{4}-round-\d{2}\.json$/.test(file))) {
      const { size, mtimeMs } = statSync(`${folder}/${name}`);
      hash.update(`${folder}/${name} ${size} ${mtimeMs}`);
    }
  }
  return hash.digest("hex").slice(0, 16);
}

/** Exports name Monaco two ways. */
const trackName = (location: string) => (location === "Monte Carlo" ? "Monaco" : location);

/** Solves and chooses each of these races' windows. */
function solve(races: string[], key: string): void {
  const lines = read<Record<string, RaceLines>>(LINES);
  const [blocked, localOnly] = [blockedRaceFiles(), localOnlyPrefixes()];
  const locations = new Map(Object.keys(lines).map((race) => [race, trackName(read<Replay>(`public/data/${race}.json`).location)]));
  /**
   * A race's readings as exported, with the timing the app draws from: on the app's timeline, with the bake's outline, laps and pit stops (it adds the long garage
   * sits the export misses). Not kept: all of them wouldn't fit in memory.
   */
  function withLines(race: string): RaceWithLines {
    const replay = read<Replay>(`public/data/${race}.json`);
    const baked = read<Replay>(`public/baked/${race}.json`);
    if (baked.frameCount !== replay.frameCount) throw new Error(`${race}: the bake's timeline differs from the export's`);
    const { outline, heights } = removeTinyLoops(replay.track.outline, replay.track.heights, replay.track.sectorLines);
    Object.assign(replay.track, { outline, heights });
    for (const driver of replay.drivers) {
      const timing = baked.drivers.find((other) => other.number === driver.number);
      if (timing) Object.assign(driver, { laps: timing.laps, pitStops: timing.pitStops });
    }
    return { replay, lines: lines[race] ?? {} };
  }
  for (const race of races) {
    const started = performance.now();
    const target = withLines(race);
    const location = trackName(target.replay.location);
    // Other seasons at this track, never one that stays local informing one that is published.
    const sameTrack = [...locations]
      .filter(([other, at]) => other !== race && at === location && mayInform(`${other}.json`, `${race}.json`, blocked, localOnly))
      .map(([other]) => withLines(other));
    // Each window starts and ends where the shared places have the car outside it: at its readings'
    // progress, which official timing doesn't move there (src/solver/sharedPlace.ts).
    const { edgeSpot } = sharedEdges(prepareRace(`${race}.json`));
    // As the app reads them: through JSON.
    const candidates = JSON.parse(JSON.stringify(solveRace({ race: target, sameTrack, currentSpot: edgeSpot }))) as SolvedStop[];
    const { windows, stops, before, after, fellBackOn } = chooseWindows(`${race}.json`, candidates);
    writeFileSync(`${SOLVED_DIR}/${race}.json`, JSON.stringify(windows));
    const record: RaceRecord & { key: string; solved: number; fellBackOn: string[] } = {
      key, race, location: target.replay.location, stops, solved: candidates.length, kept: windows.length, before, after, fellBackOn,
    };
    writeFileSync(recordFile(race), JSON.stringify(record));
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    const fallback = fellBackOn.length ? `, whole race drawn the old way (worse: ${fellBackOn.join(", ")})` : "";
    console.log(`${race} ${target.replay.location}: ${windows.length} of ${candidates.length} solved stops kept in ${seconds} s${fallback}`);
  }
}

const key = inputsKey();
const share = workerRaces();
if (share) solve(share, key);
else {
  mkdirSync(SOLVED_DIR, { recursive: true });
  mkdirSync(REPORT_DIR, { recursive: true });
  const races = solverRaces();
  const current = (race: string) =>
    existsSync(`${SOLVED_DIR}/${race}.json`) && existsSync(recordFile(race)) && read<{ key: string }>(recordFile(race)).key === key;
  const pending = races.filter((race) => !current(race));
  // A race about to be solved again keeps no stale windows, even if the run stops half way.
  for (const race of pending) rmSync(`${SOLVED_DIR}/${race}.json`, { force: true });
  if (pending.length) await inWorkers(pending);
  writeFileSync(`${REPORT_DIR}/report.md`, reportOf(races.map((race) => read<RaceRecord>(recordFile(race)))));
  console.log(pending.length ? `Solved ${pending.length} of ${races.length} races into ${SOLVED_DIR}` : `All ${races.length} races' pit windows up to date`);
}
