# Car position solver: architecture and solving protocol (2026-11-28)

Design for the method adopted in `pit-core-rewrite.md`. **Step 1 is built behind a switch (results:
`pit-solver-step1.md`; not tried by Soham); later steps stay frozen.** Built differently from below:
the path is one line per track (track, lane, track) rather than a graph. Since 2026-12-01 it is on by
default, stop by stop where it measures no worse (`npm run bake:solver` writes `public/solved/`;
`?solver=old` shows the old drawing; `fix-log.md`).

## Goal

One number per car over time, its distance `s(t)` along the track and pit lane. Everything drawn comes
from it, so a car that has not moved forward cannot move sideways, and nothing smooths it afterwards.

## Parts

| Part | File (new) | In | Out |
|---|---|---|---|
| Route graph | `src/solver/routeGraph.ts` | track outline, pit lane readings from every season at the track | a loop plus a pit branch from entry to exit; `pointAt(branch, s)`, `project(point)` |
| Observations | `src/solver/observations.ts` | exported `x`, `y` per 0.5 s frame (not the cleaned ones) | per frame: candidate `(branch, s)`, weight; repeated and missing readings marked |
| Anchors | `src/solver/anchors.ts` | lap start and end times, pit entry and exit, box in and out, grid slot, retirement | fixed `(time, branch, s)` points, with a tolerance each |
| Estimator | `src/solver/estimate.ts` | observations, anchors, limits | `s(t)`, branch and status per frame |
| Entry point | `src/solver/solveRace.ts` | a race as exported | positions in the app's existing shape, plus a run report |
| Harness | `src/faultHarness.ts` | a clean made-up or lap-smoothed trajectory | the same trajectory damaged by each fault family, and the error after solving |

Frame status: `used`, `downweighted`, `rejected`, `bridged`, `anchored`. The run report counts them per
car and race.

## Estimator

- Between two anchors, choose the path of `s` that fits the readings best (dynamic programming on a grid
  of `s`, searched only near the anchor-to-anchor interpolation so a race solves in seconds at bake).
- Hard rules: `s` never decreases; speed within the car's maximum on track and the pit lane limit around
  the box (`pitSpeedLimits.ts`); stationary between box in and box out; anchors met within tolerance.
- Soft rules: readings pull `s` with a robust loss, so one bad reading is outvoted; acceleration changes
  cost a little.
- The branch (track or pit lane) comes from the timing's pit entry and exit, never from which line a
  reading is nearer.
- No constant or exception keyed on a driver, race or track.

## Switching over

- `npm run bake -- --solver new` writes `public/baked-new/`; the app reads it only with `?solver=new` in a
  local build. The current chain and `public/baked/` stay as they are.
- When the new solver wins on every measure below, it becomes the default and the replaced code is
  deleted in one commit: the retiming and pit lane smoothing passes, `smoothDisplayPositions`, and the lane
  shift, blend and exit window in `trackView.ts`. Tag `before-pit-rewrite` restores the old app.

## Measures (both solvers, every race)

| Measure | Today | To switch |
|---|---|---|
| Flying car test (`scrutineering -- --only flying`) | 53 of 108 races fail; 159 stops too fast, 32 jump | no race worse; target none failing |
| Jumps over 30 m in a quarter second | 8,285 | cut clearly in the trial; target none |
| Other Scrutineering checks | known failures only | no new failure; no limit moved |
| Harness error per fault family | not measured | stated per family, then not worse |
| Soham watching the trial races | not tried | says they look right |

## Test cases

`edge-cases.md` (from `npm run edge-cases`) is the basis for solver tests: real examples by phase, fault
and likely cause, and how to damage a clean pass to make new ones. Re-run it after each change and
compare the counts. Use it whenever a step needs cases.

First scan: 2,565 of 3,676 stops have a fault; 1,690 without the app's display smoothing
(`EDGE_NO_SMOOTHING=1`). Jumps while rejoining go from 654 stops without it to 1,655 with it, at pit exit
from 253 to 918, at entry from 233 to 521. `smoothDisplayPositions` moves a car to its timing progress as
it leaves the lane, far ahead of readings that are moving normally (Spielberg 2026, Alonso, 3,802.6 s).

## Solving protocol

Applies on top of `fix-protocol.md` and `scrutineering.md`.

1. State the fault as a rule over every race and driver, in numbers.
2. Measure it on all races before changing anything; save the table in `fix-log.md`.
3. Break the drawing on purpose and see the check fail.
4. Reproduce the fault in the harness with a known answer.
5. Make one change at the model or the data, then measure all races and the harness again. Keep it only if
   the total improves and no race or driver gets worse; otherwise revert it and log the attempt.
6. Never move a limit or tolerance to pass a check. A changed limit needs a measurement of all races and
   Soham's yes.
7. Two attempts in a row without improvement, or a step over its upper estimate of hours: stop and ask.
8. Fresh session per step, reading this file, the step's files and the latest `fix-log.md` entry.
9. Models: estimator and hard faults Opus max; building parts Sonnet medium; tests Sonnet low; review
   before switching Opus high, with no earlier context.

## Steps and done conditions

| Step | Build | Done when |
|---|---|---|
| 1 | Harness; route graph and estimator in their smallest form for the pit window on the trial races | harness table for old and new, by phase; trial races show clearly fewer jumps and flying cars in the window; no jump at the window edges |
| 2 | Route graph for every track, pit branch included | every track's branch passes the pit lane checks |
| 3 | Full estimator: all anchors, starts, red flags, garage stops, retirements | all races measured; no race worse |
| 4 | Switch over, delete replaced code, review | the "To switch" column holds |

## Soham's decisions (2026-11-28)

| Question | Decision |
|---|---|
| Timing and readings disagree | Official timing wins: lap, pit entry, box and exit times are fixed; readings only shape the path between them |
| Missing or rejected readings | Draw the car faded; if it works well, consider drawing it normally later |
| Focus | The pit sequence only: about to enter, pit entry, travel in, box, travel out, leaving, just left. Open track jumps come later |
| Scope | Step 1 only, then check back. This unfreezes the position and pit lane code for step 1 |

## What the pit focus changes

- The new solver covers each stop from 15 s before pit entry to 15 s after pit exit. Outside that, the
  current chain keeps drawing; the two must meet with no jump at either end of the window (a measure).
- Anchors: pit entry, box in, box out, pit exit, and the car's current position at both window edges.
- Phases reported separately in the run report and the harness: approach, entry, travel in, box, travel
  out, exit, rejoin.
- Added measures for the window, all races, both solvers: jumps over 30 m in a quarter second, speed over
  the limit by the box (flying car test), and any jump at the window edges.
- Trial races (Soham, 2026-11-28): São Paulo 2021 and Melbourne 2025 (position readings, many pit
  faults), Monaco and Shanghai 2026 (almost no readings in the pit lane).
- A retired car is already drawn faded (the Bottas at Sepang standard), so an estimated car's fade must
  look different from a retired one. Show Soham both before settling it.

## One pipeline, a few large rules (Soham, 2026-12-01)

Aim: stop patching layers. A race goes through four stages and each does one job.

1. **Import:** the raw feed and the official timing, written down as they are (`public/data`).
2. **Bake:** one pass that cleans the data and cuts what is not the race (dead time before the real start). It decides nothing about where a car is.
3. **Solve:** one estimator gives every car one place for every moment of the whole race. The map and the tower both read it.
4. **Show:** draws and lists exactly what the solver says. No second drawing logic.

The large rules the solver must keep (each is checked on all 108 races, in numbers, by `npm run agreement` and the pit measures):

| # | Rule |
|---|---|
| R1 | Official timing is fixed: line crossings, pit lane in and out, box times, lap ends are never moved. |
| R2 | The feed only shapes the path between those fixed points. A reading that contradicts timing is dropped and the car is drawn see-through. |
| R3 | A car stays on the drawn track or the pit lane (no corner cutting). |
| R4 | A car never goes backwards, never jumps (over 30 m in a quarter second), never exceeds its speed limit, and stands still only in its box, under a red flag, or when retired. |
| R5 | The tower order is the drawn order. A pass in the pit lane or on the track changes it, and nothing else does. |
| R6 | Safety Car, VSC and red flag change the allowed speeds, never the rules. |

How faults are handled:
- A fault is first named as the rule it breaks. The fix is in the rule's implementation, the import or the bake. Nothing is added after the solver.
- A needed exception goes in the table below with a count. The count may only fall.
- When the solver covers every stop, the older chain, the display smoothing and the old drawing are deleted in one commit (step 4 above). Until then each is a listed exception.

| Exception today (2026-12-01) | Size |
|---|---|
| Stops the solver does not keep, drawn by the old drawing | 1,731 of 3,711 stops, 17 whole races (evening) |
| Grid order for the first 15 s after lights out | every race |
| Pit lane starters until released | every race with one |
| Red flag pit entries and exits (dropped as stops at import) | 230 waits in 12 races (keeping them was tried and reverted; 2026-12-05: the field queues nose to tail at the exit, closer than the hiding limit, so not built: `fix-log.md`) |
| Long garage sits: dropped at import, added back from readings at bake (`garageStops.ts`); since the evening the solver gets them | 3 sits in 2 races |
| Each car after its flag | every race |
