// Checks relative markdown links and backticked relative file paths in the project's documents.
// Run: node scripts/check_doc_links.mjs   (exit 1 if any are broken)
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const files = ['README.md', 'PLAN.md', 'IDEAS.md', 'ACTIONS.md', 'CHECKLIST.md']
for (const name of readdirSync(join(root, 'docs'))) {
  if (name.endsWith('.md')) files.push(`docs/${name}`)
}

const FILE_LIKE = /^[\w.@ -]+(\/[\w.@ -]+)*\.(md|json|ts|mjs|js|py|html|css|svg|png|webp|txt|csv)$/
const KNOWN_DIRS = ['docs', 'src', 'scripts', 'public', 'previews', 'reports', 'research_notes']
const ROOT_FILES = new Set(['README.md', 'PLAN.md', 'IDEAS.md', 'ACTIONS.md', 'CHECKLIST.md', 'CLAUDE.md', 'package.json', 'index.html', 'requirements.txt', 'tsconfig.json', 'vite.config.ts'])

function exists(base, target) {
  const clean = decodeURIComponent(target.split('#')[0].split('?')[0])
  return existsSync(resolve(base, clean))
}

const broken = []
for (const file of files) {
  const dir = dirname(join(root, file))
  readFileSync(join(root, file), 'utf8').split('\n').forEach((line, i) => {
    for (const m of line.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
      const target = m[1]
      if (/^(https?:|mailto:|#)/.test(target)) continue
      if (!exists(dir, target)) broken.push(`${file}:${i + 1}: link ${target}`)
    }
    for (const m of line.matchAll(/`([^`\s][^`]*)`/g)) {
      const target = m[1]
      if (!FILE_LIKE.test(target) || target.includes('*') || /^(node|npx) /.test(target) || /NN|\.\./.test(target)) continue
      const first = target.split('/')[0]
      const rooted = KNOWN_DIRS.includes(first) || ROOT_FILES.has(target)
      // Bare names and other paths: accept if they resolve from the project root or the file's folder.
      const found = [root, dir, join(root, 'public'), join(root, 'public/data')].some((base) => exists(base, target))
      if (!found && (rooted || target.includes('/'))) broken.push(`${file}:${i + 1}: path ${target}`)
    }
  })
}

if (broken.length) {
  console.log(`${broken.length} broken reference(s):`)
  for (const b of broken) console.log(b)
  process.exit(1)
}
console.log(`All relative links and file paths exist (${files.length} files checked).`)
