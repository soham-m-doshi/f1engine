// Builds docs/project-map.html from docs/project-map.json and docs/project-map.template.html.
// Run: node scripts/build_project_map.mjs   (then publish docs/project-map.html as the same Artifact)
// --allow-invalid builds even when the validator reports problems (it still prints them).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLACEHOLDER = '__PROJECT_MAP_DATA__';

// Same rules as the validator: run it and stop if it reports a problem.
try {
  execFileSync(process.execPath, [path.join(root, 'scripts/validate_project_map.mjs')], { stdio: 'inherit' });
} catch {
  if (!process.argv.includes('--allow-invalid')) {
    console.error('Validation failed: fix docs/project-map.json before building (or pass --allow-invalid).');
    process.exit(1);
  }
  console.warn('Validation failed; building anyway because of --allow-invalid.');
}

const map = JSON.parse(fs.readFileSync(path.join(root, 'docs/project-map.json'), 'utf8'));
const template = fs.readFileSync(path.join(root, 'docs/project-map.template.html'), 'utf8');
if (template.split(PLACEHOLDER).length !== 2) {
  console.error(`The template must contain ${PLACEHOLDER} exactly once.`);
  process.exit(1);
}

// JSON inside a <script> tag: escape "<" so no string can close the tag.
const embedded = JSON.stringify(map)
  .replace(/</g, '\\u003c')
  .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
  .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
const html = template.replace(PLACEHOLDER, () => embedded);
const out = path.join(root, 'docs/project-map.html');
fs.writeFileSync(out, html);
console.log(`Wrote docs/project-map.html: ${map.nodes.length} nodes, ${(html.length / 1024).toFixed(0)} KB`);
