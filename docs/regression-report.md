# Regression report (2026-11-14 23:54 UTC)

One row per reported bug: what the guard ran and what it found.

| Bug | Reported | Tests run | Failed | Result |
| --- | --- | --- | --- | --- |
| panels-replace-each-other | 2026-11-10 | 6 | 0 | pass |
| hamilton-lap15-lane-path | 2026-11-10 | 1 | 0 | pass |
| pit-stop-stall-jump-slide-every-race | 2026-11-10 | 108 | 3 | FAIL |
| pit-lane-starters-on-the-lane | 2026-10 | 107 | 1 | FAIL |
| retired-car-bottas-standard | 2026-10-22 | 5 | 0 | pass |
| crash-message-zandvoort | 2026-10-24 | 2 | 0 | pass |
| stationary-time-only | 2026-10-14 | 2 | 0 | pass |
| deploy-never-publishes-f1tv-races | 2026-11-10 | 5 | 0 | pass |
| driver-flags-all-seasons | 2026-11-14 | 1 | 0 | pass |
| retirement-reasons-all-seasons | 2026-11-14 | 108 | 0 | pass |
| lapped-finishers-not-retirements | 2026-11-14 | 2 | 0 | pass |

## panels-replace-each-other

Bug: With the Circle of Doom or Results open, the Starting grid button only toggled and showed nothing; Results stayed on top of the grid and circle.

Checked: src/panels.test.ts: 6 tests, 0 failed.

## hamilton-lap15-lane-path

Bug: Hamilton's lap 15 stop at Sao Paulo 2026 overshot the entry, jumped onto the lane, went back and forth, missed the bend and jumped at the rejoin.

Checked: src/trackView.test.ts (tests matching "Hamilton"): 1 tests, 0 failed.

## pit-stop-stall-jump-slide-every-race

Bug: Drawn pit stops stall, jump, or slide sideways while stopped (Sainz), on any race. Rule: every quarter second a drawn car moves at least half as far as the real car and at most 10 m more, and under 3 m a second when the real car moved under 1 m.

Checked: src/scrutineering2021.test.ts, src/scrutineering2022.test.ts, src/scrutineering2024.test.ts, src/scrutineering2025.test.ts, src/scrutineering2026.test.ts (tests matching "draws every pit stop"): 108 tests, 3 failed.

- Scrutineering 2021-round-10.json (Silverstone) > [pitlane] draws every pit stop into, along and out of the pit lane without a jump or a stall (Hamilton, Albon, Sao Paulo 2026): AssertionError: 2021 Silverstone: expected [ 'VET +10 m at 6301 s' ] to deeply equal []
- Scrutineering 2021-round-19.json (São Paulo) > [pitlane] draws every pit stop into, along and out of the pit lane without a jump or a stall (Hamilton, Albon, Sao Paulo 2026): AssertionError: 2021 São Paulo: expected [ …(2) ] to deeply equal []
- Scrutineering 2022-round-03.json (Melbourne) > [pitlane] draws every pit stop into, along and out of the pit lane without a jump or a stall (Hamilton, Albon, Sao Paulo 2026): AssertionError: 2022 Melbourne: expected [ 'PER +17 m at 1887 s' ] to deeply equal []

## pit-lane-starters-on-the-lane

Bug: Cars starting from the pit lane are drawn on the track, not inside the lane (Spa 2022).

Checked: src/trackView.test.ts (tests matching "pit-lane starters inside the pit lane"): 107 tests, 1 failed.

- sector labels > draws pit-lane starters inside the pit lane, not on the track (2022-round-14.json): AssertionError: TSU: expected -4.745903497473918 to be greater than 0

## retired-car-bottas-standard

Bug: Retired cars fade only at their final stop, stay put until race control clears them, then go to the pit box (Bottas at Sepang).

Checked: src/retirements.test.ts, src/incidentNoise.test.ts (tests matching "Bottas|retire"): 5 tests, 0 failed.

## crash-message-zandvoort

Bug: Crash messages say what happened, where, which lap and what it caused (Verstappen at Zandvoort).

Checked: src/incidentNoise.test.ts (tests matching "Zandvoort"): 2 tests, 0 failed.

## stationary-time-only

Bug: Pit stops show the stationary time only, never the lane time.

Checked: src/replayData.test.ts (tests matching "stop time|stationary"): 2 tests, 0 failed.

## deploy-never-publishes-f1tv-races

Bug: Races exported through the F1 TV login must never be published or listed.

Checked: src/deployGuard.test.ts: 5 tests, 0 failed.

## driver-flags-all-seasons

Bug: Older races showed no flag for many drivers (9 of 21 in 2021): the country list covered only the 2026 grid.

Checked: src/flags.test.ts: 1 tests, 0 failed.

## retirement-reasons-all-seasons

Bug: Older races gave no reason for most retirements (81 of 108 races): reasons existed only for 2026.

Checked: src/scrutineering2021.test.ts, src/scrutineering2022.test.ts, src/scrutineering2024.test.ts, src/scrutineering2025.test.ts, src/scrutineering2026.test.ts (tests matching "somewhere sensible, with a reason"): 108 tests, 0 failed.

## lapped-finishers-not-retirements

Bug: Lapped finishers written as '+1 Lap' in 2021-22 were treated as retirements.

Checked: src/resultStatuses.test.ts: 2 tests, 0 failed.
