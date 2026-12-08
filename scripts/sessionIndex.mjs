// Builds the session index (data/sessions/index.json): which sessions each round has, for the dropdown.
// It lists rounds by number only (no file names), so the deploy guard can scan it for local-only rounds.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isBlockedName, isLocalOnlySession } from "./deployGuard.mjs";

const CODE_BY_NAME = {
  "practice 1": "FP1",
  "practice 2": "FP2",
  "practice 3": "FP3",
  "sprint qualifying": "SQ",
  "sprint shootout": "SQ",
  sprint: "Sprint",
  qualifying: "Q",
};
const ORDER = ["FP1", "FP2", "FP3", "SQ", "Sprint", "Q", "R"];
const WEEKEND_FILE = /^(\d{4})-round-(\d{2})\.json$/;

/** What a weekend session file holds: results, laps, tyres and weather are stored; race control and positions are not. */
function describeSession(session) {
  const drivers = Object.values(session.drivers ?? {});
  return {
    R: (session.results ?? []).length > 0,
    L: drivers.some((laps) => laps.lap.length > 0),
    T: drivers.some((laps) => laps.compound.some((compound) => compound && compound !== "UNKNOWN")),
    W: Boolean(session.weather),
    RC: false,
    P: false,
    Q: false,
  };
}

/**
 * The index for the files under `sessionsDir` plus the races in `races` (the race list, whose race files
 * all have results, laps, tyres, weather and race control). Sessions from blocked or local-only files
 * are marked local when `includeLocal` is true and left out otherwise.
 */
export function buildSessionIndex({ sessionsDir, races, blocked, localOnly = [], includeLocal }) {
  const rounds = new Map();
  const entry = (year, round, event) => {
    const key = `${year}-${round}`;
    if (!rounds.has(key)) rounds.set(key, { year, round, event, sessions: [] });
    const found = rounds.get(key);
    if (event && !found.event) found.event = event;
    return found;
  };
  const isLocal = (year, round, folder) => isBlockedName(`${year}-round-${String(round).padStart(2, "0")}.json`, blocked, localOnly, folder);
  for (const race of races) {
    if (isLocal(race.year, race.round) && !includeLocal) continue;
    entry(race.year, race.round, race.event).sessions.push({
      code: "R",
      has: { R: true, L: true, T: true, W: true, RC: true, P: false, Q: false },
      source: "FastF1",
      local: isLocal(race.year, race.round),
    });
  }
  if (existsSync(sessionsDir)) {
    for (const name of readdirSync(sessionsDir).sort()) {
      const match = WEEKEND_FILE.exec(name);
      if (!match) continue;
      const [year, round] = [Number(match[1]), Number(match[2])];
      const weekend = JSON.parse(readFileSync(join(sessionsDir, name), "utf8"));
      const local = isLocal(year, round, resolve(sessionsDir)) || isLocalOnlySession(weekend, name);
      if (local && !includeLocal) continue;
      const source = weekend.provenance?.source === "ti" ? "TracingInsights" : "FastF1";
      const found = entry(year, round, weekend.event);
      for (const session of weekend.sessions) {
        const code = CODE_BY_NAME[session.name.trim().toLowerCase()];
        if (code) found.sessions.push({ code, has: describeSession(session), source, local });
      }
    }
  }
  const sorted = [...rounds.values()].sort((a, b) => a.year - b.year || a.round - b.round);
  for (const round of sorted) round.sessions.sort((a, b) => ORDER.indexOf(a.code) - ORDER.indexOf(b.code));
  return { rounds: sorted };
}
