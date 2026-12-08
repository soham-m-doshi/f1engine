// Runs Scrutineering, or just part of it.
//
//   npm run scrutineering                                  every check, every race
//   npm run scrutineering -- --only pitlane,start          just these groups
//   npm run scrutineering -- --skip pace,order             everything but these
//   npm run scrutineering -- --year 2026 --track budapest  just these races
//   npm run scrutineering -- --list                        the groups and what they check
//
// Options combine. Track and race-control groups skip the slow race preparation, so they take
// seconds. It prints a summary and any failures only.
import { spawnSync } from "node:child_process";

const GROUPS = {
  pitlane: "pit lane is a real path, as long as the track's other seasons",
  start: "start line position, grid behind the line, a front-runner leading",
  order: "cars in timing order mid-lap",
  gaps: "tower intervals match official timing at the line, each lap",
  pace: "no car faster than believable (frozen feeds catching up)",
  racecontrol: "Safety Car / VSC announced, red flags explained",
  retirements: "retired cars placed sensibly, with a reason",
  pitstops: "believable stops, drive-through labels",
  track: "lap length",
  flying: "no car drawn over the pit lane speed limit near its box",
};
const YEARS = ["2021", "2022", "2024", "2025", "2026"];

const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] ? args[at + 1].toLowerCase().split(",").filter(Boolean) : [];
};

if (args.includes("--list")) {
  for (const [group, checks] of Object.entries(GROUPS)) console.log(`${group.padEnd(12)} ${checks}`);
  process.exit(0);
}

const only = option("only");
const skip = option("skip");
const years = option("year");
const tracks = option("track");
for (const group of [...only, ...skip]) {
  if (!(group in GROUPS)) {
    console.error(`Unknown group "${group}". Groups: ${Object.keys(GROUPS).join(", ")}`);
    process.exit(1);
  }
}
const unknownYear = years.find((year) => !YEARS.includes(year));
if (unknownYear) {
  console.error(`No races exported for ${unknownYear}. Seasons: ${YEARS.join(", ")}`);
  process.exit(1);
}

// Test titles read "Scrutineering 2026-round-11.json (Budapest) [pitlane] has a pit lane ...".
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Vitest's title filter has no ignore-case flag, so each letter matches either case ("budapest").
const anyCase = (text) => escape(text).replace(/[a-z]/g, (letter) => `[${letter}${letter.toUpperCase()}]`);
let pattern = "";
if (tracks.length) pattern += `(?=.*\\((${tracks.map(anyCase).join("|")})[^)]*\\))`;
if (only.length) pattern += `(?=.*\\[(${only.join("|")})\\])`;
if (skip.length) pattern += `(?!.*\\[(${skip.join("|")})\\])`;

const files = (years.length ? years : YEARS).map((year) => `src/scrutineering${year}.test.ts`);
const vitest = ["node_modules/vitest/vitest.mjs", "run", ...files, "--silent", "--reporter=dot"];
if (pattern) vitest.push("-t", `^${pattern}`);
const result = spawnSync(process.execPath, vitest, { stdio: "inherit", env: { ...process.env } });
process.exit(result.status ?? 1);
