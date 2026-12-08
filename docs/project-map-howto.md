# Project map: how to use it

## Where it is

- Artifact (private): https://claude.ai/artifact/5GkNaXfN873bRwpqfF41aj
- Items live in `docs/project-map.json` and the artifact database (`nodes`); the page is built from `docs/project-map.json` + `docs/project-map.template.html` by `scripts/build_project_map.mjs` into `docs/project-map.html`.
- Check state lives in the artifact's shared database (collection `items`, one doc per node id); the page overlays it on the JSON statuses.

## Soham: using the page

- Map: click an area or feature to open it and grow the branch outward; click again to close it.
- Click the small box on any node (or "Mark as done" in the side panel) to check it off; click again to reopen.
- Side panel: note, source, document links (open for the repo owner), related chips that jump to the linked item, dashed curves to related items.
- Search (`/`), filters (status, type, severity, area), Hide done, Expand all, Collapse all, Fit, + and -.
- Drag to pan, wheel or pinch to zoom. Keyboard: arrows move, Enter opens, Space checks, Esc closes the panel.
- Outline button: the same tree as a list with check boxes; phones open in Outline.

## Claude: checking items off

| Step | ArtifactData call |
|---|---|
| Item has no doc yet | `set`, url as above, collection `items`, doc_id = node id, data `{done: true, status: "done", by: "claude", at: <ISO time>, note?: "..."}` |
| Item already has a doc | `get` it, then `update` with `if_version` = its version, data `{done: true, status: "done", by: "claude", at: <ISO time>}` |
| Reopen | same as above with `{done: false, status: <JSON status, or "open" if it was done>}` |
| Several items | `batch` of `set`/`update` entries (up to 50) |
| See what changed | `list`, collection `items` |

- `update` alone fails on a node with no doc yet (tested 2026-11-23): use `set` to create it.
- Who wrote it: Claude's writes always carry `by: "claude"`; the page writes `by: "soham"` and nothing else does.
- The page writes `{done, status, by, at}` with `update` (a merge, so a `note` Claude added is kept) and uses `set` only when the doc does not exist yet. The page has no version check of its own, so Claude uses `if_version` on its `update` to avoid overwriting a newer page check.
- An area, feature or other container cannot be checked in the page while a leaf under it is open or blocked (its box is disabled: "finish the items under it"). Reopening is always allowed.
- Progress (done/total, the header bar and counters) counts leaf issues, ideas, tasks and questions only; containers and docs are left out.

## Close-out order (2026-12-03)

- Open task, issue and idea nodes carry `disruption`: the rank from PLAN.md "Close-out order" (foundations first: 1 = data pipeline, the most foundational, 13 = try and decide, 14 = after the course). New open items take the rank of the closest listed row.
- The page shows it as a `#n` badge, orders siblings by the lowest open rank under them, and has a "Close-out order" view (`#closeout`): open items in one list, rank 1 first.

## Testing tracker (2026-11-24)

- Rule: when Claude builds or fixes a feature, it MUST set `test` on that node in `docs/project-map.json` in the same change, then send it to the `nodes` collection. Nothing built or fixed may skip it.
- Shape: `"test": { "needs": true, "try": "...", "where": "...", "auto": ["src/x.test.ts"], "builtOn": "YYYY-MM-DD" }`; optional `triedOn` (Soham tried it before the tracker, from his own words) and `note`.
- `try`: one or two sentences, at most 30 words: what Soham does in the app and what he should see. `where`: screen or URL path. `auto`: test files that cover it (must exist). Only feature, issue, task and idea nodes take `test`; the validator checks all of this.
- `needs: false` means nothing for Soham to try (logic only) or already tried; say which in `note`.
- A new fix to something already tried: set a new `builtOn`. A Tried tick older than `builtOn` no longer counts, so the item needs trying again (no db write needed).
- Soham ticks Tried in the page (panel "To try" section, Outline row, or T on a map node). The page writes `{tried, triedAt, triedBy: "soham"}` with `update` (a merge) on the same `items/<id>` doc; it never touches `done`.
- The page will not let an item be marked done while it needs trying (box disabled: "try it first"). Claude's db writes are not blocked; such an item shows "done, not yet tried".
- After Soham ticks Tried: Claude ticks the item done (ArtifactData, above) and updates `docs/issue-log.md` or `PLAN.md` Done.
- Page: header "Needs trying: N" button filters to them; Filters > Testing (Any, Needs trying, Tried, Nothing to try); Outline > Flat list shows the matches without the tree; parents show "x need trying" below them; Hide done never hides an item that still needs trying.

## Severity in the JSON

- Issues: the issue log's High / Medium / Low; its Known and Info rows get `null` (no severity), never `low`.
- Ideas: the IDEAS.md section (High, Medium, Low); idea-bank entries have `null`.
- `meta/seed` holds `{seededAt, nodeCount, source}`; leave it.

## Update items without republishing (2026-11-28)

- The page reads the `nodes` collection: one doc per item id, laid over the items built into the page. Open pages update live.
- 1. Edit `docs/project-map.json`; run `node scripts/validate_project_map.mjs`.
- 2. `node scripts/map_changes.mjs <folder>` writes one file per item that differs from the published page (a removed item becomes `{"removed": true}`).
- 3. ArtifactData `list`, collection `nodes` (for versions), then `batch` of `set` entries with those files as `file_path`, `if_version` on docs that exist (up to 50).
- A doc needs the whole item; the script writes it that way. Only editors and the owner can write `nodes`.
- An item set back to exactly its published form is not written: delete its `nodes` doc instead.

## Republish only when the page itself changes

- After editing `docs/project-map.template.html`: `node scripts/build_project_map.mjs` (validates first; `--allow-invalid` builds anyway), then publish `docs/project-map.html` to the same URL.
- Delete the `nodes` docs afterwards: the new build already contains them, and an old doc would override later builds.

## The rule when a task is finished

- 1. Check it in the page via ArtifactData (above).
- 2. Set the row's status in `docs/issue-log.md` or `IDEAS.md`.
- 3. Update `docs/project-map.json` (status `done`), then send it to the `nodes` collection (above).

- Parent nodes tick themselves when every item under them is done (the page works it out live; you cannot check a parent by hand). After editing leaf statuses in `docs/project-map.json`, run `node scripts/derive_parent_status.mjs` to update the stored parent statuses; the validator fails if they disagree.
