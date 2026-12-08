// The season calendar (docs/feature-calendar-scraper.md, step S1): Jolpica's schedule, with OpenF1's
// session end times where they match, written to calendar-<year>.json. Local only: the deploy drops it.
const JOLPICA_SESSIONS = [
  ["FirstPractice", "FP1", 60],
  ["SecondPractice", "FP2", 60],
  ["ThirdPractice", "FP3", 60],
  ["SprintShootout", "SQ", 45],
  ["SprintQualifying", "SQ", 45],
  ["Sprint", "Sprint", 60],
  ["Qualifying", "Q", 60],
];
const RACE_MINUTES = 120;
const MINUTE = 60 * 1000;
/** How far apart two sources' start times may be and still be the same session. */
const SAME_SESSION = 90 * MINUTE;

const isoSeconds = (ms) => new Date(ms).toISOString().replace(".000Z", "Z");

function sessionAt(kind, when, minutes, openf1) {
  if (!when?.date || !when.time) return null;
  const start = Date.parse(`${when.date}T${when.time}`);
  if (Number.isNaN(start)) throw new Error(`Unexpected session time: ${when.date} ${when.time}`);
  const match = openf1.find((other) => !other.is_cancelled && Math.abs(Date.parse(other.date_start) - start) <= SAME_SESSION);
  const end = match ? Date.parse(match.date_end) : start + minutes * MINUTE;
  return { kind, startUtc: isoSeconds(start), endUtc: isoSeconds(end), endEstimated: !match };
}

/** The calendar of a season from Jolpica's races and (optionally) OpenF1's sessions. */
export function buildCalendar(year, races, openf1 = [], fetchedAt = new Date().toISOString()) {
  const rounds = races.map((race) => {
    const sessions = [
      ...JOLPICA_SESSIONS.map(([field, kind, minutes]) => sessionAt(kind, race[field], minutes, openf1)),
      sessionAt("R", race, RACE_MINUTES, openf1),
    ].filter(Boolean);
    sessions.sort((a, b) => a.startUtc.localeCompare(b.startUtc));
    return {
      round: Number(race.round),
      event: race.raceName,
      circuitId: race.Circuit.circuitId,
      locality: race.Circuit.Location.locality,
      country: race.Circuit.Location.country,
      lat: Number(race.Circuit.Location.lat),
      long: Number(race.Circuit.Location.long),
      date: race.date,
      sprint: sessions.some((session) => session.kind === "Sprint"),
      sessions,
    };
  });
  rounds.sort((a, b) => a.round - b.round);
  return { year, source: openf1.length > 0 ? "jolpica+openf1" : "jolpica", licence: "CC BY-NC-SA 4.0", fetchedAt, localOnly: true, rounds };
}

/** Problems a person should look at: a round without a race, or no rounds at all. */
export function calendarProblems(calendar) {
  if (calendar.rounds.length === 0) return ["The calendar has no rounds"];
  return calendar.rounds.filter((round) => !round.sessions.some((session) => session.kind === "R")).map((round) => `Round ${round.round} has no race time`);
}

/** What changed since the last calendar, in plain words. */
export function calendarChanges(before, after) {
  if (!before) return [];
  const changes = [];
  const old = new Map(before.rounds.map((round) => [round.round, round]));
  for (const round of after.rounds) {
    const known = old.get(round.round);
    old.delete(round.round);
    if (!known) {
      changes.push(`Added round ${round.round}, ${round.event}`);
      continue;
    }
    if (known.circuitId !== round.circuitId) changes.push(`Round ${round.round} moved from ${known.event} to ${round.event}`);
    const times = new Map(known.sessions.map((session) => [session.kind, session.startUtc]));
    for (const session of round.sessions) {
      const was = times.get(session.kind);
      times.delete(session.kind);
      if (was === undefined) changes.push(`${round.event}: ${session.kind} added`);
      else if (was !== session.startUtc) changes.push(`${round.event}: ${session.kind} moved from ${was} to ${session.startUtc}`);
    }
    for (const kind of times.keys()) changes.push(`${round.event}: ${kind} removed`);
  }
  for (const round of old.values()) changes.push(`Removed round ${round.round}, ${round.event}`);
  return changes;
}

/** The next round whose race hasn't ended, or null after the season. */
export function nextRound(calendar, now = Date.now()) {
  return calendar.rounds.find((round) => round.sessions.some((session) => Date.parse(session.endUtc) > now)) ?? null;
}
