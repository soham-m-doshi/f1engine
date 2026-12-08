// Scans every listed race's pit stops for edge cases, as the app draws them, and writes
// docs/edge-cases.json (the basis for generating solver tests). Run: npm run edge-cases
// EDGE_NO_SMOOTHING=1 leaves out the app's display smoothing and EDGE_OUT names another output file,
// to compare what that step changes.
import { readFileSync, writeFileSync } from "node:fs";
import { AROUND_SECONDS, drawnFaults, likelyCause, type Found } from "../src/edgeCases";
import { pitSpeedLimit } from "../src/pitSpeedLimits";
import {
  buildCarConditions,
  buildProgressTimeline,
  buildTrackPositions,
  nearestOnPolyline,
  positionAt,
  standingsAt,
  trackStatusAt,
  type DriverReplay,
  type PitStop,
  type Point,
  type Replay,
} from "../src/replayData";
import { smoothDisplayPositions } from "../src/smoothing";
import { headlessMap } from "./headlessMap";

const OUT = process.env.EDGE_OUT ?? "docs/edge-cases.json";
const SMOOTHING = !process.env.EDGE_NO_SMOOTHING;
/** Examples kept per class, each from a different race. */
const EXAMPLES = 5;
/** A stationary spell longer than this (seconds) is a repair, not a tyre change. */
const GARAGE_SECONDS = 60;
/** This many cars in the pit lane at once make it crowded. */
const CROWD = 4;

interface Example {
  race: string;
  event: string;
  driver: string;
  /** Replay seconds: the stop's pit entry, and the worst moment. */
  entry: number;
  at: number;
  size: number;
}

const read = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;

/** What is unusual about a stop, whether or not anything is drawn wrong. */
function situations(replay: Replay, driver: DriverReplay, stop: PitStop): string[] {
  const names: string[] = [];
  if (stop.entry < replay.lightsOut) return ["pit lane start"];
  if ((driver.laps.at(-1)?.end ?? 0) < stop.exit + AROUND_SECONDS) names.push("retires in or just after the pits");
  if (stop.boxIn === null || stop.boxOut === null) names.push("no box times (drive through or unrecorded)");
  else if (stop.boxOut - stop.boxIn > GARAGE_SECONDS) names.push("long garage stop");
  const overlaps = replay.drivers
    .filter((other) => other !== driver)
    .flatMap((other) => other.pitStops.filter((o) => o.entry < stop.exit && o.exit > stop.entry).map((o) => ({ other, o })));
  if (overlaps.some(({ other }) => other.team === driver.team)) names.push("both team cars in the lane (double stack)");
  if (overlaps.length + 1 >= CROWD) names.push("crowded pit lane");
  const status = new Set([stop.entry, stop.boxIn ?? stop.entry, stop.exit].map((t) => trackStatusAt(replay, t)));
  if (status.has("RED")) names.push("under a red flag");
  else if (status.has("SC")) names.push("under the Safety Car");
  else if (status.has("VSC") || status.has("VSC_ENDING")) names.push("under the virtual Safety Car");
  const lap = driver.laps.find((l) => l.end === null || l.end === undefined || l.end >= stop.entry)?.lap ?? 0;
  if (lap <= replay.firstLap + 1) names.push("opening laps");
  if (lap >= replay.totalLaps - 2) names.push("last three laps");
  return names;
}

const listed = read<{ file: string }[]>("public/data/races.json").map((race) => race.file);
const classes = new Map<string, { phase: string; fault: string; cause: string; stops: number; examples: Example[] }>();
const unusual = new Map<string, { stops: number; faulty: number; examples: Example[] }>();
let [stops, scanned, faulty] = [0, 0, 0];

/** Keeps the worst examples, one per race. */
function keep(examples: Example[], example: Example): void {
  const same = examples.findIndex((e) => e.race === example.race);
  if (same >= 0 && examples[same].size >= example.size) return;
  if (same >= 0) examples.splice(same, 1);
  examples.push(example);
  examples.sort((a, b) => b.size - a.size || a.race.localeCompare(b.race));
  examples.length = Math.min(examples.length, EXAMPLES);
}

for (const file of listed) {
  const replay = read<Replay>(`public/baked/${file}`);
  const exported = read<Replay>(`public/data/${file}`);
  const positions = buildTrackPositions(replay);
  const timeline = buildProgressTimeline(replay, positions);
  const conditions = buildCarConditions(replay, positions);
  const map = headlessMap(replay);
  // The cleaned readings before the display smoothing moves any.
  const unsmoothed = structuredClone(replay);
  if (SMOOTHING) smoothDisplayPositions(replay, positions, timeline);
  const limit = pitSpeedLimit(replay.year, exported.location);
  const lane = exported.track.pitLane;
  const fromLane = (spot: Point) => {
    const exportedUnits: Point = [spot[0] * 10, spot[1] * 10];
    const { index, t } = nearestOnPolyline(lane, exportedUnits, false);
    const [ax, ay] = lane[index];
    const [bx, by] = lane[Math.min(index + 1, lane.length - 1)];
    return Math.hypot(exportedUnits[0] - ax - (bx - ax) * t, exportedUnits[1] - ay - (by - ay) * t) / 10;
  };
  for (const driver of replay.drivers) {
    const raw = exported.drivers.find((d) => d.number === driver.number)!;
    const drawnAt = (t: number): Point | null =>
      map.drawnAt(standingsAt(replay, timeline, conditions, t).find((s) => s.driver === driver)!, t);
    const readingAt = (t: number): Point | null => {
      const spot = positionAt(exported, raw, t);
      return spot && [spot[0] / 10, spot[1] / 10];
    };
    for (const stop of driver.pitStops) {
      stops++;
      const names = situations(replay, driver, stop);
      // Starts and retirements are drawn by their own rules; they are listed as situations only.
      const judged = !names.includes("pit lane start") && !names.includes("retires in or just after the pits");
      const found: Found[] = judged ? drawnFaults(drawnAt, stop, limit) : [];
      if (judged) scanned++;
      if (found.length) faulty++;
      const example = (at: number, size: number): Example => ({
        race: file,
        event: `${exported.year} ${exported.location}`,
        driver: driver.code,
        entry: Math.round(stop.entry * 10) / 10,
        at: Math.round(at * 10) / 10,
        size: Math.round(size * 10) / 10,
      });
      for (const name of names) {
        const entry = unusual.get(name) ?? { stops: 0, faulty: 0, examples: [] };
        unusual.set(name, entry);
        entry.stops++;
        if (found.length) entry.faulty++;
        keep(entry.examples, example(found[0]?.at ?? stop.entry, found.length));
      }
      for (const fault of found) {
        const before = unsmoothed.drivers.find((d) => d.number === driver.number)!;
        const moved = (t: number) => {
          const [a, b] = [positionAt(unsmoothed, before, t), positionAt(replay, driver, t)];
          return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) / 10 : 0;
        };
        const cause = likelyCause(readingAt, fault, limit, fromLane, moved);
        const key = `${fault.phase}|${fault.fault}|${cause}`;
        const entry = classes.get(key) ?? { phase: fault.phase, fault: fault.fault, cause, stops: 0, examples: [] };
        classes.set(key, entry);
        entry.stops++;
        keep(entry.examples, example(fault.at, fault.size));
      }
    }
  }
}

const sorted = [...classes.values()].sort((a, b) => b.stops - a.stops || a.phase.localeCompare(b.phase));
const output = {
  scanned: { races: listed.length, stops, judged: scanned, withAFault: faulty },
  classes: sorted.map((c, i) => ({ id: `E${String(i + 1).padStart(3, "0")}`, ...c })),
  situations: [...unusual].map(([name, s]) => ({ name, ...s })).sort((a, b) => b.stops - a.stops),
};
writeFileSync(OUT, `${JSON.stringify(output, null, 1)}\n`);
if (OUT.endsWith("edge-cases.json") && SMOOTHING) writeFileSync(OUT.replace(/json$/, "md"), catalogue());
console.log(`${listed.length} races, ${stops} stops, ${faulty} of ${scanned} judged stops with a fault, ${sorted.length} classes -> ${OUT}`);

/** The readable catalogue: how to make a test of a case, the commonest classes and the situations. */
function catalogue(): string {
  const where = (e: Example) => `\`${e.race.replace(".json", "")}\` ${e.driver} ${e.at} s`;
  const classRows = output.classes
    .slice(0, 30)
    .map((c) => `| ${c.id} | ${c.phase} | ${c.fault} | ${c.cause} | ${c.stops} | ${c.examples.slice(0, 2).map(where).join("; ")} |`);
  const situationRows = output.situations.map(
    (s) => `| ${s.name} | ${s.stops} | ${s.faulty} | ${s.examples.slice(0, 2).map(where).join("; ")} |`,
  );
  return `# Pit sequence edge cases: the basis for generating tests

Written by \`npm run edge-cases\` (\`scripts/scan_edge_cases.ts\`, rules in \`src/edgeCases.ts\`); do not edit by
hand. Every class, with up to ${EXAMPLES} examples from different races, is in \`edge-cases.json\`.

${output.scanned.races} races, ${output.scanned.stops} stops; ${output.scanned.withAFault} of ${output.scanned.judged} judged stops have at least one fault.
Pit lane starts and cars retiring in the pits are listed as situations, not judged.

## Phases and faults

| Phase | Time covered |
|---|---|
| approach | ${AROUND_SECONDS} s before pit entry |
| entry | first 3 s after entry |
| travel in, box, travel out | entry to box in, stationary, box out to exit |
| lane | between entry and exit when there are no box times |
| exit | last 3 s before pit exit |
| rejoin | ${AROUND_SECONDS} s after exit |

Faults: jumps (over 30 m in a quarter second), too fast (over twice the limit in the lane, or over it by 30
km/h by the box), goes backwards, stalls (under 4 m in 3 s while driving), not drawn, moves while stopped.
These are screening rules: confirm a class on its examples before treating each hit as a fault.

## Making a test from a class

1. **Replay a real one:** load the example's race (\`prepareRace\`), follow the driver from 15 s before the
   stop's entry to 15 s after its exit, and assert the fault is gone (\`drawnFaults\`).
2. **Generate one:** start from a clean made-up pass (steady speed along a lane, standing at the box) and
   damage it as the cause says. The solver must give the clean pass back.

| Cause | Damage to apply to the readings | Vary |
|---|---|---|
| readings missing | remove readings | 1-30 s, in each phase, at the entry and exit lines |
| readings frozen | repeat one reading, then catch up | 2-30 s |
| readings jump | move one or a few readings away | 60-500 m, one frame to 3 s, on the lane and off it |
| readings step back | replay a short stretch in reverse | 5-80 m |
| readings away from the pit lane | shift the lane readings sideways | 40-200 m, whole stay or one phase |
| readings too fast | compress the readings in time | 1.3-6 times, either side of the box |
| display smoothing moved the car | put the car's progress from timing ahead of or behind its readings at the exit | 50-800 m |
| readings look sound: drawing step suspected | clean readings; only the timing around them changes | entry, box and exit times shifted by up to 5 s, no box times |

Add the situation to any of these: double stack, crowded lane, Safety Car, virtual Safety Car, red flag,
opening or last laps, drive through, long garage stop, pit lane start.

## Commonest classes

| Id | Phase | Fault | Possibly because | Stops | Examples (race, driver, replay time) |
|---|---|---|---|---|---|
${classRows.join("\n")}

## Situations

| Situation | Stops | With a fault | Examples |
|---|---|---|---|
${situationRows.join("\n")}
`;
}
