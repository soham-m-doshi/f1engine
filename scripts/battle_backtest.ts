// Checks the "Fight in x laps" forecast against what happened in every listed 2026 race, and writes
// docs/battle-forecast-backtest.md.
//
// Usage: npm run battle-backtest (needs npm run bake first; reads public/baked).
import { readFileSync, writeFileSync } from "node:fs";
import { findBattles, forecastBattle, type Battle, type BattleForecast } from "../src/battleForecast";
import type { Replay } from "../src/replayData";

/** The gap under which the car behind counts as having caught the car ahead. */
const CAUGHT_GAP_SECONDS = 0.5;
/** A forecast of closing is right when the catch comes within forecast laps plus this many. */
const TOLERANCE_LAPS = 2;
/** A forecast of level or extending is right when the gap stays open this many laps. */
const HOLD_LAPS = 5;
const VERY_WRONG_LAPS = 5;
const TARGET_PERCENT = 60;
const YEAR = 2026;

interface Observation {
  race: string;
  battle: Battle;
  forecast: BattleForecast;
  /** First lap after the forecast when the gap was under 0.5 s (or the pair swapped), if any. */
  caughtAfter: number | null;
  /** Laps both cars were still racing after the forecast. */
  lapsObserved: number;
  /** Starts a new fight: the pair was not a battle on the lap before. */
  firstOfRun: boolean;
}

/** Signed gap (seconds) from the car behind to the car ahead at the end of `lap`; negative once they swap. */
function gapAt(replay: Replay, battle: Battle, lap: number): number | null {
  const end = (driver: Replay["drivers"][number]) => driver.laps.find((l) => l.lap === lap)?.end ?? null;
  const behind = end(battle.behind);
  const ahead = end(battle.ahead);
  return behind == null || ahead == null ? null : behind - ahead;
}

function observe(race: string, replay: Replay): Observation[] {
  const result: Observation[] = [];
  const key = (b: Battle) => `${b.ahead.number}-${b.behind.number}`;
  let previousPairs = new Set<string>();
  for (let lap = 2; lap <= replay.totalLaps; lap++) {
    const battles = findBattles(replay, lap);
    for (const battle of battles) {
      const forecast = forecastBattle(replay, battle);
      let caughtAfter: number | null = null;
      let lapsObserved = 0;
      for (let k = 1; lap + k <= replay.totalLaps; k++) {
        const gap = gapAt(replay, battle, lap + k);
        if (gap == null) break;
        lapsObserved = k;
        if (gap < CAUGHT_GAP_SECONDS) {
          caughtAfter = k;
          break;
        }
      }
      result.push({ race, battle, forecast, caughtAfter, lapsObserved, firstOfRun: !previousPairs.has(key(battle)) });
    }
    previousPairs = new Set(battles.map(key));
  }
  return result;
}

/** True/false when the forecast can be judged, null when the race ended or a car stopped before it could. */
function judge(o: Observation): boolean | null {
  const { forecast, caughtAfter, lapsObserved } = o;
  if (forecast.trend === "unknown") return null;
  if (forecast.trend === "closing") {
    const window = forecast.lapsToCatch! + TOLERANCE_LAPS;
    if (caughtAfter != null) return caughtAfter <= window;
    return lapsObserved >= window ? false : null;
  }
  if (caughtAfter != null) return caughtAfter > HOLD_LAPS;
  return lapsObserved >= HOLD_LAPS ? true : null;
}

const percent = (hits: number, total: number) => (total === 0 ? "n/a" : `${((100 * hits) / total).toFixed(1)}%`);
const label = (o: Observation) => `${o.race} lap ${o.battle.lap}: ${o.battle.behind.code} on ${o.battle.ahead.code}`;

const races = (JSON.parse(readFileSync("public/data/races.json", "utf8")) as { year: number; file: string; event: string; round: number }[]).filter(
  (race) => race.year === YEAR,
);
const all: Observation[] = [];
const perRace: string[] = [];
for (const race of races) {
  const observations = observe(race.file.replace(".json", ""), JSON.parse(readFileSync(`public/baked/${race.file}`, "utf8")) as Replay);
  all.push(...observations);
  const fights = observations.filter((o) => o.firstOfRun).length;
  const closing = observations.filter((o) => o.forecast.trend === "closing");
  const judged = closing.filter((o) => judge(o) !== null);
  perRace.push(`| ${race.round} ${race.event} | ${fights} | ${observations.length} | ${closing.length} | ${percent(judged.filter((o) => judge(o)).length, judged.length)} |`);
}

const judgedAll = all.filter((o) => judge(o) !== null);
const closingAll = all.filter((o) => o.forecast.trend === "closing");
const closingJudged = closingAll.filter((o) => judge(o) !== null);
const closingHits = closingJudged.filter((o) => judge(o)).length;
const trendRows = (["closing", "extending", "level", "unknown"] as const).map((trend) => {
  const group = all.filter((o) => o.forecast.trend === trend);
  const judged = group.filter((o) => judge(o) !== null);
  return `| ${trend} | ${group.length} | ${judged.length} | ${percent(judged.filter((o) => judge(o)).length, judged.length)} |`;
});
const caughtClosing = closingAll.filter((o) => o.caughtAfter != null);
const errors = caughtClosing.map((o) => Math.abs(o.caughtAfter! - o.forecast.lapsToCatch!));
const meanError = errors.length === 0 ? NaN : errors.reduce((a, b) => a + b, 0) / errors.length;
const withinOne = errors.filter((e) => e <= 1).length;
const veryWrong = closingJudged
  .filter((o) => (o.caughtAfter != null ? Math.abs(o.caughtAfter - o.forecast.lapsToCatch!) >= VERY_WRONG_LAPS : judge(o) === false))
  .sort((a, b) => b.forecast.closingPerLap! - a.forecast.closingPerLap!);
const wrongRows = veryWrong
  .slice(0, 15)
  .map(
    (o) =>
      `| ${label(o)} | ${o.battle.gap.toFixed(2)} | ${o.forecast.closingPerLap!.toFixed(2)} | ${o.forecast.lapsToCatch} | ${o.caughtAfter ?? `not within ${o.lapsObserved}`} |`,
  );
const met = closingJudged.length > 0 && (100 * closingHits) / closingJudged.length >= TARGET_PERCENT;

const doc = `# Fight in x laps: forecast backtest

Generated by \`npm run battle-backtest\` (\`scripts/battle_backtest.ts\`) over the ${races.length} listed ${YEAR} races, using the baked race files. Do not edit by hand.

## Target (written before the first run)

| Item | Value |
|---|---|
| Target | Hit rate of at least ${TARGET_PERCENT}% for closing forecasts, within plus or minus ${TOLERANCE_LAPS} laps |
| Hit, closing forecast | Gap to the car ahead (signed, at the line) falls under ${CAUGHT_GAP_SECONDS} s within forecast laps plus ${TOLERANCE_LAPS} |
| Hit, level or extending forecast | Gap stays at ${CAUGHT_GAP_SECONDS} s or more for the next ${HOLD_LAPS} laps |
| Battle | Adjacent cars inside 1.5 s at the line on two laps running, neither in the pit lane |
| Forecast | \`forecastBattle\`: mean delta of the last 3 to 4 clean laps, gap now / rate rounded up, capped at 20 |
| Not judged | Unknown forecasts, and forecasts where the race or a car's race ended before the window closed |

## Result

| Item | Value |
|---|---|
| Target met | ${met ? "Yes" : "No"} |
| Closing forecasts judged | ${closingJudged.length} of ${closingAll.length} |
| Closing hit rate | ${percent(closingHits, closingJudged.length)} |
| Overall hit rate (all trends judged) | ${percent(judgedAll.filter((o) => judge(o)).length, judgedAll.length)} |
| Mean absolute error, laps (closing forecasts that were caught, n = ${errors.length}) | ${meanError.toFixed(2)} |
| Caught within 1 lap of the forecast | ${percent(withinOne, errors.length)} |
| Very wrong (closing, off by ${VERY_WRONG_LAPS} laps or more, or never caught in the window) | ${veryWrong.length} |

## By trend

| Trend | Forecasts | Judged | Hit rate |
|---|---|---|---|
${trendRows.join("\n")}

## By race

Fights: distinct pairs, counted when they first qualify. Forecasts: one per pair per lap they qualify.

| Race | Fights | Forecasts | Closing | Closing hit rate |
|---|---|---|---|---|
${perRace.join("\n")}

## Very wrong (largest closing rate first, up to 15)

| Case | Gap now (s) | Closing (s per lap) | Forecast laps | Actual laps to under ${CAUGHT_GAP_SECONDS} s |
|---|---|---|---|---|
${wrongRows.join("\n")}
`;
writeFileSync("docs/battle-forecast-backtest.md", doc);
console.log(`Battle backtest: ${all.length} forecasts, closing hit rate ${percent(closingHits, closingJudged.length)}; wrote docs/battle-forecast-backtest.md`);
