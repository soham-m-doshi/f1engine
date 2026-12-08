// Validates docs/project-map.json against the repo and the issue and idea lists.
// Run: node scripts/validate_project_map.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expectedParentStatus } from './derive_parent_status.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const map = JSON.parse(fs.readFileSync(path.join(root, 'docs/project-map.json'), 'utf8'));
const TYPES = new Set(['root', 'mode', 'feature', 'issue', 'idea', 'task', 'question', 'doc']);
const STATUSES = new Set(['open', 'done', 'frozen', 'later', 'info', 'blocked']);
const SEVERITIES = new Set(['high', 'medium', 'low', null]);
const TEST_TYPES = new Set(['feature', 'issue', 'task', 'idea']);
const TEST_KEYS = new Set(['needs', 'try', 'where', 'auto', 'builtOn', 'triedOn', 'note']);
const problems = [];
const exists = (p) => fs.existsSync(path.join(root, p));
const sourcePath = (s) => s.split(/ \(|#/)[0];

const byId = new Map();
for (const n of map.nodes) {
  if (byId.has(n.id)) problems.push(`duplicate id ${n.id}`);
  byId.set(n.id, n);
}
let roots = 0;
for (const n of map.nodes) {
  if (!TYPES.has(n.type)) problems.push(`${n.id}: unknown type ${n.type}`);
  if (!STATUSES.has(n.status)) problems.push(`${n.id}: unknown status ${n.status}`);
  if (!SEVERITIES.has(n.severity)) problems.push(`${n.id}: unknown severity ${n.severity}`);
  if (n.title.split(/\s+/).length > 12) problems.push(`${n.id}: title over 12 words`);
  if (n.date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(n.date)) problems.push(`${n.id}: bad date ${n.date}`);
  if (n.parent === null) roots++;
  else if (!byId.has(n.parent)) problems.push(`${n.id}: missing parent ${n.parent}`);
  for (const r of n.related) if (!byId.has(r)) problems.push(`${n.id}: unknown related ${r}`);
  for (const d of n.docs) if (!exists(d)) problems.push(`${n.id}: missing doc ${d}`);
  if (n.source && !exists(sourcePath(n.source))) problems.push(`${n.id}: missing source ${n.source}`);
  if (n.phase !== undefined && n.phase !== 'post-submission') problems.push(`${n.id}: phase must be "post-submission" or absent`);
  if (n.test !== undefined) checkTest(n);
  if (n.disruption !== undefined) {
    if (!['task', 'issue', 'idea'].includes(n.type)) problems.push(`${n.id}: only task, issue and idea nodes may carry disruption`);
    if (!Number.isInteger(n.disruption) || n.disruption < 1 || n.disruption > 14) problems.push(`${n.id}: disruption must be a whole number from 1 to 14`);
  }
}

// Testing tracker: `test` = { needs, try, where, auto, builtOn, triedOn?, note? } on feature, issue, task or idea nodes.
function checkTest(n) {
  const t = n.test;
  if (!TEST_TYPES.has(n.type)) problems.push(`${n.id}: only feature, issue, task and idea nodes may carry test (this is a ${n.type})`);
  if (typeof t !== 'object' || t === null || Array.isArray(t)) { problems.push(`${n.id}: test must be an object`); return; }
  for (const k of Object.keys(t)) if (!TEST_KEYS.has(k)) problems.push(`${n.id}: unknown test field ${k}`);
  if (typeof t.needs !== 'boolean') problems.push(`${n.id}: test.needs must be true or false`);
  for (const k of ['try', 'where', 'note']) if (t[k] !== undefined && typeof t[k] !== 'string') problems.push(`${n.id}: test.${k} must be a string`);
  if (t.needs === true) {
    if (typeof t.try !== 'string' || !t.try.trim()) problems.push(`${n.id}: test.try is required when test.needs is true`);
    if (!t.builtOn) problems.push(`${n.id}: test.builtOn is required when test.needs is true`);
  }
  if (typeof t.try === 'string' && t.try.trim().split(/\s+/).length > 30) problems.push(`${n.id}: test.try is over 30 words`);
  for (const k of ['builtOn', 'triedOn']) if (t[k] !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(t[k])) problems.push(`${n.id}: bad test.${k} ${t[k]}`);
  if (t.auto !== undefined) {
    if (!Array.isArray(t.auto)) problems.push(`${n.id}: test.auto must be a list of file paths`);
    else for (const p of t.auto) if (typeof p !== 'string' || !exists(p)) problems.push(`${n.id}: missing test.auto file ${p}`);
  }
}
if (roots !== 1) problems.push(`expected 1 root, found ${roots}`);
for (const n of map.nodes) {
  const seen = new Set();
  for (let c = n; c && c.parent !== null; c = byId.get(c.parent)) {
    if (seen.has(c.id)) { problems.push(`cycle at ${n.id}`); break; }
    seen.add(c.id);
  }
}

for (const [id, want] of expectedParentStatus(map.nodes)) {
  if (want && byId.get(id).status !== want) problems.push(`${id}: parent status is ${byId.get(id).status} but its leaves say ${want} (run scripts/derive_parent_status.mjs)`);
}

const log = fs.readFileSync(path.join(root, 'docs/issue-log.md'), 'utf8');
const logIds = [...log.matchAll(/^\| (I-\d{3}) \|/gm)].map((m) => m[1].toLowerCase());
const issueNodes = map.nodes.filter((n) => n.type === 'issue');
for (const id of logIds) {
  const c = issueNodes.filter((n) => n.id === id).length;
  if (c !== 1) problems.push(`issue ${id} appears ${c} times in the map`);
}
const ideasText = fs.readFileSync(path.join(root, 'IDEAS.md'), 'utf8');
const bullets = ideasText.split('\n').filter((l) => /^\s*- /.test(l)).length;
const ideaNodes = map.nodes.filter((n) => n.type === 'idea' && sourcePath(n.source) === 'IDEAS.md').length;
if (bullets !== ideaNodes) problems.push(`IDEAS.md has ${bullets} bullets but the map has ${ideaNodes} idea nodes`);

// Every numbered ACTIONS.md item ("5. **...") and this-week item ("- **A. ...") has a node citing it.
const actionsText = fs.readFileSync(path.join(root, 'ACTIONS.md'), 'utf8');
const actionSources = [
  ...[...actionsText.matchAll(/^(\d+)\. \*\*/gm)].map((m) => `ACTIONS.md (item ${m[1]})`),
  ...[...actionsText.matchAll(/^- \*\*([A-Z])\. /gm)].map((m) => `ACTIONS.md (this-week item ${m[1]})`),
];
for (const s of actionSources) {
  if (!map.nodes.some((n) => n.source === s)) problems.push(`no node for ${s}`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
const count = (key) => map.nodes.reduce((a, n) => ((a[n[key]] = (a[n[key]] ?? 0) + 1), a), {});
console.log(`OK: ${map.nodes.length} nodes, ${logIds.length} issues from the log, ${bullets} idea bullets, ${actionSources.length} ACTIONS items`);
console.log('by type', count('type'));
console.log('by status', count('status'));
const tested = map.nodes.filter((n) => n.test);
console.log(`testing tracker: ${tested.length} nodes carry test, ${tested.filter((n) => n.test.needs && !n.test.triedOn).length} need trying (before page ticks)`);
const top = {};
for (const n of map.nodes) {
  let c = n;
  while (c.parent && c.parent !== 'root') c = byId.get(c.parent);
  if (n.id !== 'root' && c.parent === 'root') top[c.title] = (top[c.title] ?? 0) + 1;
}
console.log('by top-level area (incl. the area itself)', top);
