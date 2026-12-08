// Official race results from Jolpica (history/results-<year>.json, local only) and the results index
// the app reads (results-<year>.json): the race files first, and for rounds without one, history.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { writeWhole } from "./net.mjs";

/** The app's team names for Jolpica's constructors, for when a round has no session file to say. */
const TEAMS = {
  red_bull: "Red Bull Racing",
  mercedes: "Mercedes",
  ferrari: "Ferrari",
  mclaren: "McLaren",
  aston_martin: "Aston Martin",
  alpine: "Alpine",
  williams: "Williams",
  rb: "Racing Bulls",
  audi: "Audi",
  sauber: "Kick Sauber",
  haas: "Haas F1 Team",
  cadillac: "Cadillac",
};

/** The app's name for a Jolpica constructor. */
export const teamName = (constructor) => TEAMS[constructor.constructorId] ?? constructor.name;

const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);

/** One round in the results index's shape. `teams` maps driver code to the app's team name. */
export function historyRound({ event, location }, raceRows, qualifyingRows, teams = new Map()) {
  const qualified = new Map(qualifyingRows.map((row) => [row.Driver.code, Number(row.position)]));
  const results = raceRows.map((row) => {
    const code = row.Driver.code;
    const grid = Number(row.grid);
    return {
      code,
      team: teams.get(code) ?? teamName(row.Constructor),
      position: Number(row.position),
      classified: /^\d+$/.test(row.positionText),
      gridPosition: grid > 0 ? grid : null,
      qualifyingPosition: qualified.get(code) ?? null,
      status: row.status,
    };
  });
  return { event, location, results };
}

/** A results index entry from a race file (after npm run bake). */
function raceFileRound(race, replay) {
  const codeByNumber = new Map(replay.drivers.map((driver) => [driver.number, driver.code]));
  return {
    event: race.event,
    location: race.location,
    results: replay.results.map((result) => ({
      code: codeByNumber.get(result.number) ?? result.number,
      team: result.team,
      position: result.position,
      classified: result.classified,
      gridPosition: result.gridPosition,
      qualifyingPosition: result.qualifyingPosition,
      status: result.status,
    })),
  };
}

/**
 * The results index: rounds from race files, then rounds only history (or the previous index's own
 * local entries) knows. Everything not from a listed race file is marked `local`, which keeps it off
 * the public site.
 */
export function mergeResultsIndex(fromRaces, history = {}, previous = {}) {
  const kept = Object.entries(previous).filter(([, entry]) => entry.local === true);
  const imported = [...kept, ...Object.entries(history)].map(([round, entry]) => [round, { ...entry, local: true }]);
  return { ...Object.fromEntries(imported), ...fromRaces };
}

export const historyPath = (dataDir, year) => join(dataDir, "history", `results-${year}.json`);

export function readHistory(dataDir, year) {
  return readJson(historyPath(dataDir, year))?.rounds ?? {};
}

export function writeHistory(dataDir, year, rounds) {
  const provenance = { source: "jol", licence: "CC BY-NC-SA 4.0", login: false, localOnly: true, fetchedAt: new Date().toISOString() };
  writeWhole(historyPath(dataDir, year), JSON.stringify({ year, provenance, rounds }));
}

/** Writes results-<year>.json under `dataDir`; `bakedDir` holds the cleaned race files. */
export function writeResultsIndex(dataDir, bakedDir, year) {
  const races = (readJson(join(dataDir, "races.json")) ?? []).filter((race) => race.year === year);
  const path = join(dataDir, `results-${year}.json`);
  const previous = readJson(path) ?? {};
  const fromRaces = {};
  for (const race of races) {
    const replay = readJson(join(bakedDir, race.file));
    if (replay) fromRaces[race.round] = raceFileRound(race, replay);
    // A download without the race files keeps what the index already said about them.
    else if (previous[race.round] && !previous[race.round].local) fromRaces[race.round] = previous[race.round];
  }
  const index = mergeResultsIndex(fromRaces, readHistory(dataDir, year), previous);
  writeWhole(path, JSON.stringify(index));
  return { races: Object.keys(fromRaces).length, local: Object.values(index).filter((entry) => entry.local).length };
}
