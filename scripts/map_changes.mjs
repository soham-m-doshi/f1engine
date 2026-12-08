// Writes one JSON file per project map item that differs from the published page's built-in items, ready
// to send to the artifact's `nodes` collection (see docs/project-map-howto.md). No republish needed.
// Run: node scripts/map_changes.mjs <output folder>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2];
if (!out) {
  console.error('Usage: node scripts/map_changes.mjs <output folder>');
  process.exit(1);
}
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const data = read('docs/project-map.html').match(/<script id="map-data" type="application\/json">(.*?)<\/script>/s);
if (!data) {
  console.error('docs/project-map.html has no map data: it should be the published build.');
  process.exit(1);
}
const built = new Map(JSON.parse(data[1]).nodes.map((n) => [n.id, JSON.stringify(n)]));
const now = JSON.parse(read('docs/project-map.json')).nodes;

fs.mkdirSync(out, { recursive: true });
const write = (id, body) => fs.writeFileSync(path.join(out, `${id}.json`), `${JSON.stringify(body, null, 1)}\n`);
const changed = now.filter((n) => built.get(n.id) !== JSON.stringify(n));
for (const n of changed) write(n.id, n);
const ids = new Set(now.map((n) => n.id));
const removed = [...built.keys()].filter((id) => !ids.has(id));
for (const id of removed) write(id, { removed: true });
console.log(`${changed.length} changed or new: ${changed.map((n) => n.id).join(', ') || 'none'}`);
console.log(`${removed.length} removed: ${removed.join(', ') || 'none'}`);
