// The weekly update, safe to run unattended: refreshes this season's calendar, imports the sessions
// and race results that have finished since, fetches the last two weeks' rounds again, and prints a short summary (also kept in
// .data-cache/weekly.log). It publishes, commits and schedules nothing. Usage: npm run data:weekly
// Ends with 0 when done or when a source was down (run again later), 1 when something broke.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { calendarPath, importData, summaryLines } from "./data/importer.mjs";
import { createNet, loadEnv } from "./data/net.mjs";
import { REFRESH_DAYS, weekendLines, weeklyYears } from "./data/weekly.mjs";

// A scheduler may start this anywhere: every path is the project's.
process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const { values } = parseArgs({
  options: {
    data: { type: "string", default: join("public", "data") },
    cache: { type: "string", default: ".data-cache" },
  },
});
const now = Date.now();
const net = createNet({ env: loadEnv() });
const conflictsFile = join(".bake", "conflicts.json");
const lines = [`Weekly data update, ${new Date(now).toISOString().slice(0, 16)}Z`];
try {
  const years = weeklyYears(now);
  const report = await importData({ years, net, cacheDir: values.cache, dataDir: values.data, bakedDir: join("public", "baked"), conflictsFile, refreshDays: REFRESH_DAYS, now, log: () => {} });
  lines.push(...summaryLines(report, net.totals, conflictsFile));
  const path = calendarPath(values.data, years.at(-1));
  if (existsSync(path)) lines.push(...weekendLines(JSON.parse(readFileSync(path, "utf8")), now));
} catch (error) {
  lines.push(`Failed: ${error.message}`);
  process.exitCode = 1;
}
console.log(lines.join("\n"));
mkdirSync(values.cache, { recursive: true });
appendFileSync(join(values.cache, "weekly.log"), `${lines.join("\n")}\n\n`);
