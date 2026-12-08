// Runs the suite and checks the failing set against docs/known-failures.json.
// Does not run the bake step; run `npm run bake` first if the baked data is stale.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareFailures } from './baselineCompare.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const knownPath = path.join(root, 'docs', 'known-failures.json');
const tempDir = mkdtempSync(path.join(tmpdir(), 'baseline-'));
const reportPath = path.join(tempDir, 'report.json');

const run = spawnSync(
  'npx',
  ['vitest', 'run', '--reporter=json', `--outputFile=${reportPath}`],
  { cwd: root, shell: true, stdio: ['ignore', 'ignore', 'inherit'] },
);

let report;
try {
  report = JSON.parse(readFileSync(reportPath, 'utf8'));
} catch {
  console.error(`vitest produced no report (exit ${run.status}).`);
  process.exit(1);
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}

const actual = [];
for (const file of report.testResults) {
  const relative = path.relative(root, file.name).split(path.sep).join('/');
  for (const result of file.assertionResults) {
    if (result.status === 'failed') {
      actual.push(`${relative} > ${[...result.ancestorTitles, result.title].join(' > ')}`);
    }
  }
  if (file.status === 'failed' && file.assertionResults.length === 0) {
    actual.push(`${relative} > (file failed to run)`);
  }
}

if (process.argv.includes('--dump')) {
  console.log(JSON.stringify(actual, null, 2));
  process.exit(0);
}

const known = JSON.parse(readFileSync(knownPath, 'utf8'));
const { newFailures, nowPassing } = compareFailures(known, actual);

if (newFailures.length > 0) {
  console.error('NEW failures (not in docs/known-failures.json):');
  newFailures.forEach((name) => console.error(`  ${name}`));
}
if (nowPassing.length > 0) {
  console.error('now passing: remove from docs/known-failures.json');
  nowPassing.forEach((name) => console.error(`  ${name}`));
}
if (newFailures.length > 0 || nowPassing.length > 0) process.exit(1);

console.log(`${known.length} known failures, none new`);
