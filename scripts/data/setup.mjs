// What npm run data:setup tells a new user before it fetches anything.
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** Rough download per session of timing, measured on the 2024 and 2025 imports (MB). */
const MB_PER_SESSION = 0.13;
/** Rough sessions per season that each kind covers. */
const SESSIONS_PER_SEASON = { fp: 60, q: 24, sprint: 12, results: 0 };

/** The listed races that have no replay file here. */
export function missingReplays(races, dataDir) {
  return races.filter((race) => !existsSync(join(dataDir, race.file)));
}

export function folderBytes(dir) {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => {
    if (entry.name.startsWith(".")) return sum;
    const path = join(dir, entry.name);
    return sum + (entry.isDirectory() ? folderBytes(path) : statSync(path).size);
  }, 0);
}

export function setupPlan({ years, kinds, dataDir, races, missing }) {
  const sessions = years.length * kinds.reduce((sum, kind) => sum + SESSIONS_PER_SEASON[kind], 0);
  const lines = [
    `Setting up data in ${dataDir} for ${years.join(", ")}.`,
    "Fetched now, no account or key needed:",
    "  season calendar (Jolpica, OpenF1 free tier)",
    kinds.includes("results") ? "  race results (Jolpica)" : null,
    sessions ? `  session timing, tyres and weather (TracingInsights, Jolpica): up to about ${Math.round(sessions * MB_PER_SESSION)} MB` : null,
    "Needs your own access, not fetched here:",
    `  race replays with car positions: ${missing.length} of ${races} listed races are not on this machine.`,
  ];
  if (missing.length > 0) {
    lines.push(
      "  Export the ones you want with FastF1 (Python setup in the README), about 3 MB a race:",
      `  npm run data -- --years ${missing.at(-1).year} --rounds ${missing.at(-1).round} --replay-export`,
      "  Without them, Predict and session timing work; Replay cannot open those races.",
    );
  }
  return lines.filter(Boolean);
}
