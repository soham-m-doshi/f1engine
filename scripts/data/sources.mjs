// The no-login sources the importer reads: Jolpica (schedule and official results) and OpenF1's free
// tier (session end times, and qualifying times when Jolpica has none yet).
import { join } from "node:path";

const JOLPICA = "https://api.jolpi.ca/ergast/f1/";
const OPENF1 = "https://api.openf1.org/v1/";

const racesOf = (data) => data?.MRData?.RaceTable?.Races ?? [];
const ROW_LISTS = { results: "Results", qualifying: "QualifyingResults", sprint: "SprintResults" };

/** Whether Jolpica's rows are complete: there are some, and qualifying rows carry times. */
export function completeRows(kind, rows) {
  return rows.length > 0 && (kind !== "qualifying" || rows.some((row) => row.Q1));
}

/** A season's races as Jolpica schedules them. Asked afresh unless `refresh` is false. */
export async function jolpicaSchedule(net, year, cacheDir, refresh = false) {
  const data = await net.json(`${JOLPICA}${year}.json?limit=100`, {
    cacheFile: join(cacheDir, "jolpica", `${year}-schedule.json`),
    refresh,
    usable: (found) => racesOf(found).length > 0,
  });
  return racesOf(data);
}

/** A round's official race ("results"), "qualifying" or "sprint" classification; empty if there is none yet. */
export async function jolpicaRows(net, year, round, kind, cacheDir, { refresh = false } = {}) {
  const rowsOf = (data) => racesOf(data)[0]?.[ROW_LISTS[kind]] ?? [];
  const data = await net.json(`${JOLPICA}${year}/${round}/${kind}.json?limit=100`, {
    cacheFile: join(cacheDir, "jolpica", `${year}-${round}-${kind}.json`),
    refresh,
    usable: (found) => completeRows(kind, rowsOf(found)),
  });
  const race = racesOf(data)[0];
  if (race && Number(race.round) !== round) throw new Error(`Jolpica answered round ${race.round} for ${year} round ${round}`);
  return rowsOf(data);
}

/** OpenF1's sessions of a season. */
export async function openf1Sessions(net, year, cacheDir, { refresh = false } = {}) {
  const data = await net.json(`${OPENF1}sessions?year=${year}`, {
    cacheFile: join(cacheDir, "openf1", `${year}-sessions.json`),
    refresh,
    usable: (found) => Array.isArray(found) && found.length > 0,
  });
  return Array.isArray(data) ? data : [];
}

/** OpenF1's classification of one session; qualifying rows hold `duration: [q1, q2, q3]`. */
export async function openf1SessionResult(net, sessionKey, cacheDir, { refresh = false } = {}) {
  const data = await net.json(`${OPENF1}session_result?session_key=${sessionKey}`, {
    cacheFile: join(cacheDir, "openf1", `session-result-${sessionKey}.json`),
    refresh,
    usable: (found) => Array.isArray(found) && found.some((row) => row.duration?.[0]),
  });
  return Array.isArray(data) ? data : [];
}
