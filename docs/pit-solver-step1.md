# Pit solver step 1: results (2026-11-28)

As of 2026-11-28 it was behind a switch. Since 2026-12-01 it is on by default, stop by stop where it
measures no worse (`fix-log.md`). **Not tried by Soham.** The solver's code has not had an independent
review.

## Run it

- `npm run bake:solver` (also run by `npm run dev` and `build`) writes `public/solved/`; `?solver=old`
  shows the old drawing.
- `npm run compare:solver`: the old drawing against the app's, on every race (`RACES=a,b` for some).
- `HARNESS_TABLE=1 npx vitest run src/faultHarness`: the known-answer table.
- Official pit line times: `solver-data/pit-lines.json`, written by `scripts/export_pit_lines.py` from
  the local timing cache (every box time matched). The exports' pit entry and exit are widened from
  the position feed, so they are not the official ones.

## Trial races, as drawn

| Race | Stops | Solved by the new one | Faulty stops, current to new | Flying car | Jump at a window edge (new) |
|---|---|---|---|---|---|
| São Paulo 2021 | 79 | 79 | 79 to 49 | 15 to 0 | 0 |
| Melbourne 2025 | 82 | 82 | 69 to 2 | 0 to 1 | 1 |
| Shanghai 2026 | 19 | 19 | 19 to 5 | 17 to 2 | 0 |
| Monaco 2026 | 70 | 61 | 70 to 11 | 26 to 2 | 0 |

| Phase and fault (stops, all trial races) | current | new |
|---|---|---|
| approach: jumps | 43 | 2 |
| entry: goes backwards | 57 | 0 |
| entry: jumps | 63 | 0 |
| travel in: goes backwards | 32 | 0 |
| travel in: jumps | 5 | 0 |
| travel in: stalls | 2 | 2 |
| travel in: too fast | 67 | 25 |
| box: moves while stopped | 40 | 9 |
| travel out: goes backwards | 4 | 0 |
| travel out: jumps | 2 | 0 |
| travel out: too fast | 90 | 48 |
| exit: goes backwards | 28 | 0 |
| exit: jumps | 91 | 2 |
| rejoin: jumps | 122 | 5 |
| rejoin: not drawn | 12 | 0 |
| lane: goes backwards | 41 | 0 |
| lane: jumps | 3 | 0 |
| lane: stalls | 2 | 0 |
| lane: too fast | 68 | 12 |

- Between the official lines, no solved stop is drawn too fast (today: 158 faults). The new solver's
  remaining "too fast" faults are all outside the lines, where a car may legally accelerate: the check
  uses the widened pit entry and exit. Changing the check needs Soham's yes.
- Nine Monaco stops (a queue around 7,700 s, probably a red flag) can't join the current chain's
  position at the window edges without a 1 km jump, so the current chain still draws them.
- Both trial races without pit lane readings lack them in the source: Shanghai 2026's raw feed repeats
  one stuck point (2,083 of 2,123 samples), Monaco 2026's is nearly empty. Baking is not the cause.

## Stopping at pit entry (Soham, 2026-11-28)

- Seen at Shanghai: cars paused where the pit entry leaves the track. Readings 50-60 m to the side ran
  ahead of the car, which then waited at the entry timing line for its official time.
- Cars slowing under 30 km/h more than 3 s before the box (or before pit entry without box times), of
  241 solved stops: 45 before; 46 with a gentler speed preference before the line (dropped); 38
  ignoring readings over 30 m off the path; 9 with that and a cost on driving under 30 km/h (applied).
  Shanghai 15 to 0.
- Risk: a real queue in the lane with no box time could be drawn creeping. One more Monaco stop shows a
  fault than before.

## Known answers (made-up pass)

All of these use the path and timed places exactly (kinder than real races). The eight bounds missed
are in `known-failures.json` as `pit-solver-step1`; none was loosened. The large worst errors are at
the window's ends: where the current chain's edge position is wrong the solver inherits it, and with
no data there it has nothing to go on. The current chain's smaller worst error with no readings comes
from not drawing the car (119 quarter seconds).

Faults are jumps / too fast by the box (passes) / backwards / not drawn (all but passes in quarter seconds).

| family | cases | old error m (median / worst) | old off path m | old faults | new error m (median / worst) | new off path m | new faults |
|---|---|---|---|---|---|---|---|
| clean | 1 | 0.1 / 24 | 17 | 0 / 0 / 0 / 0 | 0.2 / 1.2 | 0.0 | 0 / 0 / 0 / 0 |
| readings missing | 36 | 0.4 / 405 | 20 | 27 / 11 / 41 / 219 | 0.3 / 220 | 0.0 | 0 / 0 / 0 / 0 |
| readings frozen | 21 | 1.8 / 1703 | 247 | 37 / 5 / 27 / 0 | 0.3 / 361 | 0.0 | 0 / 0 / 0 / 0 |
| readings jump | 84 | 0.2 / 1687 | 456 | 137 / 10 / 103 / 0 | 0.2 / 61 | 0.0 | 0 / 0 / 0 / 0 |
| readings step back | 21 | 0.2 / 115 | 17 | 5 / 2 / 2 / 0 | 0.2 / 10 | 0.0 | 0 / 0 / 0 / 0 |
| readings away from the pit lane | 24 | 0.1 / 80 | 217 | 46 / 4 / 24 / 0 | 0.3 / 10 | 0.0 | 0 / 0 / 0 / 0 |
| readings too fast | 18 | 0.2 / 314 | 45 | 22 / 3 / 5 / 0 | 0.3 / 248 | 0.0 | 0 / 0 / 0 / 0 |
| display smoothing moved the car | 12 | 0.2 / 815 | 255 | 11 / 0 / 0 / 0 | 0.2 / 361 | 0.0 | 0 / 0 / 0 / 0 |
| timing shifted | 13 | 0.2 / 322 | 20 | 8 / 0 / 4 / 0 | 0.3 / 330 | 0.0 | 0 / 0 / 0 / 0 |
| no readings | 1 | 35 / 53 | 20 | 0 / 0 / 0 / 119 | 16 / 257 | 0.0 | 0 / 0 / 0 / 0 |

| family | phase | old error m (median / worst) | old off path m | old faults | new error m (median / worst) | new off path m | new faults |
|---|---|---|---|---|---|---|---|
| clean | approach | 0.2 / 11 | 5.8 | 0 / 0 / 0 / 0 | 0.2 / 1.1 | 0.0 | 0 / 0 / 0 / 0 |
| clean | entry | 1.6 / 24 | 17 | 0 / 0 / 0 / 0 | 0.4 / 1.2 | 0.0 | 0 / 0 / 0 / 0 |
| clean | travel in | 0.0 / 3.8 | 16 | 0 / 0 / 0 / 0 | 0.3 / 0.7 | 0.0 | 0 / 0 / 0 / 0 |
| clean | box | 0.3 / 1.6 | 16 | 0 / 0 / 0 / 0 | 0.3 / 0.3 | 0.0 | 0 / 0 / 0 / 0 |
| clean | travel out | 0.0 / 3.2 | 17 | 0 / 0 / 0 / 0 | 0.2 / 0.6 | 0.0 | 0 / 0 / 0 / 0 |
| clean | exit | 2.1 / 24 | 17 | 0 / 0 / 0 / 0 | 0.3 / 0.5 | 0.0 | 0 / 0 / 0 / 0 |
| clean | rejoin | 0.1 / 15 | 12 | 0 / 0 / 0 / 0 | 0.1 / 0.7 | 0.0 | 0 / 0 / 0 / 0 |
| readings missing | approach | 0.3 / 405 | 5.9 | 0 / 0 / 0 / 0 | 0.2 / 49 | 0.0 | 0 / 0 / 0 / 0 |
| readings missing | entry | 3.0 / 27 | 20 | 8 / 0 / 0 / 0 | 0.8 / 47 | 0.0 | 0 / 0 / 0 / 0 |
| readings missing | travel in | 0.6 / 32 | 17 | 5 / 8 / 0 / 0 | 0.4 / 8.8 | 0.0 | 0 / 0 / 0 / 0 |
| readings missing | box | 0.6 / 35 | 16 | 3 / 0 / 7 / 0 | 0.3 / 2.3 | 0.0 | 0 / 0 / 0 / 0 |
| readings missing | travel out | 0.0 / 53 | 18 | 8 / 3 / 29 / 0 | 0.3 / 10 | 0.0 | 0 / 0 / 0 / 0 |
| readings missing | exit | 6.6 / 35 | 20 | 3 / 0 / 5 / 0 | 0.3 / 19 | 0.0 | 0 / 0 / 0 / 0 |
| readings missing | rejoin | 0.2 / 17 | 13 | 0 / 0 / 0 / 219 | 0.1 / 220 | 0.0 | 0 / 0 / 0 / 0 |
| readings frozen | approach | 1.6 / 782 | 236 | 6 / 0 / 5 / 0 | 0.2 / 46 | 0.0 | 0 / 0 / 0 / 0 |
| readings frozen | entry | 4.4 / 1204 | 17 | 6 / 0 / 20 / 0 | 0.8 / 44 | 0.0 | 0 / 0 / 0 / 0 |
| readings frozen | travel in | 2.4 / 1596 | 231 | 4 / 3 / 1 / 0 | 0.4 / 17 | 0.0 | 0 / 0 / 0 / 0 |
| readings frozen | box | 0.6 / 1282 | 17 | 0 / 0 / 0 / 0 | 0.3 / 2.3 | 0.0 | 0 / 0 / 0 / 0 |
| readings frozen | travel out | 0.1 / 1703 | 247 | 4 / 2 / 1 / 0 | 0.4 / 23 | 0.0 | 0 / 0 / 0 / 0 |
| readings frozen | exit | 6.6 / 820 | 17 | 3 / 0 / 0 / 0 | 0.4 / 19 | 0.0 | 0 / 0 / 0 / 0 |
| readings frozen | rejoin | 2.0 / 787 | 200 | 14 / 0 / 0 / 0 | 0.4 / 361 | 0.0 | 0 / 0 / 0 / 0 |
| readings jump | approach | 0.2 / 262 | 243 | 5 / 0 / 1 / 0 | 0.2 / 61 | 0.0 | 0 / 0 / 0 / 0 |
| readings jump | entry | 1.6 / 1490 | 266 | 26 / 0 / 16 / 0 | 0.4 / 5.6 | 0.0 | 0 / 0 / 0 / 0 |
| readings jump | travel in | 0.0 / 1643 | 413 | 33 / 6 / 28 / 0 | 0.3 / 3.1 | 0.0 | 0 / 0 / 0 / 0 |
| readings jump | box | 0.3 / 1643 | 413 | 16 / 0 / 12 / 0 | 0.3 / 1.3 | 0.0 | 0 / 0 / 0 / 0 |
| readings jump | travel out | 0.0 / 1687 | 456 | 34 / 4 / 28 / 0 | 0.2 / 3.2 | 0.0 | 0 / 0 / 0 / 0 |
| readings jump | exit | 2.1 / 1542 | 312 | 23 / 0 / 12 / 0 | 0.3 / 3.5 | 0.0 | 0 / 0 / 0 / 0 |
| readings jump | rejoin | 0.1 / 60 | 63 | 0 / 0 / 6 / 0 | 0.1 / 61 | 0.0 | 0 / 0 / 0 / 0 |
| readings step back | approach | 0.2 / 11 | 5.9 | 0 / 0 / 0 / 0 | 0.2 / 1.4 | 0.0 | 0 / 0 / 0 / 0 |
| readings step back | entry | 1.6 / 115 | 17 | 1 / 0 / 2 / 0 | 0.4 / 10 | 0.0 | 0 / 0 / 0 / 0 |
| readings step back | travel in | 0.0 / 43 | 17 | 1 / 2 / 0 / 0 | 0.3 / 4.1 | 0.0 | 0 / 0 / 0 / 0 |
| readings step back | box | 0.3 / 21 | 16 | 0 / 0 / 0 / 0 | 0.3 / 1.3 | 0.0 | 0 / 0 / 0 / 0 |
| readings step back | travel out | 0.0 / 43 | 17 | 0 / 0 / 0 / 0 | 0.2 / 4.1 | 0.0 | 0 / 0 / 0 / 0 |
| readings step back | exit | 2.1 / 84 | 17 | 3 / 0 / 0 / 0 | 0.3 / 4.1 | 0.0 | 0 / 0 / 0 / 0 |
| readings step back | rejoin | 0.1 / 16 | 12 | 0 / 0 / 0 / 0 | 0.1 / 1.1 | 0.0 | 0 / 0 / 0 / 0 |
| readings away from the pit lane | approach | 0.2 / 25 | 98 | 4 / 0 / 0 / 0 | 0.2 / 2.1 | 0.0 | 0 / 0 / 0 / 0 |
| readings away from the pit lane | entry | 2.2 / 80 | 217 | 8 / 0 / 12 / 0 | 0.8 / 6.9 | 0.0 | 0 / 0 / 0 / 0 |
| readings away from the pit lane | travel in | 0.0 / 11 | 216 | 4 / 0 / 0 / 0 | 0.4 / 8.0 | 0.0 | 0 / 0 / 0 / 0 |
| readings away from the pit lane | box | 0.0 / 2.1 | 216 | 8 / 0 / 0 / 0 | 0.3 / 2.3 | 0.0 | 0 / 0 / 0 / 0 |
| readings away from the pit lane | travel out | 0.0 / 72 | 217 | 12 / 4 / 0 / 0 | 0.3 / 10 | 0.0 | 0 / 0 / 0 / 0 |
| readings away from the pit lane | exit | 3.9 / 80 | 217 | 10 / 0 / 10 / 0 | 0.4 / 3.5 | 0.0 | 0 / 0 / 0 / 0 |
| readings away from the pit lane | rejoin | 0.1 / 30 | 12 | 0 / 0 / 2 / 0 | 0.1 / 0.7 | 0.0 | 0 / 0 / 0 / 0 |
| readings too fast | approach | 0.2 / 298 | 20 | 9 / 0 / 0 / 0 | 0.2 / 248 | 0.0 | 0 / 0 / 0 / 0 |
| readings too fast | entry | 2.2 / 71 | 17 | 1 / 0 / 5 / 0 | 0.5 / 18 | 0.0 | 0 / 0 / 0 / 0 |
| readings too fast | travel in | 0.0 / 98 | 16 | 0 / 2 / 0 / 0 | 0.3 / 14 | 0.0 | 0 / 0 / 0 / 0 |
| readings too fast | box | 0.2 / 25 | 16 | 0 / 0 / 0 / 0 | 0.3 / 1.7 | 0.0 | 0 / 0 / 0 / 0 |
| readings too fast | travel out | 0.0 / 176 | 17 | 0 / 1 / 0 / 0 | 0.3 / 37 | 0.0 | 0 / 0 / 0 / 0 |
| readings too fast | exit | 4.4 / 80 | 17 | 2 / 0 / 0 / 0 | 0.3 / 16 | 0.0 | 0 / 0 / 0 / 0 |
| readings too fast | rejoin | 0.2 / 314 | 45 | 10 / 0 / 0 / 0 | 0.1 / 247 | 0.0 | 0 / 0 / 0 / 0 |
| display smoothing moved the car | approach | 0.2 / 11 | 5.8 | 0 / 0 / 0 / 0 | 0.2 / 1.1 | 0.0 | 0 / 0 / 0 / 0 |
| display smoothing moved the car | entry | 1.6 / 24 | 17 | 0 / 0 / 0 / 0 | 0.4 / 1.2 | 0.0 | 0 / 0 / 0 / 0 |
| display smoothing moved the car | travel in | 0.0 / 3.8 | 16 | 0 / 0 / 0 / 0 | 0.3 / 0.7 | 0.0 | 0 / 0 / 0 / 0 |
| display smoothing moved the car | box | 0.3 / 1.6 | 16 | 0 / 0 / 0 / 0 | 0.3 / 0.3 | 0.0 | 0 / 0 / 0 / 0 |
| display smoothing moved the car | travel out | 0.0 / 3.2 | 17 | 0 / 0 / 0 / 0 | 0.2 / 5.2 | 0.0 | 0 / 0 / 0 / 0 |
| display smoothing moved the car | exit | 2.1 / 24 | 17 | 0 / 0 / 0 / 0 | 0.3 / 19 | 0.0 | 0 / 0 / 0 / 0 |
| display smoothing moved the car | rejoin | 0.3 / 815 | 255 | 11 / 0 / 0 / 0 | 0.1 / 361 | 0.0 | 0 / 0 / 0 / 0 |
| timing shifted | approach | 0.2 / 14 | 18 | 0 / 0 / 0 / 0 | 0.2 / 298 | 0.0 | 0 / 0 / 0 / 0 |
| timing shifted | entry | 0.7 / 29 | 17 | 0 / 0 / 0 / 0 | 0.8 / 104 | 0.0 | 0 / 0 / 0 / 0 |
| timing shifted | travel in | 0.0 / 3.8 | 16 | 0 / 0 / 0 / 0 | 0.4 / 89 | 0.0 | 0 / 0 / 0 / 0 |
| timing shifted | box | 0.3 / 1.6 | 16 | 0 / 0 / 0 / 0 | 0.3 / 9.3 | 0.0 | 0 / 0 / 0 / 0 |
| timing shifted | travel out | 0.0 / 138 | 20 | 2 / 0 / 1 / 0 | 0.4 / 86 | 0.0 | 0 / 0 / 0 / 0 |
| timing shifted | exit | 2.1 / 72 | 17 | 2 / 0 / 1 / 0 | 0.4 / 96 | 0.0 | 0 / 0 / 0 / 0 |
| timing shifted | rejoin | 0.2 / 322 | 14 | 4 / 0 / 2 / 0 | 0.1 / 330 | 0.0 | 0 / 0 / 0 / 0 |
| no readings | approach | - / - | 0.0 | 0 / 0 / 0 / 60 | 119 / 257 | 0.0 | 0 / 0 / 0 / 0 |
| no readings | entry | 22 / 23 | 20 | 0 / 0 / 0 / 0 | 17 / 25 | 0.0 | 0 / 0 / 0 / 0 |
| no readings | travel in | 11 / 32 | 16 | 0 / 0 / 0 / 0 | 6.1 / 8.8 | 0.0 | 0 / 0 / 0 / 0 |
| no readings | box | 35 / 35 | 16 | 0 / 0 / 0 / 0 | 0.3 / 2.3 | 0.0 | 0 / 0 / 0 / 0 |
| no readings | travel out | 47 / 53 | 18 | 0 / 0 / 0 / 0 | 6.8 / 10 | 0.0 | 0 / 0 / 0 / 0 |
| no readings | exit | 28 / 35 | 20 | 0 / 0 / 0 / 0 | 11 / 19 | 0.0 | 0 / 0 / 0 / 0 |
| no readings | rejoin | - / - | 0.0 | 0 / 0 / 0 / 59 | 81 / 218 | 0.0 | 0 / 0 / 0 / 0 |
