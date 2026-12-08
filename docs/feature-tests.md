# Feature test map

Every test file, grouped by the feature it protects. Run one feature quietly with
`npx vitest run <files> --reporter=dot`; run everything with `npm run test:baseline` (reports only
failures that are not in `docs/known-failures.json`). Updated 2026-11-18. New features add a row here
in the same change that adds their tests.

| Feature | Test files | What they prove | Status |
|---|---|---|---|
| App shell and home | `src/modes.test.ts`, `src/homeModel.test.ts`, `src/theme.test.ts` | Mode routing and deep links, four home cards and contrast, black theme | Passing |
| Session dropdown and timing views | `src/sessionData.test.ts`, `src/sessionList.test.ts`, `src/timingGaps.test.ts`, `src/timingView.test.ts` | Session lists per round, timing figures, gaps | Passing |
| Replay: data layer (frozen) | `src/replayData.test.ts`, `src/trackView.test.ts`, `src/startReadings.test.ts`, `src/allRounds.test.ts` | Progress chain, pit lane, start readings, every round loads | Passing |
| Replay: race events | `src/retirements.test.ts`, `src/resultStatuses.test.ts`, `src/incidentNoise.test.ts`, `src/garageStops.test.ts`, `src/flags.test.ts`, `src/raceTitles.test.ts` | Bottas-at-Sepang retirements, results, incident text, stops, flags, titles | Passing |
| Replay: panels | `src/panels.test.ts`, `src/towerOrder.test.ts`, `src/circleView.test.ts` | Tower order, Circle of Doom, panel layout | Passing |
| Replay: timing tower (one view) | `src/towerRetirements.test.ts` | Gap to leader by default, switch to interval and back from the leader's cell, tooltip and label, no tyre age, no tabs; retired cars greyed out with DNF / DNS from their final stop (I-044) | Passing |
| Scrutineering (data quality per season) | `src/scrutineering2021.test.ts`, `...2022`, `...2024`, `...2025`, `...2026` | Whole-season race checks; the known failures live here | Known failures (see issue log) |
| Fantasy and points | `src/points.test.ts`, `src/fantasyOfficial.test.ts` | Points and fantasy scoring | Passing |
| Pit strategy backtest | `src/pitStrategy.test.ts` | Undercut and Safety Car shares against real races | Known failures |
| Deploy safety | `src/deployGuard.test.ts`, `src/testBaseline.test.ts` | Local-only files never reach `dist`; baseline compare logic | Passing |
| Predict (slim) | `src/predict.test.ts`, `src/predictModel.test.ts` | Pace, form, qualifying and race order, accuracy; results index kept out of blocked rounds | Passing (logic and screen) |
| Strategy (slim) | `src/strategySim.test.ts`, `src/strategyModel.test.ts` | Invariants, known case, sense checks, edges, Reaction (31 tests) | Passing (logic, screen model `src/strategyModel.test.ts`, 8 tests, and screen) |
| About page and credits | `src/aboutModel.test.ts` | Every data family appears in credits; contact is the Issues link | Passing |
| Replay: rain and reduced motion | `src/rain.test.ts` | Rain drawn as falling drops, or a still sheen when reduced motion is set | Passing |
| Type scale and fonts | `src/typeScale.test.ts` | Hero type step, 14 px text floor outside the logged tower exception, 40 px controls, font tokens | Passing |
| Theme: overlays, contrast, motion | `src/theme.test.ts` | Closed overlays get visibility hidden; new contrast tokens meet 4.5:1; reduced-motion block (2026-11-24 checks) | Passing |
| Tyre nominations data | none yet | 23 rounds, C-numbers ascending | Data file only |
| Fight in x laps (forecast logic) | `src/battleForecast.test.ts`, backtest `docs/battle-forecast-backtest.md` (`npm run battle-backtest`) | Synthetic cases, edges, NaN rejected, real-race battles (21 tests); backtest on 19 races | Passing; closing hit rate 67.0 percent against the 60 percent target |
| Race status, race control and right panel | `src/raceStatus.test.ts` | Flag colour by track status, overtake on/off, two-line items, pitting-only pit lane | Passing |
| Panel and playback bar styling | `src/panelStyle.test.ts` | Right panel card matches the tower; playback bar 32 px like the toolbar | Passing |
| Design tokens module | `src/tokens.test.ts` | Token values and exports | Passing |
| Track canvas description and footer | `src/mapDescription.test.ts`, `src/homeModel.test.ts` | Canvas description text, footer on every screen but home | Passing |

Last full run: 2026-11-18, `npm run test:baseline`: 34 known failures, none new.
