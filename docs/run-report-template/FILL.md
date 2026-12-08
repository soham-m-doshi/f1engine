# Filling the Automation Run Report

Artifact: https://claude.ai/artifact/DmttF9r2qs96DiwQspsyb3 (private; its page code is the type's and stays as it is).
Use after any automated run (a set of instructions Soham asks Claude to run on its own). The sample files in
this folder hold the 2026-11-18 run; copy them, replace every value, never guess a number: write `null` and the
page shows "n/a".

1. **run.json**, one row: `run_title`, `run_date`, `tokens_total` (sum of agent tokens), `tokens_main` (null unless
   measured), `agents_count`, `agent_seconds`, `agent_minutes`, `tool_calls`, `issues_total`, `issues_fixed`,
   `tests_new`, `known_failures`, `new_failures`, `items_planned`, `items_built`, `items_tried` (what Soham has tried).
2. **agents.json**, one row per agent: `agent`, `model`, `tokens`, `tool_calls`, `seconds`, `outcome` (from each hand-back).
3. **severity.json**: `severity`, `count` (from `docs/issue-log.md`; keep names Medium, Low, Info, Known).
4. **issues.json**: up to about 10 issues to read first: `id`, `severity`, `feature`, `summary`, `status`.
5. **progress.json**: one row per planned item: `item`, `built` (Yes/No), `tests`, `tried` (Yes/No), `note`.
6. Upload each file to the artifact with the Artifact tool (`asset: true`, one call per file). Each upload gives a new
   `/_blob/<id>`; `update` the matching `datasets/<name>` document's `source.url` and `updated.at`. The `datasets`
   documents are run, agents, severity, issues and progress. Do not republish the page or touch `files/index.html`.
7. Read `data/users/me/check` and `runs`; fix only real faults. Then give Soham the link and the five headline numbers.
