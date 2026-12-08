# Documentation hub

One hub for every document in this project: what it is for, whether it is current, and when it last changed.

## What this project is

- An F1 race companion web app: Replay, Predict, Strategy and Data modes share one track map.
- Soham's CS 124 independent project; a classmate must be able to try it from a link.
- Python and FastF1 export data; TypeScript and Vite draw it; GitHub Pages publishes it.

## Start here

1. Read the "Start here next session" block in [PLAN.md](../PLAN.md): current status and open questions.
2. Open the [project map](project-map-howto.md) ([Artifact](https://claude.ai/artifact/5GkNaXfN873bRwpqfF41aj)) to see every open issue, idea and task by area; its "Needs trying" counter lists what Soham still has to try (testing tracker in the howto). The Artifact opens with Soham's account; anyone else reads [project-map.json](project-map.json).
3. Read [issue-log.md](issue-log.md), then [IDEAS.md](../IDEAS.md) and [ACTIONS.md](../ACTIONS.md).
4. Before any UI or art change, read [design-standards.md](design-standards.md) and run its section 7 checklist.
5. Find the brief for your piece of work in [briefs.md](briefs.md) and [roadmap.md](roadmap.md).
6. Run the app with the commands in [README.md](../README.md): `npm install`, `npm run dev`.
7. Publish with `npm run deploy` only when Soham says "deploy" (see [README.md](../README.md)).

## Documents by purpose

Dates are the last commit (`git log -1 --format=%cs -- <path>`, refreshed 2026-11-23); `uncommitted` means not committed yet.

### Plan and status

| Document | Purpose | Status | Last commit |
|---|---|---|---|
| [PLAN.md](../PLAN.md) | Running plan: status, done, next, decisions, problems | current | 2026-11-23 |
| [session-notes.md](session-notes.md) | Old "start here" notes, moved out of PLAN.md | historical | 2026-11-23 |
| [roadmap.md](roadmap.md) | Approved plan for the rest of the project, phases A-G | current | 2026-11-16 |
| [home-and-modes-plan.md](home-and-modes-plan.md) | Four-mode home, session dropdown, encyclopedia, help icons plan | current | 2026-11-20 |
| [ACTIONS.md](../ACTIONS.md) | Decided work in priority order, each with a finish line | current | 2026-11-15 |
| [CHECKLIST.md](../CHECKLIST.md) | Things for Soham to check in the app, with links | historical | 2026-10-22 |
| [CLAUDE.md](../CLAUDE.md) | Project rules and how Soham works with Claude | current | 2026-11-15 |

### Issues, ideas and the project map

| Document | Purpose | Status | Last commit |
|---|---|---|---|
| [issue-log.md](issue-log.md) | Everything found but not fixed in the same change | current | 2026-11-23 |
| [IDEAS.md](../IDEAS.md) | Features needing a finish line or decision first | current | 2026-11-23 |
| [known-failures.json](known-failures.json) | Baseline of 34 accepted failing tests | generated | 2026-11-20 |
| [regression-bugs.json](regression-bugs.json) | Registry of recurring bugs and their guards | current | 2026-11-14 |
| [project-map.json](project-map.json) | Source of the project map: every area, issue, idea and task as a node | current | 2026-11-23 |
| [project-map.html](project-map.html) | Built map page, published as a private [Artifact](https://claude.ai/artifact/5GkNaXfN873bRwpqfF41aj) | generated | 2026-11-23 |
| [project-map.template.html](project-map.template.html) | Page template the build fills with the map data | current | 2026-11-23 |
| [project-map-howto.md](project-map-howto.md) | How to use, check off, rebuild and republish the map ([Artifact](https://claude.ai/artifact/5GkNaXfN873bRwpqfF41aj)) | current | 2026-11-23 |
| `scripts/build_project_map.mjs` | Validates the JSON, then builds `project-map.html` | current | 2026-11-23 |
| `scripts/validate_project_map.mjs` | Checks the map against the issue log, IDEAS.md, severity and done rules | current | 2026-11-23 |
| `scripts/check_doc_links.mjs` | Finds broken links and missing file references in the docs | current | 2026-11-23 |

### Standards and design

| Document | Purpose | Status | Last commit |
|---|---|---|---|
| [design-standards.md](design-standards.md) | Uniformity standard: component families, owner decisions, rejected patterns, exceptions, checklist, crosswalk from old ids | current | uncommitted |
| [archive/design-standards-2026-11-17.md](archive/design-standards-2026-11-17.md) | The 2026-11-17 research-based standard (147 rule ids), superseded 2026-11-24 | historical | uncommitted |
| [CREDITS.md](../CREDITS.md) | Credits and licences for data, fonts and art; some wording marked UNVERIFIED | current | uncommitted |
| [design-audit-2026-11-17.md](design-audit-2026-11-17.md) | Audit of home, modes and Replay against the standards | historical | 2026-11-20 |
| [fia-race-rules.md](fia-race-rules.md) | Summary of 2026 FIA Sporting Regulations for the app | current | 2026-10-12 |
| [scrutineering.md](scrutineering.md) | Quality bar: checks run on every listed race | current | 2026-11-14 |
| [fix-protocol.md](fix-protocol.md) | How to fix a bug as one rule for every car | current | 2026-11-11 |
| [feature-tests.md](feature-tests.md) | Every test file grouped by the feature it protects | current | 2026-11-23 |

### Data and sources

| Document | Purpose | Status | Last commit |
|---|---|---|---|
| [data-sources.md](data-sources.md) | How each data source combines per activity, with rollout steps | current | 2026-11-20 |
| [own-data.md](own-data.md) | Getting the data yourself: light download, commands, sizes, suggested further builds | current | 2026-12-03 |
| [data-modelling-proposal.md](data-modelling-proposal.md) | Analysis proposing one progress estimator; nothing built | draft | 2026-11-11 |
| [pit-core-rewrite.md](pit-core-rewrite.md) | Adopted method for the pit lane and car position solver; not started | current | 2026-11-28 |
| [pit-core-architecture.md](pit-core-architecture.md) | Solver design, measures and solving protocol; nothing built | draft | 2026-11-28 |
| [edge-cases.md](edge-cases.md) | Pit sequence edge cases by phase, fault and cause; basis for generating tests | current | 2026-11-28 |
| [tyre-model-plan.md](tyre-model-plan.md) | Tyre model variables and methods, stored for later | draft | 2026-11-28 |
| [process-audit.md](process-audit.md) | Audit of how replay data cleaning went | historical | 2026-10-31 |

### Feature plans and briefs

| Document | Purpose | Status | Last commit |
|---|---|---|---|
| [briefs.md](briefs.md) | One self-contained brief per piece of roadmap work | current | 2026-11-23 |
| [feature-fight-in-x-laps.md](feature-fight-in-x-laps.md) | Plan for the "Fight in x laps" battle forecast | draft | 2026-11-23 |
| [renderer-fix-plan.md](renderer-fix-plan.md) | Plan to smooth the box-model renderer in the animations preview | draft | 2026-11-17 |
| [animation-slots.md](animation-slots.md) | Named places where animations will play | current | 2026-11-20 |
| [animation-feedback.md](animation-feedback.md) | Soham's feedback on the animations preview, with plans | current | 2026-11-17 |
| [graphics-wanted.md](graphics-wanted.md) | Running list of places needing an icon or graphic | current | 2026-11-20 |

### Research and reports

| Document | Purpose | Status | Last commit |
|---|---|---|---|
| [Design standards for web apps](../reports/Design%20standards%20for%20web%20apps.md) | Research report behind the design standards | historical | 2026-11-17 |
| [F1 app visualization animation libraries](../reports/F1%20app%20visualization%20animation%20libraries.md) | Research report on animation and chart tooling | historical | 2026-11-16 |
| [F1 session data APIs](../reports/F1%20session%20data%20APIs.md) | Research report on free F1 data sources | historical | 2026-11-17 |
| `research_notes/Design standards for web apps/` | 4 notes: accessibility, brand and IP, motion, systems | historical | 2026-11-17 |
| `research_notes/F1 app visualization animation libraries/` | 4 notes: animation, charting, rendering, UI and APIs | historical | 2026-11-16 |
| `research_notes/F1 session data APIs/` | 4 notes: FastF1, OpenF1, results APIs, weather and tyres | historical | 2026-11-17 |
| [battle-forecast-backtest.md](battle-forecast-backtest.md) | Backtest of the battle forecast over 19 races | generated | 2026-11-23 |
| [regression-report.md](regression-report.md) | Result of the regression guard run | generated | 2026-11-14 |

### Process and logs

| Document | Purpose | Status | Last commit |
|---|---|---|---|
| [fix-log.md](fix-log.md) | Before and after counts for each data fix | current | 2026-11-14 |
| [issue-log.md](issue-log.md) | See Issues, ideas and the project map | current | 2026-11-23 |
| `run-report-template/` | Sample JSON and FILL.md for the Automation Run Report | current | 2026-11-20 |

### Previews and graphics

| Document | Purpose | Status | Last commit |
|---|---|---|---|
| `previews/animations.html` | Animation options page, 13 scenes plus classic cars | draft | 2026-11-20 |
| `previews/icons.html` | Mode pictures and icons at several sizes | draft | 2026-11-20 |
| `previews/pane-ideas.html` | Pane graphic ideas | draft | 2026-11-20 |
| `previews/panes.html` | Pane graphics as built | draft | 2026-11-23 |
| `previews/walkthrough.html` | Starter menu and tour preview | draft | 2026-11-14 |
| `docs/references/starting-grid/` | Two reference images for the starting grid | current | 2026-11-10 |
| `src/assets/icons/` | Hero graphics and icons used by the app | current | 2026-11-20 |
| `src/assets/panes/` | Pane graphics for the four modes | current | 2026-11-23 |

### Scripts and data

| Document | Purpose | Status | Last commit |
|---|---|---|---|
| `scripts/` | Export, bake, test, deploy and graphic-making scripts | current | 2026-11-23 |
| `scripts/f1tv-races.json` | Races exported through F1 TV login; never published | current | 2026-11-10 |
| `scripts/local-only.json` | File-name prefixes that stay on this machine; `npm run deploy` drops matching files and refuses to publish if one is left (used by briefs.md section A) | current | 2026-11-20 |
| `public/data/` | Committed replay and session data the app reads | generated | 2026-11-20 |

## How to work here

The loop:

- State the finish line: what Soham does and what should happen.
- Build it; check what Claude can check.
- Soham tries it in the running app.
- Log anything unfixed in [issue-log.md](issue-log.md).
- Commit and push once it works and Soham has tried it.

Model routing (from [CLAUDE.md](../CLAUDE.md)):

| Work | Model and effort |
|---|---|
| Build a feature | Sonnet medium |
| Write tests | Sonnet low |
| Front-end UI | Opus medium |
| Code review | Opus high |
| A nasty bug | Opus max |
| Logins, tokens or payments | Opus xhigh |
| Renames and boilerplate | Haiku low |
| Changes under about 20 lines | Main session |

Rules that never change:

- No secrets in code or git.
- F1 TV races stay local; `npm run deploy` refuses to publish them.
- Pit stops show stationary time only, never pit lane time.
- No third-party logos, sponsor marks or photos in new art.
- The Replay data layer stays frozen unless Soham unfreezes an item.

## Where things live in the code

| Area | Files in `src/` |
|---|---|
| Shell and router | `main.ts`, `router.ts`, `modes.ts`, `homeView.ts`, `homeModel.ts`, `style.css` |
| Replay | `replayData.ts`, `cleanReadings.ts`, `trackView.ts`, `retirements.ts`, `startingGrid.ts`, `resultsView.ts`, `battleForecast.ts` |
| Timing views | `timingTower.ts`, `timingView.ts`, `timingGaps.ts`, `sessionView.ts`, `sessionList.ts` |
| Predict | `predict.ts`, `predictModel.ts`, `predictView.ts` |
| Strategy | `strategySim.ts`, `strategyModel.ts`, `strategyView.ts`, `pitStrategy.ts` |
| About | `aboutView.ts`, `aboutModel.ts` |
| Assets | `assets/icons/`, `assets/panes/`, `animationSlots.ts`, `teams.ts`, `flags.ts` |
| Scripts | `scripts/` at the project root: `bake.ts`, `export_replay.py`, `deploy_site.mjs`, `regression.mjs` |

## Glossary

- **Frozen:** work on the Replay data layer is not started unprompted; Soham can unfreeze items.
- **Finish line:** what Soham does in the app and what he expects to see.
- **Known failures baseline:** accepted failing tests in `known-failures.json`; only new failures count.
- **Slot:** a named place in the app where an animation will play.
- **Pane:** one of the four quarter-screen graphics on the home page.
- **Hero graphic:** the large illustration for a mode, such as `hero-replay.svg`.
