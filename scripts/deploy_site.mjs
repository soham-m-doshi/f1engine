// Publishes the built app to a separate public GitHub repository served by GitHub Pages, so a
// classmate can open it from a link. The course repository is private and can't host Pages; the
// site repository holds only the built website (no source code).
//
// Usage: npm run deploy   (the site repository is "config.siteRepo" in package.json)
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNoBlockedRaces, blockedRaceFiles, localOnlyPrefixes, removeBlockedFiles, removeUnlistedSolved, withoutBlockedRaces, withoutBlockedResults } from "./deployGuard.mjs";
import { buildSessionIndex } from "./sessionIndex.mjs";

const siteRepo = process.env.npm_package_config_siteRepo;
if (!siteRepo) {
  console.error('Set "config": { "siteRepo": "https://github.com/<you>/<repo>.git" } in package.json first.');
  process.exit(1);
}
const run = (command, cwd = process.cwd()) => execSync(command, { cwd, stdio: "inherit" });

// 1. Build.
run("npm run build");

// 2. Only the data the site uses: the race list, the weekend session files and the files every race loads in data/, and the
// listed races, cleaned by npm run bake, in baked/. The raw exports are only the bake's input, and
// unlisted races and practice sessions stay out of the public site. The new pit solver's windows
// (solved/) are kept for the listed races only.
const dataDir = join("dist", "data");
const bakedDir = join("dist", "baked");
// Races exported through Soham's F1 TV login, or on the local-only list, are dropped from the list here.
const blocked = blockedRaceFiles();
const allRaces = JSON.parse(readFileSync(join(dataDir, "races.json"), "utf8"));
const races = withoutBlockedRaces(allRaces, blocked);
if (races.length < allRaces.length) {
  writeFileSync(join(dataDir, "races.json"), JSON.stringify(races));
  console.log(`Left out ${allRaces.length - races.length} local-only race(s).`);
}
for (const name of readdirSync(dataDir)) {
  if (name === "races.json" || name === "sessions" || name === "pit-loss-history.json" || name === "results-2026.json" || /^pitstops-\d{4}\.json$/.test(name) || /^fantasy-\d{4}\.json$/.test(name)) continue;
  rmSync(join(dataDir, name), { recursive: true, force: true });
}
// The results index loses the rounds that stay local.
const resultsPath = join(dataDir, "results-2026.json");
writeFileSync(resultsPath, JSON.stringify(withoutBlockedResults(JSON.parse(readFileSync(resultsPath, "utf8")), 2026, blocked)));
// The weekend session files (sessions/) are published, minus rounds that stay local.
const droppedSessions = removeBlockedFiles(join(dataDir, "sessions"), blocked);
if (droppedSessions.length > 0) console.log(`Left out ${droppedSessions.length} local-only session file(s).`);
// The index is rebuilt from what is left, so it never names a local-only round.
const sessionsDir = join(dataDir, "sessions");
writeFileSync(
  join(sessionsDir, "index.json"),
  JSON.stringify(buildSessionIndex({ sessionsDir, races, blocked, localOnly: localOnlyPrefixes(), includeLocal: false })),
);
const listed = new Set(races.map((race) => race.file));
for (const name of readdirSync(bakedDir)) {
  if (!listed.has(name)) rmSync(join(bakedDir, name), { recursive: true, force: true });
}
removeUnlistedSolved("dist", listed);
assertNoBlockedRaces("dist", blocked);
// GitHub Pages would otherwise run the files through Jekyll.
writeFileSync(join("dist", ".nojekyll"), "");

// 3. Replace the site repository's contents with the build and push it as a normal commit.
const site = mkdtempSync(join(tmpdir(), "f1-site-"));
run(`git clone --quiet ${siteRepo} "${site}"`);
for (const name of readdirSync(site)) if (name !== ".git") rmSync(join(site, name), { recursive: true, force: true });
cpSync("dist", site, { recursive: true });
run("git add -A", site);
const changed = execSync("git status --porcelain", { cwd: site }).toString().trim() !== "";
if (changed) {
  // The site repository is public and this machine has no global git identity, so the commit is
  // signed with the repository owner's GitHub no-reply address rather than a personal email.
  const owner = new URL(siteRepo).pathname.split("/")[1];
  const identity = `-c user.name="${owner}" -c user.email="${owner}@users.noreply.github.com"`;
  run(`git ${identity} commit --quiet -m "Publish the app (${new Date().toISOString().slice(0, 10)})"`, site);
  run("git push --quiet origin HEAD:main", site);
  console.log(`Published to ${siteRepo}`);
} else {
  console.log("The site is already up to date.");
}
if (existsSync(site)) rmSync(site, { recursive: true, force: true });
