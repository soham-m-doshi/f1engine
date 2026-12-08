// Keeps local-only data out of the public site: races that came through Soham's own F1 TV login (the
// login is personal; the list is scripts/f1tv-races.json), the names in scripts/local-only.json, and
// session files whose provenance doesn't say they may be published.
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";

/** The race files that must never be published. */
export function blockedRaceFiles(listPath = "scripts/f1tv-races.json") {
  return new Set(JSON.parse(readFileSync(listPath, "utf8")).files);
}

/** The races list without the races that stay on this machine: blocked, or on the local-only list. */
export function withoutBlockedRaces(races, blocked, localOnly = localOnlyPrefixes()) {
  return races.filter((race) => !isHeldBackRace(race.file, blocked, localOnly));
}

/** The race files whose data may go into a file made for the public site. */
export function publishableRaceFiles(files, blocked, localOnly = localOnlyPrefixes()) {
  return files.filter((file) => !isHeldBackRace(file, blocked, localOnly));
}

/** The round numbers of a year that the blocked race files stand for. */
function blockedRounds(blocked, year) {
  return [...blocked]
    .map((file) => /^(\d{4})-round-(\d+)\.json$/.exec(file))
    .filter((match) => match && Number(match[1]) === year)
    .map((match) => String(Number(match[2])));
}

/** Whether a results index round stands for a race that stays on this machine. */
function isHeldBackRound(round, year, blocked, localOnly) {
  return blockedRounds(blocked, year).includes(round) || isHeldBackRace(`${year}-round-${round.padStart(2, "0")}.json`, blocked, localOnly);
}

/** A results index (results-<year>.json, keyed by round) without the held-back rounds and the local ones. */
export function withoutBlockedResults(index, year, blocked, localOnly = localOnlyPrefixes()) {
  return Object.fromEntries(Object.entries(index).filter(([round, entry]) => !isHeldBackRound(round, year, blocked, localOnly) && !isLocalEntry(entry)));
}

/** A results index entry from imported history: only `local` absent or false may be published. */
function isLocalEntry(entry) {
  return entry?.local !== undefined && entry.local !== false;
}

/** Imported data that has its own place in a build's data/ folder and is never published. */
const LOCAL_DATA = /(^|[\\/])data[\\/](history([\\/]|$)|calendar-[^\\/]*$|weekend-plan[^\\/]*$)/;

/** The file-name prefixes in scripts/local-only.json. Throws if the list is missing or unreadable. */
export function localOnlyPrefixes(listPath = "scripts/local-only.json") {
  const { prefixes } = JSON.parse(readFileSync(listPath, "utf8"));
  const usable = (prefix) => typeof prefix === "string" && prefix !== "" && !prefix.endsWith("/");
  if (!Array.isArray(prefixes) || !prefixes.every(usable)) throw new Error(`${listPath} needs a "prefixes" list of file-name prefixes`);
  return prefixes;
}

/** The name prefixes to keep out: every blocked race file without ".json", plus the local-only list. */
function blockedPrefixes(blocked, localOnly) {
  return [...[...blocked].map((file) => file.replace(/\.json$/, "")), ...localOnly];
}

/**
 * True if a file name belongs to a blocked round: it is the prefix, or starts with the prefix followed
 * by "." or "-", so 2026-round-17.json, 2026-round-17-q.json and 2026-round-17.positions.json all
 * match but 2026-round-170.json does not. A prefix written as "sessions/2026-round-19" only matches
 * inside a folder of that name (`folder` is the path holding the file), so a race file with the same
 * name elsewhere stays public.
 */
export function isBlockedName(name, blocked, localOnly = [], folder = "") {
  const within = `/${folder.replaceAll("\\", "/")}/`;
  return blockedPrefixes(blocked, localOnly).some((entry) => {
    const slash = entry.lastIndexOf("/") + 1;
    if (slash > 0 && !within.endsWith(`/${entry.slice(0, slash)}`)) return false;
    const prefix = entry.slice(slash);
    return name === prefix || name.startsWith(prefix + ".") || name.startsWith(prefix + "-");
  });
}

/** Whether a race file (e.g. "2026-round-21.json") stays on this machine: blocked, or on the local-only list. */
function isHeldBackRace(file, blocked, localOnly) {
  return isBlockedName(file, blocked, localOnly, "baked");
}

/** Whether `source`'s data may shape what is made for `target`: a held-back race never shapes a published one. */
export function mayInform(source, target, blocked, localOnly = localOnlyPrefixes()) {
  return !isHeldBackRace(source, blocked, localOnly) || isHeldBackRace(target, blocked, localOnly);
}

/** The build's folder of pit solver windows, one file a race. */
const SOLVED_FOLDER = "solved";

/** The names in a build's solver folder that aren't a race on the published list (`listed`). */
function unlistedSolved(distDir, listed) {
  const folder = join(distDir, SOLVED_FOLDER);
  return existsSync(folder) ? readdirSync(folder).filter((name) => !listed.has(name)) : [];
}

/** Deletes the pit solver windows of every race that isn't published, and returns their names. */
export function removeUnlistedSolved(distDir, listed) {
  const found = unlistedSolved(distDir, listed);
  for (const name of found) rmSync(join(distDir, SOLVED_FOLDER, name), { recursive: true, force: true });
  return found;
}

/** Throws unless every solver file in the build belongs to a race on its race list (no list: none may stay). */
function assertOnlyListedSolved(distDir) {
  const list = join(distDir, "data", "races.json");
  const listed = new Set(existsSync(list) ? JSON.parse(readFileSync(list, "utf8")).map((race) => race.file) : []);
  const found = unlistedSolved(distDir, listed);
  if (found.length > 0) throw new Error(`Refusing to publish pit solver files of races that aren't on the site's race list: ${found.join(", ")}`);
}

/** The FastF1 session files without a provenance block that were already published: 2026 rounds 1-16. */
const PUBLISHED_UNMARKED = /^2026-round-(0[1-9]|1[0-6])\.json$/;

/**
 * Whether a session file stays on this machine. One with a provenance block (docs/data-sources.md) must
 * say `localOnly: false` to be published; one without is held back unless its `name` is one of those
 * already published, so a new export or import is never published by accident.
 */
export function isLocalOnlySession(weekend, name) {
  if (weekend?.provenance === undefined) return !PUBLISHED_UNMARKED.test(name ?? "");
  return weekend.provenance?.localOnly !== false;
}

/** True for a file in a sessions folder that is marked local only, or can't be read to find out. */
function isMarkedLocal(folder, name, path) {
  if (basename(folder) !== "sessions" || !name.endsWith(".json") || name === "index.json") return false;
  try {
    return isLocalOnlySession(JSON.parse(readFileSync(path, "utf8")), name);
  } catch {
    return true;
  }
}

/** Every path under `dir` (recursively) that belongs to a blocked round or is marked local only. */
function blockedPaths(dir, blocked, localOnly) {
  const found = [];
  const folder = resolve(dir);
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (isBlockedName(name, blocked, localOnly, folder)) found.push(path);
    else if (statSync(path).isDirectory()) found.push(...blockedPaths(path, blocked, localOnly));
    else if (isMarkedLocal(folder, name, path)) found.push(path);
  }
  return found;
}

/** Deletes every blocked or local-only file under `dir` (the site's session files, for example) and returns their paths. */
export function removeBlockedFiles(dir, blocked, localOnly = localOnlyPrefixes()) {
  if (!existsSync(dir)) return [];
  const found = blockedPaths(dir, blocked, localOnly);
  for (const path of found) rmSync(path, { recursive: true, force: true });
  return found;
}

/** Throws if anything in the build is a blocked race: the last check before anything is pushed. */
export function assertNoBlockedRaces(distDir, blocked, localOnly = localOnlyPrefixes()) {
  if (!existsSync(distDir)) throw new Error(`No build at ${distDir}`);
  const found = blockedPaths(distDir, blocked, localOnly);
  if (found.length > 0) throw new Error(`Refusing to publish races exported through the F1 TV login, or other local-only files: ${found.join(", ")}`);
  assertOnlyListedSolved(distDir);
  const mentioned = readdirSync(distDir, { recursive: true })
    .map(String)
    .filter((name) => name.endsWith("races.json"))
    .filter((name) => {
      const list = readFileSync(join(distDir, name), "utf8");
      const named = list.match(/\d{4}-round-\d+\.json/g) ?? [];
      return [...blocked].some((file) => list.includes(file)) || named.some((file) => isHeldBackRace(file, blocked, localOnly));
    });
  if (mentioned.length > 0) throw new Error(`Refusing to publish a race list that names F1 TV login races or other local-only races: ${mentioned.join(", ")}`);
  const resultsIndexes = readdirSync(distDir, { recursive: true })
    .map(String)
    .filter((name) => /(^|[\\/])results-\d{4}\.json$/.test(name))
    .filter((name) => {
      const year = Number(/results-(\d{4})\.json$/.exec(name)[1]);
      const index = JSON.parse(readFileSync(join(distDir, name), "utf8"));
      return Object.entries(index).some(([round, entry]) => isHeldBackRound(round, year, blocked, localOnly) || isLocalEntry(entry));
    });
  if (resultsIndexes.length > 0) throw new Error(`Refusing to publish a results index that holds F1 TV login rounds or other local-only results: ${resultsIndexes.join(", ")}`);
  const imported = readdirSync(distDir, { recursive: true })
    .map(String)
    .filter((name) => LOCAL_DATA.test(name));
  if (imported.length > 0) throw new Error(`Refusing to publish local-only imported data: ${imported.join(", ")}`);
  const prefixes = blockedPrefixes(blocked, localOnly);
  const indexes = readdirSync(distDir, { recursive: true })
    .map(String)
    .filter((name) => /(^|[\\/])index\.json$/.test(name));
  const listed = indexes.filter((name) => prefixes.some((prefix) => new RegExp(`${prefix}(?![0-9])`).test(readFileSync(join(distDir, name), "utf8"))));
  if (listed.length > 0) throw new Error(`Refusing to publish an index that names local-only files: ${listed.join(", ")}`);
  // The session index names no files; the local copy marks its local-only sessions instead.
  const localIndexes = indexes.filter((name) => /"local"\s*:\s*true/.test(readFileSync(join(distDir, name), "utf8")));
  if (localIndexes.length > 0) throw new Error(`Refusing to publish an index that lists local-only sessions: ${localIndexes.join(", ")}`);
}
