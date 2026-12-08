// The pit solver's before and after table, and running its per-race work in several processes.
import { spawn } from "node:child_process";
import { availableParallelism, freemem } from "node:os";
import { type RaceTotals, worseTotals } from "../src/solver/noWorse";
import type { DrawingMeasure } from "./pitMeasure";

export interface RaceRecord {
  race: string;
  location: string;
  stops: number;
  /** Windows the app draws from the new solver. */
  kept: number;
  /** The race drawn the old way, and as the app draws it now. */
  before: DrawingMeasure;
  after: DrawingMeasure;
}

const TOTALS: [keyof RaceTotals, string][] = [
  ["faultyStops", "Faulty stops"],
  ["flying", "Flying car"],
  ["edgeJumps", "Edge jumps"],
  ["disagreements", "Map/tower disagreements"],
  ["hidden", "Hidden in pit lane"],
  ["vanished", "Not drawn"],
];

/** The before (old drawing) and after table: totals over all races, per fault, then every race. */
export function reportOf(records: RaceRecord[]): string {
  const sorted = [...records].sort((a, b) => a.race.localeCompare(b.race));
  const sum = (pick: (record: RaceRecord) => number) => sorted.reduce((total, record) => total + pick(record), 0);
  const faults = [...new Set(sorted.flatMap(({ before, after }) => [...Object.keys(before.faults), ...Object.keys(after.faults)]))].sort();
  const worse = sorted.flatMap(({ race, before, after }) => {
    const on = [...worseTotals(after.totals, before.totals), ...faults.filter((fault) => (after.faults[fault] ?? 0) > (before.faults[fault] ?? 0))];
    return on.length ? [`${race} (${on.join(", ")})`] : [];
  });
  return `Races: ${sorted.length}. Judged stops: ${sum((r) => r.stops)}. Drawn by the new solver: ${sum((r) => r.kept)}. Races with no new window (drawn the old way): ${sorted.filter((r) => !r.kept).length}.
Races worse on any measure: ${worse.length ? worse.join("; ") : "none"}
Single stops with a fault the old drawing doesn't have: ${sum((r) => r.after.worseStops)}

| Measure (all races) | old | now |
|---|---|---|
${TOTALS.map(([key, name]) => `| ${name} | ${sum((r) => r.before.totals[key])} | ${sum((r) => r.after.totals[key])} |`).join("\n")}

| Stops with this fault | old | now |
|---|---|---|
${faults.map((fault) => `| ${fault} | ${sum((r) => r.before.faults[fault] ?? 0)} | ${sum((r) => r.after.faults[fault] ?? 0)} |`).join("\n")}

| Race (old > now) | Stops | New | ${TOTALS.map(([, name]) => name).join(" | ")} |
|---|---|---|${TOTALS.map(() => "---|").join("")}
${sorted.map(({ race, location, stops, kept, before, after }) => `| ${race} ${location} | ${stops} | ${kept} | ${TOTALS.map(([key]) => `${before.totals[key]} > ${after.totals[key]}`).join(" | ")} |`).join("\n")}
`;
}

/** Each worker needs about this much memory (bytes). */
const WORKER_MEMORY = 600e6;
const MAX_WORKERS = 6;

/** The races this process was started to work on, or null in the process that starts the workers. */
export const workerRaces = () => process.env.WORKER_RACES?.split(",") ?? null;

/** Runs this script again in several processes, each taking a share of the races; throws if one fails. */
export async function inWorkers(races: string[]): Promise<void> {
  const count = Math.max(1, Math.min(MAX_WORKERS, availableParallelism() - 2, Math.floor(freemem() / WORKER_MEMORY), races.length));
  const runs = Array.from({ length: count }, (_, worker) => {
    const share = races.filter((_, i) => i % count === worker);
    const child = spawn(process.execPath, [process.argv[1]], { env: { ...process.env, WORKER_RACES: share.join(",") }, stdio: "inherit" });
    return new Promise<boolean>((resolve) => child.on("close", (code) => resolve(code === 0)));
  });
  if ((await Promise.all(runs)).includes(false)) throw new Error("A pit solver worker failed (see above).");
}
