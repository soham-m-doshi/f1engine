// The one importer for session timing, race results and the calendar, from sources that need no login
// (TracingInsights, Jolpica, OpenF1's free tier). What it writes is local only: the deploy drops it.
// Safe to stop and run again.
//
//   npm run data -- --years 2024,2025,2026 [--sessions fp,q,sprint,results] [--rounds 1,3-5]
//
// --force imports again what is already there; --data DIR writes somewhere other than public/data.
// --replay-export is your own opt-in to export race replays (car positions) with FastF1 on this
// machine, under your own access: it needs --years, --rounds and the Python setup in the README.
import { join } from "node:path";
import { parseArgs } from "node:util";
import { importData, KINDS, parseList, summaryLines } from "./data/importer.mjs";
import { createNet, loadEnv } from "./data/net.mjs";
import { exportReplays } from "./data/replayExport.mjs";

const USAGE = "Usage: npm run data -- --years 2024,2025 [--sessions fp,q,sprint,results] [--rounds 1,3-5] [--force] [--data DIR] [--cache DIR] [--replay-export]";

let options;
try {
  const { values } = parseArgs({
    options: {
      years: { type: "string" },
      sessions: { type: "string", default: KINDS.join(",") },
      rounds: { type: "string" },
      force: { type: "boolean", default: false },
      data: { type: "string", default: join("public", "data") },
      cache: { type: "string", default: ".data-cache" },
      "replay-export": { type: "boolean", default: false },
    },
  });
  if (!values.years) throw new Error("--years is needed");
  const years = parseList(values.years, "year");
  if (years.some((year) => year < 2018 || year > new Date().getUTCFullYear() + 1)) throw new Error("Years run from 2018 to next year");
  const kinds = values.sessions.split(",").map((kind) => kind.trim());
  const unknown = kinds.filter((kind) => !KINDS.includes(kind));
  if (unknown.length) throw new Error(`Unknown session kind: ${unknown.join(", ")}`);
  options = { ...values, years, kinds, rounds: values.rounds ? parseList(values.rounds, "round") : null };
  if (options["replay-export"] && !options.rounds) throw new Error("--replay-export needs --rounds");
} catch (error) {
  console.error(`${error.message}\n${USAGE}`);
  process.exit(1);
}

const net = createNet({ env: loadEnv() });
const conflictsFile = join(".bake", "conflicts.json");
if (options["replay-export"]) exportReplays(options.years, options.rounds, options.data);
const report = await importData({
  years: options.years,
  rounds: options.rounds,
  kinds: options.kinds,
  force: options.force,
  net,
  cacheDir: options.cache,
  dataDir: options.data,
  bakedDir: join("public", "baked"),
  conflictsFile,
});
console.log(summaryLines(report, net.totals, conflictsFile).join("\n"));
if (report.down) process.exitCode = 2;
