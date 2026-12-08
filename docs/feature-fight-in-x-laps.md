# Feature: "Fight in x laps" (battle forecast)

Soham's reference (2026-11-20): broadcast insert "Battle for 4th": the two cars, the gap (+0.994) and a "Last 4 laps" table with each lap time and the delta (green = gaining, red = losing). Plan only; nothing built.

## What it shows

| Part | Content |
|---|---|
| Header | "Battle for Nth" (N = the position of the car ahead) |
| Rows | team icon (same `teamBadge` as the tower), 3-letter code, gap at the last line crossing |
| Last 4 laps | lap, each car's lap time, delta; lap cells for pit, SC or VSC laps show "-" |
| Forecast line | "Fight in ~N laps" (closing), "Gap growing" (extending), "Level" (within 0.1 s a lap), "Not enough laps" |
| Cues | arrow up/down beside each delta as well as colour (green/red never the only cue) |

## Data (Replay, all exist)

- Gap at the line: `timingLineGaps(replay, lap)` in `src/timingGaps.ts` (official gaps).
- Lap times: `drivers[].laps[]` `end - start` per lap in the race files; clean laps only: no pit in/out lap, `trackStatus` green, not lap 1.
- Overtake range: `DETECTION_GAP_SECONDS` (1.0 s) in `src/timingGaps.ts`.
- Compound and tyre age per lap: same laps array (for the forecast's tyre note).

## Rules

- Trigger (default): the closest pair inside 1.5 s at the line for 2 laps running; a click on two tower rows pins any pair.
- Closing rate = mean delta of the last 3 clean laps (4 if available); fewer than 3 clean laps: "Not enough laps".
- Laps to catch = gap / closing rate, shown rounded up, capped at 20 ("20+"); rate under 0.05 s a lap counts as Level.
- Neutralised (SC, VSC, red flag) or either car in the pit lane: show "Neutralised" or hide; resume 2 clean laps after the restart.
- Pure function: `battleForecast({ gapNow, lapsA, lapsB, clean, lapsRemaining })` returns `{ closingPerLap, lapsToCatch, trend, lastLaps }`, in `src/battleForecast.ts`, no DOM.

## Tests

- Synthetic: constant 0.3 s closing from 1.2 s gives 4 laps; extending gap gives trend "extending"; two clean laps gives "unknown"; pit lap excluded; SC lap excluded; equal pace gives Level.
- Real races (all 2026 files): for every pair inside 1.5 s for 2 laps, check the forecast against what happened; report the hit rate for "caught within forecast plus or minus 2 laps" (target stated before running; report honestly, no limit moved).
- UI model test: rows, signs, arrows and text for a known Monza pair; no colour-only encoding.

## Screen (Opus medium)

- Replay: a compact card under the tower or at the top of the race control column; keeps the new tower column width; shows only when a battle exists; click a row to pin; Escape unpins; reduced motion removes the number tick animation.
- Follows `docs/design-standards.md` (14 px text, 4.5:1 contrast, tabular numerals, a11y live region only on a new battle, polite).

## Strategy: evaluation

| Question | Answer |
|---|---|
| Worth adding? | Yes, as a decision aid: "time to catch the car ahead / hold the car behind" at each decision |
| What it adds | Shows under- and overcut consequences: after a pit call, "rejoin behind X, fight in ~N laps" |
| Data | `buildRaceModel` rival laps and `wearFit(model, compound)` seconds-per-lap per compound; pit loss from `pitStrategy.ts` |
| Reuse | same pure `battleForecast`, fed with simulated laps instead of recorded ones |
| Risks | wear fits are weak in places (issues I-024, I-031: Sepang soft and medium fit 0, wet no fit); hide the forecast when the fit is unreliable and say why |
| Modes | Beginner: shows rivals' real pace; Reaction: shows rivals who answer your stop |
| Cost | small once the Replay version exists: one adapter `simulatedBattle(model, state, a, b)` and one card in `strategyView.ts` |
| Order | Replay version first; Strategy after the slim Strategy fixes (I-029 to I-034) |

## Build order and routing

1. `src/battleForecast.ts` + tests (Sonnet medium builds, Sonnet low tests).
2. Replay card (Opus medium), then Soham tries: pick a 2026 race, find a battle, read the forecast, compare with what happens in the next laps.
3. Strategy adapter and card (Sonnet medium, Opus medium for the card), after step 2 is tried.
4. Code review of the forecast logic and the backtest (Opus high).

## Open questions for Soham

- Show automatically (recommended) or only when two cars are clicked?
- Range for an automatic battle: 1.5 s (recommended) or 1.0 s (overtake range)?
- Place: under the tower (recommended) or over the track map?
