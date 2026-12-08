// Writes public/data/pit-loss-history.json: each track's pit loss (green, Safety Car, VSC) in
// each exported season with enough stops, so the Circle of Doom has a measured value early
// in a race before three stops have happened. The file is published, so races that stay on this
// machine (F1 TV login, local-only list) are left out.
// Usage: npx vite-node scripts/build_pit_loss_history.ts
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { pitLossHistory } from "../src/pitStrategy";
import type { Replay } from "../src/replayData";
import { blockedRaceFiles, publishableRaceFiles } from "./deployGuard.mjs";

const DATA_DIR = "public/data";
const raceFiles = readdirSync(DATA_DIR).filter((name) => /^\d{4}-round-\d{2}\.json$/.test(name));
const replays = publishableRaceFiles(raceFiles, blockedRaceFiles())
  .map((file) => JSON.parse(readFileSync(`${DATA_DIR}/${file}`, "utf8")) as Replay);
const round = (value: number) => Math.round(value * 10) / 10;
const history = pitLossHistory(replays);
for (const track of Object.values(history))
  for (const season of Object.values(track)) for (const estimate of Object.values(season)) estimate!.seconds = round(estimate!.seconds);
writeFileSync(`${DATA_DIR}/pit-loss-history.json`, JSON.stringify(history));
console.log(`Wrote pit loss history for ${Object.keys(history).length} tracks from ${replays.length} races`);
