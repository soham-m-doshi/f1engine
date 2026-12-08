# Plan: four-mode home, session dropdown, encyclopedia, preview fixes, help icons

## Context

- Soham (2026-11-17) asked for: logic checks and fixes on the preview graphics (covered timeline, non-moving tags, race control clicks); a larger architecture where users enter the app, can run the preview, then choose **Replay, Strategy, Predict or Data** (Data replaces Live) from four quarter-screen buttons; a session dropdown per round; Data as an **F1 encyclopedia on an interactive turntable car** styled like a racing-game car-select screen; **"i" help icons** that carry the previews' information, built near the end.
- Soham's answers: the three bugs were seen in the standalone **preview pages**; Data = encyclopedia in 3 classified sections (rules/glossary/general technical; classified technical; non-technical and eras), free to reorganise; stat sliders belong in **Strategy** as a car that is not a real design; find ways to get position data for non-race sessions; **shell, home and dropdown are built before the class deadline (about 2026-11-22)**, the rest after.
- This plan builds on `docs/roadmap.md`, `docs/briefs.md` (brief 2: app shell) and the approved `docs/design-standards.md` (all UI work obeys it). Model: Fable plans; builds follow the routing table (Sonnet medium builds, Sonnet low tests, Opus medium UI, Opus high review, Opus max nasty bugs, Haiku low boilerplate).

## What the exploration found

- **App shell** (`index.html:12-62`, `src/main.ts`): one hard-wired `<main class="replay">`; Predict, Strategy, Live are disabled buttons; `src/modes.ts` and `src/animationSlots.ts` do not exist. `loadReplay()` (`main.ts:404`) fetches `races.json`, then `baked/<file>`; pickers `#season-picker`, `#race-picker` reload the page through `?year=&round=`.
- **Sessions**: `public/data/sessions/2026-round-01..17.json` only (no 2021-2025). Conventional weekends: Practice 1-3 + Qualifying; sprint weekends (rounds 2, 4, 5, 9, 12, 17): Practice 1, Sprint Qualifying, Sprint, Qualifying. Each session has results, weather summary and per-driver laps with sector times, compound, tyre age. Q1/Q2/Q3 exist only as each driver's best times (`q1,q2,q3` in results). `races.json` is stale (2026 round 19 missing).
- **No positions** for non-race sessions: `export_replay.py` is race-only; `export_sessions.py` has `telemetry=False`.
- **Position sources (researched)**: OpenF1 `/location` (x, y at about 3.7 Hz, 2023 onward, free, no key, confirmed live; whole session in one request is refused so it must be fetched in about 10 s windows; 2022 returns nothing; data licence unconfirmed). FastF1 `pos_data` works for all session types but F1's static feed now answers 401 without login (Soham's F1 TV login may work; terms for redistribution unknown). 2021-2022: no free source found. Qualifying segment windows come from OpenF1 `race_control` (SESSION STARTED/FINISHED, red flags) and `laps`.
- **Renderer** (Opus max analysis, no edits made): the patched/taped look is mainly the 0.7 px black stroke on every face of every box (1.9% wrong pixels on car 8, 4.7-6.5% on classic cars), plus draw-order cycles at certain headings (Ferrari 1957 at 285.6 degrees, Lotus 72 at 45.6, 312T at 315.6) and anti-aliasing seams that the strokes hide. Fix plan is in `C:\Users\soham\.claude\plans\lexical-humming-thimble-agent-a03e787e6a6129a10.md`.
- **Preview bugs** (`previews/walkthrough.html`, 214 lines, standalone; `animations.html` has none of the three):
  - Timeline: a fake row (fixed 26% bar, no handlers, `:109`) is the last in-flow row of screen `#s2`; the in-flow tour card above pushes it down inside a stage with `overflow:hidden` and `height:min(680px,100vh)` (`:13`); the popup `#pop` (z 9), cursor `#cur` (z 8) and ripple `#rip` (z 7) land on it during the "play" step.
  - Tags: driver codes exist only in the tower; map dots have no labels; tower order, gaps, lap counter, clock, PIT label are fixed text; the cursor never follows a car.
  - Race control click: the preview toggles a ring on one car (`addMsg`, `:148-152`); the app pauses, seeks to 3 s before, rings the driver and `involved` cars for 10 s (`raceStatus.ts:156-172` -> `jumpTo`, `main.ts:278-287`).
- **Real app issues found on the way (not requested, flagged for Soham)**: the race control feed is rebuilt with `replaceChildren` every frame while playing, so a click can land on a button that is replaced before `click` fires (works only when paused); `jumpTo` does not close an open Results/grid panel or highlight in the Circle of Doom; on windows under 900 px the stacked panels overflow and cover `.controls` (`style.css:324-342`).

## Part 1: Preview fixes (small; Opus medium, one session)

Files: `previews/walkthrough.html` only (plus the renderer work in Part 7 for `animations.html`).
- **Timeline**: turn the fake row into a real, non-covered timeline: a real range input driving the mock clock, lap counter and cars (cars already follow `getPointAtLength`), pinned in a footer outside the scrolling stage (`flex: none`), tour card moved to a fixed-height slot above it, popup and cursor positions clamped so they can never overlap the footer; stage height uses `min-height: 0` flex layout instead of a fixed `min(680px,100vh)`.
- **Tags**: add map labels (driver code per car dot, offset and kept clear of neighbours with a small collision rule) that move with the dots every frame; make the tower order, gap column, lap counter and clock derive from car progress; make the cursor follow its target when the target moves (cars).
- **Race control click**: copy the app behaviour exactly: message is a `<button>` with time, driver code and kind; click pauses, seeks 3 s before the event, rings the driver and involved cars for 10 s then clears; rain/track-wide messages jump without a ring; tour step "click" must perform a real click and show the jump. Reuse the app's constants (`SECONDS_BEFORE_NOTIFICATION`, `FOCUS_SECONDS` in `src/main.ts`) by copying the numbers with a comment (previews import nothing from `src/`).
- **Logic checks** (Sonnet low writes a script run in the Browser pane): at 3 viewport sizes (1440x900, 1024x640, 375x812) assert with `getBoundingClientRect` that the timeline is fully visible and not intersected by any visible overlay at every tour step; assert every label moved between two frames; assert a click moves the clock.

## Part 2: App shell with four quarter-screen buttons (Opus medium UI + Sonnet medium routing)

Implements and extends brief 2 in `docs/briefs.md`.
- **Entry flow**: `home` screen -> pick a mode -> mode screen with a "Home" button in the header. URL carries the mode (`?mode=replay|strategy|predict|data`), so links and the back button work. `src/modes.ts`: `Mode = "replay" | "predict" | "strategy" | "data"`, `modeFromUrl`, `urlForMode`.
- **Home** (layout from Soham's reference image, 2026-11-17): a full-bleed 2x2 grid that fills the whole screen, four equal quarters separated only by a thin gutter (about 4 px, the page background showing through), no outer margin. Each quarter is a dark shadcn-style card (plain CSS: `--card` panel, 1 px `--border`, `--radius`), matching the Replay panels, with one large glyph centred in it in the mode's muted accent and a 2 px top rule in the same hue (changed 2026-11-17 from solid colour blocks: Soham wants the home to match the app theme); the mode name sits under the glyph in Barlow Condensed (so colour is never the only cue), and a one-line description appears on hover/focus and always on touch. Original glyphs, not the reference's shapes: Replay = play triangle over a looping arrow, Predict = target/crosshair, Strategy = pit-board or flag, Data = open book or turntable car. Four distinct muted accents from the colour-blind-safe palette and not the tyre-compound hues, each 3:1 or better on the card at rest, hovered and pressed, with all text at 4.5:1 (checked in `src/homeModel.test.ts`); order Replay (top left), Predict (top right), Strategy (bottom left), Data (bottom right). States: hover = border takes the mode accent and the card lightens one step (`--muted`) with the glyph lifted 4 px, focus = the global 2 px white ring drawn inside the card, pressed = darker (`--background`); reduced motion removes the lift. The small "Take the tour" / "Preview" link and the unofficial-fan-project line sit in a slim strip over the bottom gutter so the quarters keep their full size. On a phone in portrait the grid stays 2x2 (each quarter still above 44 px) and on very short landscape screens it stays 2x2 with the glyph smaller.
- **Intro and preview**: first visit plays the short intro (animation slot `intro`) then the home; later visits skip it (remembered, with a skip button and a way to replay). "Preview" opens the standalone walkthrough page: add `previews/walkthrough.html` and `previews/animations.html` as extra Vite entry points (`vite.config` `build.rollupOptions.input`) so the link works on GitHub Pages without importing preview code into `src/` (rule kept). Check the deploy script keeps them and the budget (under 200 KB gzipped before first paint) still holds because previews are separate pages.
- **Mode screens**: `<main class="predict|strategy|data" hidden>` next to the existing Replay main; modes loaded with dynamic `import()`; shared header (Home, mode name, year/round pickers, session dropdown); `src/animationSlots.ts` (+ `docs/animation-slots.md`) with slots `intro, raceLoading, modeSwitch, predictLoading, strategyDecision, emptyState, underConstruction` (decided: predictLoading uses 14).
- **Data screen placeholder** until Part 5 ("Under construction", slot `underConstruction`). Remove the Live tab everywhere.
- **Tests (Sonnet low)**: `modeFromUrl/urlForMode` round trip, unknown mode falls back to home, home renders four buttons with labels, Replay still loads Sepang (existing test suite count must not change; use `npm run test:baseline` once Brief 1 exists).
- Also fix the real app issues above (feed rebuild drops clicks: update items in place keyed by `feedKey`; `jumpTo` closes panels; narrow-width overflow with `min-height:0`/scroll) as a separate small commit, because they affect the Replay mode that Soham will be sent to first.

## Part 3: Session dropdown per round (Sonnet medium; timing views before the deadline)

- **Dropdown**: next to the round picker, lists the sessions that have data for that round: `Race`, `Sprint`, `Sprint Qualifying` (SQ), `Qualifying` (Q), `Practice 1/2/3` (FP1-FP3). Q and SQ show expandable sub-entries `Q1 / Q2 / Q3` and `SQ1 / SQ2 / SQ3` as filters of one qualifying view. Sessions without data (any 2021-2025 weekend, and every session before positions exist) are listed greyed with "No timing data yet" and a tooltip.
- **Data loading**: new `src/sessionData.ts` (shared with Predict brief P2) reads `public/data/sessions/<year>-round-NN.json`; `src/sessionList.ts` builds the dropdown entries from the file's `sessions[].name` and the weekend `format`; rebuild `races.json` with `scripts/build_race_index.py` to restore 2026 round 19 (verify: 20 race files vs 19 entries).
- **Timing view** (`src/sessionView.ts`, Opus medium for design, Sonnet for logic): for FP, Sprint, SQ and Q show classification, best lap, laps run, sector bests (purple/green only after the timing colours are confirmed from a primary source), tyre stints per driver (compound letters plus colour, per design standards), and a weather strip; Q/SQ add Q1/Q2/Q3 best-time columns from `results[].q1,q2,q3` and elimination lines. Race and Sprint with positions open the map Replay when positions exist (Part 6), otherwise the timing view.
- **States**: loading, empty, populated, error per `CLAUDE.md` Usability.
- **Tests**: dropdown content for a conventional round (1) and a sprint round (2); qualifying columns match the file; 2025 round shows Race only.

## Part 4: Slim Predict and Strategy in the shell (unchanged from `docs/briefs.md` briefs 3-4)

They mount in their `<main>` and use the shared header and the session dropdown (Predict reads qualifying/practice sessions through `sessionData.ts`). Strategy's slim version keeps rivals Beginner/Reaction as already decided. Nothing new here except that they are reached from the home buttons.

## Part 5: Data mode = F1 encyclopedia (after the deadline; phases E0-E5)

Content classification (three sections as Soham asked, with tags so entries can be filtered by `kind`, `era`, `area`, `level`):

| Section | Contents | Source | Notes |
|---|---|---|---|
| **1. Rules, glossary and general technical** | Sporting rules and race procedure (flags, Safety Car/VSC, penalties, points), technical basics (anatomy of an F1 car, power unit and energy recovery, aerodynamics, tyres and compounds, brakes, overtake mode), timing and data terms (interval, gap, sector, stint), A-Z glossary (undercut, overcut, delta, parc ferme, ...) | `docs/fia-race-rules.md`, original writing | Same text feeds the "i" icons (Part 8) |
| **2. Classified technical information** | By era: regulation tables (engine, weight, dimensions, tyres, aero); per car: spec sheet (engine, power, weight, wheelbase, tyres, designer) with hotspots on the turntable (click the front wing, sidepod, airbox, rear wing, wheels to read about that part); tyre and circuit data from the app's own files (pit loss per circuit from `pit-loss-history.json`, compound use, overtaking difficulty, lap records); era-vs-era comparison charts | FIA regulations, team/Pirelli technical pages, the app's data | Every number shows its source and "approximate" where it is |
| **3. Non-technical and eras** | Era timeline (1950s to 2026), champions and constructors by era, iconic races and moments, driver and team profiles, livery history (colours only), design icons (Lotus wedge, ground effect, turbo era), culture and records | Original summaries; facts checked against at least two sources | No copied text, no photos or logos (design standards BRD rules); credits in `CREDITS.md` |

- **Interactive car (racing-game car-select look)**: left rail of cars grouped by era (the 10 classic cars now in `previews/animations.html`, plus current-season cars as colour-only models); centre: the isometric turntable, drag or arrow keys to rotate with inertia, tap hotspots; right: stat bars (power, top speed, downforce, weight, reliability), approximate and labelled as such; bottom: options for **look** (livery presets and colours, helmet, tyre compound, number panel, lighting, camera angle, spin speed, solid/exploded/wireframe view). Style: dark panels, big car name and year, Barlow Condensed headings, tabular numbers (design standards).
- **Prerequisite**: the renderer fix (Part 7), because the turntable is the showpiece.
- **Build steps**: E0 content schema (`src/encyclopedia/schema.ts`: Entry {id, section, kind, era, area, level, title, body, sources[]}) and the three section lists; E1 reading/browse UI (search, filters, entry page, deep links `?mode=data&entry=...`); E2 the car-select screen with the existing box models moved into `src/animations/cars.ts` (lazy-loaded); E3 hotspots and stat bars; E4 writing the content in waves (rules/glossary first because the "i" icons need it); E5 review of every fact against sources (Opus high), then Soham's read-through.
- **Budget**: encyclopedia loads lazily; entries as JSON chunks per section; none in the first-paint bundle.

## Part 6: Position data for non-race sessions (after the deadline; spike first)

1. **Spike (Sonnet medium, 1 session)**: `scripts/export_positions_openf1.py` for one 2026 qualifying session: fetch `/sessions`, then `/location` in 10 s windows for all drivers with delay and retry on 429, resample to the 0.5 s grid, cut by `race_control` SESSION STARTED/FINISHED into Q1/Q2/Q3, tag out-laps/in-laps from `/laps`. Measure size (target under 1 MB gzipped per session), request count (about 360 per session) and run time.
2. **Align coordinates** to the FastF1 track (affine fit of OpenF1 x,y to the track outline already in the race files, checked by overlaying a fast lap); reject sessions whose fit residual exceeds a set tolerance.
3. **Bake variant** for non-race sessions (`cleanReadings` is frozen: write a separate light path in `scripts/bake_session.ts`): stationary cars in the garage hidden, out-laps/in-laps flagged, red-flag parking handled by timestamps, eliminated cars end their track.
4. **Gates (Soham decides before shipping)**: OpenF1's data licence is unconfirmed (check `github.com/br-g/openf1` LICENSE) and F1 live-timing terms for redistribution are unknown; if not clear, keep position JSON local like the F1 TV races (deploy guard) and publish timing views only. 2021-2022 stay timing-only (no free source found).
5. Output files `public/data/positions/<year>-round-NN-<session>.json`; Replay opens them with the existing map when present.
- Fallback if OpenF1 is refused: FastF1 `pos_data` with Soham's F1 TV login (token never committed; same blocked-list guard as the F1 TV races).

## Part 7: Renderer fix (Opus max; after Part 1, before Part 5)

Execute the Opus max plan: prepare and cache each model once; merge same-colour pieces; split along a few planes for exact per-heading draw order (removes cycles); draw only visible faces, one path per face, with a seam-closing stroke in the face's own colour; black lines only on true silhouette and depth-drop edges; whole-item sorting with piece sorting only where items interleave (pit jacks, gantries). Compare 'pure black' vs 'soft fold line' on screenshots and keep the one closest to cars 8 and 14. Targets: pixel error under 0.5% on every classic car at 8 headings, frame time not above the recorded baseline (Parade 8.35 ms, Pit 9.21, Chequered 7.02, Start 4.22, Season finale 4.88). Then apply `docs/animation-feedback.md` round 2 (delete 29, 18, 16, 19 font options, 30 rebuilt from references, 14/15 enhancements).

## Part 8: "i" help icons (last)

- A small `info` button (Lucide `info`, 44 px target) beside each control, panel and column; opens a popover (Floating UI if needed, else CSS) with the text, a "More" link to the encyclopedia entry, and an optional "Show me" that runs the matching step of the tour.
- Content comes from one file `src/help/entries.ts` built from the preview inventory (17 items found: map, tower, pit panel, rain, race control, race and season pickers, play/speed/scrubber, tower tabs, results, Circle of Doom, tour levels, jargon like Interval/Gap/PIT/OUT) and from encyclopedia section 1, so the preview and the app say the same thing; correct the preview's click text to the real behaviour.
- Replaces the need to run the preview; the "Take the tour" link remains. Keyboard operable, screen-reader labelled (`aria-describedby`), reduced motion respected.
- Tests: every `data-help` id resolves to an entry; no entry exceeds 40 words (design standards).

## Part 9: Strategy "Car Lab" with stat sliders (after Strategy engine D2/D3)

- In Strategy, a "Build your own car" option on the same turntable: a car that is not a real design, shown from a parametric box model (wing size, nose length, sidepod width change the shape live).
- Sliders (power, downforce, weight, tyre wear, cooling/reliability) share a fixed points budget so trade-offs are real; each slider maps to engine inputs (lap time on straights vs corners, tyre wear multiplier, DNF chance); results shown as stat bars and a predicted lap-time delta; saved in the browser.
- Needs the Phase D race engine (`docs/roadmap.md`), so it is last; the encyclopedia version (look-only options) ships earlier.

## Build order and timing

| # | Step | When | Model |
|---|---|---|---|
| 1 | Part 1 preview fixes | now, before shell | Opus medium + Sonnet low checks |
| 2 | Part 2 shell and home, real-app feed/overflow fixes | before deadline | Opus medium UI, Sonnet medium routing/tests |
| 3 | Part 3 session dropdown and timing views | before deadline | Sonnet medium + Opus medium for the view |
| 4 | Part 4 slim Predict and Strategy (briefs 3-4) | before deadline | per briefs |
| 5 | Publish; classmate tries it | before deadline | `npm run deploy` on Soham's word |
| 6 | Part 7 renderer fix, animation feedback round 2 | after | Opus max, Opus medium |
| 7 | Part 6 positions spike, then decision | after | Sonnet medium |
| 8 | Part 5 encyclopedia E0-E5 | after | Sonnet, Opus medium, Opus high review |
| 9 | Part 9 Car Lab | after Strategy engine | Sonnet, Opus medium |
| 10 | Part 8 "i" icons | last | Sonnet medium + Haiku low content wiring |

Each step: Soham states the finish line first, Claude checks, Soham tries it, then commit; PLAN.md and `ACTIONS.md` updated; roadmap `docs/roadmap.md` gets this table at execution start.

## Decisions I made that Soham can overrule

- Previews ship as extra Vite pages (so "Preview" works on GitHub Pages) instead of being copied into `src/`.
- Home order Replay, Predict, Strategy, Data; first visit shows intro once.
- Non-race sessions open timing views now; map replay only when position data exists.
- The real-app race control and overflow bugs get fixed too, though Soham saw them in the preview.
- Encyclopedia facts are written fresh and sourced; no Wikipedia text copied; stats labelled approximate.

## Verification

- Part 1: the Browser-pane script at 3 viewport sizes passes; tour runs end to end; click moves clock.
- Part 2: `npx vitest run src/modes.test.ts`; in the browser (dev server on 5173): home shows four equal quarters at 1440 and 375 widths, each opens its mode and Home returns; `?mode=` deep links work; Replay plays Sepang; first-load JS under 200 KB gzipped (`vite build` size check), first screen under 2 s.
- Part 3: dropdown lists the right sessions for round 1 and 2; timing view figures match the session file; 2025 shows Race only.
- Parts 5-9: per-part checks from their sections; encyclopedia entry sources present; renderer pixel error and frame time numbers recorded.
- Always: `npm run test:baseline` shows no new failing test; design standards review checklist (section 12) passes for changed UI; Soham tries each finish line and says what happened.
