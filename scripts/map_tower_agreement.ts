// Whether the map and the timing tower agree, on every race (Soham, 2026-11-29): the order rule, how
// far each car is drawn from its tower place, pit lane cars hiding one another, and drawing faults.
// Run: npm run agreement -- [--mode old|solver] [--races a.json,b.json] [--slice 0/4] [--detail]
// (all races in one process take about ten minutes; slices run in parallel). AGREEMENT_OUT=file also
// writes every race's measures as JSON. Solver windows come from public/solved/ (npm run bake:solver).
import { readFileSync, writeFileSync } from "node:fs";
import { raceFiles } from "../src/testRaces";
import { buildScene, crossingAccuracy, measureRace, type CrossingAccuracy, type Mode, type RaceMeasure } from "./mapTowerCheck";

const option = (name: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : undefined;
};
const mode = (option("mode") ?? "solver") as Mode;
const [part, parts] = (option("slice") ?? "0/1").split("/").map(Number);
const files = (option("races")?.split(",") ?? raceFiles).filter((_, i) => i % parts === part);

const results: (RaceMeasure & { crossings: CrossingAccuracy })[] = [];
for (const file of files) {
  const started = performance.now();
  const scene = buildScene(file, mode);
  const measure = { ...measureRace(scene), crossings: crossingAccuracy(scene) };
  results.push(measure);
  const faults = Object.values(measure.faults).reduce(
    (sum, f) => ({ jumps: sum.jumps + f.jumps, backwards: sum.backwards + f.backwards, offTrack: sum.offTrack + f.offTrack, vanished: sum.vanished + f.vanished }),
    { jumps: 0, backwards: 0, offTrack: 0, vanished: 0 },
  );
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(
    `${file} ${mode}: pairs ${measure.pairSteps}, disagree ${JSON.stringify(measure.disagreements)}, cars apart ${JSON.stringify(measure.apart)} of ${measure.carSteps} (worst ${measure.worstApartMetres.toFixed(0)} m), unsolved pit ${measure.unsolvedPitSteps}, hiding ${measure.hiding}, faults ${JSON.stringify(faults)}, crossings ${JSON.stringify(measure.crossings)} (${seconds} s)`,
  );
  if (process.argv.includes("--detail")) {
    const clock = (seconds: number) => (seconds - buildSceneLightsOut(file)).toFixed(1);
    console.log(`  disagreements: ${measure.examples.map((e) => `${clock(e.seconds)} ${e.above}>${e.below} (${e.drawnAheadMetres.toFixed(0)} m)`).join("; ")}`);
    console.log(`  apart: ${measure.apartExamples.join("; ")}`);
    console.log(`  hiding: ${measure.hidingExamples.join("; ")}`);
    const worst = Object.entries(measure.faults).filter(([, f]) => f.jumps + f.backwards + f.offTrack + f.vanished > 0);
    console.log(`  faults: ${worst.map(([code, f]) => `${code} ${f.jumps}/${f.backwards}/${f.offTrack}/${f.vanished}`).join(", ")}`);
  }
}

function buildSceneLightsOut(file: string): number {
  return (JSON.parse(readFileSync(`public/baked/${file}`, "utf8")) as { lightsOut: number }).lightsOut;
}
if (process.env.AGREEMENT_OUT) writeFileSync(process.env.AGREEMENT_OUT, JSON.stringify(results));

// Over every race in solver mode, the known counts (docs/fix-log.md, 2026-11-30): a run that finds more
// fails. Lower them when some are fixed.
const KNOWN = { disagreeOver2m: 175, hiding: 361, jumps: 3927, backwards: 149, offTrack: 531, vanished: 4731, latePitCrossings: 4, steppedBack: 0 };
const sum = (pick: (r: (typeof results)[number]) => number) => results.reduce((total, r) => total + pick(r), 0);
const faultSum = (kind: "jumps" | "backwards" | "offTrack" | "vanished") => sum((r) => Object.values(r.faults).reduce((total, f) => total + f[kind], 0));
const totals = {
  disagreeOver2m: sum((r) => r.disagreements[2]),
  hiding: sum((r) => r.hiding),
  jumps: faultSum("jumps"),
  backwards: faultSum("backwards"),
  offTrack: faultSum("offTrack"),
  vanished: faultSum("vanished"),
  latePitCrossings: sum((r) => r.crossings.latePitCrossings),
  steppedBack: sum((r) => r.crossings.steppedBack.length),
};
console.log(`totals over ${results.length} races: ${JSON.stringify(totals)}`);
if (mode === "solver" && files.length === raceFiles.length) {
  const worse = Object.entries(totals).filter(([key, value]) => value > KNOWN[key as keyof typeof KNOWN]);
  if (worse.length) {
    console.log(`worse than known: ${worse.map(([key, value]) => `${key} ${value} > ${KNOWN[key as keyof typeof KNOWN]}`).join(", ")}`);
    process.exitCode = 1;
  }
}
