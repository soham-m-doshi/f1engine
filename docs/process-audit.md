# Process audit: data cleaning, 2026-10-06 to 10-31

An audit of how the replay's data was cleaned and checked, where it went wrong, how Scrutineering
runs and what it shows now, and how to finish cleaning so the project can move to modelling.

## 1. What happened, in numbers

- **61 commits** since 2026-10-06. About **39 were data or tower fixes**, 12 were features, 11 were
  plans and notes.
- The same files were reopened again and again: the map (`trackView.ts`, 23 commits), the tower's
  data (`replayData.ts`, 23) and the app's wiring (`main.ts`, 25).
- **Scrutineering arrived on 2026-10-24**, 18 days in, after about half the fix commits. Bugs before
  it were fixed one race at a time, and the same kinds came back at other tracks.
- The tower's progress now passes through **seven correction layers** (official lap counts, gap
  bridging, pit-stop smoothing, frozen-feed spreading, mid-lap retiming, line-crossing pinning, the
  typical-lap rule). Switching each off in turn on 2026-10-26 showed every one is still needed.

## 2. Patch chains: where the work went

A chain is a fix that exposed the next symptom, which was then fixed in turn.

| Chain | Attempts | Needed | What finally held |
|---|---|---|---|
| Pit-lane starters | 7 (queue, slide, release rule, hold, ease, lane drive, retimed lap) | 2-3 | Detect from readings; release by the rule; retime the first lap between leaving the pit lane and the official crossing |
| Grid spacing | 3 (min pixels, 8 m slots, real readings) | 1 | Each car from its own reading; a slot only when it has none |
| Start / finish line | 3 (separate START, one line at timing, one at the grid front) | 1 | One line at the front of the real grid |
| Retimed-lap speed | 2 (minimum stretch, even by distance) | 1 | Even by distance with a minimum time per stretch |
| Check limits (slots, gaps, smoothness) | 2-4 rounds each | 1 | Measure every race, then set the limit |

About **9-11 of ~25 layers** in the last week could have been avoided, roughly a third of that
week's effort (fixes, test runs, probes).

## 3. Where it went wrong (root causes)

1. **No decision on what the truth is.** Positions and official timing disagree, and that was never
   settled up front, so each disagreement was reconciled after the fact, adding a layer each time.
2. **Fixing the drawing, not the data.** Map patches (slides, eases, lane drives) hid data problems
   until the next symptom appeared. Fixes that held always rebuilt the data from a reliable anchor.
3. **One race at a time.** For 18 days a bug at one track was fixed there only; the same family then
   turned up elsewhere.
4. **Limits chosen from one case.** Thresholds were set from the reported race, then loosened when
   other races failed (gaps 5% to 8%; slot tolerance 30 m, 50 m, median, then dropped).
5. **Cleaning in the app, on every load.** Gaps in the export (pit lanes, garage stops, pit-lane
   starters) are patched each time a race opens (1.6-3 s), and again in every test file.
6. **No end condition.** Nothing said when the data was good enough, so every report reopened it.

## 4. Scrutineering: how it runs and what it shows

- **Coverage:** 17 checks in 9 groups (`start` 5; `pitlane`, `order`, `racecontrol`, `pitstops` 2;
  `gaps`, `pace`, `retirements`, `track` 1), on all 60 listed races, plus `garageStops`, `trackView`,
  `towerOrder`, `allRounds`, `incidentNoise`, `pitStrategy`, `points` and `fantasyOfficial` tests.
- **Results:** all 1,840 tests pass (2026-10-27).
- **Accepted leftovers:** intervals more than 1 s off at the line on up to 8% of crossings at four
  races (a car misread as in the pit lane, e.g. Hamilton, Barcelona 2026); Tsunoda at Suzuka 2024's
  red-flagged start; Monaco 2026 left out (4% position coverage).
- **Speed:** grew from about 50 s for everything (2026-10-25) to **about 10 minutes**. The map
  smoothness test alone takes 6-7 minutes, because every race with a pit-lane starter is prepared
  again from raw data. `npm run scrutineering` takes 35 s to 2 min; one group or track, seconds.
- **What worked:** checking every race at once; modular runs (`--only`, `--skip`, `--track`);
  switching layers off to prove they're needed; one assertion per car instead of per frame.
- **What didn't:** checks written after the fix, or never (the lights-out interval fix had none);
  limits loosened rather than measured; history kept in the catalogue, so it contradicted the code.

## 5. How to end data cleaning

Data cleaning ends when four things are in place. After that, a data issue is fixed only if it
breaks the quality bar or a classmate would notice it in the demo races; everything else goes on the
known-limitations list.

1. **A truth order, written down.** Official timing (lap times, crossings, positions, pit stops) is
   the truth for order, gaps and laps; race control for flags and incidents; positions only for where
   to draw a car between timing points, rebuilt from timing where they disagree.
2. **A frozen quality bar.** The checks in `scrutineering.md`, with their limits fixed. All must pass
   on every listed race; a limit changes only by measuring every race again.
3. **Bake the cleaning into the data.** Run the clean-up once when races are exported (an
   `npm run bake` step writing cleaned files), so the app and tests load clean data directly: faster
   race loads, faster tests, and one place where cleaning lives. *Built 2026-10-31: the full test
   suite went from ~10 min to under 3.*
4. **A known-limitations list**, kept in `scrutineering.md`, for what's accepted rather than fixed.

## 5b. Status (2026-10-31)

Fixed since the audit: Monaco 2026 listed (track from 2025, positions rebuilt from lap times,
validated within ~6-11 m median on races with real data); Tsunoda's restart (overlapping laps,
34 across 2024-2026); Zandvoort 2026 retirement reasons found; garage stops; pit-lane crossings.
Intervals: the hybrid Soham chose is built (official gaps for modelling, live on screen). Data
cleaning is frozen with no known limitations.

## 6. Moving to modelling and prediction

Modelling barely depends on the position feed. The Predict tab's inputs (lap times, stints and
tyres, pit losses, qualifying and practice pace, weather, DNFs) come from official timing, which is
already clean and checked (`allRounds`, `towerOrder`, `pitStrategy`). Position cleaning is for
drawing the replay map, so it doesn't need to block prediction. Predict can start now, from the
rhter-style plan in `IDEAS.md`, once Soham sets its finish line.
