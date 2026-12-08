# Plan: rest of the F1 Race Companion project

## Context

- Read: PLAN.md, ACTIONS.md, IDEAS.md, CHECKLIST.md, docs/ (process audit, data-modelling proposal, scrutineering, fix protocol/log, regression), 87 commits (2026-10-06 to 11-14).
- Finding: ~5 weeks went to Replay data cleaning (chain patching, audited twice). Predict, Strategy, Live are disabled tabs. ~20 items still "waiting for Soham to try". 34 tests failing. Not published.
- Soham's answers (2026-11-15): slim Predict and Strategy working in one week; Replay polished; Live dropped; data layer frozen now, proper fix later; a classmate has tried it on the laptop only; project continues as a personal one afterwards.

## Rules for the week

- Data layer frozen by default: Claude does not start work on `cleanReadings.ts`, `trackView.ts` lane logic or the `replayData.ts` progress chain on its own, and logs new Replay bug reports in a known-limitations list in `docs/scrutineering.md`. **Soham can unfreeze any item at any time by asking**; it is then fixed under the fix protocol (`docs/fix-protocol.md`) without argument.
- No test limits loosened. The 34 failing tests are listed as known limitations; affected races keep playing or show "Under construction" (`src/raceTitles.ts`).
- Predict and Strategy are pure logic first (functions with tests, seeded randomness), screen second. They read official timing data only, never the position feed.
- One feature at a time; Soham states the finish line before each; Soham tries it before it counts as done.

## Model routing (Soham, 2026-11-15)

Each piece of work is handed to a subagent on the model and effort below (Agent tool `model` + `effort`); the main session only plans, hands over a self-contained brief (files, finish line, constraints), and checks the result.

| Work | Model, effort | In this plan |
|---|---|---|
| Build the feature | Sonnet 5.5, medium | `predict.ts`, `strategySim.ts`, wiring in `main.ts` |
| Write tests | Sonnet 5.5, low | `predict.test.ts`, `strategySim.test.ts` |
| Frontend UI | Opus 5.5, medium | `predictView.ts`, `strategyView.ts`, loading screen, starter menu |
| Code review | Opus 5.5, high | once per step, before Soham tries it |
| Nasty bug | Opus 5.5, max | only if a bug survives one normal attempt |
| Auth and payments | Opus 5.5, xhigh | not used: the app has no login or payments; applies to the deploy guard / F1 TV token handling if touched |
| Renames and boilerplate | Haiku 5.5, low | doc housekeeping (PLAN.md, ACTIONS.md, README), tab labels |

- To save tokens: a subagent starts with no context, so changes under ~20 lines are done in the main session instead of spawned; briefs name exact files and reuse points so agents don't explore.
- Tests run quietly (one file, failures only), per the efficient-testing note.
- Record this table in CLAUDE.md under Standing corrections at execution start.

## Evaluation of this plan (2026-11-15)

Weak points found on review, and the change made for each.

| Weak point | Change |
|---|---|
| 6-7 sessions planned for one week; only 5 hours a week count, and hours so far are unknown | Steps are cut to a must-have core each (marked **Core**); extras are done only if time is left |
| Publishing is last, and `npm run deploy` has never been run for real | **Step 0: publish Replay as it is, first.** Later steps redeploy. A broken deploy is found on day 1, not the last day |
| `npm test` is red (34 failing), so a new failure is invisible | **Known-failures baseline** (below): the run passes only if the failing set is exactly the recorded one |
| No numbers for "efficient" | **Budgets** (below), measured before and after each step |
| No method for "usable" | **Usability protocol** (below): a fixed script a classmate follows, plus a per-screen checklist |
| Slim Predict / Strategy cover a fraction of the vision, unstated | **Expectations table** (below) maps every vision item to this week, later, or dropped |
| About 20 built items Soham has never tried | One 20-minute watch pass through `CHECKLIST.md` in Step 3; results recorded, nothing fixed unless Soham unfreezes it |
| Subagents start cold; separate build and test agents read the same files twice | The build brief fixes the function signatures; the test agent gets only those signatures and the data shape, not the code |
| Proposed finish lines were never confirmed | **Questions practice** (below): no step starts without Soham's answer |

## Working practices

### Asking questions (standing)

- Ask before building when any of these is unknown: the finish line, a choice between two visible behaviours, what a word means in F1 terms, or whether something frozen is being unfrozen.
- Ask with choices (2-4 options, the recommended one first), at most 4 questions at once, each answerable in a click.
- Ask at the start of a step, not midway: gather every open question for the step first.
- Don't ask what the code, data or docs can answer; look it up.
- If Soham is away and the question blocks only part of the step, do the unblocked part and list the question at the top of the reply.

### Token and model economy (standing)

- Replies: at most 5 bullets; results and decisions only.
- Routing table above decides the model. Main session: plans, briefs, checks, edits under ~20 lines.
- A brief contains: goal in one sentence, exact files to read (with line ranges where known), signatures to produce, constraints, the command that proves it works, and "report in under 100 words".
- Read with line ranges or Grep, never whole large files (`trackView.ts`, `replayData.ts`, `animations.html`).
- Tests: one file at a time, failures only; the full suite once per step, in the background.
- No Python runs for checks when a TypeScript probe through `src/testRaces.ts` does it.
- One review per step (Opus high), given the diff only.

## Protocols

### Feature protocol (every step)

1. Questions, then the finish line in Soham's words.
2. Pure logic with types; no screen code. Budget numbers measured before.
3. Tests written from the signatures: known cases, invariants, edge data (no practice data, DNS, red flag, wet race).
4. Screen with all four states (loading, empty, populated, error).
5. Budgets measured after; usability checklist; review.
6. Soham tries the finish line; then PLAN.md, commit, push, redeploy.

### Known-failures baseline

- `docs/known-failures.json`: the names of the tests failing today, each with its bug family from `docs/scrutineering.md`.
- `scripts/test_baseline.mjs` runs the suite and compares: a **new** failure fails the run; a test that **starts passing** is removed from the list in the same commit. No limit is changed; the list only shrinks.
- This is what CI gates on in Phase A.

### Efficiency budgets

Baseline measured 2026-11-15: exported data 305 MB, baked races 286 MB, largest race file 4.8 MB, last build 158 MB.

Live site measured 2026-11-16 (https://sohammd2.github.io/f1-race-companion/, 104 races): 45 KB gzipped before first paint (budget 200 KB); a race file is about 0.9 MB gzipped and downloads in about 0.3 s on this connection; first-screen and frame-rate timings in a browser are still to measure.

| Measure | Budget | How measured |
|---|---|---|
| First screen visible | under 2 s on the published site | browser performance timing, cold cache |
| A race playable after picking it | under 3 s on wifi | timing from click to first drawn frame |
| Replay frame rate | 55+ fps at 1x and 8x, 22 cars | frame times over 10 s at Sepang and Monaco |
| App code downloaded before first paint | under 200 KB gzipped; Predict, Strategy and animations lazy-loaded | build output sizes |
| Published site size | only listed races, baked files only (not raw `public/data` as well) | size of the deploy folder |
| Predict / Strategy answer | under 200 ms after a click | timing in the tests |

Methods if a budget fails: lazy `import()` per tab; publish baked races only; drop unused fields from baked files; trim decimals in coordinates; cache the last race in memory.

### Usability protocol

Per-screen checklist (checked by Claude in the browser pane before Soham tries it):

- A first-time user can tell what to do without being told; every control has a visible label.
- Loading, empty, populated and error states all exist; an error says what to try.
- Every click gives visible feedback within 100 ms.
- Keyboard: Tab reaches every control, focus ring visible, Space plays/pauses, Esc closes panels.
- Works at 375 px (phone), 768 px and laptop width; no sideways scroll; text 14 px or larger; targets 40 px or larger.
- Reduced-motion setting turns animations into still images.
- Team colour is never the only signal (driver code beside it).

Classmate script (5 minutes, Soham watches and says nothing): open the link; pick a race and play it; find who retired and why; open the starting grid; get a prediction for a race; make one strategy call. Record: where they hesitated, what they clicked that did nothing, what they asked. Each note becomes an ACTIONS.md item.

### Bug protocol

Unchanged: `docs/fix-protocol.md` and Scrutineering (family, check on every race first, fix at the source, measure all races, no limit moved, catalogue, regression row).

## Expectations: the vision against the plan

| Vision item (CLAUDE.md) | This week | After the video |
|---|---|---|
| Replay a finished race on the shared map | Done; polished | Phase B data layer, Phase E extras |
| Replay practice and qualifying | No | Phase E |
| Predict from practice pace | Yes (long-run pace) | Phase C fuel, tyre and track-evolution corrections |
| Predict from current form | Yes (earlier 2026 rounds) | Phase C ratings with uncertainty |
| Predict from track history | Shown beside the prediction only (lightly weighted by Soham's 2026-10-06 decision) | Phase C |
| Predict from weather and tyres | No | Phase C |
| Predict qualifying as well as the race | Race only | Phase C |
| Score the prediction against the result | Yes | Backtest page |
| Strategy: pit windows, compounds, under/overcut | One call: when to pit, which compound, undercut chance | Phase D |
| Strategy: push, cool, chase, weather calls | No | Phase D |
| Strategy: any track, point in the race and conditions | Any exported race and driver; decision lap chosen by the app | Phase D |
| Strategy on the shared map | Circle of Doom for the rejoin; map not animated | Phase D game screen |
| Live | Dropped | Phase G |
| A classmate can open it from a link | Step 0 | CI redeploys |

## Step 0: Publish Replay as it is (under 1 session, first)

- **Core:** `npm run build`, baseline test run, `npm run deploy` on Soham's "deploy"; check the live URLs answer and the F1 TV races (2026 rounds 17, 18, 20) answer 404; measure the budgets on the live site.
- Finish line: Soham opens the link on their phone and a race plays.

## Step 1: Slim Predict (1-2 sessions)

Finish line (proposed, Soham to confirm): pick a 2026 race, the Predict tab shows a predicted finishing order, and after the race, each driver's real place beside it with one accuracy score, plus the score of a plain baseline (qualifying order).

- Data: `public/data/sessions/` (17 rounds of practice/qualifying laps, tyres, stints; from `scripts/export_sessions.py`), results inside each race file.
- New `src/predict.ts` (pure): per-driver pace = weighted mix of qualifying position, practice long-run pace, and season form (average finish in earlier 2026 rounds). Output: ordered list with expected place.
- New `src/predict.test.ts`: backtest over every 2026 round using only data from before that race; reports mean place error for the model and the qualifying-order baseline. Model must be reported honestly even if it loses.
- New `src/predictView.ts`: a table (predicted place, driver with flag from `src/flags.ts`, team colour from `src/teams.ts`, real place, difference). States: loading, no practice data, race not run yet, error.
- Enable the Predict tab in `index.html` / `src/main.ts`; the race picker is shared.
- Left for later (IDEAS.md): Kalman-style tracking, Monte Carlo, Fantasy team picker, track evolution.
- **Core:** the model, the backtest and the table. **Extra:** last year's result at the track shown beside each driver; a one-line "why" per driver (qualified 3rd, long runs 2nd fastest).
- Method: each input is turned into a rank-like score; weights are fitted on the earlier rounds only and fixed in the code with the backtest numbers cited; no weight is tuned on one race. Scores reported: mean place error, and how many of the top 3 and top 10 were right.
- Test edges: a driver with no practice laps, a sprint weekend (one practice), a wet practice, a grid penalty, a driver who did not start.

## Step 2: Slim Strategy (1-2 sessions)

Finish line (proposed, Soham to confirm): pick a race and a driver, the app stops at a decision lap, Soham chooses "pit now", "pit in N laps" or "stay out" and a compound; the app shows where the car rejoins and the estimated finishing place, beside what the team really did.

- Reuse `src/pitStrategy.ts`: `expectedPitLoss`, `undercutChance`, `SAFETY_CAR_SHARE`, `pitLossHistory` (`public/data/pit-loss-history.json`), and `src/circleView.ts` (Circle of Doom) to show the rejoin gap.
- New `src/strategySim.ts` (pure): state = each car's gap, tyre compound and age at the decision lap (from official laps); step = lap time from the driver's own stint pace plus a simple linear tyre wear per compound measured from that race's laps; a pit call adds the pit loss. Seeded, no randomness needed in v1.
- New `src/strategySim.test.ts`: invariants from the validation plan (no car lost or doubled, tyre age only rises or resets at a stop, a stop costs stationary time plus lane loss) and one known case (replaying the team's real call lands within a few places of the real result).
- New `src/strategyView.ts`: decision card (lap, gap ahead/behind, tyre age, buttons), result card (your call vs the team's). Pit stops show stationary time only.
- Left for later: push/cool/chase, weather calls, free track and conditions, full tyre model.
- **Core:** one decision lap (the lap before the driver's real first stop), three choices, the result card. **Extra:** a second decision under a Safety Car where the race had one.
- Method: tyre wear per compound is a straight-line fit of lap time against tyre age on green-flag laps of that race, fuel effect removed with one constant per lap; the fit's error is shown in the test. Position after the call comes from comparing cumulative times, with a car counted as stuck behind another when it rejoins within 1 s and is not at least 1 s a lap quicker.
- Test edges: a race with no stops for the driver, a red flag, a wet race (no dry wear fit: the screen says so instead of guessing), a decision lap under the Safety Car.

## Step 3: Polished finish (2 sessions; required, not optional)

The preview, animations, small clipart and aesthetic details are part of "done" (Soham, 2026-11-15).

- **Starter menu and tour in the app:** move `previews/walkthrough.html` (intro, the three-way choice, the guided tour with mock cursor) into the main app as the first screen, replayable from a ? button (ACTIONS 12). Shared tokens from `src/style.css`; `src/theme.test.ts` keeps guarding them.
- **Animations in the app:** move the isometric engine and the race mark out of `previews/animations.html` into a module (`src/animations/`, lazy-loaded so Replay's load time is unchanged). Soham picks which scene goes where; proposed default: race mark = intro, donuts or lap = race loading, chequered flag or lights out = switching race / tab, pit stop = Strategy's decision screen, grid lineup = Predict's loading. Hide button remembered (ACTIONS 11).
- **Small clipart and details:** small isometric cars as icons on the tab buttons, empty states and the "Under construction" title; consistent shadcn-style cards, focus rings and hover states on Predict and Strategy to match Replay; favicon from the race mark.
- **Checks:** all art is original (no F1 logo, no sponsor marks, nothing third-party in `public/`); reduced-motion setting respected; works at phone width.
- Soham works through `CHECKLIST.md` and ACTIONS.md P1 item 1 once; what looks wrong is listed and Soham decides which to unfreeze.
- Live tab removed from the tab bar.
- Not this week unless Soham asks: tyre histogram, 3D map view, qualifying replays, black theme.

## Step 4: Publish and video (1 session)

- `npm run build`, `npm test` (record the count), then `npm run deploy` only on Soham's "deploy" (guard drops the F1 TV races: 2026 rounds 17, 18, 20).
- After deploy: request the live URLs (`data/races.json`, one baked race) and confirm the blocked races answer 404 (validation plan item 5a).
- A classmate opens the link on their own device; note feedback in PLAN.md.
- README: install, run, deploy commands current. Final video outline in PLAN.md: the app, how it was built, the chain-patching lesson and Scrutineering.

## After the video deadline (personal project)

Order is by dependency: each phase feeds the next. Every phase ends with a finish line Soham tries, and each has a stop point so it can be paused. Sources: IDEAS.md, `docs/data-modelling-proposal.md`, the validation plan in PLAN.md.

### Phase A: Move house (1 session)

- The course repo and its reporting (`.claude/`, `.claude-sessions/`, `.githooks/`) stay untouched. Work continues in a personal repo (the public `sohammd2/f1-race-companion` currently holds only the build): decide whether source goes public or into a new private repo; the F1 TV races and any token stay local either way.
- Replace the course CLAUDE.md with a personal one keeping Soham's standing corrections, the fix protocol and the model routing table; drop grading and hours text.
- Add CI (GitHub Actions): build, tests, deploy guard on every push.
- *Done when:* a fresh clone of the personal repo builds, tests and deploys from the README.

### Phase B: Data layer, properly (the frozen items)

Follows the proposal; each step decides whether the next is worth it. The method Soham adopted on 2026-11-28 (rewrite the core only, a trial race in step 1) is in `docs/pit-core-rewrite.md`.

1. **Fault-injection harness** (`src/faultHarness.ts` + tests, 1-2 sessions): take a clean trajectory, corrupt it with each of the seven fault families (dropout, stale catch-up, clock offset, impossible reading, topology, event states, repeated readings), run the current cleaning chain, report recovery error per family. This is the first check with known answers. *Done when:* a table shows how far the current chain is from truth for each family.
2. **Decision point:** if the chain recovers within a stated error everywhere, keep it and only fix the families that fail. Otherwise go on.
3. **Track graph** (1 session): track plus each pit lane as one graph; the lane is a branch between entry and exit. Replaces the lane shift, blend and exit-window logic in `trackView.ts`.
4. **One estimator of progress `s(t)`** (3-5 sessions): monotonic, speed-bounded smoother with robust loss; official crossings and pit entry/exit as hard anchors; branch chosen from timing. Built beside the old chain behind a flag, one season at a time, compared on the harness and on Scrutineering.
5. **Switch over and delete** the layers the estimator replaces; ablate each rule and delete any that changes nothing.
6. **Bake log:** per race, counts of readings used, down-weighted, rejected, bridged; a test fails when a race sits far above the population.
- Closes: Hamilton lap 15 entry, Sainz's slide, the 10 lane length checks, the 3-race stop glitches, Spa 2022 starters, 2021-22 Scrutineering failures.
- *Done when:* full suite passes with no limit moved, and Soham watches Hamilton's and Albon's São Paulo stops and both look the same quality.
- *Stop point:* after step 1 or 2.

### Phases C and D share one foundation: build it once

Predict and Strategy are two uses of the same models and the same race engine: Predict runs the engine thousands of times with every team on a rival policy; Strategy runs it once with Soham making one team's calls. Build order: **CD0 shared models → D2 race engine → then C and D in either order**, each option below a separate brief with its own finish line and stop point.

**CD0. Shared models** (4-5 sessions; pure functions in `src/models/`, each with a held-out check)

| Model | What it gives | Data | Check |
|---|---|---|---|
| Data foundation | Laps for 2022 on with time of day; one results index per season | `export_sessions.py` (add time of day), TracingInsights laps, `results-YYYY.json` | Row counts per session match FastF1 |
| Tyre and fuel | Lap time loss split into fuel burn (quicker each lap) and tyre wear (slower), per compound, track and temperature; warm-up on the out-lap; the cliff; a used or scrubbed set is slower and shorter-lived | Race and practice long runs, `FreshTyre`, `TyreLife`, track temperature | Fit on two seasons, predict stint lap times on a third within a stated error |
| Tyre sets | Each driver's sets left (new / scrubbed / used, per compound) going into qualifying and the race | Practice and qualifying laps | Matches Pirelli's published sets for a hand-checked weekend |
| Track profile | Per circuit: pit loss (green / SC / VSC, from `pitLossHistory`), overtaking difficulty, Safety Car and red flag rates, degradation level, track evolution curve, layout mix (straights, slow, fast corners) and a similarity score between circuits | All seasons' races | Each number shown with its sample size; similar-track pairs read sensibly |
| Weather | Dry / damp / wet pace offsets, the crossover lap time for slicks ↔ inters ↔ wets, rain onset and drying rates | Session weather rows, wet races | Crossover laps of real wet races fall within the model's window |
| Reliability and incidents | DNF chance per team and power unit, first-lap incident chance by grid slot, pit stop time spread per team (stationary time only) | Results and stops, all seasons | Calibration: predicted rates against the following season |

### Phase C: Predict, complete

**C1. Ratings** (2-3 sessions)
- Car pace and driver pace as separate Kalman-style estimates, each with an uncertainty, updated after every session; teammates are what separates car from driver.
- Split by kind: single-lap vs race pace, dry vs wet, and car strength by layout mix (from the track profile), so a rating is read for *this* circuit.
- Car uncertainty widened at rule changes (Soham, 2026-11-04) and after upgrades; earlier seasons weighted lightly; results at similar tracks weighted more.
- Start performance (places gained or lost on lap 1) and tyre management (wear against the car's norm) per driver.

**C2. Weekend inputs** (2 sessions)
- Practice single-lap pace and long-run pace, corrected for fuel, compound, tyre age and track evolution; unknown engine modes add uncertainty, not a guess.
- The forecast is rebuilt at each point: before the weekend, after FP1, FP2, FP3, after qualifying (and the sprint sessions on sprint weekends). A session picker shows the forecast "as of" any point.
- Grid penalties, known upgrades and a weather forecast (entered by hand first; a free no-key forecast feed is a later option, Soham decides).

**C3. Simulation** (3 sessions)
- Qualifying: Q1-Q3 knockouts with track evolution, tyre sets used, and a chance of a deleted or yellow-flagged lap.
- Race: the D2 engine with every team on the D4 rival policy; DNFs, lap-1 incidents, Safety Cars, weather scenarios, grid penalties and team orders sampled per run.
- ~10,000 seeded runs in a Web Worker; the same seed gives the same forecast. Budget: forecast ready in under 3 s (run count drops before the budget is broken).

**C4. What it shows** (2 sessions)
- Predicted qualifying and race order with a range per driver; win, podium, points and DNF chances; teammate head-to-heads; a finishing-place distribution per driver.
- Likely strategies (stops and compounds), fastest lap chance, expected Safety Cars.
- "Why": each driver's forecast split into form, practice pace, track fit, weather and tyres; and "what changed" since the previous session.
- Championship projection: the rest of the season simulated, title chances for drivers and constructors.

**C5. Fantasy** (2-3 sessions)
- Expected points and risk per driver and constructor through `src/points.ts`.
- Team picker: best 5 drivers + 2 constructors + 2x within a budget, from Soham's saved team with free transfers, for each chip (Limitless, Wildcard, 3x, No Negative, Autopilot); expected price changes.
- Soham's team kept in the browser (no login).

**C6. Proof page** (2 sessions)
- Every race from 2024 forecast from what was known before it (no look-ahead test stays).
- Scores: mean place error, rank correlation, Brier score for the chances, and calibration (a 70% range holds the result about 70% of the time).
- Baselines: qualifying order, last race's order, championship order; Fantasy Tools' published numbers as the outside benchmark.
- Ablation: each input switched off in turn; one that changes nothing is deleted.

- *Done when:* after FP3 of a 2026 round the tab shows orders with ranges, the chances, the "why", and the best Fantasy team for Soham's budget; and the proof page shows the model beating all three baselines with calibrated ranges.
- *Stop points:* after C1+C2 (a better slim Predict), after C4 (no Fantasy), after any later step.

### Phase D: Strategy, complete

**D1. Tyre view** (1 session, on top of CD0): the four-tyre wear graphic (wear % per tyre, as in the F1 game), estimated from compound, laps, track degradation and corner loading; grip against temperature.

**D2. Race engine** (4-5 sessions; `src/engine/`, pure, seeded, state in → state out)
- State per car: gap, tyre set and wear, fuel, pace mode, damage, penalties owed, sets left. Step: one lap (sector steps later if battles need it).
- Traffic and overtaking: a pace advantage needed to pass that depends on the track profile; dirty air costs time and tyre life; overtake-mode and energy rules per `docs/fia-race-rules.md`; blue flags for lapped cars.
- Pit stops: lane loss from the track profile, stationary time from the team's spread, double-stacking, the rare slow stop.
- Events: Safety Car, VSC and red flag at the track's rates, bunching (about 71% under a Safety Car, none under VSC), cheap stops, lapped cars released, free tyre change under a red flag; the start; DNFs and damage; time penalties served at a stop or added at the flag.
- Weather: rain arriving and the track drying, with the crossover from the weather model.
- Rules enforced: two dry compounds in a dry race, sets available, anything else the regulations summary requires.
- Budget: one full race in a few milliseconds, so Predict's thousands of runs fit.

**D3. Calls Soham can make** (2-3 sessions)
- Pace: push, standard, cool (lap time against tyre wear and fuel); chase or defend against a named car; lift and coast.
- Stops: pit now, pit in N laps, a plan A / B / C set before the start; compound and which set; undercut or overcut a named rival; stack or split when running both cars.
- Reactions: Safety Car / VSC stop or stay, red flag tyre choice, rain calls (inters, wets, gamble on slicks), fix damage or carry on, when to serve a penalty.
- Team: swap or hold the two cars.

**D4. Rivals** (2 sessions): three levels. *Beginner:* rivals replay the real race. *Reaction:* rules (cover a nearby stop, pit under a Safety Car). *Pit wall:* each rival picks the stop with the best expected finish from the engine, and can be undercut-aware. Rival drivers make occasional mistakes at the driver's own rate.

**D5. Race engineer** (2 sessions; can be switched off)
- Before the start: the best 1-, 2- and 3-stop plans found by search, with their windows.
- During: live pit window, undercut chance, the Circle of Doom ghost for where a stop rejoins, the Safety Car and rain plans.
- "What if": at any decision, both branches are run forward and compared.

**D6. Ways to play** (3 sessions)
- Rewrite a real race: take any driver or team from lap 1 or any lap.
- Scenarios: set pieces with a goal (hold a lead on old tyres, a late Safety Car, rain at mid-distance). Soham picks the list.
- Free play: any track, grid, weather and length; one car or both.
- Season: a championship across the calendar with points carried over.
- Pause at decisions or run in real time; speed control.

**D7. Scoring and debrief** (2 sessions): finish against the real team and against the best plan in hindsight; each call graded by time gained or lost; a lap-by-lap chart of gap to the optimum; results kept in the browser.

**D8. Screen** (3 sessions, Opus medium): the shared map, tower and Circle of Doom driven by engine state (the Phase F interface); a pit-wall panel (tyre graphic, fuel, gaps, weather); the decision card; text radio messages; pit stops show stationary time only.

**D9. Proof** (runs alongside every step)
- Invariants: no car lost or doubled, tyre age only rises or resets at a stop, a stop costs lane loss plus stationary time, same seed gives the same race.
- Replaying every real team's calls for every race lands near the real result; the spread of that error is reported, not one case.
- Rates the engine produces (Safety Cars, DNFs, overtakes per race) match each track's history.
- The engineer's best plan is never beaten by a plan it rejected, on the same seed.

- *Done when:* Soham plays a full race at any track from lap 1 with every call in D3 available, on any rival level, sees the debrief, and the replay-the-real-calls check passes across all seasons.
- *Stop points:* after D2+D3 (a playable dry race), after D5, after any later step.

### Options still to choose on the planning day (C and D)

- Predict's main purpose (Fantasy picks, calling results, or understanding pace) sets whether C5 or C4 comes first.
- Weather forecasts: by hand only, or a free feed.
- Strategy: one car or the whole team by default; which scenarios; whether Season mode is wanted at all.
- Lap steps or sector steps in the engine (sector steps cost speed and are only needed for close battles).
- How many seasons of history feed the models (2022 on proposed: one regulation era plus 2026).

### Phase E: Replay extras (pick in any order; each needs Soham's finish line)

- Tyre history chart (laps across, drivers down, used sets shaded, Pirelli's expected stop).
- Qualifying, sprint and practice replays with sector times and a per-driver timing box (positions through FastF1).
- Gap to a chosen car and "battle in x laps".
- 3D / isometric map view (the isometric engine from the animations is the starting point).
- Rain graphic fix (needs what looks wrong).
- Crash and collision text at the Zandvoort standard for 2021-25 (race reports, not one-word reasons).
- Race story card per driver; pit stop trends page; off-track types.
- Fantasy accuracy (midfield overcount) and the check against Soham's own Sepang team.
- Older seasons before 2021 via Jolpica where positions exist.

### Phase F: App shape

- Layout redesign (Soham, 2026-10-22): every mode produces "the race at time t"; map, tower, Circle of Doom, tyre chart and race control become panels that read it, chosen per screen. Best done after C and D exist, so the shape is drawn from three real modes.
- Home page: intro, four panels, season and race cards with small track pictures.
- Black theme; liveries on grid cars.
- Scripted classmate: an agent drives the page (load, panels, race switch, phone width, broken data URL) on every deploy.

### Phase G: Live (last)

- Survey free feeds (OpenF1 live, FastF1 live timing) and their limits; no paid feed without Soham's decision.
- Live produces "the race at time t" into the Phase F panels; endpoint check for feed age and a clear "feed stopped" state.
- *Done when:* Soham follows one real session with the tower and map updating within a stated delay.

### Standing through all phases

- Fix protocol and Scrutineering for every bug; a regression row in `docs/regression-bugs.json` before each fix.
- Validation items still to build, cheapest first: independent recomputation (sanity sums, then standings from raw lap times, in Python sharing no app code), gold-standard snapshots of one or two hand-checked races, published-endpoint check after each deploy, scheduled source-feed check.
- New-season upkeep: export each new round, rerun `fetch_retirement_reasons.mjs`, add driver flags, rebake, Scrutineering.
- Model routing table applies; deploy only on Soham's "deploy".

## Housekeeping at the start of execution

- PLAN.md: replace the stale "Start here next session" block with this week's order; record the freeze, Live dropped, and the after-course list under Decisions (dated 2026-11-15, in Soham's words).
- CLAUDE.md Project section: milestone becomes "slim Predict and Strategy, Replay polished, published"; Live marked dropped.
- ACTIONS.md: reorder to Steps 1-4; move frozen data items to a "Frozen until after the course" section.
- Commit and push after each step Soham has tried.

## Verification

- `npx vitest run src/predict.test.ts src/strategySim.test.ts` pass; the backtest prints model vs baseline error.
- Full `npm test`: failing count stays at 34 or lower, none new.
- In the browser (dev server, port 5173): Predict tab on a finished 2026 race shows predicted vs real; Strategy tab completes one call end to end; Replay still plays Sepang; loading screen shows and hides; page works at phone width.
- After deploy: live link plays a race; blocked races return 404.
- Soham tries each finish line and says what they saw.
