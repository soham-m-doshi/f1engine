# Scrutineering

The replay's quality bar: checks that run on **every** listed race (2024-2026), so a problem fixed at
one track can't be waiting at another. This page describes the current state; the history and the
audit of how it got here are in `process-audit.md`.

## Run it

| Command | What it runs | Time |
|---|---|---|
| `npm run scrutineering` | every check, every race | 35 s - 2 min |
| `npm run scrutineering -- --only pitlane,start` | just these groups | seconds - 1 min |
| `npm run scrutineering -- --skip pace,order` | everything but these | |
| `npm run scrutineering -- --year 2026 --track monza` | just these races | seconds |
| `npm run scrutineering -- --list` | the groups | |
| `npm test` | everything, including the map tests | ~3 min |

Races are cleaned once by `npm run bake` (before `dev`, `build`, `test` and `scrutineering`) into `public/baked/`, again only when an export or the clean-up code changes. It prints a summary and failures only. Checks are in `src/scrutineeringChecks.ts` (one test file per
season, run in parallel); one-off investigations load races with `prepareRace` from
`src/testRaces.ts`, the same preparation as the app (`src/cleanReadings.ts`).

## Rules

1. **Truth order.** Official timing is the truth for order, gaps, laps and pit stops; race control
   for flags and incidents; positions only for drawing a car between timing points. Where positions
   disagree with timing, rebuild them from timing.
2. **Fix the data, not the drawing.** Find the reliable anchor (a lap time, a crossing, a pit exit)
   and rebuild from it; don't patch the map to hide it.
3. **The check comes with the fix**, written for every race, and it must fail before the fix.
4. **Measure every race before setting a limit.** Prefer whole-race shares and medians to per-car
   limits. A limit changes only by measuring again.
5. **When to stop.** A data issue is fixed only if it breaks the quality bar below or a classmate
   would notice it in the demo races. Otherwise it goes under Known limitations.

## Protocol for every bug (Soham, 2026-11-11)

1. **Name its root-cause family** (frozen feed, clock disagreement, boundary effect, noise flood, ...) or open a new one in the catalogue below.
2. **Write a check** that asserts the violated property for every entity (race, device, session), not just the reported one, and confirm it fails.
3. **Fix the source data, not the display**, modelling the real mechanism; prefer one general rule over a special case.
4. **Measure the whole population before setting any threshold**, and cite that measurement (in `docs/fix-log.md`).
5. **Confirm the check passes everywhere and run the full suite.**
6. **Add the bug to the catalogue** with date, instance, family, root cause, fix, and check name.
7. **Keep checks scoped per entity**, grouped so they can be selected or skipped, and lazy-loaded. Periodically disable each correction layer to find ones that catch nothing.

`docs/fix-protocol.md` adds how to work through these (probe a spread of feeds, one change at a time, never move a limit, judge by the worst driver, independent review, `docs/fix-log.md`).

## Quality bar (all pass on all 61 races; frozen 2026-10-31)

| Group | Check | Limit |
|---|---|---|
| `start` | grid behind the drawn line; pole close behind it | no car 15 m past; pole within 30 m |
| `start` | intervals at lights out | none over 2 s, 0.5 s after lights out |
| `start` | a front-runner leads once the grid order is released | leader from the top 5 |
| `start` | pit-lane starters released behind every grid car | none ahead, within 60 s |
| `start` | start line on the main straight | within 6% of a lap of the finish line |
| `pitlane` | a real path beside the track | 20 points, 200 m long, ends within 80 m |
| `pitlane` | as long as the track's other seasons | not 2% of a lap shorter |
| `order` | tower progress where the map draws each car | within 5% of a lap on 98% of samples |
| `order` | timing order mid-lap | wrong on under 1% of pairs 2 s apart |
| `gaps` | official gaps at the line (what modelling uses) in the official order | every lap, no exceptions (dead heats by official position; pit-lane crossings aside) |
| `pace` | no car faster than believable | 1.67x its typical lap pace |
| `racecontrol` | every SC / VSC announced; every red flag explained | all |
| `retirements` | retired cars somewhere sensible, with a reason | all (2026) |
| `pitstops` | believable stops; drive-throughs only with a penalty | 30 min in the garage at most |
| `track` | lap length | 3-7.5 km |
| `flying` | no car drawn over the pit lane limit near its box (known failing: 53 of 108 races, 2026-11-28) | limit + 30 km/h within 80 m; no 30 m jump; always drawn |
| map (`trackView.test.ts`) | labels clear of track and pit boxes; pit-lane starters smooth | never vanish, never over 120 m/s |

## Known limitations

- Monaco 2021 and 2022: `track.startLine` is wrong in the race files (found while adding turn numbers,
  2026-11-30; Replay data layer, not fixed).
- Pit lane readings: `src/pitLaneReadings.ts` averages the ends of a run from one side only, so a car moving
  steadily is shifted forward at the start of the run and held back at the end (found by a test, 2026-11-30).
  Two fixes tried and reverted 2026-12-05: both made 56 races worse in the pit report, Las Vegas 2024 badly
  (`docs/fix-log.md`).
- Pit exit: cars are drawn artificially fast leaving the pit lane, and the 9-11 November pit fixes are
  treated as not solving it (Soham, 2026-11-28; `docs/pit-core-rewrite.md`). The `pitlane` stop check
  passing is not proof.
- Intervals differ by design: modelling uses official gaps at the timing line, `src/timingGaps.ts`; the tower
  shows live gaps on track, labelled "Live gaps on track". They differ during pit cycles.
- Shanghai 2026: no readings for 3 to 7 s after lights out; cars are projected from their grid
  slots to their first readings and drawn see-through until then.
- Start: the app's own start clean-up removes some readings in other races, and those cars are
  not drawn until their next reading (not projected: only a silent feed is).

## What each part of the clean-up does

In the order a race goes through them (`src/cleanReadings.ts`, then `buildProgressTimeline`).

| Step | Problem it solves | Guarded by |
|---|---|---|
| `endLapsWhereTheNextStarts` | overlapping laps at restarts (Tsunoda, Suzuka 2024; Sepang 2026) | `order`, `start` |
| `addUnrecordedPitStops` | garage stops missing from the export (Alonso, Melbourne 2026) | `garageStops.test.ts` |
| `dropSharedPlaceholders` | several cars on one placeholder point at the start (Shanghai 2026) | |
| `markPitLaneStarters` | pit-lane starters the timing doesn't flag; released when the grid has passed the pit exit | `start` |
| `dropImpossibleStartReadings` | readings a car can't have at the start (pit lane beside the grid, sector 2) | `start` (22 fail without it) |
| `retimeDistortedLaps` | readings bunched mid-lap (Budapest 2026); pit-lane starters' first lap; laps with few real readings rebuilt from lap times (Monaco 2026: tested within ~6-11 m median against real positions) | `order`, `gaps` |
| official lap counts | missed line crossings, lap miscounts | `allRounds`, `towerOrder` |
| `bridgeShortGaps` | gaps in readings up to 30 s | Fantasy points |
| `evenOutPitStops` | pit-lane queues shuffled (Baku); passes through the official crossing in the pit lane | `gaps` |
| `spreadFrozenCatchUps` | frozen feeds catching up at impossible speed (Budapest lap 13) | `pace` (65 fail without it) |
| `pinToOfficialCrossings` | cars crossing the line early or late | `gaps` |
| typical lap (stoppages left out) | a red-flag lap making normal pace look impossible (Leclerc, Monza 2026) | `order` |
| start gaps from before lights out are 0 | "+7.2" at lights out | `start` (60 fail without it) |

Export-side fixes (`scripts/export_replay.py`): lap ends from sector 3 timestamps, Safety Car and red
flag messages, frozen pit lanes and start lines borrowed from the track's other seasons.

## Adding a check

Put it in a group in `src/scrutineeringChecks.ts` (a new group also goes in `CHECK_GROUPS` and
`scripts/scrutineering.mjs`), make it fail on the bug, fix the data, then add the step to the table
above and its limit to the quality bar.

## Bug catalogue

Newest first. A blank check means the bug has no guard yet (so step 2 is not done).

| Date | Instance | Family | Root cause | Fix | Check |
|---|---|---|---|---|---|
| 2026-11-28 | Pit exits drawn too fast (reported by Soham) | check blind to the fault | the stop check allows 10 m extra a quarter second, reads cleaned data and skips display smoothing | open; data layer frozen | |
| 2026-11-14 | 2021-22: lapped finishers shown as retirements (291 results) | vocabulary differs by season | results write "+1 Lap"; the app knew only "Finished" and "Lapped" | `src/resultStatuses.ts` renames them at bake; lapped cars settle by official classification | `src/resultStatuses.test.ts` (every exported race), `allRounds` finishing order |
| 2026-11-14 | Older races: no retirement reasons (81 of 108 races) | data coverage differs by season | reasons were typed by hand for 2026 only; the results for 2024-25 just say "Retired" | `scripts/fetch_retirement_reasons.mjs` reads each race's classification on Wikipedia into `src/retirementReasonsWikipedia.ts`; the 2026 table keeps its richer text | `retirements`: every retirement has a reason, now on every season |
| 2026-11-14 | Older races: no flag for 16 drivers (9 of 21 in 2021) | data coverage differs by season | the country list held the 2026 grid only | every driver in the data now has a country; `driverCountry` | `src/flags.test.ts` (every driver in every race) |
| 2026-11-11 | Sainz (and 13 races): drawn car slides across lanes while stopped | blend driven by the wrong variable | the move onto the lane ran on time, so a queueing car kept sliding | move follows distance travelled since the timing entry / exit | `pitlane`: slide rule (3 m a second when the car moved under 1 m); 14 races failed before, 3 after |
| 2026-11-11 | Sao Paulo 2026: lane drawn 80 m before where cars enter, with a kite loop | wrong assumption | lane completion assumed feeds only cut lanes short; it copied a doubling-back 2021 lane | completion reverted | none yet: needs a lane-shape check (no doubling back) and a check that the lane starts where cars enter |
| 2026-11-11 | Hamilton lap 15, Sao Paulo 2026: enters 75 m later than all 62 other stops | feed disagrees with the rest of the field | his feed keeps him on the track past the lane start; timing agrees with his feed | open (Soham to decide whether to trust it) | none yet: first-lane-reading position per stop against the race's median |
| 2026-11-10 | Yas Island 2025: jump after the exit | boundary effect | the lane doubles back, so the nearest lane point flips to the far end | last second of a stop searches the last 15% of the lane | `pitlane` stop check |
| 2026-11-10 | Spa, Baku, Madrid, Las Vegas: cars held under half speed at the exit | modelling: drawn lane vs track | the lane's offset from the track changed faster than the car moved, cancelling its motion | offset change capped at 35% of a lane step; blend length grows with the gap | `pitlane` stop check (strict one-step rule; the 1 s window hid about 150) |
| 2026-11-10 | most tracks: pit stops stutter and jump | noise flood | the feed repeats readings and steps back in the lane; drawn lane 12-44 m from the real one | bake evens readings along the lane (`pitLaneReadings.ts`); move spread over the stop | `pitlane` stop check |
| 2026-11-10 | Starting grid / Results / Circle of Doom would not open over each other | UI state | each panel toggled itself and ignored the others | one panel open at a time (`panels.ts`) | `panels.test.ts` |
