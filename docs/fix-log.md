# Fix log

Newest first. Each entry: what the rule was, the before and after counts over every race, what was
tried and dropped. Written under `docs/fix-protocol.md`.

## 2026-12-05: Monaco 2021 and 2022 start line (close-out item 10), measured and reverted

- **Rule:** a race's start line (where the front of the grid sat) agrees with the same track's other
  seasons.
- **Cause (raw data):** the export takes the pole-sitter's reading at lights out. Monaco 2021: Leclerc never
  started; his reading is in the pit lane, 670 m before the finish line. Monaco 2022 (start behind the
  Safety Car): the field reads in the pit lane and Leclerc 298 m past the line. Measured on all 108 races
  against the median of the same track's other seasons (same country, outline starting within 50 m, at
  least 3 other seasons): Monaco 2021 663 m off, Monaco 2022 324 m, Budapest 2021 182 m, Spa 2025 144 m;
  every other race within 24 m. Python is not installed, so the importer can't be re-run; the fix went in
  the bake.
- **Tried:** `src/startLines.ts` (`correctedStartLines`: a line more than 100 m round the lap from the
  median of 3 or more other seasons takes that median season's line; `trackLineOf` reads only a file's
  track, 1.8 s for all races), applied in `scripts/bake.ts` before cleaning and part of its fingerprint;
  the scrutineering "start line on the main straight" check reads the baked race. Test passed (exactly
  those 4 races; Monaco 2021-22 within 2% of a lap of the line after the bake).
- **Measured, all 108 races:** pit report: disagreements 136,853 to 136,804, vanished 6,388 to 5,566, all
  else unchanged; Monaco 2021 disagreements 576 to 527, vanished 1,308 to 480; Monaco 2022 vanished 968 to
  782. `npm run agreement`: disagreements over 2 m 19,182 to 19,133, apart over 25 m 73,701 to 73,645,
  vanished 6,388 to 5,566 (Monaco 2021: 70 to 21, 63 to 7, 1,308 to 480), but jumps 3,537 to 3,558 and
  backwards 3,021 to 3,040: **Budapest 2021 worse** (jumps 47 to 68, backwards 3 to 20, vanished 168 to
  360: nearly every car vanishes 2-5 s and steps once at the start, likely because its feed at lights out
  is scrambled, with cars hundreds of metres from the grid, and the start clean-up now judges those
  readings against the real grid); Monaco 2022 trivially (backwards 0 to 2, off track 3 to 5). Spa 2025
  unchanged. Reverted (Budapest 2021 is not trivial; no general revision fits: raising the 100 m limit to
  leave Budapest out would be moving a limit to pass). Full test baseline not run.
- **Soham's decision:** keep it with Budapest 2021 worse (Monaco 2021-22 clearly better), or leave Monaco
  as it is. To redo: restore `src/startLines.ts`, its test and the `scripts/bake.ts` lines, then
  `npm run bake:solver`.

## 2026-12-05: pit lane readings at the ends of a run (close-out item 5, part 3, unfrozen)

- **Rule:** evening out a car's readings along the pit lane leaves a steadily moving car where it was,
  ends of the run included.
- **Cause (confirmed):** `smoothRun` in `src/pitLaneReadings.ts` averages each reading with up to 1 s of
  readings either side, cut off at the run's ends, so the first readings of a run are pulled forward and
  the last ones back. Raw data, all 108 races: the smoothing moved 229,736 readings 509,450 m in all, 21,161
  of them more than 5 m.
- **Try 1, measured and reverted:** a window that shrinks evenly at the ends (the same count each side).
  Readings moved 323,694 m, 8,133 over 5 m. Solver bake, all 108 races (pit report as the app draws):
  kept 1,980 to 1,984, faulty stops 1,518 to 1,403, worse stops 23 to 9, hidden 13,267 to 13,155, but
  disagreements 136,853 to 141,731, flying 105 to 110, and 56 races worse in some measure, several far
  more than trivially: Las Vegas 2024 disagreements 900 to 4,969 (kept 2 to 0), Jeddah 2024 9,155 to 10,186,
  Abu Dhabi 2022 2,090 to 2,345 (kept 32 to 30), Imola 2022 2,060 to 2,131. Likely cause: the end reading
  itself is no longer evened at all (a window of one), so a held or jumping last reading stays and the
  solver's gate rejects or mis-draws the stop. Agreement and baseline not run (already failed the gate).
- **Revision (the one allowed), measured and reverted:** the full one-sided window kept, read off the
  straight line through it (in the middle this is the same plain average), then put back in order. Readings
  moved 329,997 m, 8,283 over 5 m; the steady-movement test passes at the ends. Pit report: kept 1,986,
  faulty 1,405, worse stops 10, hidden 13,145, flying 111, disagreements 141,583; the same 56 races worse,
  Las Vegas 2024 900 to 4,969 (kept 2 to 0), Jeddah 2024 9,155 to 10,122, Abu Dhabi 2022 2,090 to 2,261,
  Silverstone 2025 126 to 179. So the losses come from moving the end readings to where they really were,
  not from how: the solver and the old drawing are tuned to the shifted ends (the stops whose windows it
  now keeps or drops change), and some races lose solved stops. Not kept; the code and the baked data are
  back as they were (restored, checked identical). Needs a look at Las Vegas 2024's two stops before a
  third try; logged as a known limitation (`docs/scrutineering.md`).

## 2026-12-05: retired cars greyed by the tower before the map fades them (close-out item 5, part 2)

- **Rule:** the tower greys a retired car exactly when the map fades it (Bottas-at-Sepang standard: once
  it has made its final stop).
- **Cause (probe of every DNF in 108 races, each second from 120 s before the retirement to the box):**
  the tower tag (`outOfRaceTags`) started at the incident time, which for a car retiring into the pits is
  its pit entry, while the map fades it only in its box (`inGarageFrom`, the box time or entry + 10 s). So
  for 10 s the tower showed DNF, greyed and (since part 1) at the bottom, while the map drew the car in full
  colour driving down the lane: 149 of 309 retirements, 1,490 s. No other kind of mismatch: never faded on
  the map and not greyed. The Jeddah 2024 note (map moves Gasly and Stroll while the tower freezes them) no
  longer shows: Gasly is this same 10 s case, Stroll only the 1 s jump to his parked spot.
- **Change:** `outOfRaceFrom` (when the map fades a car: parked on track from its stop, retired in the pits
  from its box) sets the tag; an unclassified car (item 11) reads NC without greying, as the map keeps it in
  colour.
- **Measured:** tower greyed but not faded 1,490 s to 0; faded but not greyed 0 to 0. `npm run agreement`:
  every racing measure unchanged; `wrongAtLine` 2,150 to 2,110 (20 races better; Miami 2022 212 to 213 and
  Lusail 2025 4 to 5, trivial). Full test baseline: no new failure (pitCrossings and one pit-lane-starter
  map test timed out in the full run and pass alone). Test: `src/towerRetirements.test.ts` (fails without it).
- **Left, not this rule:** each car parked on track jumps once from its last reading to its parked spot as
  it stops (112 s in all, one per parked car); Monza 2026 Leclerc: the map moves him about 100 m/s for 62 s
  before his crash while his tower progress is held (a separate cause, not checked).

## 2026-12-05: tower interval measured to a retired car (close-out item 5, part 1, unfrozen)

- **Rule:** no running car's tower interval is measured to a car that is out of the race; while the race
  runs, every car out of it sits below every car still running (as on the official timing screen).
- **Cause (checked on the data; the guess "retired cars are skipped" was the opposite):** `standingsAt`
  dropped a car to the bottom only when its condition read RETIRED. A car that retired into the pits never
  reads RETIRED (I-044), so it kept its frozen place among the running cars, greyed with its DNF tag, and
  the car below it showed an interval to it: Albon "+7 Laps" below Bearman at Barcelona 2026 (5,405 s),
  "+3 Laps" below Alonso (3,295 s).
- **Change:** `standingsAt(…, outOfRace)` also drops the cars tagged out now (`outOfRaceTags`); `main.ts` and
  the measuring harness pass the tags.
- **Measured, all 108 races** (probe: car-seconds where a running car's interval is in laps to a car above
  that is out, or more laps than the two gaps to the leader allow): 831 to 368. All 463 during the race are
  gone (Barcelona 2026 342 to 0, Melbourne 2026 66, São Paulo 2024 52, Imola 2021 and Zandvoort 2021 to 0).
  The 368 left are all after the flag, a different cause, not fixed: once the leader takes the flag each
  non-finisher is put at its official laps while finishers are still on their last lap, and a disqualified
  car goes to the bottom (Shanghai 2025 LEC +3 laps below ALO, Sakhir 2025 HUL, Mexico City 2026 HAM/ANT
  below LIN for about 120 s each).
- `npm run agreement` (solver): every racing measure unchanged (disagreements over 2 m 19,182, apart over
  25 m 73,701, hiding 288, jumps 3,537, backwards 3,021, off track 54,271, vanished 6,388, late pit crossings
  44). `wrongAtLine` 1,365 to 2,150: split by a probe, cars still racing that are wrongly below a car at the
  line stay 532 to 532; the rise (833 to 1,618) is all retired cars now below cars that cross the line after
  them, which is the rule. So no race is worse for running cars.
- Full test baseline (with item 11, under heavy load): the new failures were timeouts; run alone, flags,
  typicalLap, pitCrossings, Budapest 2026's pit lane check and the pit-lane-starter map tests pass (only
  the known 2022-round-14 one fails); the
  faultHarness solver tests flip between runs (listed as known). Test: `src/towerRetirements.test.ts`
  (fails without the change).

## 2026-12-05: an unclassified car labelled as a lapped finisher (close-out item 11)

- **Rule:** a car the official result leaves unclassified (running at the flag, under 90% of the winner's laps,
  FIA B2.5.5) is labelled NC, never as a lapped finisher. Cause: the results give such a car the status
  `Lapped` with `classified: false`; the app read the status only, so the tower and the results showed
  "+11 Laps" for Albon, Barcelona 2026 (55 of 66 laps; Bearman, 60 laps, is classified and stays DNF).
- **Change (labels only; the progress chain, solver and map are untouched):** `isUnclassifiedRunner` in
  `src/points.ts`; the results write NC; `findRetirements` gives such a car an NC entry from the leader's flag
  (no parked spot, never in a pit box, kept out of the pit box order so other boxes don't move); the tower greys
  it and writes NC from the flag; the driver card says "Not classified · 55 laps".
- **Count, all 108 races:** 2 drivers change: Albon (Barcelona 2026) and Stroll (Melbourne 2026, 43 of 58
  laps), and only from the flag on. Test: `src/towerRetirements.test.ts` (Albon NC only after the flag,
  Bearman DNF, Ocon +2 Laps, exactly these two in every race). Full test baseline: run with item 5 below.

## 2026-12-05: solver coverage, one more try (close-out item 3)

Soham's plan: one more try at red flag waits and the finish line across the pit lane, a different
approach each, checked against the real data before building; drop what doesn't work; accept
Barcelona 2026's small loss.

- **What the data shows, red flag waits** (raw readings in all 12 races with a RED status, where each
  car stands from 30% to 90% of the stoppage, projected on the race's pit lane trace): the field waits
  in one queue near the pit exit, nose to tail, median 11-14 m apart in every race, front car
  130-240 m before the end of the lane trace (São Paulo 2024 617 m). Cars at their own team's box
  (within 12 m): 0-4 of 16-21 per stoppage, no more than chance. In the long stoppages (Imola 2021,
  Silverstone 2021, Jeddah 2021 twice, Monaco 2022, Suzuka 2022, São Paulo 2024) every car stands
  still for the whole middle of the wait; where the RED status is short (Baku 2021, Zandvoort,
  Monza, Mexico City 2026) the queue is still forming and cars creep forward 60-360 m. Monaco 2026:
  no car in the lane (the field stopped elsewhere). `solver-data/pit-lines.json` has no line times
  for any red flag wait (0 pairs overlap a RED status, one at Mexico City 2026), and the race exports
  drop the waits as stops (3 min limit), so any solver attempt needs a new import first.
- **What the data shows, the finish line across the lane** (every stop of all 108 races: the reading
  at each official lap end that falls between the car's pit lane lines, projected on the solver's
  path): in 104 races the lane bypasses the line on the track and the lap end happens in the lane. The
  readings at those lap ends sit at one place per race, spread (quartiles) 1-5 m in most races (Zandvoort
  2021 8 m, Sakhir 2022 12 m), and 7-29 m short of the lane point nearest the track's finish line,
  which the failed attempt anchored to (median about 16 m; Spielberg 2026 135 m; Budapest 2026 has
  only 3 lap ends with a reading). The four races whose lane does not bypass the line have a broken
  lane trace of 6-53 m (Silverstone 2022 and 2024, Miami 2025, Las Vegas 2025). So the anchor should
  come from the readings at lap end times, exactly as the two timing lines already do, not from the
  geometry.
- **Finish line across the lane: built, measured, reverted** (one race clearly worse; no revision fits
  the cause). Change tried (`src/solver/anchors.ts`): `placeEvidence` also collects
  `finish`, the reading at each lap end between a stop's official line in and line out, projected
  like the line readings; `racePlaces` sets `finishLine = route.lapToPath(0) ?? pooled((e) =>
  e.finish)` (this race's own when it has 3 or more, else pooled with the track's other seasons).
  Test kept with it: Silverstone 2026 gets a finish place between the lines, Shanghai 2026 one from
  other seasons. Measured on all 108 races (before: today's committed state):

  | Measure (all 108 races) | Before | After |
  | --- | --- | --- |
  | Stops kept by the solver (of 3,712) | 1,980 | 1,988 |
  | Faulty stops | 1,518 | 1,512 |
  | Flying car / edge jumps | 105 / 0 | 105 / 0 |
  | Map/tower disagreements (pit report, every stop) | 136,853 | 135,987 |
  | Hidden in pit lane | 13,267 | 12,979 |
  | Not drawn | 6,388 | 6,366 |
  | `npm run agreement`: disagreements over 2 m | 19,182 | 19,163 |
  | agreement: apart over 25 m / jumps / vanished | 73,701 / 3,537 / 6,388 | 73,669 / 3,533 / 6,366 |
  | agreement: hiding / backwards / off track / late pit crossings | 288 / 3,021 / 54,271 / 44 | unchanged |
  | Full test baseline | 94 known failures | 94 known, none new |

  Better: Barcelona 2026 (the accepted Albon loss more than undone: disagreements 1,343 to 227, hidden
  134 to 51, kept 36 to 38), Budapest 2026 (kept 5 to 7, faulty 42 to 40), Sakhir 2021 and 2022,
  Austin 2021, Portimão 2021, Spielberg 2021 and 2026. Worse: **Imola 2021** pit report disagreements
  1,085 to 1,431 (+346; its hidden 737 to 533 and faulty 7 to 6 improved). Cause: Hamilton's stop at
  4,899 s (lap 33, a busy cycle of stops) is now solved and kept, while the cars around him in the
  lane (Gasly and others) are still drawn the old way, so the two drawings disagree (Gasly drawn 208 m
  behind him at 4,954 s while the tower has Gasly ahead). The per-stop gate does not look at
  disagreements, and the race gate compares with the all-old drawing (1,527), so it let it through.
  Trivial: Monaco 2026 disagreements 614 to 615 (agreement 39 to 40), Austin 2021 agreement 6 to 7,
  Budapest 2026 agreement apart over 25 m 14 to 21. Reverted because Imola's rise is not trivial and
  the only revision that fits the cause is a change to the window gate (judge a window by the race's
  disagreements with and without it), which is a separate change, too slow to run per window today.
  To redo it: the two edits above plus the test, then `npm run bake:solver`; Soham may choose to keep
  it with Imola 2021 worse, as with the typical-lap fix.
- **Red flag waits: not built, dropped.** The data does support a different approach from the failed
  one (each car at its own place in the queue, from its readings, order from timing, standing still
  allowed under the red flag, no team box). It was not built because the measures would count a
  faithful drawing as worse: the real queue's spacing (11-14 m) is under the hiding limit (6 px, about
  12-15 m at the 900 px map), and every car timing puts in the pit lane is counted, so each stoppage
  would add thousands of hidden quarter seconds and send the race back to the old drawing. It also
  needs a new import (no line times exist for the waits) and a new kind of stop through the solver,
  the gate, the shared places and the measures. Needed first, Soham's decision: whether a red flag
  queue nose to tail may count as not hiding (a limit change, R4 allows standing under a red flag).
  The 230 waits in 12 races stay with the old drawing.
- **Barcelona 2026 (Albon's 786 s repair stop): accepted** at Soham's word: faulty stops 12 to 13,
  disagreements 1,327 to 1,343, hidden 127 to 134, kept 37 to 36 since 2026-12-01. Not changed (the
  reverted finish line change above would have fixed it).
- **Coverage after this session:** the solver draws 1,980 of 3,712 judged stops; 1,732 are left to the
  old drawing (17 races wholly: 11 with no window kept, 6 by the race rule), plus the 230 red flag
  waits (not stops at import) and 47 pit lane starts (of 3,759 baked stops). So the old drawing can't be deleted yet (close-out item 4).

## 2026-12-03: typical lap after a lap 1 crash (close-out item 2, unfrozen), reverted, then kept

- 2026-12-04: Soham chose to bring it back, accepting the two small losses below. Reapplied; all 108
  races re-baked and re-measured (disagreements over 2 m 19,182, as in the first run); full test
  baseline: no new failure, and the 2022-round-02 `[start]` test now passes (removed from
  `known-failures.json`, 94 left). The text below is the first run's record.
- Diagnosis checked first. The old numbers (124 s, 740 m at 63 s) came from the trimmed race. Without
  the trim, Verstappen's only timed lap (Silverstone 2021, 7-2379.57 s) covers the 34 minute wait and
  his crash, so `typicalLapSeconds` gave 2,372.6 s. That limits his catch-up in `spreadFrozenCatchUps`
  to about 2.9 m/s: he crawled from 117 m to 512 m between 2,200 and 2,308 s while his readings had him
  at about 3,030 m (about 2.5 km short), and he was shown P1 in the tower.
- Where it is used: `lapsCompletedFromOfficialTiming` (spotting a stoppage lap), `spreadFrozenCatchUps`
  (the catch-up limit) and the scrutineering `pace` check. `pitStrategy.ts` works out its own field lap.
- Rule tried: a car with fewer than 2 clean laps (after the replay's opening lap, `lap > firstLap`, and
  not overlapping a red flag) takes the field's typical lap (the median over cars with 2 or more clean
  laps). Every other car keeps its own. This changed 77 of 2,198 drivers in 46 races, 74 of them by more than
  2 s or from no value (for example VER 2021-10 2,372.6 to 93.3 s; OCO, PER, HUL and MAG 2024-08 2,456.6
  to 80.1 s; BOT, PER, LEC and STR 2021-11 118.3 to 83.5 s). With the rule, Verstappen was held with the field
  until his crash (5,123 m, the same place as HAM 5,118 m and LEC 5,124 m, all frozen by the pre-start
  limitation).
- Measured on all 108 races (`npm run bake:solver`, `npm run agreement` in solver mode; before is the
  same code's run today): disagreements over 2 m 22,050 to 19,182; solver disagreements 139,958 to
  136,853; apart over 25 m 75,083 to 73,701; jumps 3,542 to 3,537; backwards 3,025 to 3,021; late
  crossings 270 to 266; kept stops 1,980 both; 16 races better (Spa 2022, 2022-round-14, disagreements 3,215
  to 366, worst apart 863 to 366 m; Las Vegas 2025 worst apart 929 to 56 m).
- Two races worse, so it was reverted: **Silverstone 2021** late crossings 9 to 10 (VER's lap 1 "end" at
  2,379.57 s: he never reached the line after crashing at Copse, so a drawing that keeps him at the crash
  is counted late. Before, the bogus crawl had pushed him past the line). **Jeddah 2024** disagreements
  over 2 m 6,482 to 6,484 (solver 9,153 to 9,155): Gasly, out on lap 1, drops from 121.1 to 94.7 s, so his
  progress follows his readings more closely in the first 40 s and swaps with P18-P20 a few more times.
  No revision was tried: no rule that fixes Verstappen can clear Silverstone's late crossing, because the
  measure counts a crossing that a retired car never made. The full test baseline after the change didn't
  finish (the run was stopped), so it is unmeasured.
- Before baseline: 96 failures, the 95 known and the `pitCrossings` timeout already noted in PLAN.md.
- Found, not fixed: `crossingAccuracy` (`scripts/mapTowerCheck.ts`) counts the lap end of a car that
  stopped before the line. Alonso, Imola 2022: Safety Car laps make his typical lap 137 s (2 clean laps
  out of 6). Stroll, Suzuka 2024: his typical lap is 36.9 s, from a bogus lap.

## 2026-12-01 (evening): more stops for the solver: red flags, Silverstone's wrap, long garage sits

- (1) Red flags, tried and reverted. Rule broken: R1. A red flag wait in the pit lane (20-35 min) is
  dropped at import (`pit_stops` keeps only stays under 3 min). Tried: keep a longer stay when a red
  flag falls inside it, flagged `redFlag`, official lane times; 230 waits in the 12 races with a RED
  status (offline re-export, only the pit stops and line times taken into the files); the pit lane
  panel showed "red flag" with no stop time, no notification, not a fastest stop. Full bake: the
  solver kept none of the 230 (jumps, backwards, too fast: it parks the car at its team box for the
  longest still spell, but the field queues at the exit and creeps forward), and the old drawing
  treats a wait as a box stop (cars at their boxes, teammates stacked, progress crawled from entry to
  exit over 25 min), so all 12 races got worse: disagreements 147,658 to 3,870,901, hidden 13,353 to
  1,633,797, faulty stops 1,517 to 1,786. Reverted (data, import and app). Needed first: the solver
  to draw a red flag wait as a queue (R4 allows standing under a red flag; place from the readings,
  order from timing), and the measures to count the queue's nose-to-tail spacing as allowed.
- Found on the way: `npm run bake` now cuts Silverstone 2021's 37 min dead start (`trimStart.ts`), but
  the solver read the uncut export, so its windows sat 2,248 s off the app's timeline (0 of 41 meet).
  `solve_pits.ts` now cuts the same way (and shifts the line times) before solving. Kept.
- (3) Finish line across the lane (`routeGraph.ts`): `lapToPath(0)` was null wherever the lane bypasses
  the finish line, which is 104 of 108 races, not only Silverstone, so no stop had a lap end anchor in
  the lane. Now the lane point nearest the line (the line carries across the lane). Silverstone 2026:
  finish 161 m past the line in, 6 s after it by timing. Full bake: Silverstone better (kept 26 to 30
  of 184 stops; 2026 disagreements 8,256 to 7,730, 2025 8,071 to 8,000), but 39 races worse
  (all races: disagreements 147,658 to 157,655, faulty stops 1,517 to 1,621, kept 1,979 to 1,804;
  worst Mexico City 2025 537 to 12,563, Budapest 2026 694 to 9,574). Reverted. Likely cause (not
  checked): at many tracks the lap end in the lane is not where the line on the track meets the lane,
  so the anchor pulls cars to the wrong place. Next: place the lane's finish from readings at lap end
  times (as the line in and out are), and check it per track before anchoring.
- (2) Long garage sits: the solver read the export's pit stops, not the bake's, so the stops
  `garageStops.ts` adds (Alonso 1,230-2,212 s, Stroll 3,180-4,271 s, Melbourne 2026) were never
  solved. Now `solve_pits.ts` takes each car's laps and pit stops from `public/baked` (the readings
  still from the export). Kept, with the timeline fix above. Full bake against this morning's report:

  | Measure (all 108 races) | Morning | Now |
  | --- | --- | --- |
  | Stops kept by the solver | 1,979 of 3,712 | 1,980 of 3,711 |
  | Faulty stops | 1,517 | 1,517 |
  | Flying car | 105 | 105 |
  | Edge jumps | 0 | 0 |
  | Map/tower disagreements | 147,658 | 124,249 |
  | Hidden in pit lane | 13,353 | 13,245 |
  | Not drawn | 6,388 | 6,108 |

  Silverstone 2021 19,885 to 4,176 (timeline), Melbourne 2026 8,374 to 658 (garage sits). Not met:
  Barcelona 2026 worse (faulty stops 12 to 13, disagreements 1,327 to 1,343, hidden 127 to 134,
  kept 37 to 36) after Albon's 786 s garage sit (2,974-3,760 s) reached the solver; likely its garage
  readings now count as Williams box evidence (not checked). Stopped here: two attempts in a row
  without improvement (red flags, finish line).
- `npm run agreement` (solver mode, all races, after): disagreements over 2 m 22,050, hiding 288, jumps
  3,550, backwards 3,036, off track 188,552 (143,824 in one slice), vanished 8,108. No baseline in
  this configuration was kept, so these can't be called no worse.

## 2026-12-01: the new pit solver on by default, stop by stop

- Soham's rule: each pit stop uses the new drawing only if it measures no worse than the old, with no
  handover jump; no race ends up worse. `?solver=old` shows the old drawing everywhere.
- How (`src/solver/noWorse.ts`, `scripts/pitMeasure.ts`, run by `npm run bake:solver`, which `dev` and
  `build` run first): both drawings are measured as the app draws them. A window is kept only if its
  stop has no fault (by phase) and no flying car failure the old drawing doesn't have, and no jump at
  either window edge; dropped until nothing more drops. A race still worse in any total is drawn the old
  way whole. One rule for every race.
- Over all 108 races (3,712 stops judged; 1,979 drawn by the new solver; 17 races drawn the old way:
  11 with no window kept, 6 by the race rule):

  | Measure | Old | Now |
  | --- | --- | --- |
  | Faulty stops | 2,586 | 1,517 |
  | Flying car failures | 211 | 105 |
  | Window edge jumps | 0 | 0 |
  | Map/tower disagreements (over 2 m, half-second pairs) | 741,937 | 147,658 |
  | Hidden in the pit lane (quarter-second pairs) | 16,425 | 13,353 |
  | Racing cars not drawn (quarter seconds) | 10,616 | 6,388 |

  No race is worse on any of the six. Disagreements and hidden cars are counted over every pit stop in
  both drawings here, so they don't compare with the entries below.
- Not met per stop: 25 stops, drawn the old way among new windows and shared places, gained a fault
  they didn't have (16 races). In five races one fault's count rose: 2021-round-06 (travel out too fast
  1 to 2), 2021-round-10, 2024-round-23, 2025-round-23 and 2026-round-01 (approach jumps, and one entry
  jump). Drawing all 16 races the old way would remove them and lose 157 fixed faulty stops.
- Before (every window on): faulty stops 1,310 and flying 88, but 158 edge jumps and 15 races worse.
- A published race's windows are never solved from a blocked or local-only race's data; the deploy
  guard drops, and refuses, solver files of any race not on the site's list.
- `npm run agreement` was not rerun on this selection; its known counts are unchanged (they already
  failed with every window on: 25,789 disagreements against 175).

## 2026-11-30: pit lane order from official box times (`?solver=new` only)

- Report: Shanghai 2026, Hamilton and Russell 16:45.4-16:52.5. Soham: a pass in the pit lane changes
  the order. Russell stood in his box 16:39.6-16:42.9, Hamilton 16:42.9-16:45.4; Russell left the lane
  0.17 s first. Checked: the solver put Hamilton's box 63 m past Russell's (2,020 and 1,957 m along
  the path), more than Russell can cover from a standstill in the 2.5 s before Hamilton leaves (about
  30 m at 80 km/h), so Hamilton stayed ahead to 16:52.5.
- Rule: two cars in the lane together keep their entry order until the first stops, and their official
  exit order from when the last leaves its box. Probe: every pair in the lane together on the four
  solved races, every quarter second before the first box in and after the last box out (2,122); the
  tower by place on track, the map more than 2 m the wrong way. Broken on purpose: the old bake fails it.

  | Solved races | Tower wrong | Map wrong |
  | --- | --- | --- |
  | Before | 94 (Shanghai 45, Monaco 22, Melbourne 27) | 103 (39, 38, 26) |
  | After | 32 (0, 5, 27) | 54 (0, 28, 26) |

- Cause: each team's box was placed alone (`anchors.ts`), from this race's readings, other seasons' or
  the times, with no check against the other cars in the lane at the same time.
- Change (`src/solver/anchors.ts`): every pair of cars in the lane together bounds how far apart their
  boxes are, with both driving alike (the braking and pulling away the box places already assume):
  until the first stops, a car behind hasn't reached its box and a car ahead is past it; from the last
  leaving its box, a car that leaves the lane first has pulled away past it and one that leaves later
  never catches it. Boxes too far apart for a bound move towards each other, half each; boxes placed by
  this race's own readings stay put; a moved box keeps 15 m from other teams' boxes (Melbourne 2025's
  readings put them 16-19 m apart), or no nearer than before. Cars held up in the lane (over 1.2 times
  the race's usual time driving between the lines: Monaco 2026 at 2:08-2:10, Williams 41 s from box to
  exit line) are left out.
- Other measures, four solved races (the other 104 have no solved windows): `compare_solvers`
  identical (faulty stops, flying cars, edge jumps); all 118 timed stays still stand still; agreement
  jumps 30, backwards 0, off track 3, vanished 6, crossings unchanged; disagreeing pairs over 2 m 137 to
  140 and hiding 361 to 362, all Monaco 2026 at 78:00-78:04 (Piastri passes the stopped Hamilton, who
  pulls away level with him; Leclerc stacked behind Hamilton). So the agreement's known counts (175,
  361) are now exceeded by 3 and 1 over all races: not met, limits left as they were.
- Tried and dropped: bounds only on the car ahead, split evenly (Monaco tower 22 to 63); bounds both
  ways, every box movable (Melbourne's reading-placed boxes moved up to 31 m, 3 more jumps); without
  the box spacing (Williams moved 3 m behind Racing Bulls, Sainz and Lawson hidden at Shanghai 15:21).
- Test: `src/solver/mapTower.test.ts`, Russell and Hamilton 16:33-16:55 (fails on the old box places).

## 2026-11-30: the map and the timing tower never disagree (`?solver=new` only)

- Report (Soham, Shanghai 2026 at 16:48): Ocon drawn ahead of Colapinto though they never swap; Colapinto
  above Gasly while passing him in the pit lane; Hamilton and Russell stacked in the lane. Decision:
  where the feed contradicts official timing, timing wins for map and tower; a car drawn away from its
  reading is see-through. The older drawing (no switch) is unchanged.
- Rule: for racing cars, the tower order equals the drawn order along the lap or lane every quarter
  second; a pair counts as disagreeing when the map draws the lower car more than 2 m ahead (under a
  pixel at the 900 px map, 2-2.5 m a pixel). No two pit lane cars drawn within 6 px (a dot's radius).
- Measure: `npm run agreement` (`scripts/map_tower_agreement.ts`, `scripts/mapTowerCheck.ts`), all 108
  races, lights out to the last frame before the flag; same harness for every column. Tagged =
  `before-map-tower-rule` with `?solver=new`.

  | All 108 races | Older drawing | Tagged solver | Now |
  | --- | --- | --- | --- |
  | Pairs disagreeing > 2 m (> 25 m) | 557,380 (410,201) | 566,683 (417,736) | 190 (8) |
  | Pit lane cars hiding one another (solved windows) | - | 1,308 | 361 |
  | Jumps / backwards / off track / vanished | 11,069 / 7,533 / 174,420 / 10,616 | 10,738 / 7,533 / 174,817 / 10,568 | 3,972 / 155 / 531 / 4,731 |
  | Late pit crossings / late crossings / wrong at line / stepped back | 4 / 228 / 1,134 / 0 | same | 4 / 230 / 1,098 / 0 |

  Shanghai 2026: disagreeing pairs 3,435 (older) and 3,967 (tagged) to 0; hiding 108 to 0; faults
  174/66/220/0 to 0/0/3/0.
- Changes: `src/solver/sharedPlace.ts` gives each car one progress, read by the tower and drawn by the
  map: its readings' progress (the progress chain left unpinned), moved in time by at most 0.1 s a
  second to cross the line at the official time, no faster than the solver's 370 km/h (a skip in the
  readings is spread), drawn beside the track where its reading runs; in a solved pit window, the
  solver's place, held at the line until the official crossing (Monaco 2026's boxes sit metres either
  side of it); see-through over 10 m from its reading. `trackView.ts`: draws it; pit lane cars a dot
  apart go side by side front to back (a queue alternates); hand-overs to the current chain blend over
  2 s when the two are within 50 m. Outline spikes that double back (Paul Ricard) are drawn straight.
- Exceptions, left to the current chain's drawing: grid order for 15 s after lights out, a pit-lane
  starter until 3 s after release, stops the solver hasn't drawn (pit windows exist for four trial
  races only), each car after its flag, a car dropped to its official laps after the flag
  (disqualified: Shanghai 2025). Retired, parked and garaged cars are out of the comparison; lapped
  cars are compared by place on track.
- Left: 159 driver-races have a few more jumps or backward steps than tagged (167 and 21 in all, against
  610 and 241 driver-races better; Baku 2024 the most); 190 disagreeing pairs (Monaco 2026 78: the
  tower held at the line while the map shows the lane; São Paulo 2021 48 at pit entry; the rest at
  hand-over blends); 361 hiding quarter seconds, mostly safety car queues at the lane's ends
  (Melbourne 2025 216, São Paulo 2021 139 before the drawn lane starts); 2 more late crossings.
- Tried and dropped: each pair of pit lane cars judged alone (three in a queue all moved out
  together); spreading a lap recount like a skip (a car a lap and a half ahead at Mexico City 2026); a
  blend at every hand-over (cut across the infield where the two drawings are far apart: worst 1.5 km).
- Tests: `src/solver/mapTower.test.ts` (Ocon/Colapinto 16:30-16:45, Lawson/Verstappen around 16:49,
  Colapinto/Gasly 16:43-16:52, Hamilton/Russell 16:46-16:50); all four fail on the tagged drawing.
- Review follow-up, takeovers. Rule: within 2.5 s of a change of who draws a car (current chain,
  shared place, solved window) the new drawing has no more jumps (> 30 m a quarter second) or backward
  steps (> 3 m along the drawn track, pit lane excepted) than the older drawing over the same seconds.
  Report: Hamilton and Ocon (pit-lane starters, Baku 2024) went about 110 m back at 0:16; the
  agreement harness missed it (backward steps aren't counted within 15 s of a stop, and the pit-lane
  start is one). Cause: the shared progress was the progress timeline's catch-up from behind the grid,
  not the readings; the same at every car's start (Verstappen 128 m back at 0:15, Monaco 2021).
  Change: from lights out (a pit-lane starter from its release) the shared progress is the readings
  until the timeline meets them. All 108 races, 9,621 takeovers: faulty 207 to 165, extra jumps 163
  to 118, backward steps 116 to 75; agreement: disagreeing pairs 190 to 175, jumps 3,972 to 3,927,
  backwards 155 to 149, the rest unchanged (crossings 230 late, 1,098 wrong at line, as before). Two
  driver-races worse by one (Las Vegas 2025 Tsunoda a backward step, Spa 2025 Piastri an off-track
  quarter second), not located. Test: Baku 2024 in `mapTower.test.ts` (fails without the change).
- Tried and dropped (takeovers): blending on the shared side only (faulty takeovers 165 to 52, but
  disagreeing pairs 175 to 535 and vanished 4,731 to 5,103); the readings also after each stop the
  chain draws (Budapest 2026 13 to 36 faulty takeovers: frozen feeds after the lane). Left: 165 faulty
  takeovers, mostly into stops the chain draws, where the blend crosses the 50 m switch.
- Review follow-up, Shanghai 2026 Hamilton/Russell 16:38.5-16:52.5: not fixed. Rule measured: two cars
  in the lane keep their entry order until the first stops, and their exit order from when the last
  leaves its box. Solved races: 7,426 pair-quarter-seconds, tower wrong 103, map wrong (> 2 m) 216
  (Shanghai 46 and 40). The box times (Russell stopped 16:39.6-16:42.9, Hamilton 16:42.9-16:45.4; lane
  lines 16:31.9/16:33.1 in, 16:55.2/16:55.4 out) put Hamilton's box about 45 m past Russell's, so
  Hamilton passed the stationary Russell (16:39.6 to 16:45.4); "Russell ahead throughout" contradicts
  them. After 16:45.4 Russell should lead, but the solver places the boxes 60 m apart, so Hamilton
  stays ahead to 16:52.5. The cause is the solver's box places (`anchors.ts`, no cross-team check), not
  the shared place; needs Soham's decision and a solver change and re-bake. (Done: entry above.)

## 2026-11-29: cars cutting corners, and cars missing at a silent start

- Reports (Soham): Gasly and Ocon cutting corners; Shanghai 2026 cars vanishing at lights out.
  Finish line: Soham sees Shanghai fixed and an independent checker finds neither this nor new faults.
- Rule: where the feed's readings are on the track, a drawn place is on the track.
- Causes: readings skip 170-310 m between half seconds and were joined by straight lines (frame
  blend, 1-2-1 smoothing, retimed laps); the winner was thrown half a lap at the flag; Shanghai's
  feed is silent 3-7 s from the start and nothing stood in after lights out.
- Changes: `blendOnTrack` (also for the smoothing) follows the track, or jumps end to end beyond
  600 m; off-track retimed frames are drawn at their lap place (`drawnOnTrack`, drawing only);
  smoothing stops once a car has finished; `projectStartBlackouts` drives silent cars from their
  grid slots to their first readings, writing over nothing, shown see-through.
- Corner-cutting samples over all 108 races: 29,752 to 215 (own measure; the last retimed-lap change
  came after it). Independent checker (Opus): 28,355 to 131, all also present before; Shanghai's
  remaining 36 are 8-12 m at one hairpin and none at the app's map size.
- Tried and dropped: retiming along the track in the cleaned data (shifted tower order and overtake
  counts, new off-track cars at Budapest 2026); requiring "trusted" first readings (overwrote data);
  filling every start gap (other races' gaps come from our own start clean-up and jumped when filled).
- The checker's second round found Russell (Bahrain 2025) freezing, jumping 212 m and running
  backwards; fixed by the lap-place drawing, spot-checked, not re-run by the checker.
- Open: jumps over 600 m where the app drew a line across the infield (59 in the checker's count);
  2026-16 projects Lawson 1.8 m ahead of Gasly; other races' cars missing at the start (29 races);
  the start projection changes overtake counts in Shanghai and 2026-16. Test: `src/onTrack.test.ts`.

## 2026-11-29: timing tower short of official pit lane line crossings

- Report (Soham): Shanghai 2026 at 16:47, the tower read ANT HAM GAS RUS COL LEC against the order on
  track. Official line crossings give ANT RUS HAM LEC GAS COL. Unfrozen for this fix.
- Rule: 3 s after an official line crossing, a car's progress shows it, and never steps back.
- Cause: a feed silent in the pit lane for over 30 s (the longest gap bridged) left progress at the
  exit still short of the line, so `evenOutPitStops` dropped the official crossing. Separately, a
  crossing landing exactly on a frame was never written, which the first change exposed (2 backwards
  steps, 2026 round 11).
- Over all 108 races, before to after: pit lane crossings late 45 to 4, all late crossings 270 to 229,
  early 15 to 14, backwards frames 20 to 0, jumps over 0.1 lap 7 to 7, wrong tower order as a car
  crosses the line 1192 to 1134; 52 drivers better, none worse.
- Test: `src/pitCrossings.test.ts` (fails without the fix).
- Independent review (Opus): keep with changes. Fixed: the search took the first crossing in the
  window rather than the one not yet reached; it could run past the flag; it borrowed the 30 s gap
  constant (now `PIT_REJOIN_SEARCH_SECONDS`; the 4 left late are silent longer). Partly answered: a
  car could be shown ahead after rejoining, since the stretch past the line is a straight line; the
  order-at-line count found no driver worse, but nothing can measure it mid-lap. Not fixed (judged
  harmless): two stops within 30 s overlap. The test's late-crossing gate checks the point the fix
  inserts, so the order-at-line gate was added.
- Open: 225 late crossings out on track (170 with position data present at the time and still late
  15 s after); cause not looked into.

## 2026-11-28 Pit entry and exit fixes of 9-11 November: treated as not solved

- Report (Soham): the current smoothing is not correct and artificially speeds up cars leaving the pit
  lane; assume the last major pit entry and exit fix solved nothing.
- The entries of 2026-11-10 and 2026-11-11 below no longer count as proof: their check allows 10 m of
  extra movement per quarter second, compares with already cleaned readings and skips the app's display
  smoothing. No code changed (data layer frozen). Plan: `docs/pit-core-rewrite.md`.

## 2026-11-14 Older races: no driver flags, no retirement reasons

- Reported (Soham): older races are missing retirement reasons and racer flags. Family: data coverage differs by season.
- Baseline over all 108 races: 16 driver codes without a flag (9 of 21 drivers in 2021, 8 of 22 in 2022, 6 of 24 in 2024, 2 of 21 in 2025, 3 of 25 in 2026); 81 of 108 races failed the new every-season retirement-reason check (2021: all, 2022: all, 2024: 18, 2025: 20).
- Changes: flags list completed (`src/flags.ts`), checked on every race by `src/flags.test.ts`; reasons from each race's Wikipedia classification (`scripts/fetch_retirement_reasons.mjs`); results written "+1 Lap" in 2021-22 (291 of them) are now "Lapped" (`src/resultStatuses.ts`), which removed most of the missing reasons because those cars were never retirements.
- After: flags test passes on all 108 races; retirement check passes on all 108; full suite 34 failing (was 38): 2026 round 17 order now passes.
- Found on the way: lapped finishers and classified retirements on the same lap were ordered by crossing order, not the official classification; lapped finishers now settle by the official classification (3 new 2021 order failures fixed, 1 old one too).
- Tried and dropped: Jolpica's status field (says only "Retired" for 2024-25).
- Open: older crash and collision text is the classification's single word, not Zandvoort-level detail; Mazepin is shown with the Russian flag (his nationality; teams ran him under a neutral flag in 2022).

## 2026-11-11 Lane completion reverted; a car can't slide sideways while stopped

- Reports (Soham): Hamilton's lap 15 entry in the wrong place and the lane drawn elsewhere (Sao Paulo 2026); Sainz stopped before moving across lanes.
- Findings: every other Sao Paulo 2026 stop first meets the lane 0.038-0.049 of a lap before the line; Hamilton's feed keeps him on the main track until 0.024, about 75 m later, so the feed itself puts his entry elsewhere (open: whether to trust it). My lane completion started the drawn lane 80 m before where any car enters and copied a doubling-back 2021 lane into 2026 (the kite): reverted. I had also said 2024/2025's raw lanes contain loops: wrong, only 2021's does.
- New rule (Sainz): over any second a drawn car moves at most 3 m when the real car moved under 1 m. Baseline: 14 races failing (35 slides, all in the move onto the lane, which ran on time so a waiting car slid sideways; Baku 2026 10 races' worth).
- Change kept: the move onto and off the lane follows the distance the car has travelled since the timing entry/exit, not time. After: 3 races, 4 glitches (Melbourne 2022 and Silverstone 2021: feed jumps of 47 and 87 m in a quarter second; Sao Paulo 2021: its raw lane doubles back so a stopped car's nearest lane point flips). Stalls: 0.
- Tried and dropped: capping the distance by time (a waiting car's move crept up; slides came back at Baku).

## 2026-11-10 Pit lane stops (stall and jump check, strict one-step rule)

- Rule: in every quarter second of a stop (15 s either side), a drawn car moves at least 50% as far as
  the car did (when it moved more than 2 m) and at most 10 m further.
- Baseline with the strict rule (previous window hid it): 13 races failing, about 150 stalls, most
  between 25% and 50% of real speed, at the pit exit (Spa 2022, 2024, 2025, 2026, Madrid, Las Vegas,
  Baku 2024, 2026).
- Changes kept: bake evens readings along the lane; the lane's offset from the track changes at most
  35% of a lane step; the move lasts 0.4 s per metre of gap (3 to 8 s); the last second of a stop is
  placed on the last 15% of the timed lane; short lanes completed from other seasons.
- After: 1 glitch left over all races (2021 Le Castellet, 46%, a 64 m jump in the feed itself).
  Sao Paulo 2026: all drivers' stops 0 stalls, 0 jumps, 0 skipped frames.
- Tried and dropped: a 5 s blend everywhere (worse at Spa); smoothing the drawn lane by 10 points
  (worse at Baku); placing cars by distance along the drawn lane (broke 2021 Sao Paulo, noisy
  projection); counting every reading inside the timed stop as on the lane (worse at Spa 2022).
- Independent review: the check still skips frames with no drawn position and the length check is
  circular once the bake completes lanes. Open.

## 2026-11-28: pit solver step 1 (behind a switch)

- Rule: in a pit window, a car never goes backwards, never jumps, keeps the limit between the lines,
  stands still in its box and meets the current chain at the window's ends.
- Measured on four trial races: faulty stops 237 to 76 of 250, flying car failures 58 to 5. One window
  edge jump (Melbourne 2025) and nine Monaco stops left to the current chain. Tables:
  `pit-solver-step1.md`.
- Two attempts kept: draw the pit lane from the solver's cleaned lane (São Paulo's trace doubled back);
  leave a window to the current chain when it can't join without a jump.

## 2026-11-28: pit solver, cars pausing at pit entry

- Rule: a car does not drop under 30 km/h away from its box (without box times, outside the lines).
- Near-stops on the four trial races 45 to 9 of 241 (Shanghai 15 to 0); faulty stops 76 to 67 of 250;
  flying car failures and window edge jumps unchanged; suite: 95 known failures, none new.
- Applied: readings over 30 m off the path no longer pull; a cost under 30 km/h. Dropped: a speed
  preference easing down to the limit before the line (no gain). Test: `src/solver/shanghai.test.ts`.
- The harness's setup timed out inside the full suite, which hid its eight known failures as "now
  passing"; its limit is now 300 s.

## 2026-12-01 Trim the dead time before the real start (src/trimStart.ts, run in scripts/bake.ts)

- Symptom (rule over all 108 races): the field is at rest for 5+ minutes before lap 1 ends, with no RED/SC/VSC over the stand. Baseline: 1 race, 2021-round-10 (Silverstone: lap 1 recorded 7-2382 s; cars still 90-2052 s, formation lap, grid rest 2235-2252, launch about 2253 s). Red-flag stands (Imola, Jeddah, Monaco, Budapest, Suzuka, Zandvoort, Sao Paulo) and Monza/Mexico City 2026 (stand starts after lap 1, lap 1 normal) are not matched.
- Rule: first at-rest run (75% of cars under 1 m in 2 s) of 300+ s that starts before lap 1 ends and overlaps no RED/SC/VSC; true lights out = end of the last 6+ s grid rest after the formation lap. The file is cut to 7 s before it and every time is shifted (frames, laps, stops, race control, track status, weather, raceFinish, lightsOut).
- After: only 2021-round-10 changed (sha256 of all 108 baked files compared before/after). Lap 1 7-134 s, first flag 56 s after lights out, frames 18961 to 14464. No limit moved. Test: src/trimStart.test.ts.
- Verstappen's early DNF: the stand-still made him "stopped" in the conditions; after the cut his retirement is after the lap 1 crash.
- 2026-12-03: trim switched off and removed (src/trimStart.ts, its test). The trim broke three 2021-round-10 checks. One more attempt (launch stepped to first movement, track.startLine redrawn at pole's real grid slot) passed both [start] checks but [pitlane] still failed ("VET +10 m at 4051 s"). The race is as before; the 34 minute wait is a known limitation.
