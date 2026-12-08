// Writes public/data/fantasy-2026.json: every F1 Fantasy driver's and constructor's price, selection
// share, and per race its points, price and the points from the categories the app can't work out from
// a running order, from the game's public feeds (no login). The browser reads only that file.
// Re-run it after each race, once prices have moved. Usage: node scripts/fetch_fantasy.mjs
import { writeFileSync } from "node:fs";

const SEASON = 2026;
const FEEDS = "https://fantasy.formula1.com/feeds";
const OUTPUT = `public/data/fantasy-${SEASON}.json`;
/** The schedule's status for a session that has finished and been scored. */
const SCORED = "4";

/** One feed's JSON, or null when the feed does not exist yet. */
async function json(path) {
  const response = await fetch(`${FEEDS}/${path}`, { headers: { "User-Agent": "fantasy-data-fetch/1.0" } });
  if (response.status === 403 || response.status === 404) return null;
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
}

/** The rows of one list feed, or null when the feed does not exist yet. */
async function feed(path) {
  const body = await json(path);
  if (body === null) return null;
  const rows = body.Data?.Value;
  if (!Array.isArray(rows) || rows.length === 0) throw new Error(`${path} has no rows`);
  return rows;
}

/** A gameday's points, or null when the player took no part in it. */
function gamedayPoints(row) {
  if (!row || (row.SessionWisePoints ?? []).every((session) => session.points === null)) return null;
  return Number(row.GamedayPoints);
}

/** Scoring categories the app works out itself from a predicted running order. */
const FROM_ORDER = /^(total|(qualifying|race) position( gained| lost)?|(both|one|no) driver q[23])$/i;

/** Which of the other categories an event of a player's statistics belongs to. */
function category(event) {
  // Sprint first: its overtakes, fastest lap and penalties are all part of the Sprint's points.
  if (/sprint/i.test(event)) return "sprint";
  if (/overtake/i.test(event)) return "overtakes";
  if (/fastest lap/i.test(event)) return "fastestLap";
  if (/driver of (the )?day/i.test(event)) return "driverOfTheDay";
  if (/not classified|disqualif|^dq/i.test(event)) return "penalty";
  if (/pit ?stop|world record/i.test(event)) return "pitStop";
  throw new Error(`Unknown scoring category "${event}"`);
}

/** One race's points by category, zeros left out; `sprintLost` is the negative part of `sprint`. */
function categoryPoints(events) {
  const totals = {};
  const add = (key, value) => {
    if (value !== 0) totals[key] = (totals[key] ?? 0) + value;
  };
  for (const { Event, Value } of events) {
    const event = Event.trim();
    if (FROM_ORDER.test(event)) continue;
    const key = category(event);
    add(key, Value);
    if (key === "sprint" && Value < 0) add("sprintLost", Value);
  }
  return totals;
}

const oneDecimal = (value) => Math.round(value * 10) / 10;

const schedule = await feed("schedule/raceday_en.json");
if (!schedule) throw new Error("The schedule feed is missing");
const gamedays = new Map();
for (const session of schedule) {
  const known = gamedays.get(session.GamedayId) ?? { round: session.GamedayId, name: session.MeetingName, sprint: false, scored: true };
  known.sprint ||= session.SessionType === "Sprint Qualifying";
  known.scored &&= session.MatchStatus === SCORED;
  gamedays.set(session.GamedayId, known);
}
const rounds = [...gamedays.values()].sort((a, b) => a.round - b.round);
const completed = rounds.filter((round) => round.scored);
const next = rounds.find((round) => !round.scored) ?? null;

const feeds = new Map();
for (const { round } of rounds) {
  const rows = await feed(`drivers/${round}_en.json`);
  if (rows) feeds.set(round, rows);
}
const missing = completed.filter(({ round }) => !feeds.has(round));
if (missing.length > 0) throw new Error(`No feed for finished gameday ${missing.map(({ round }) => round).join(", ")}`);
// The newest feed holds today's prices: the next race's once it is open.
const latest = feeds.get(Math.max(...feeds.keys()));
const byGameday = new Map([...feeds].map(([round, rows]) => [round, new Map(rows.map((row) => [row.PlayerId, row]))]));

/** Each player's own statistics, by player id and gameday. */
const statistics = new Map();
for (const { PlayerId } of latest) {
  const path = `popup/playerstats_${PlayerId}.json`;
  const gamedayStats = (await json(path))?.Value?.GamedayWiseStats;
  if (!Array.isArray(gamedayStats)) throw new Error(`${path} has no statistics`);
  statistics.set(PlayerId, new Map(gamedayStats.map((stats) => [stats.GamedayId, stats])));
}

const players = latest.map((row) => {
  const points = completed.map(({ round }) => gamedayPoints(byGameday.get(round).get(row.PlayerId)));
  const stats = completed.map(({ round }) => statistics.get(row.PlayerId).get(round));
  return {
    id: row.PlayerId,
    kind: row.PositionName === "DRIVER" ? "driver" : "constructor",
    code: row.DriverTLA,
    name: row.FUllName,
    team: row.PositionName === "DRIVER" ? row.TeamName : row.FUllName,
    price: row.Value,
    priceChange: oneDecimal(row.Value - row.OldPlayerValue),
    selected: Number(row.SelectedPercentage),
    active: row.IsActive === "1",
    points,
    // The price going into each race; `price` above is the one after the last.
    prices: stats.map((race) => race?.PlayerValue ?? null),
    history: stats.map((race, i) => (points[i] === null ? null : categoryPoints(race?.StatsWise ?? []))),
  };
});
const broken = players.filter((player) => !player.id || !player.code || !(player.price > 0) || !Number.isFinite(player.selected));
if (broken.length > 0) throw new Error(`The feed's fields have changed: ${JSON.stringify(broken[0])}`);

writeFileSync(
  OUTPUT,
  JSON.stringify({
    season: SEASON,
    fetchedOn: new Date().toISOString().slice(0, 10),
    rounds: completed.map(({ round, name, sprint }) => ({ round, name, sprint })),
    next: next && { round: next.round, name: next.name, sprint: next.sprint },
    players,
  }),
);
console.log(`Wrote ${OUTPUT}: ${players.length} players, ${completed.length} finished races, next ${next?.name ?? "none"}`);
