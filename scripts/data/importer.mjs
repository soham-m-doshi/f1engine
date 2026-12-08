// What npm run data, data:setup and data:weekly share: the calendar, then each finished round's
// session timing and race results, then the indexes the app reads. Resume-safe: what is stored and
// complete is not fetched again, unless it is forced or from a recent round.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { blockedRaceFiles, localOnlyPrefixes } from "../deployGuard.mjs";
import { importWeekend, weekendFile } from "../import_sessions_ti.mjs";
import { buildSessionIndex } from "../sessionIndex.mjs";
import { buildCalendar, calendarChanges, calendarProblems } from "./calendar.mjs";
import { SourceDownError, writeWhole } from "./net.mjs";
import { historyRound, readHistory, writeHistory, writeResultsIndex } from "./results.mjs";
import { jolpicaRows, jolpicaSchedule, openf1Sessions } from "./sources.mjs";

export const KINDS = ["fp", "q", "sprint", "results"];
const CODES = { fp: ["FP1", "FP2", "FP3"], q: ["Q"], sprint: ["SQ", "Sprint"] };
/** The season whose results index the app reads. */
const INDEX_YEAR = 2026;
/** A source publishes a session's data a while after it ends. */
const PUBLISH_DELAY = 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

const readJson = (path, fallback = null) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback);

/** "1,3-5" as [1, 3, 4, 5]; throws on anything else. */
export function parseList(text, what) {
  const numbers = new Set();
  for (const part of text.split(",")) {
    const match = /^\s*(\d+)(?:-(\d+))?\s*$/.exec(part);
    const [from, to] = match ? [Number(match[1]), Number(match[2] ?? match[1])] : [1, 0];
    if (from > to || to - from > 100) throw new Error(`Unexpected ${what}: "${part}"`);
    for (let n = from; n <= to; n++) numbers.add(n);
  }
  return [...numbers].sort((a, b) => a - b);
}

export const calendarPath = (dataDir, year) => join(dataDir, `calendar-${year}.json`);

/** Fetches the season calendar and saves it; gives it with what changed since the saved one. */
export async function updateCalendar(year, { net, cacheDir, dataDir }) {
  const races = await jolpicaSchedule(net, year, cacheDir, true);
  let openf1 = [];
  const warnings = [];
  if (year >= 2023) {
    try {
      openf1 = await openf1Sessions(net, year, cacheDir, { refresh: true });
    } catch (error) {
      warnings.push(`OpenF1 not reached, session end times are estimates: ${error.message}`);
    }
  }
  const calendar = buildCalendar(year, races, openf1);
  const problems = calendarProblems(calendar);
  if (calendar.rounds.length === 0) throw new Error(`Jolpica has no ${year} schedule`);
  const changes = calendarChanges(readJson(calendarPath(dataDir, year)), calendar);
  writeWhole(calendarPath(dataDir, year), JSON.stringify(calendar));
  return { calendar, changes, warnings: [...warnings, ...problems] };
}

const finished = (session, now) => Date.parse(session.endUtc) + PUBLISH_DELAY <= now;

/** The session codes of a round that are over and wanted by `kinds`. */
export function wantedSessions(round, kinds, now) {
  const wanted = new Set(kinds.flatMap((kind) => CODES[kind] ?? []));
  return round.sessions.filter((session) => wanted.has(session.kind) && finished(session, now)).map((session) => session.kind);
}

/** The teams a round's weekend file names, by driver code. */
function weekendTeams(weekend) {
  return new Map((weekend?.sessions ?? []).flatMap((session) => session.results.map((row) => [row.code, row.team])));
}

/**
 * Adds the round's official race result to history; "added" (new or changed), "kept" or "none" (not
 * published yet). `refresh` asks Jolpica again for a result already stored.
 */
async function importRaceResult(year, round, history, { net, cacheDir, dataDir, refresh }) {
  const known = history[round.round];
  const knownQualifying = known?.results.some((row) => row.qualifyingPosition !== null) ?? false;
  if (knownQualifying && !refresh) return "kept";
  const rows = await jolpicaRows(net, year, round.round, "results", cacheDir, { refresh });
  if (rows.length === 0) return "none";
  const qualifying = await jolpicaRows(net, year, round.round, "qualifying", cacheDir, { refresh });
  // An answer without qualifying never takes away positions already stored.
  if (knownQualifying && qualifying.length === 0) return "kept";
  const weekend = readJson(weekendFile(dataDir, year, round.round));
  const event = { event: weekend?.event ?? round.event, location: weekend?.location ?? round.locality };
  const found = historyRound(event, rows, qualifying, weekendTeams(weekend));
  if (JSON.stringify(found) === JSON.stringify(known)) return "kept";
  history[round.round] = found;
  return "added";
}

/** The rebuilt session index and (for the app's season) results index. */
export function rebuildIndexes(dataDir, bakedDir) {
  writeResultsIndex(dataDir, bakedDir, INDEX_YEAR);
  const sessionsDir = join(dataDir, "sessions");
  const index = buildSessionIndex({ sessionsDir, races: readJson(join(dataDir, "races.json"), []), blocked: blockedRaceFiles(), localOnly: localOnlyPrefixes(), includeLocal: true });
  writeWhole(join(sessionsDir, "index.json"), JSON.stringify(index));
}

/** Replaces the logged conflicts of the sessions checked this run and keeps the others. */
function logConflicts(path, checked, conflicts) {
  const key = (item) => `${item.year}-${item.round}-${item.session}`;
  const kept = readJson(path, []).filter((item) => !checked.has(key(item)));
  writeWhole(path, JSON.stringify([...kept, ...conflicts], null, 1));
  return kept.length + conflicts.length;
}

/**
 * Imports `kinds` for `rounds` (all if null) of each year. Gives a report; `report.down` lists sources
 * that could not be reached, after which the run stops with everything so far saved. `force` fetches
 * everything again; `refreshDays` does so for the rounds raced at most that many days ago, whose
 * results and timing may still be corrected.
 */
export async function importData({ years, rounds = null, kinds = KINDS, net, cacheDir, dataDir, bakedDir, conflictsFile, force = false, refreshDays = 0, now = Date.now(), log = console.log }) {
  const report = { years: [], conflicts: [], down: null, changes: [], warnings: [] };
  const checked = new Set();
  try {
    for (const year of years) {
      const { calendar, changes, warnings } = await updateCalendar(year, { net, cacheDir, dataDir });
      report.changes.push(...changes);
      report.warnings.push(...warnings);
      const summary = { year, written: [], added: 0, keptFastf1: [], missing: [], failed: [], results: [], noResults: [] };
      report.years.push(summary);
      const history = readHistory(dataDir, year);
      const selected = calendar.rounds.filter((round) => rounds === null || rounds.includes(round.round));
      for (const [index, round] of selected.entries()) {
        const codes = wantedSessions(round, kinds, now);
        const raced = kinds.includes("results") && round.sessions.some((session) => session.kind === "R" && finished(session, now));
        if (codes.length === 0 && !raced) continue;
        const refresh = force || (refreshDays > 0 && now - Date.parse(round.date) <= refreshDays * DAY);
        const notes = [];
        if (codes.length > 0) {
          const event = { year, round: round.round, event: round.event, date: round.date, sprint: round.sprint };
          const found = await importWeekend(event, codes, { net, cacheDir, dataDir, force: refresh });
          for (const code of found.checked) checked.add(`${year}-${round.round}-${code}`);
          report.conflicts.push(...found.conflicts);
          summary.added += found.added.length;
          if (found.status === "written") summary.written.push(round.round);
          if (found.status === "kept-fastf1") summary.keptFastf1.push(round.round);
          summary.missing.push(...found.missing.map((code) => `R${round.round} ${code}`));
          summary.failed.push(...found.failed.map((text) => `R${round.round} ${text}`));
          notes.push(found.status === "kept-fastf1" ? "FastF1 export kept" : found.added.length ? `timing: ${found.added.join(" ")}` : "timing up to date");
        }
        if (raced) {
          const state = await importRaceResult(year, round, history, { net, cacheDir, dataDir, refresh });
          if (state === "added") {
            summary.results.push(round.round);
            writeHistory(dataDir, year, history);
          }
          if (state === "none") summary.noResults.push(round.round);
          notes.push(`result ${state}`);
        }
        log(`[${year} ${index + 1}/${selected.length}] R${round.round} ${round.event}: ${notes.join(", ")} (${(net.totals.bytes / 1048576).toFixed(1)} MB so far)`);
      }
    }
  } catch (error) {
    if (!(error instanceof SourceDownError)) throw error;
    report.down = error.message;
  } finally {
    rebuildIndexes(dataDir, bakedDir);
    report.conflictsLogged = logConflicts(conflictsFile, checked, report.conflicts);
  }
  return report;
}

/** The report as short lines. */
export function summaryLines(report, totals, conflictsFile) {
  const lines = report.years.map(
    (year) =>
      `${year.year}: ${year.added} session(s) imported into ${year.written.length} weekend file(s), ${year.results.length} race result(s) added` +
      (year.keptFastf1.length ? `, ${year.keptFastf1.length} FastF1 round(s) kept` : ""),
  );
  for (const year of report.years) {
    if (year.missing.length) lines.push(`Not published by the source (${year.year}): ${year.missing.join(", ")}`);
    if (year.failed.length) lines.push(`Problems (${year.year}): ${year.failed.join("; ")}`);
    if (year.noResults.length) lines.push(`No official result yet (${year.year}): rounds ${year.noResults.join(", ")}`);
  }
  if (report.changes.length) lines.push(`Calendar changes: ${report.changes.join("; ")}`);
  lines.push(...report.warnings.map((warning) => `Warning: ${warning}`));
  lines.push(`Cross-check conflicts this run: ${report.conflicts.length} (${report.conflictsLogged} logged in ${conflictsFile})`);
  lines.push(`Downloaded ${totals.requests} request(s), ${(totals.bytes / 1048576).toFixed(1)} MB; ${totals.cached} answered from the cache`);
  if (report.down) lines.push(`Stopped early: ${report.down}. Everything so far is saved; run the same command again to carry on.`);
  return lines;
}
