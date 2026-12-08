// Gets a fresh download of the app its data from the public sources, so it need not come from this
// repository. Fetches what needs no key (calendar, session timing, race results), says what needs your
// own access (race replays), and can be stopped and run again.
//
//   npm run data:setup [-- --years 2026 --sessions fp,q,sprint,results --into DIR --plan]
//
// --into DIR writes somewhere else than public/data (to try it out); --plan only says what it would do.
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { importData, KINDS, parseList, summaryLines } from "./data/importer.mjs";
import { createNet, loadEnv } from "./data/net.mjs";
import { folderBytes, missingReplays, setupPlan } from "./data/setup.mjs";

try {
  const { values } = parseArgs({
    options: {
      years: { type: "string", default: String(new Date().getUTCFullYear()) },
      sessions: { type: "string", default: KINDS.join(",") },
      into: { type: "string" },
      plan: { type: "boolean", default: false },
    },
  });
  const years = parseList(values.years, "year");
  const kinds = values.sessions.split(",").map((kind) => kind.trim());
  if (years.some((year) => year < 2018 || year > new Date().getUTCFullYear() + 1)) throw new Error("Years run from 2018 to next year");
  if (kinds.some((kind) => !KINDS.includes(kind))) throw new Error(`Session kinds are ${KINDS.join(", ")}`);
  const dataDir = values.into ?? join("public", "data");
  const own = resolve(dataDir) === resolve("public", "data");
  const listFile = join("public", "data", "races.json");
  const races = existsSync(listFile) ? JSON.parse(readFileSync(listFile, "utf8")) : [];
  const missing = missingReplays(races, dataDir);
  console.log(setupPlan({ years, kinds, dataDir, races: races.length, missing }).join("\n"));
  if (!values.plan) {
    const net = createNet({ env: loadEnv() });
    const conflictsFile = own ? join(".bake", "conflicts.json") : join(dataDir, ".conflicts.json");
    const report = await importData({
      years,
      kinds,
      net,
      dataDir,
      cacheDir: own ? ".data-cache" : join(dataDir, ".cache"),
      bakedDir: own ? join("public", "baked") : join(dataDir, "baked"),
      conflictsFile,
    });
    console.log(summaryLines(report, net.totals, conflictsFile).join("\n"));
    console.log(`Data now in ${dataDir}: ${(folderBytes(dataDir) / 1048576).toFixed(1)} MB`);
    if (report.down) process.exitCode = 2;
    else console.log(own ? "Start the app: npm run dev (with race replays), or npm run dev:lite (without them)." : "Done.");
  }
} catch (error) {
  console.error(`Setup could not finish: ${error.message}`);
  console.error("Check your connection and run it again: what was already fetched is kept.");
  process.exitCode = 1;
}
