// Loads races for tests: as exported (to test the clean-up itself), or cleaned by npm run bake and
// measured the way the app does (everything else).
import { readdirSync, readFileSync } from "node:fs";
import { buildCarConditions, buildProgressTimeline, buildTrackPositions, type Replay } from "./replayData";

const DATA_DIR = "public/data";
const BAKED_DIR = "public/baked";

/** Every exported race file (2024-2026), e.g. "2026-round-11.json". */
export const raceFiles = readdirSync(DATA_DIR).filter((name) => /^\d{4}-round-\d{2}\.json$/.test(name));

/** The races listed in the app's race picker. */
export const listedRaceFiles = (JSON.parse(readFileSync(`${DATA_DIR}/races.json`, "utf8")) as { file: string }[]).map((race) => race.file);

/** A race file exactly as exported. */
export function loadRace(file: string): Replay {
  return JSON.parse(readFileSync(`${DATA_DIR}/${file}`, "utf8")) as Replay;
}

/** A race as cleaned by npm run bake (which runs before npm test), measured as the app does. */
export function prepareRace(file: string) {
  const replay = JSON.parse(readFileSync(`${BAKED_DIR}/${file}`, "utf8")) as Replay;
  const positions = buildTrackPositions(replay);
  const timeline = buildProgressTimeline(replay, positions);
  const conditions = buildCarConditions(replay, positions);
  return { replay, positions, timeline, conditions };
}
