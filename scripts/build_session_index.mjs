// Writes public/data/sessions/index.json from the weekend files and the race list (npm run bake runs it).
// The local copy includes the local-only rounds, marked local; npm run deploy rebuilds it without them.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { blockedRaceFiles, localOnlyPrefixes } from "./deployGuard.mjs";
import { buildSessionIndex } from "./sessionIndex.mjs";

const sessionsDir = join("public", "data", "sessions");
const races = JSON.parse(readFileSync(join("public", "data", "races.json"), "utf8"));
const index = buildSessionIndex({ sessionsDir, races, blocked: blockedRaceFiles(), localOnly: localOnlyPrefixes(), includeLocal: true });
writeFileSync(join(sessionsDir, "index.json"), JSON.stringify(index));
console.log(`Wrote the session index: ${index.rounds.length} rounds.`);
