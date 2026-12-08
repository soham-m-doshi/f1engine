// Cleans every exported race once and saves it, so the app and the tests load clean races directly
// instead of cleaning each one every time it opens (1.6-3 s a race, and again in every test file).
//
// Usage: npm run bake (runs before npm run dev, build and test). Writes public/baked/<race file>.
// A race is cleaned again only when its export or the clean-up code changes.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { cleanReadings } from "../src/cleanReadings";
import type { Replay } from "../src/replayData";
import { removeTinyLoops } from "../src/smoothing";

const DATA_DIR = "public/data";
const BAKED_DIR = "public/baked";
const MANIFEST = `${BAKED_DIR}/manifest.json`;
/** The clean-up code: when any of it changes, every race is cleaned again. */
const CLEANING_SOURCES = ["cleanReadings", "garageStops", "pitLaneReadings", "replayData", "resultStatuses", "retimeLaps", "smoothing", "startReadings"].map(
  (name) => `src/${name}.ts`,
);

interface Manifest {
  /** A fingerprint of the clean-up code the races were cleaned with. */
  cleanedWith: string;
  /** Each race file and the time its export was last changed. */
  races: Record<string, number>;
}

const fingerprint = createHash("sha256");
for (const source of [...CLEANING_SOURCES, "scripts/bake.ts"]) fingerprint.update(readFileSync(source));
const cleanedWith = fingerprint.digest("hex").slice(0, 16);

mkdirSync(BAKED_DIR, { recursive: true });
const previous: Manifest | null = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : null;
const manifest: Manifest = { cleanedWith, races: {} };
const files = readdirSync(DATA_DIR).filter((name) => /^\d{4}-round-\d{2}\.json$/.test(name));
let cleaned = 0;
for (const file of files) {
  const exportedAt = statSync(`${DATA_DIR}/${file}`).mtimeMs;
  manifest.races[file] = exportedAt;
  const upToDate = previous?.cleanedWith === cleanedWith && previous.races[file] === exportedAt && existsSync(`${BAKED_DIR}/${file}`);
  if (upToDate) continue;
  const replay = JSON.parse(readFileSync(`${DATA_DIR}/${file}`, "utf8")) as Replay;
  const loopless = removeTinyLoops(replay.track.outline, replay.track.heights, replay.track.sectorLines);
  replay.track.outline = loopless.outline;
  replay.track.heights = loopless.heights;
  cleanReadings(replay);
  writeFileSync(`${BAKED_DIR}/${file}`, JSON.stringify(replay));
  cleaned++;
}
writeFileSync(MANIFEST, JSON.stringify(manifest));
console.log(cleaned ? `Cleaned ${cleaned} of ${files.length} races into ${BAKED_DIR}` : `All ${files.length} races already clean`);
