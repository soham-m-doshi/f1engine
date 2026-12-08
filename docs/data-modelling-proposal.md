# Why we chain patch, and a way out (analysis, 2026-11-11)

Written for analysis only, as if starting before the pit lane work. Nothing here has been built, and
no earlier work is undone.

## 1. The process that produces chain patching

1. **Symptom first.** Soham sees something wrong on screen (Hamilton's entry, Sainz sliding, Zandvoort's
   crash text); one layer of the pipeline is changed to fix that picture. The cause is a family of faults,
   the fix is one instance of it.
2. **No ground truth.** A real race has no "correct" trajectory to compare with. Every check we have
   compares the drawing with data the cleaner already altered, so a check can agree with a fix while the
   screen is still wrong (the 1 s window hid about 150 stalls; NaN positions counted as zero failures;
   Hamilton "passed" with 5-7 visible problems).
3. **Layers, not a model.** About 13 correction steps run in a chain (`cleanReadings.ts` and what it calls),
   plus data logic living inside the drawing code (`trackView.ts`: the lane shift, the blend, the exit
   window). Each new fault adds a layer or a constant; layers interact (the lane completion fixed lane
   length and drew a kite; capping travel by time brought the slides back).
4. **Tuned constants.** Counted 2026-11-11: 51 in `trackView.ts`, 34 in `replayData.ts`, 17 in
   `scrutineeringChecks.ts`, 12 in `startReadings.ts`, 10 in `retimeLaps.ts`, 8 in `smoothing.ts`. Most were
   set by trying values on the race that was open. Few were set by measuring all races.
5. **The volume of it.** 85 commits, 23 of them fixes or clean-up since 2026-10-20, and 70 dated
   decision or problem entries in `PLAN.md` since 2026-10-11, in three weeks.

## 2. The data we receive (measured on all 108 exported races, 2026-11-11)

Position feed, sampled every 0.5 s in every race. Per-race shares across the 108 races:

| Measure | Median | 75th | 90th | Worst |
|---|---|---|---|---|
| Readings missing (null) | 0% | 0.03% | 3.8% | 46% (Monaco 2026), 25% (China 2026) |
| Reading identical to the one before | 7.9% | 11.7% | 22.5% | 71% (Suzuka 2022), 46% (Silverstone 2021) |
| Steps implying over 120 m/s, per driver | 1.7 | 3.8 | 13 | 2,176 (Monaco 2026, rebuilt from lap times), 462 (Budapest 2026), 77 (China 2026) |
| Sampled readings over 30 m from the track | 0% | 0.07% | 0.26% | 9.5% (Monaco 2022), 6.6% (Budapest 2026), 4.6% (2025 round 8) |
| Pit lane trace points | 121 | 135 | 155 | 81 to 237 |

Every race has at least one impossible step. By season, 2026 has the most dropouts and jumps (median 4.7
impossible steps per driver, against 0.5 to 1.8 in earlier seasons), and 2021-22 the most repeated readings.
Other sources disagree with the feed: the lap timing runs on a clock 19-23 s away from the positions
(Sepang 2026), and official timing is truth for order, gaps and laps. (A frozen-run measure I tried was
contaminated by parked cars, so it is left out.)

## 3. The kinds of patching so far

| Family | Examples | Patches |
|---|---|---|
| Dropout (no reading) | Shanghai start, Lawson, Monaco 2026 | `bridgeShortGaps`, placeholders, rebuilt from lap times |
| Stale feed that catches up | Budapest lap 13, Sainz frozen 20 s | `spreadFrozenCatchUps`, speed-trace placement |
| Clock disagreement (feed vs timing) | Sepang 19-23 s, Leclerc +3 laps | `retimeDistortedLaps`, `endLapsWhereTheNextStarts`, `pinToOfficialCrossings` |
| Impossible reading | grid placeholders, Suzuka figure-eight jumps, readings off track | `dropImpossibleStartReadings`, `dropSharedPlaceholders`, 400 km/h filter |
| Topology | Suzuka crossings, pit lane branch, a lane that doubles back (Yas, Sao Paulo 2021) | crossing detection, lane shift, exit window |
| Event states | pit-lane starters, retirements, garage stops, red flags | `markPitLaneStarters`, retirement rules, `addUnrecordedPitStops` |
| Drawing only | blend onto the lane, labels, tags | time blend, then distance blend |

Seven families. The same few faults (stale, jumping, missing, offset clock) recur in different places, and
each place got its own patch.

## 4. Proposal: one estimator, then draw from it

**Model each car as one number over time, not as x and y.** Put the track and each pit lane on a small
graph (the pit lane is a branch from the track's entry point to its exit point). For each car, estimate its
progress `s(t)` along that graph. Everything drawn is a function of `s`:

- **Position** = the graph's centre line at `s`, plus a sideways offset that is also a function of `s`
  (the lane eases away from the track and back over the distance along the branch).
- Because position and sideways offset both come from `s` alone, **a car that does not move forward cannot
  move sideways**: Sainz's slide, the time blend and the stalls at the merge cannot happen by construction.

**Estimate `s(t)` with one smoother** (a constrained least-squares or Kalman / Rauch-Tung-Striebel
smoother, or dynamic programming over a grid of `s`), using a handful of rules instead of 13 layers:

| Rule | Replaces |
|---|---|
| `s` never decreases; speed between 0 and the car's maximum (about 100 m/s) | frozen catch-ups, step-backs, impossible readings |
| Readings are noisy observations of `s`, with a robust loss so an outlier is down-weighted, not trusted | `dropImpossible...`, 400 km/h filter |
| Official line crossings, pit entry and exit times are hard anchors | `pinToOfficialCrossings`, `retimeDistortedLaps`, clock disagreement |
| A missing reading is just no observation: the smoother bridges it, with wider uncertainty | `bridgeShortGaps`, placeholders |
| Which branch the car is on (track or lane) comes from the timing's pit entry and exit, not from which one the reading is nearer to | the lane flipping, the doubled-back lane, entry guesses |

Outputs per car and race: `s(t)`, plus for every frame a status (used, down-weighted, rejected, bridged)
and a residual. Those become the run report Soham asked for (counts of dropped, retimed or invented
readings) for free.

## 5. How this becomes a scrutineering step

1. **Synthetic ground truth (the missing piece).** Take a smooth trajectory (a real car's smoothed lap, or a
   generated one with stops), then corrupt it with each family: frozen runs, jumps, dropouts, repeated
   readings, a 20 s clock offset, a doubled-back lane. Run the estimator and assert it recovers the true
   `s(t)` within a stated error. This tests the algorithm with known answers, per family, and it is the
   check that cannot agree with a wrong fix.
2. **Invariants checked on every race** (they hold by construction, so a failure means a bug in the
   model): `s` never decreases; speed within the maximum; anchors honoured within a tolerance; zero forward
   motion means zero drawn motion.
3. **Population thresholds, not hand-set limits.** Each race's residual summary (share of readings
   rejected, bridged, largest residual) is compared with the distribution over all 108 races; a race far
   above the median is flagged for a look. Limits come from the measured quantiles and are cited.
4. **Independent comparison stays.** The existing checks (order against official timing, gaps, points) remain
   as the independent test of the estimator's output.
5. **Ablation is built in.** Each rule (anchors, outlier loss, speed bound, bridging) can be switched off in a
   run; a rule whose removal changes nothing is dead and is deleted.
6. **Every bug report adds a synthetic case** (or a real race as a fixture) before the fix, so the catalogue
   in `docs/scrutineering.md` maps to tests that run on every change.

## 6. Cost and risk

- This replaces the cleaning chain and the lane logic in the drawing, so it is a rewrite of the data layer,
  not a patch: weeks of work, done race by race behind the existing checks.
- Real runs would be slower than the chain (a smoother per car per race, done once at bake time).
- It does not remove the need for judgement on special events (retirements, red flags): those stay as
  rules on top of `s(t)`, but they read one clean variable instead of raw readings.
- Start with step 5.1 (the synthetic fault harness): it measures how good the current chain is against
  known answers before any rewrite, and shows whether the estimator is worth building.
