# Briefs

One brief per piece of work in `docs/roadmap.md`, written 2026-11-15 so a subagent with no memory of
the conversation can do it. The main session pastes **Common rules** plus one brief, then checks the
result. Model and effort follow the routing table in `CLAUDE.md`.

Order this week: 0 → 1 → 2 → 3 (P1-P4) → 4 (S1-S4) → 5 → 6 → 7. Later phases are at the end.

## Common rules (paste into every brief)

- Project: F1 Race Companion, TypeScript + Vite + canvas, no framework, plain CSS with tokens in
  `src/style.css` (shadcn look: cards, 1 px borders, `--radius`, focus ring `--ring`). Tests: vitest.
- Never edit `.claude/`, `.claude-sessions/`, `.githooks/`, `src/cleanReadings.ts`, the lane logic in
  `src/trackView.ts`, or the progress chain in `src/replayData.ts` (frozen).
- Never change a test limit to make a test pass. Never commit; the main session commits.
- Read only the files and line ranges named. Do not read `src/trackView.ts`, `src/replayData.ts` or
  `previews/animations.html` whole.
- Pit stops show stationary time only, never pit lane time. No third-party images or logos.
- Descriptive names, a doc comment on every export, no dead code, no TODO comments.
- Run only the test file named, quietly: `npx vitest run <file> --reporter=dot`.
- Report in under 100 words: what was made, the proof command's result, anything that did not fit.

## Data shapes (measured 2026-11-15)

**Weekend file** `public/data/sessions/<year>-round-<NN>.json` (17 files, 2026 rounds 1-17):

```ts
interface Weekend {
  year: number; round: number; event: string; location: string; country: string;
  format: "conventional" | "sprint_qualifying";   // sprint: Practice 1, Sprint Qualifying, Sprint, Qualifying
  sessions: Session[];                             // conventional: Practice 1-3, Qualifying
}
interface Session {
  name: string; date: string;
  results: SessionResult[];                        // practice rows have position null
  weather: { airTemp: number; trackTemp: number; rain: boolean };
  drivers: Record<string, SessionLap[]>;           // key = driver code
}
interface SessionResult { number: string; code: string; team: string; position: number | null;
  q1: number | null; q2: number | null; q3: number | null; grid: number | null;
  time: number | null; status: string | null; points: number | null }
interface SessionLap { lap: number; time: number | null; s1: number | null; s2: number | null; s3: number | null;
  compound: string; tyreLife: number | null; freshTyre: boolean; stint: number;
  pitIn: boolean; pitOut: boolean; trackStatus: string;   // "1" = green
  deleted: boolean; accurate: boolean }
```

**Race file** `public/baked/<year>-round-<NN>.json` is a `Replay` (`src/replayData.ts` lines 5-110):
`results: RaceResult[]` (`src/points.ts` line 5: position, classified, status, lapsCompleted,
gridPosition, qualifyingPosition, raceTimeSeconds, gapSeconds), `drivers[].laps: LapInfo[]`
(lap, start, end, compound, tyreLaps, position), `drivers[].pitStops` (entry, exit, boxIn, boxOut),
`trackStatus[]` (start, status), `weather[]` (time, rain, trackTemp), `totalLaps`, `location`.
Times are seconds on the replay clock. Race list: `public/data/races.json` (year, round, event, location, file).

**In tests** load races with `loadRace(file)` from `src/testRaces.ts`; read weekend files with `readFileSync`.

---

## 0. Publish check (main session, no subagent)

- Soham turns on Pages (`sohammd2/f1-race-companion` → Settings → Pages → `main`, root), or says "turn on Pages".
- Then request `https://sohammd2.github.io/f1-race-companion/`, `data/races.json`, `baked/2026-round-16.json`
  (expect 200) and `baked/2026-round-17.json`, `-18`, `-20` (expect 404). Measure the budgets in `docs/roadmap.md`.
- Republish after every step Soham has tried (Soham, 2026-11-15: publish regularly).
- Done when Soham opens the link on their phone and a race plays.

## 1. Known-failures baseline: Sonnet, low

- **Goal:** prove "no new failures" while 34 tests are red, without touching any limit.
- **Produce:**
  - `scripts/test_baseline.mjs`: runs `npx vitest run --reporter=json --outputFile=.bake/test-results.json`,
    collects every failed test's full name (`file > suite > test`), compares with `docs/known-failures.json`.
    Exit 1 and list them if any failure is **not** in the file. If a listed test now passes, print it under
    "now passing: remove from docs/known-failures.json" and exit 1 too (the list must only shrink, in the same commit).
    `--update` rewrites the file from the current run (used once, today, and only when removing).
  - `docs/known-failures.json`: `[{ "test": string, "family": string }]`; family is one of: pit lane length,
    pit stop stall/jump/slide, pit-lane starters, 2021-22 start, 2021-22 race control, 2021-22 order, pit strategy backtest.
  - `package.json` script `"test:baseline": "npm run bake && node scripts/test_baseline.mjs"`.
- **Rules:** pure Node, no new dependency. The compare function is exported and unit-tested
  (`src/testBaseline.test.ts`: new failure fails, known failure passes, fixed test is flagged).
- **Prove:** `npm run test:baseline` exits 0 on today's tree; the count printed is 34.

## 2. App shell, modes and animation slots: Opus, medium

- **Goal:** the top tabs switch between Replay, Predict and Strategy; the Live tab is gone; named places
  exist where animations will later go (Soham: animations are not ready, only find insertion points).
- **Read:** `index.html`; `src/main.ts` lines 1-40 and 360-435; `src/style.css` lines 1-80; `src/panels.ts` (the pattern to copy).
- **Produce:**
  - `src/modes.ts` (pure): `type Mode = "replay" | "predict" | "strategy"`; `modeFromUrl(search: string): Mode`
    (unknown → replay); `urlForMode(search: string, mode: Mode): string` (keeps `round`, `year`, `t`).
    `src/modes.test.ts`.
  - `index.html`: remove the Live button; enable Predict and Strategy; add `<main class="predict" hidden>` and
    `<main class="strategy" hidden>` beside `<main class="replay">`. The season and race pickers move into the
    header so all three modes share them.
  - `src/main.ts`: tab click sets the mode, updates the URL (`history.replaceState`), shows one `<main>`, pauses
    Replay when leaving it, sets `aria-current`. Predict and Strategy are loaded with `import()` on first use
    (`src/predictView.ts`, `src/strategyView.ts`; until those exist, a card saying what the tab will do).
  - `src/animationSlots.ts`: `type Slot = "intro" | "raceLoading" | "modeSwitch" | "predictLoading" |
    "strategyDecision" | "emptyState" | "underConstruction"`; `mountSlot(slot, host: HTMLElement): () => void`
    (returns an unmount). Today each slot renders nothing except `raceLoading` and `predictLoading`, which show
    a plain CSS spinner with a text label. One registry object maps slot → loader, so adding an animation later
    is one line. Calls placed: `raceLoading` in `loadReplay`, `modeSwitch` in the tab handler, `emptyState` in
    both new views, `underConstruction` where `underConstructionTitle` is used, `intro` at startup (no-op).
  - `docs/animation-slots.md`: a table of slot, where it is called (file:line), its host element and size, and
    the candidate animation from `previews/animations.html`.
- **Rules:** Replay's behaviour and load time unchanged; nothing from `previews/` imported; works at 375 px;
  keyboard reachable; `prefers-reduced-motion` stops the spinner.
- **Prove:** `npx vitest run src/modes.test.ts src/panels.test.ts --reporter=dot`; `npx tsc --noEmit`; in the
  browser, `?mode=predict&round=16` opens Predict and Replay still plays Sepang.

## 3. Predict

Finish line (Soham, 2026-11-15): pick a 2026 race; the Predict tab shows a predicted **qualifying** order and a
predicted **race** order, each driver's real place beside each, and one accuracy score per order next to the
score of a plain baseline.

### P1. Results index: Sonnet, low

- **Goal:** Predict needs every earlier round's results without downloading 3 MB race files.
- **Read:** `scripts/build_pit_loss_history.ts` (the pattern); `src/points.ts` lines 5-28.
- **Produce:** `scripts/build_results_index.mjs` → `public/data/results-2026.json`:
  `Record<round, { event, location, results: { code, team, position, classified, gridPosition, qualifyingPosition, status }[] }>`
  for every listed 2026 race, joining `results[].number` to `drivers[].code`. npm script `"results-index"`,
  run from `prebuild` after `bake`. `scripts/deploy_site.mjs`: keep `results-2026.json` and `data/sessions/`
  in the published data, minus rounds in `scripts/f1tv-races.json`; `assertNoBlockedRaces` also checks them.
- **Prove:** the file exists with one entry per listed 2026 round; `npx vitest run src/deployGuard.test.ts --reporter=dot`
  with a new case: a blocked round's sessions file and results entry are refused.

### P2. Predict logic: Sonnet, medium

- **Produce** `src/sessionData.ts` (the Weekend types above, exported) and `src/predict.ts` (pure, no DOM, no fetch):

```ts
export interface PastRound { round: number; location: string;
  results: { code: string; team: string; position: number; classified: boolean; qualifyingPosition: number | null }[] }
export interface PredictInput { weekend: Weekend; earlier: PastRound[] }   // earlier = rounds before this one only
export interface DriverPrediction { code: string; team: string; place: number; score: number; reasons: string[] }
export interface Accuracy { meanPlaceError: number; top3Right: number; top10Right: number; drivers: number }

export function singleLapPace(weekend: Weekend): Map<string, number>;   // best accurate, not-deleted practice lap, as % off the session's best
export function longRunPace(weekend: Weekend): Map<string, number>;     // see method
export function seasonForm(earlier: PastRound[], code: string, kind: "qualifying" | "race"): number | null;
export function predictQualifying(input: PredictInput): DriverPrediction[];
export function predictRace(input: PredictInput, qualifyingOrder: string[] | null): DriverPrediction[];
export function qualifyingOrder(weekend: Weekend): string[] | null;      // real order, null before qualifying
export function accuracy(predicted: string[], actual: string[]): Accuracy;
export const QUALIFYING_WEIGHTS: {...}; export const RACE_WEIGHTS: {...};
```

- **Method:**
  - Long run: per driver, stints of 5+ consecutive laps that are accurate, green (`trackStatus === "1"`), not
    in/out laps, same compound; drop each stint's first lap; the stint's median lap time, corrected to a common
    compound by the session's median gap between compounds; the driver's best stint, as % off the fastest driver.
    Sprint weekends: the Sprint session counts as a long run.
  - Form: mean place over the last 5 earlier rounds, weighted 5,4,3,2,1 (newest most); classified results only
    for race form. A driver with fewer than 2 rounds uses their team-mate's form, else the field median.
  - Each input becomes a rank (1 = best); a missing input takes the driver's mean rank over the inputs they have.
    Score = weighted sum of ranks; order by score; ties by form, then code.
  - Qualifying uses single-lap pace + qualifying form (nothing from qualifying itself). Race uses the grid
    (real qualifying order if it exists, else the predicted one) + long-run pace + race form.
  - Weights: found by a grid search (steps of 0.1, summing to 1) minimising mean place error on rounds 1-8,
    then **fixed as constants** with the rounds 9-17 result in the comment. Never tuned on one race.
  - `reasons`: up to 2 short phrases from the inputs, e.g. "long runs 2nd fastest", "qualified 3rd", "form: 4.2 average".
- **Rules:** answers in under 200 ms; deterministic; drivers come from the weekend file, never a hard-coded list.
- **Prove:** `npx tsc --noEmit`; P3's tests.

### P3. Predict tests: Sonnet, low (given only the signatures above and the data shapes)

- **Produce** `src/predict.test.ts`:
  - Backtest: for each 2026 round with a weekend file and results, predict from earlier rounds only; print one
    table (round, model error, baseline error) for qualifying and race; assert the model's mean over rounds 9-17
    is finite and report whether it beats the baseline (**do not assert it wins**; the number is reported honestly).
    Baselines: qualifying = previous round's qualifying order; race = the grid.
  - `accuracy`: identical orders → 0 error; a reversed order of 4 → mean 2; a driver missing from `actual` is skipped.
  - No look-ahead: changing a later round's results does not change an earlier round's prediction.
  - Edges: a driver with no practice laps is still placed; sprint weekend (round 2) returns 22 drivers; a wet
    practice does not throw; a driver new this round gets team-mate form; every prediction has each driver once.
- **Prove:** `npx vitest run src/predict.test.ts --reporter=dot`.

### P4. Predict screen: Opus, medium

- **Read:** `src/resultsView.ts` (table pattern); `src/flags.ts` line 60-70; `src/teams.ts` lines 17-45; `src/style.css` tokens.
- **Produce** `src/predictView.ts`: `class PredictView { constructor(host: HTMLElement); show(year: number, round: number): Promise<void> }`.
  Fetches the weekend file and `results-2026.json`. Two cards side by side (stacked under 768 px): Qualifying
  and Race. Each: a header with the score ("Average 2.1 places off · grid order: 2.6") and a table: predicted
  place, flag, driver code, team colour bar, real place, difference (green/red arrow **and** a signed number),
  the reasons in faint text. A line above says what the prediction used ("From FP1-FP3 and rounds 1-15").
- **States:** loading (`predictLoading` slot); no weekend file ("No practice data for this race yet": 2021-25
  and unlisted rounds); race not run (prediction shown, real columns say "not run yet"); fetch error with Retry.
- **Rules:** the usability checklist in `docs/roadmap.md`; no new colours; rows 40 px; table is a real `<table>` with headers.
- **Prove:** in the browser at 375 px and 1280 px: round 16 shows both cards with real places; round 6
  (Monaco) and a 2024 race show the right state; no console errors.

## 4. Strategy

Finish line (Soham, 2026-11-15): pick a race and a driver; the race runs lap by lap and **pauses at each
decision** (a pit window, a Safety Car or VSC, rain starting or stopping); Soham chooses pit or stay out and a
compound; at the flag, the result is shown beside what the team really did. Two difficulties: **Beginner**
(every rival does what they really did) and **Reaction** (nearby rivals respond to Soham's stops).

### S1. Strategy logic: Sonnet, medium

- **Read:** `src/pitStrategy.ts` lines 1-70 and 205-290 (`expectedPitLoss`, `undercutChance`, `measureStopLosses`,
  `PitCondition`); `src/replayData.ts` lines 5-110 (types only); `docs/fia-race-rules.md` (tyre rules section).
- **Produce** `src/strategySim.ts` (pure, no DOM, no randomness):

```ts
export type Difficulty = "beginner" | "reaction";
export type Call = { kind: "stay" } | { kind: "pit"; compound: Compound };
export type DecisionReason = "pit window" | "safety car" | "virtual safety car" | "rain" | "drying" | "rival pitted";
export interface CarState { code: string; raceTime: number; compound: Compound; tyreAge: number;
  compoundsUsed: Compound[]; stops: number[]; finished: boolean }       // stops = laps pitted on
export interface RaceState { lap: number; player: string; difficulty: Difficulty; cars: CarState[] }
export interface Decision { lap: number; reason: DecisionReason; options: Call[];
  position: number; gapAhead: number | null; gapBehind: number | null; tyreAge: number;
  pitLossSeconds: number; rejoinPosition: number; undercutChance: number | null; note: string }
export interface RaceModel { /* real lap times, wear per compound, pit loss per condition, track status per lap */ }
export interface Outcome { order: string[]; playerPlace: number; realPlace: number;
  playerStops: { lap: number; compound: Compound }[]; realStops: { lap: number; compound: Compound }[];
  ruleBroken: string | null }

export function buildRaceModel(replay: Replay, history: PitLossHistory): RaceModel;
export function playableDrivers(model: RaceModel): string[];            // classified finishers only
export function startState(model: RaceModel, player: string, difficulty: Difficulty): RaceState;
export function nextDecision(model: RaceModel, state: RaceState): { state: RaceState; decision: Decision | null };
export function applyCall(model: RaceModel, state: RaceState, call: Call): RaceState;
export function outcome(model: RaceModel, state: RaceState): Outcome;
export function wearFit(model: RaceModel, compound: Compound): { secondsPerLap: number; laps: number; error: number } | null;
```

- **Method:**
  - Rivals (Beginner): each lap adds the car's real lap time (`laps[i].end - laps[i].start`); real stops kept.
  - Wear: per compound, a straight-line fit of lap time against `tyreLaps` over green-flag, non-pit laps of the
    whole field, after removing each driver's own median and a fuel term (one constant per lap, fitted together).
    Fewer than 30 laps for a compound → no fit (`wearFit` null) and that compound is not offered.
  - Player lap time = their real lap time on that lap + wear(sim compound, sim age) − wear(real compound, real age).
    Their real in-laps and out-laps are replaced by their median clean lap of that stint before the adjustment.
    A pit call adds `expectedPitLoss(replay, condition, time, history).seconds` for the lap's condition.
  - Under Safety Car / VSC / red flag laps every car uses its real lap time and the player keeps the real gap
    to the car physically ahead (no wear adjustment); a red flag gives a free tyre change as the rules allow.
  - Traffic: at the end of a lap the player may not be less than 0.3 s behind a car unless at least 1.0 s a lap
    quicker on that lap; otherwise they are held 0.3 s behind.
  - Decisions: (a) pit window: tyre age reaches the longest real stint on that compound in this race minus 3
    laps, then every 3 laps until pitting; (b) the first lap of each Safety Car and VSC; (c) rain starting or
    stopping (`weather[].rain` flips, held for 2 samples); (d) a car within 3 s ahead or behind pits. At most one
    decision per lap; none in the last 3 laps. Options: stay, and pit for each compound with a fit (dry
    compounds in the dry; intermediates and wets when raining).
  - `rejoinPosition` and `undercutChance(gapAhead, 1)` are filled for the pit options' context.
  - Reaction difficulty: when the player pits, a rival within 3 s (ahead or behind) whose tyres are past 60% of
    their real stint pits on the next lap instead of their real lap; from then their lap times get the same
    wear adjustment as the player's. Everything else as Beginner.
  - Rule check at the flag: in a dry race two different dry compounds must be used (`ruleBroken` names it and
    the player is classified last of the finishers, with the reason shown).
- **Rules:** deterministic; each `nextDecision` under 50 ms; states are never mutated (return new objects).

### S2. Strategy tests: Sonnet, low (signatures and data shapes only)

- **Produce** `src/strategySim.test.ts`, on 2026 rounds 16 (Sepang: Safety Car, rain), 13 (dry) and one 2024 race:
  - Invariants at every decision: 22 (or the field's) cars, none twice; `raceTime` only rises; `tyreAge` rises
    by 1 a lap or resets to 0 on a stop; a pit call's cost is within 0.5 s of the pit loss used; `lap` never goes back.
  - Known case: replaying the team's real calls (pit on the real laps for the real compounds) finishes within
    2 places of the real result, in both difficulties.
  - Sense: pitting under the Safety Car costs less than under green at the same race; staying out 15 laps past
    the window finishes no better than pitting in it; never pitting in a dry race sets `ruleBroken`.
  - Edges: a wet race offers no unfitted compound; a red-flagged race does not throw; retired drivers are not playable.
  - Reaction: a rival within 3 s on old tyres pits the lap after the player; a rival 20 s away does not.
- **Prove:** `npx vitest run src/strategySim.test.ts --reporter=dot`.

### S3. Strategy screen: Opus, medium

- **Read:** `src/circleView.ts` lines 45-110 (`CircleState`, how it is drawn); `src/timingTower.ts` (row markup); `src/style.css` tokens.
- **Produce** `src/strategyView.ts`: `class StrategyView { constructor(host); show(year, round): Promise<void> }`.
  - Setup card: driver (from `playableDrivers`, with flag and team), difficulty (Beginner: "rivals do what they
    really did" / Reaction: "nearby rivals answer your stops"), Start.
  - Race view: lap counter, a compact order list (position, code, tyre and age, gap), and a lap-by-lap advance
    (about 4 laps a second, pausable) until a decision.
  - Decision card (`strategyDecision` slot beside it): why it paused, position, gaps, tyre age, pit loss
    (labelled as time lost by pitting, never lane time), rejoin position, undercut chance, one button per option.
    Enter confirms the focused option.
  - Result card: your place vs the team's, both stop lists side by side, the rule message if broken, Play again.
- **States:** loading; race has no usable wear fit ("This race can't be simulated yet"); error with Retry.
- **Prove:** in the browser: Sepang, any driver, Beginner, play to the flag by clicking; then Reaction; at 375 px
  the decision buttons are reachable without sideways scroll; no console errors.

### S4. Review: Opus, high (one per step, diff only)

- Input: `git diff` of the step. Check: the method above is what the code does; look-ahead in Predict; any
  mutation or hidden randomness in the sim; states handled; frozen files untouched; names and dead code.
  Output: at most 8 findings, each with file:line and a failing scenario.

## 5. Budgets and usability pass (main session)

- Measure the six budgets in `docs/roadmap.md` on the published site before and after steps 2-4; record the
  numbers in `PLAN.md`. If the first-paint code budget fails, check that Predict and Strategy are separate chunks.
- Walk the per-screen checklist in the browser pane at 375, 768 and 1280 px for both new tabs.
- Soham runs the 5-minute classmate script with one person; notes become `ACTIONS.md` items.
- Soham's one watch pass through `CHECKLIST.md`; results recorded; nothing unfrozen unless Soham says.

## 6. Polished finish (after Soham says the animations are ready): Opus, medium

- Move the chosen scenes from `previews/animations.html` into `src/animations/` (engine once, one file per
  scene), register each in `src/animationSlots.ts`. Starter menu and tour from `previews/walkthrough.html`
  become `src/tour.ts`, opened by the `intro` slot and a ? button. Small isometric car icons for the tabs and
  empty states; favicon from the race mark. Reduced motion → a still frame. Not started until Soham picks.

## 7. Video and save (main session)

- README current (install, run, test:baseline, deploy). `PLAN.md` Done entries for what Soham tried.
  Video outline: what the app does; the three tabs; how it was built (data export → bake → draw);
  the chain-patching lesson, Scrutineering and the freeze; what comes next.

---

## After the video (shorter briefs; each gets a full one when it starts)

- **A. Move house:** Haiku, low + main session. New personal repo from this tree without `.claude/`,
  `.claude-sessions/`, `.githooks/`; personal `CLAUDE.md` (standing corrections, routing, protocols); GitHub
  Actions running `npm run build` and `npm run test:baseline`. Prove: fresh clone builds and tests.
- **B1. Fault-injection harness:** Sonnet, medium; review Opus, high. `src/faultHarness.ts`:
  `corrupt(trajectory, fault, seed)` for the seven families in `docs/data-modelling-proposal.md` section 3;
  `recoveryError(clean, cleaned)` in metres (median, 95th, worst). Test prints one table: family × error for
  the current chain. No cleaning code changed. Soham then decides on B2-B6 (track graph, one estimator,
  switch-over, bake log), each briefed then.
- **C. Predict, full:** Sonnet, medium, one brief per part: ratings with uncertainty (`src/ratings.ts`,
  Kalman-style, Soham's 2026-11-04 decision); pace corrections (fuel, compound, track evolution; needs lap
  time-of-day added to `scripts/export_sessions.py`); seeded Monte Carlo weekend; Fantasy picker through
  `src/points.ts`; backtest page from 2024. Each must beat this week's model in the same backtest to replace it.
- **D. Strategy, full:** tyre and fuel model per compound and track (replaces the straight line); weather
  and Safety Car events generated, not replayed; push / cool / chase as lap-time and wear trade-offs; rival
  policy beyond covering; any track and start point. Same invariants, extended.
- **E. Replay extras:** one brief each, after Soham's finish line: tyre history chart; qualifying and
  practice replays; gap and "battle in x laps"; isometric map view; rain graphic; Zandvoort-standard crash
  text for 2021-25.
- **F. App shape:** Opus, medium. "The race at time t" interface that Replay, Strategy and Predict all
  produce; panels read it; home page; black theme. Starts from `src/modes.ts` and `src/panels.ts`.
- **G. Live:** a feed survey first (free sources, delay, limits) as a written comparison; nothing built
  until Soham picks one.

---

## 8. Full briefs for phases A, B, E, G (written 2026-11-18)

Same rules as **Common rules** above, except where a brief says otherwise (A moves the repo, so `.claude/`
and friends are never edited; B touches frozen files only after Soham unfreezes the item).
Phase G here means the **Data mode / F1 encyclopedia** (`docs/home-and-modes-plan.md` Part 5); the old
Live phase stays dropped for the course and is parked as G-Live at the end.
Data rule for all of them: publishing is for grading only (Soham, 2026-11-18); nothing new is hosted publicly.

### A. Move house: Haiku, low (files) + main session (git, decisions)

- **Finish line:** a fresh clone of the personal repo builds, tests and runs from the README alone.
- **Ask Soham first (clickable, recommended first):** new *private* repo with the source (recommended: F1 TV
  races and any token stay local, the public repo keeps only the grading build) / source public / keep the
  current repo.
- **Make:**
  1. Copy the tree to the new repo without `.claude/`, `.claude-sessions/`, `.githooks/`, `node_modules/`,
     `dist/`, and the data files listed in `scripts/local-only.json`.
  2. A personal `CLAUDE.md`: keep Standing corrections, model routing, fix protocol and the short-reply rule;
     drop grading, hours and course-scope text.
  3. `.github/workflows/ci.yml`: Node 20, `npm ci`, `npm run build`, `npm run test:baseline`, then the deploy
     guard (`scripts/deployGuard.mjs`) against `dist/`.
  4. `README.md`: install, run, test, deploy; what is local-only and why.
- **Proof:** `git clone` into an empty folder, then `npm ci && npm run build && npm run test:baseline` all
  pass; CI is green on the first push; the guard refuses a planted file named in `scripts/local-only.json`.
- **Do not:** push to the course repo's remote, copy secrets, or rewrite history. Deploy only when Soham says "deploy".

### B. Data layer, properly: Sonnet medium (build), Opus high (review)

Unfreezes only what Soham names; each step ends at a stop point where Soham decides. Protocol:
`docs/fix-protocol.md`; method: `docs/data-modelling-proposal.md`.

- **B1. Fault-injection harness** (first; no cleaning code changed)
  - **Make:** `src/faultHarness.ts` with `corrupt(trajectory, fault, seed)` for the seven families (dropout,
    stale catch-up, clock offset, impossible reading, topology, event states, repeated readings) and
    `recoveryError(clean, cleaned)` returning median, 95th percentile and worst error in metres; and
    `src/faultHarness.test.ts`, which runs the current chain on one clean race and prints one table
    (family x error). Seeded, so the table is reproducible.
  - **Proof:** `npx vitest run src/faultHarness.test.ts --reporter=dot` prints the table; the same seed gives
    the same numbers twice; the test asserts only that the table is complete, never an error limit.
  - **Finish line for Soham:** read the table and say which families look unacceptable.
- **B2. Decision point (Soham):** keep the chain and fix only the failing families, or go on to B3-B6.
- **B3. Track graph:** track plus each pit lane as one graph; the lane is a branch between entry and exit.
  Replaces the lane shift, blend and exit-window logic in `trackView.ts`. Proof: the 10 lane length checks
  and Hamilton's lap 15 entry pass.
- **B4. One estimator of progress s(t):** monotonic, speed-bounded smoother with robust loss; official
  crossings and pit entry/exit as hard anchors; branch chosen from timing. Built beside the old chain behind
  a flag, one season at a time, compared on the harness and on Scrutineering.
- **B5. Switch over and delete** the layers the estimator replaces; ablate each rule and delete any that
  changes nothing. **B6. Bake log:** per race, counts of readings used, down-weighted, rejected, bridged; a
  test fails when a race sits far above the population.
- **Rules:** never move a test limit; add a `docs/regression-bugs.json` row before each fix; use
  `testRaces.ts` for probes. **Done when:** the full suite passes with no limit moved, and Soham watches
  Hamilton's and Albon's Sao Paulo stops and says both look the same quality.

### E. Replay extras: one at a time, each after Soham gives a finish line

Proposed order (change freely): E1, E2, E3, then the rest. Each is a Sonnet medium logic brief plus an
Opus medium UI brief, with an Opus high review. All obey `docs/design-standards.md`.

- **E1. Tyre history chart:** laps across, drivers down, a bar per stint coloured by compound, used sets
  shaded, Pirelli's expected stop window marked. Data: race file stints and
  `public/data/tyres/nominations-2026.json` (extracted from Pirelli press releases 2026-11-18, "est."). The
  panel reads "the race at time t" (current lap highlighted). Proof: the Sepang chart matches the pit stop
  panel's stops; every driver has a row.
- **E2. Qualifying, sprint and practice replays:** timing view (sectors, best laps, Q1-Q3 columns, per-driver
  timing box) from `src/sessionData.ts` for all sessions; the map only where position data exists
  (`docs/data-sources.md` step b: 2026 Q and Sprint Qualifying via TracingInsights, local files only).
  Missing positions say "Car positions not available for this session." Proof: round 2 Sprint Qualifying
  shows Q1-Q3 figures that match the session file.
- **E3. Gap to a chosen car and "battle in x laps":** pick a car; gap trend over the last laps; closing rate;
  a plain-words line ("Verstappen catches Norris in about 6 laps"), hidden when the closing rate is under a
  stated threshold. Proof: a hand-computed example for one pair.
- **E4. Isometric map view** (starting point: the isometric engine in `previews/animations.html`; needs the
  renderer fix, `docs/renderer-fix-plan.md`). **E5. Rain graphic fix:** needs Soham to say what looks wrong.
- **E6. Crash text at the Zandvoort standard for 2021-25:** what happened, where, which lap, what it brought
  out (Safety Car, red flag), from race control messages; a test that every Safety Car period has text.
- **E7. Later:** race story card per driver, pit stop trends page, off-track types, Fantasy accuracy check
  against Soham's Sepang team, pre-2021 seasons via Jolpica where positions exist.
- **Standing rules for E:** stationary pit time only; retirements follow the Bottas-at-Sepang standard;
  every state (loading, empty, populated, error) built; the first-load budget in `docs/roadmap.md` kept.

### G. Data mode / F1 encyclopedia: Sonnet medium (schema, content), Opus medium (UI), Opus high (fact review)

Spec: `docs/home-and-modes-plan.md` Part 5. Starts after the shell and home exist; the car-select screen
waits for the renderer fix.

- **G0. Content schema:** `src/encyclopedia/schema.ts` with
  `Entry {id, section, kind, era, area, level, title, body, sources[]}`, the three section lists (rules,
  glossary and general technical; classified technical; non-technical and eras), a validator, and
  `src/encyclopedia/schema.test.ts` (unique ids, every entry has a source, body length limits, only known
  tags). Proof: that test file passes on three sample entries per section.
- **G1. Browse UI:** search, filters by kind / era / area / level, entry page, deep link
  `?mode=data&entry=<id>`; one lazy-loaded JSON chunk per section, none in the first-paint bundle. All four
  states built (loading, empty search, populated, failed chunk).
- **G2. Content wave 1:** rules, flags, Safety Car and VSC, penalties, points, tyres and compounds, timing
  terms, A-Z glossary, from `docs/fia-race-rules.md` and original writing; the same text feeds the "i" help
  icons (`src/help/entries.ts`). Facts written fresh and sourced, no Wikipedia text, stats "approximate".
- **G3. Data from the app's own files:** per-circuit pit loss, lap records, compound use, overtaking
  difficulty; tyre nominations from `nominations-2026.json`; each figure shows its source and sample size.
- **G4. Car select** (after the renderer fix): the classic box models moved into `src/animations/cars.ts`,
  lazy-loaded; rail by era, turntable with drag and arrow keys, hotspots, stat bars, look options.
  **G5. Review:** Opus high checks every fact against two sources; Soham reads it through.
- **Credits:** every source goes on the project's **About page, Credits section** (Soham, 2026-11-18); the
  "est." explanations live there too, not in the main UI.
- **Finish line for Soham:** open Data, search "undercut", read the entry, follow a link to a circuit's pit
  loss, and say what was unclear.

### G-Live (parked)

Survey free feeds (OpenF1 live, FastF1 live timing), delay and limits, as a written comparison; nothing is
built until Soham picks one.

### New piece: About page with Credits (main session or Haiku low, after the shell)

- `?mode=about` page: what the project is and how it was built, plus a Credits section listing OpenF1
  (CC BY-NC-SA), FastF1, Jolpica, Open-Meteo (CC BY 4.0), TracingInsights (Apache-2.0 repo; positions local
  only) and Pirelli press releases (facts only), and the "est." explanations (estimated tyre age, resampled
  positions, weather, bucketed windows, hand-typed nominations, lap records).
- Proof: a test that every data family in `docs/data-sources.md` section 8 appears in the credits list.
