// Writes public/data/results-2026.json: every 2026 race's final results, keyed by round, so Predict
// can read earlier rounds without downloading the 3 MB race files. Rounds without a race file come
// from the imported history (npm run data) and are marked local.
// Usage: node scripts/build_results_index.mjs (runs from prebuild and pretest, after the bake)
import { writeResultsIndex } from "./data/results.mjs";

const YEAR = 2026;
const { races, local } = writeResultsIndex("public/data", "public/baked", YEAR);
console.log(`Wrote results index: ${races} ${YEAR} races from race files, ${local} local-only round(s).`);
