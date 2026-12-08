// The opt-in race replay export (car positions): FastF1 on the user's own machine, under the user's
// own access. Nothing here signs in or stores a credential; FastF1 handles that itself if it needs to.
// A race exported this way that isn't on the race list yet is first put on the local-only list, so a
// deploy never publishes it. A listed race is only being fetched again, and keeps its standing.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const LIST = join("scripts", "local-only.json");

const python = () => [join(".venv", "Scripts", "python.exe"), join(".venv", "bin", "python")].find(existsSync) ?? null;

/** Adds a file-name prefix to the local-only list, if it isn't there. */
export function holdBack(prefix, listPath = LIST) {
  const list = JSON.parse(readFileSync(listPath, "utf8"));
  if (list.prefixes.includes(prefix)) return;
  list.prefixes.push(prefix);
  writeFileSync(listPath, `${JSON.stringify(list, null, 2)}\n`);
}

const readRaces = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : []);

/** Holds a new race back; one already on the race list `listed` is left as it was. */
export function holdBackNew(name, listed, listPath = LIST) {
  if (!listed.some((race) => race.file === `${name}.json`)) holdBack(name, listPath);
}

/**
 * Puts back the races of `listed` that the rebuilt race list lost only because their file isn't on
 * this machine, so exporting one race never takes the others off the list.
 */
export function keepMissingListings(listed, dataDir) {
  const path = join(dataDir, "races.json");
  const rebuilt = readRaces(path);
  const known = new Set(rebuilt.map((race) => race.file));
  const missing = listed.filter((race) => !known.has(race.file) && !existsSync(join(dataDir, race.file)));
  if (missing.length === 0) return;
  const races = [...rebuilt, ...missing].sort((a, b) => a.year - b.year || a.round - b.round);
  writeFileSync(path, JSON.stringify(races, null, 2));
}

/** Exports each year and round with scripts/export_replay.py; a race that already has a file is left alone. */
export function exportReplays(years, rounds, dataDir) {
  if (resolve(dataDir) !== resolve("public", "data")) throw new Error("The replay export always writes to public/data: run it without --data");
  const command = python();
  if (!command) {
    console.log("Replay export skipped: no Python environment here. Set one up first (README, Regenerate the replay data).");
    return;
  }
  const listed = readRaces(join(dataDir, "races.json"));
  let exported = 0;
  for (const year of years) {
    for (const round of rounds) {
      const name = `${year}-round-${String(round).padStart(2, "0")}`;
      if (existsSync(join(dataDir, `${name}.json`))) {
        console.log(`${name}: replay already here, kept`);
        continue;
      }
      holdBackNew(name, listed);
      console.log(`${name}: exporting with FastF1 under your own access (a few minutes)...`);
      const run = spawnSync(command, ["scripts/export_replay.py", String(round), "--year", String(year)], { stdio: "inherit" });
      if (run.status === 0) exported += 1;
      else console.log(`${name}: the export failed. FastF1 may need you to sign in with your own account, or has no data for it.`);
    }
  }
  if (exported === 0) return;
  spawnSync(command, ["scripts/build_race_index.py"], { stdio: "inherit" });
  keepMissingListings(listed, dataDir);
}
