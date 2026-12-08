// Sets each parent node's stored status in docs/project-map.json from its leaves.
// Rule: a parent is `done` when every descendant leaf (issue, idea, task, question) is done or info and at
// least one is done; a stored `done` that no longer holds becomes `open`. Other parent statuses are kept.
// Run: node scripts/derive_parent_status.mjs   (validate_project_map.mjs fails if they disagree)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LEAF_TYPES = new Set(['issue', 'idea', 'task', 'question']);

/** Returns Map(parentId -> expected status or null when the stored status is fine as it is). */
export function expectedParentStatus(nodes) {
  const kids = new Map(nodes.map((n) => [n.id, []]));
  for (const n of nodes) if (n.parent && kids.has(n.parent)) kids.get(n.parent).push(n);
  const out = new Map();
  (function walk(n) {
    let done = 0, notDone = 0;
    for (const c of kids.get(n.id)) {
      if (kids.get(c.id).length) { const t = walk(c); done += t.done; notDone += t.notDone; }
      else if (LEAF_TYPES.has(c.type)) { if (c.status === 'done') done++; else if (c.status !== 'info') notDone++; }
    }
    if (n.parent !== null) {
      if (done > 0 && notDone === 0) out.set(n.id, 'done');
      else out.set(n.id, n.status === 'done' ? 'open' : null);
    }
    return { done, notDone };
  })(nodes.find((n) => n.parent === null));
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs/project-map.json');
  const map = JSON.parse(fs.readFileSync(file, 'utf8'));
  const want = expectedParentStatus(map.nodes);
  const changed = [];
  for (const n of map.nodes) {
    const w = want.get(n.id);
    if (w && w !== n.status) { changed.push(`${n.id}: ${n.status} -> ${w}`); n.status = w; }
  }
  fs.writeFileSync(file, JSON.stringify(map, null, 2) + '\n');
  console.log(changed.length ? changed.join('\n') : 'no parent status changes');
}
