# Pit lane and car position solver: adopted method (2026-11-28)

**Adopted by Soham on 2026-11-28. Step 1 unfrozen and built the same day (`pit-solver-step1.md`).** The pit sequence comes
first (`pit-core-architecture.md`, Soham's decisions); the rest of the data layer stays frozen.

## Method

- Rewrite only the position and pit lane core (about 1,400 of the 3,900 lines around it), not the whole
  Replay. Tower, panels, race rules and retirements stay.
- One estimate per car of its progress along the track and pit lane; everything drawn comes from it
  (`docs/data-modelling-proposal.md`, section 4). Official line crossings, pit entry and pit exit are
  fixed anchors.
- Build it beside the current code behind a switch and compare both on every race.
- A fresh session per step, reading only the files that step needs.

## Starting assumption (Soham, 2026-11-28)

The current smoothing is wrong: it artificially speeds cars up as they leave the pit lane. Assume the last
major pit entry and exit fix (9-11 November, built around Hamilton's São Paulo stops) solved nothing.

- Do not carry its lane blend, shift limits or pit lane reading smoothing into the new solver as a
  starting point, and do not count its passing check as proof.
- Why that check can pass while the screen is wrong: it allows a drawn car to move 10 m further than its
  readings every quarter second (144 km/h too fast); it compares against readings the clean-up has already
  changed; and no check runs the app's display smoothing step (`smoothDisplayPositions`).
- Step 1 therefore judges speed against truth the clean-up cannot alter (known answers in the harness,
  official pit entry and exit times) and runs the same steps as the app.
- Tried and not enough: peak speed from pit box to 2 s before pit exit is over 100 km/h on 64% of 3,243
  exits as drawn and 67% in the exported readings, so the 80 km/h limit over that span cannot by itself
  separate drawing faults from the feed or from acceleration past the limiter line.

## Flying car test: the pit lane speed limit (Soham, 2026-11-28)

- Rule: within 80 m of where a car stood in its box, no one-second stretch is drawn faster than that
  event's pit lane limit plus a tolerance (set by measuring all races).
- First measurement, 3,320 stops, 80 m zone: median drawn peak 81 km/h, so the measure is calibrated.
  Over the limit by more than 30 km/h: 232 stops in the exported readings, 174 after clean-up, 200 as
  drawn. Over twice the limit: 32, 19 and 41. 59 of 107 races have none over by 30 as drawn.
- Limits in use (`src/pitSpeedLimits.ts`), verified 2026-11-28 in the FIA Race Director's event or
  competition notes (latest version of each, from the [FIA decision documents](https://www.fia.com/documents/championships/fia-formula-one-world-championship-14/season/season-2025-2071) pages):

| Event | 60 km/h stated in the notes | No change stated (80) |
|---|---|---|
| Monaco | 2021, 2022, 2024, 2025, 2026 | |
| France (Paul Ricard) | 2021, 2022 | |
| Russia (Sochi) | 2021 | |
| Netherlands (Zandvoort) | 2021, 2022, 2024 | 2025, 2026 |
| Singapore | 2022, 2024 | 2025, 2026 |
| Australia | | 2022, 2024, 2025, 2026 |

- Not checked: every other event (80 assumed; the exported readings fit it) and 2023 (no races in the app).

## Steps

| Step | Work | Active hours (estimate) |
|---|---|---|
| 1 | Test harness with known answers, then a trial on the worst races (see below; Soham to confirm) | 3-6 |
| 2 | Pit lane geometry as a branch of the track | 2-4 |
| 3 | Position estimator | 6-12 |
| 4 | Switch over, check all races, independent review | 3-5 |

## Measured 2026-11-28

Jumps are a drawn car moving over 30 m in a quarter second. A first measurement skipped the app's
display smoothing step and overstated them (11,974); these figures include it. Not validated against a
deliberately broken car.

- All 107 races: 8,285 jumps, 5,722 on open track and 2,563 within 15 s of a pit stop. Typical race: 2
  and 23. Budapest 2026: 59 and 30, so it is not the worst.
- Worst open track: Jeddah 2025 (986), Melbourne 2025 (769), Jeddah 2022 (642). Worst near stops:
  Melbourne 2025 (92). Suggested trial: Jeddah 2025 and Melbourne 2025.
- Earlier versions, same 15 races of 2026 (open track / near stops): 14 October 1,349 / 329; 3 November,
  before the pit lane patches, 196 / 418; now 280 / 327. Returning to an earlier version is not worth it.
- Regression: Monza 2026 had 6 open track jumps on 3 November and has 87 now, with the same data.

## Stop rule

If the trial does not clearly cut the jumps without new test failures, drop the rewrite and keep
the current code. The rules in `docs/fix-protocol.md` apply throughout.
