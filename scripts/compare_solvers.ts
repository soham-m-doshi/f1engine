// Measures every race again from the files in public/solved/: the old drawing against what the app
// draws now. Run: npm run compare:solver (COMPARE_OUT also writes the report to a file)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { SolvedStop } from "../src/solver/types";
import { compareDrawings } from "./pitMeasure";
import { inWorkers, type RaceRecord, reportOf, workerRaces } from "./pitReport";
import { SOLVED_DIR, solverRaces } from "./trialRaces";

const MEASURED_DIR = ".bake-solver-report/compare";
const read = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;

const share = workerRaces();
if (share) {
  for (const race of share) {
    const windows = read<SolvedStop[]>(`${SOLVED_DIR}/${race}.json`);
    const { location } = read<{ location: string }>(`public/baked/${race}.json`);
    const record: RaceRecord = { race, location, kept: windows.length, ...compareDrawings(`${race}.json`, windows, windows) };
    writeFileSync(`${MEASURED_DIR}/${race}.json`, JSON.stringify(record));
    console.log(`measured ${race}`);
  }
} else {
  mkdirSync(MEASURED_DIR, { recursive: true });
  const races = solverRaces();
  await inWorkers(races);
  const text = reportOf(races.map((race) => read<RaceRecord>(`${MEASURED_DIR}/${race}.json`)));
  if (process.env.COMPARE_OUT) writeFileSync(process.env.COMPARE_OUT, text);
  console.log(text);
}
