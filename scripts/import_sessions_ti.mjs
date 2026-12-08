// Builds a weekend session file (sessions/YEAR-round-NN.json) from public sources, for the rounds
// without a FastF1 export. Laps, entry list, weather and session times come from TracingInsights;
// qualifying and sprint results from Jolpica (qualifying times from OpenF1 while Jolpica has none).
// Run it through the importer: npm run data (scripts/data.mjs).
//
// The files are local only: their provenance block keeps them out of the public site (deployGuard.mjs).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SourceDownError, writeWhole } from "./data/net.mjs";
import { teamName } from "./data/results.mjs";
import { jolpicaRows, openf1SessionResult, openf1Sessions } from "./data/sources.mjs";
import { checkQualifying, checkSprint, officialSeconds } from "./data/validate.mjs";

const BUILDER = "import_sessions_ti.mjs";
/** TracingInsights folders that are not named after the Jolpica event. */
const EVENT_ALIASES = { "Brazilian Grand Prix": "São Paulo Grand Prix", "Bahrain Grand Prix in Malaysia": "Bahrain Grand Prix" };
/** The names scripts/export_sessions.py uses, in weekend-file order, and the calendar code for each. */
export const SESSION_NAMES = { "Practice 1": "FP1", "Practice 2": "FP2", "Practice 3": "FP3", "Sprint Qualifying": "SQ", "Sprint Shootout": "SQ", Sprint: "Sprint", Qualifying: "Q" };
const ORDER = Object.keys(SESSION_NAMES);
const COMPOUNDS = new Set(["SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET"]);
const DAY = 24 * 60 * 60 * 1000;
/** A race is at most this many days after any session of its weekend. */
const WEEKEND_DAYS = 3;

export const weekendFile = (dataDir, year, round) => join(dataDir, "sessions", `${year}-round-${String(round).padStart(2, "0")}.json`);

/** The session's name in a weekend file for a calendar code (2023 called sprint qualifying a shootout). */
const nameFor = (year, code) => (code === "SQ" && year === 2023 ? "Sprint Shootout" : ORDER.find((name) => SESSION_NAMES[name] === code));

// Source values. TracingInsights writes a missing value as the string "None". Anything of an
// unexpected type stops the session's import rather than being guessed at.

function optional(value, type, field) {
  if (value === undefined || value === null || value === "None" || value === "") return null;
  if (typeof value !== type || (type === "number" && !Number.isFinite(value))) {
    throw new Error(`Unexpected ${field}: ${JSON.stringify(value)}`);
  }
  return value;
}

function required(value, type, field) {
  const found = optional(value, type, field);
  if (found === null) throw new Error(`Missing ${field}`);
  return found;
}

const toMilliseconds = (value) => Math.round(value * 1000) / 1000;
const seconds = (value, field) => {
  const found = optional(value, "number", field);
  return found === null ? null : toMilliseconds(found);
};
const integer = (value, field) => {
  const found = optional(value, "number", field);
  return found === null ? null : Math.trunc(found);
};

/** One decimal, with exact halves going to the even digit as Python's round() does. */
function oneDecimal(value) {
  const quarters = value * 4;
  if (Number.isInteger(quarters) && quarters % 2 !== 0) {
    const lower = Math.floor(value * 10);
    return (lower % 2 === 0 ? lower : lower + 1) / 10;
  }
  return Number(value.toFixed(1));
}

/** A column-per-field table, checked to hold every needed column at the same length. */
function table(data, columns, source) {
  const length = data?.[columns[0]]?.length;
  for (const column of columns) {
    if (!Array.isArray(data?.[column]) || data[column].length !== length) throw new Error(`${source}: bad column "${column}"`);
  }
  return length;
}

/**
 * A placeholder row TracingInsights can add after a car stops on track: generated, with no start time,
 * timing or pit time. The FastF1 exports don't have these (checked on rounds 15 and 16).
 */
function isEmptyStub(laps, i) {
  const missing = (field) => optional(laps[field][i], field === "lSD" ? "string" : "number", field) === null;
  return laps.ff1G[i] === true && ["lSD", "time", "s1", "s2", "s3", "pin", "pout"].every(missing);
}

/** Every driver's laps as columns, in the shape of export_sessions.py's driver_laps(). */
export function driverLaps(laps, source) {
  const count = table(
    laps,
    ["drv", "lap", "time", "s1", "s2", "s3", "compound", "life", "fresh", "stint", "pin", "pout", "status", "del", "iacc", "ff1G", "lSD"],
    source,
  );
  const rows = new Map();
  let kept = 0;
  for (let i = 0; i < count; i++) {
    if (isEmptyStub(laps, i)) continue;
    kept += 1;
    const code = required(laps.drv[i], "string", "driver code");
    if (!rows.has(code)) rows.set(code, []);
    rows.get(code).push(i);
  }
  const drivers = {};
  for (const [code, indexes] of rows) {
    indexes.sort((a, b) => laps.lap[a] - laps.lap[b]);
    const column = (convert) => indexes.map(convert);
    drivers[code] = {
      lap: column((i) => Math.trunc(required(laps.lap[i], "number", "lap number"))),
      time: column((i) => seconds(laps.time[i], "lap time")),
      s1: column((i) => seconds(laps.s1[i], "sector 1")),
      s2: column((i) => seconds(laps.s2[i], "sector 2")),
      s3: column((i) => seconds(laps.s3[i], "sector 3")),
      compound: column((i) => (COMPOUNDS.has(laps.compound[i]) ? laps.compound[i] : null)),
      tyreLife: column((i) => integer(laps.life[i], "tyre life")),
      freshTyre: column((i) => optional(laps.fresh[i], "boolean", "fresh tyre")),
      stint: column((i) => integer(laps.stint[i], "stint")),
      // Only whether the car went in or out: the app never shows pit lane time.
      pitIn: column((i) => optional(laps.pin[i], "number", "pit in") !== null),
      pitOut: column((i) => optional(laps.pout[i], "number", "pit out") !== null),
      trackStatus: column((i) => optional(laps.status[i], "string", "track status")),
      deleted: column((i) => optional(laps.del[i], "boolean", "deleted") ?? false),
      accurate: column((i) => optional(laps.iacc[i], "boolean", "accurate") ?? false),
    };
  }
  return { count: kept, drivers };
}

function weatherSummary(weather, source) {
  if (!weather || table(weather, ["wAT", "wTT", "wR"], source) === 0) return null;
  const mean = (values, field) => {
    const known = values.map((value) => optional(value, "number", field)).filter((value) => value !== null);
    return known.length === 0 ? null : oneDecimal(known.reduce((sum, value) => sum + value, 0) / known.length);
  };
  const airTemp = mean(weather.wAT, "air temperature");
  const trackTemp = mean(weather.wTT, "track temperature");
  if (airTemp === null || trackTemp === null) return null;
  return { airTemp, trackTemp, rain: weather.wR.some((value) => value === true) };
}

/** The scheduled start in UTC, "YYYY-MM-DD HH:MM", from the local start time and its offset. */
function startUtc(info) {
  const offset = /^(-?)(\d{2}):(\d{2}):\d{2}$/.exec(info.GmtOffset);
  const local = Date.parse(`${info.StartDate}Z`);
  if (!offset || Number.isNaN(local)) throw new Error(`Unexpected session time: ${info.StartDate} ${info.GmtOffset}`);
  const shift = (offset[1] ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3])) * 60 * 1000;
  return new Date(local - shift).toISOString().slice(0, 16).replace("T", " ");
}

/** A results row with nothing known but who the driver is. */
function emptyResult(entry) {
  return {
    number: required(entry.dn, "string", "car number"),
    code: required(entry.driver, "string", "driver code"),
    team: required(entry.team, "string", "team"),
    position: null,
    q1: null,
    q2: null,
    q3: null,
    grid: null,
    time: null,
    status: null,
    points: null,
  };
}

function number(text, field) {
  const value = Number(text);
  if (text === undefined || text === "" || !Number.isFinite(value)) throw new Error(`Unexpected ${field}: ${JSON.stringify(text)}`);
  return value;
}

/** Fills qualifying times Jolpica doesn't have yet from OpenF1's classification of the same session. */
async function fillQualifyingTimes(rows, year, date, { net, cacheDir, refresh }) {
  const start = Date.parse(`${date.replace(" ", "T")}Z`);
  let times;
  try {
    const session = (await openf1Sessions(net, year, cacheDir, { refresh })).find((other) => other.session_name === "Qualifying" && Math.abs(Date.parse(other.date_start) - start) < DAY / 8);
    if (!session) return false;
    times = new Map((await openf1SessionResult(net, session.session_key, cacheDir, { refresh })).map((row) => [String(row.driver_number), row.duration]));
  } catch (error) {
    // OpenF1's free tier closes during live sessions: the times stay empty and are asked for again next run.
    if (!(error instanceof SourceDownError)) throw error;
    return false;
  }
  let filled = false;
  for (const row of rows) {
    const duration = times.get(row.number);
    if (!Array.isArray(duration)) continue;
    [row.q1, row.q2, row.q3] = [0, 1, 2].map((i) => seconds(duration[i], "qualifying time"));
    filled ||= row.q1 !== null;
  }
  return filled;
}

/**
 * The session's results as the FastF1 exports have them: official rows for qualifying and the sprint
 * (classified drivers first, in order, then the rest of the entry list), and for practice and sprint
 * qualifying just the entry list. Practice is listed by car number. Gives the Jolpica rows too, for
 * the cross-check.
 */
async function sessionResults(event, name, entries, date, context) {
  // An entry without a car number (and no laps to give one) can still get it from the official rows.
  const rows = entries.filter((entry) => entry.dn !== undefined).map(emptyResult);
  const unnumbered = new Map(entries.filter((entry) => entry.dn === undefined).map((entry) => [entry.driver, entry]));
  if (name !== "Qualifying" && name !== "Sprint") {
    return { results: name.startsWith("Practice") ? rows.sort((a, b) => Number(a.number) - Number(b.number)) : rows, official: [], filled: false };
  }
  const daysApart = (Date.parse(event.date) - Date.parse(date.slice(0, 10))) / DAY;
  if (!(daysApart >= 0 && daysApart <= WEEKEND_DAYS)) throw new Error(`Round ${event.round} races on ${event.date}, not the weekend of ${date}`);
  const official = await jolpicaRows(context.net, event.year, event.round, name === "Sprint" ? "sprint" : "qualifying", context.cacheDir, { refresh: context.refresh });
  const byCode = new Map(rows.map((row) => [row.code, row]));
  const classified = [];
  for (const result of official) {
    const entry = unnumbered.get(result.Driver.code);
    const row = byCode.get(result.Driver.code) ?? (entry ? emptyResult({ ...entry, dn: result.number }) : undefined);
    // Left in the cross-check's conflict list rather than stopping the weekend.
    if (!row) continue;
    byCode.delete(row.code);
    row.position = number(result.position, "position");
    if (name === "Qualifying") {
      row.q1 = officialSeconds(result.Q1);
      row.q2 = officialSeconds(result.Q2);
      row.q3 = officialSeconds(result.Q3);
    } else {
      const grid = number(result.grid, "grid");
      row.grid = grid > 0 ? grid : null;
      row.status = result.status || null;
      row.points = number(result.points, "points");
      // As FastF1 has it: the winner's race time, then each other driver's gap to it.
      const winner = official[0].Time?.millis;
      if (result.Time?.millis && winner) {
        row.time = toMilliseconds((number(result.Time.millis, "race time") - (result === official[0] ? 0 : number(winner, "race time"))) / 1000);
      }
    }
    classified.push(row);
  }
  const results = [...classified.sort((a, b) => a.position - b.position), ...byCode.values()];
  const filled = name === "Qualifying" && classified.length > 0 && classified.every((row) => row.q1 === null) && (await fillQualifyingTimes(classified, event.year, date, context));
  return { results, official, filled };
}

/**
 * Teams for an entry list that names none (seen in 2026 practice), from the round's official race
 * result; a driver who didn't race stays "Unknown". Empty when the list is complete.
 */
async function missingTeams(event, listed, { net, cacheDir, refresh }) {
  const without = listed.filter((entry) => !entry.team || entry.team === "None");
  if (without.length === 0) return new Map();
  const official = await jolpicaRows(net, event.year, event.round, "results", cacheDir, { refresh });
  const raced = new Map(official.map((row) => [row.Driver.code, teamName(row.Constructor)]));
  return new Map(without.map((entry) => [entry.driver, raced.get(entry.driver) ?? "Unknown"]));
}

/** One session and its event details, or null when TracingInsights has no timing for it. */
async function importSession(event, name, context) {
  const folder = EVENT_ALIASES[event.event] ?? event.event;
  const file = (kind) => {
    const path = [folder, name, `${kind}.json`];
    const url = `https://raw.githubusercontent.com/TracingInsights/${event.year}/main/${path.map(encodeURIComponent).join("/")}`;
    return context.net.json(url, { cacheFile: join(context.cacheDir, "ti", String(event.year), ...path), refresh: context.refresh });
  };
  const info = (await file("session_info"))?.session_info;
  if (!info) return null;
  if (info.Meeting?.Name !== folder || info.Name !== name || !info.StartDate.startsWith(`${event.year}-`)) {
    throw new Error(`session_info describes ${info.Meeting?.Name} ${info.Name} ${info.StartDate}`);
  }
  const date = startUtc(info);
  const laptimes = await file("session_laptimes");
  if (!laptimes) return null;
  const { count, drivers } = driverLaps(laptimes, `${folder} ${name} laps`);
  if (count === 0) return null;
  const listed = (await file("drivers"))?.drivers;
  if (!listed) return null;
  // Some 2024 entry lists name only driver and team: the car number then comes from the laps.
  const numbers = new Map((laptimes.drv ?? []).map((code, i) => [code, optional(laptimes.dNum?.[i], "string", "car number")]));
  const teams = await missingTeams(event, listed, context);
  const entries = listed.map((entry) => ({ ...entry, team: teams.get(entry.driver) ?? entry.team, dn: entry.dn ?? numbers.get(entry.driver) ?? undefined }));
  const entered = new Set(entries.map((entry) => entry.driver));
  const unknown = Object.keys(drivers).filter((code) => !entered.has(code));
  if (unknown.length > 0) throw new Error(`laps for drivers not in the entry list: ${unknown.join(", ")}`);
  const { results, official, filled } = await sessionResults(event, name, entries, date, context);
  const session = {
    name,
    date,
    results,
    // Without a weather file, the readings TracingInsights puts on each lap stand in.
    weather: weatherSummary((await file("weather")) ?? (laptimes.wAT ? laptimes : null), `${folder} ${name} weather`),
    // Drivers in the order of the results, close to the order the FastF1 exports list them.
    drivers: Object.fromEntries(results.filter((row) => drivers[row.code]).map((row) => [row.code, drivers[row.code]])),
  };
  const check = name === "Qualifying" ? checkQualifying : name === "Sprint" ? checkSprint : null;
  const conflicts = check ? check(session, official) : [];
  return { session, meeting: info.Meeting, filled, conflicts, unofficial: check !== null && official.length === 0 };
}

/** Whether a stored session needs nothing more: qualifying has times and the sprint has places. */
export function isComplete(session) {
  if (session.name === "Qualifying") return session.results.some((row) => row.q1 !== null);
  if (session.name === "Sprint") return session.results.some((row) => row.position !== null);
  return true;
}

/**
 * Imports the sessions `codes` (calendar codes) of one calendar round into `dataDir`, keeping what is
 * already there and complete. `force` asks the sources again, past the download cache; a complete
 * session is never replaced by an incomplete answer. `event` is {year, round, event, date}. A FastF1
 * export is never replaced. Gives {status, added, checked, missing, failed, conflicts}.
 */
export async function importWeekend(event, codes, { net, cacheDir, dataDir, force = false }) {
  const path = weekendFile(dataDir, event.year, event.round);
  const existing = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
  const report = { status: "unchanged", added: [], checked: [], missing: [], failed: [], conflicts: [] };
  if (existing && existing.provenance?.builder !== BUILDER) return { ...report, status: "kept-fastf1" };
  const stored = new Map((existing?.sessions ?? []).map((session) => [session.name, session]));
  let meeting = null;
  let filledFromOpenF1 = existing?.provenance?.sources?.qualifyingTimes === "of1";
  for (const code of codes) {
    const name = nameFor(event.year, code);
    const known = stored.get(name);
    if (known && isComplete(known) && !force) continue;
    try {
      const found = await importSession(event, name, { net, cacheDir, refresh: force });
      if (!found) {
        if (!known) report.missing.push(code);
        continue;
      }
      if (known && isComplete(known) && !isComplete(found.session)) {
        report.failed.push(`${code}: the new answer is incomplete, stored session kept`);
        continue;
      }
      report.checked.push(code);
      meeting = found.meeting;
      filledFromOpenF1 ||= found.filled;
      report.conflicts.push(...found.conflicts.map((conflict) => ({ year: event.year, round: event.round, session: code, ...conflict })));
      if (found.unofficial) report.failed.push(`${code}: no official classification yet`);
      if (JSON.stringify(known) !== JSON.stringify(found.session)) report.added.push(code);
      stored.set(name, found.session);
    } catch (error) {
      if (error instanceof SourceDownError) throw error;
      report.failed.push(`${code}: ${error.message}`);
    }
  }
  if (report.added.length === 0) return report;
  const sessions = ORDER.filter((name) => stored.has(name)).map((name) => stored.get(name));
  const sprint = event.sprint ?? sessions.some((session) => session.name === "Sprint");
  const output = {
    year: event.year,
    round: event.round,
    event: meeting ? required(meeting.Name, "string", "event name") : existing.event,
    location: meeting ? required(meeting.Location, "string", "location") : existing.location,
    country: meeting ? required(meeting.Country?.Name, "string", "country") : existing.country,
    format: sprint ? "sprint_qualifying" : "conventional",
    sessions,
    // docs/data-sources.md, "Provenance in every output file". localOnly keeps the file off the site.
    provenance: {
      source: "ti",
      sources: { laps: "ti", weather: "ti", entries: "ti", results: "jol", ...(filledFromOpenF1 ? { qualifyingTimes: "of1" } : {}) },
      fetchedAt: new Date().toISOString(),
      licence: `TracingInsights/${event.year} (Apache-2.0 repository; data rights not granted); Jolpica CC BY-NC-SA 4.0${filledFromOpenF1 ? "; OpenF1 CC BY-NC-SA 4.0" : ""}`,
      login: false,
      localOnly: true,
      builder: BUILDER,
    },
  };
  writeWhole(path, JSON.stringify(output));
  return { ...report, status: "written" };
}
