# Pit sequence edge cases: the basis for generating tests

Written by `npm run edge-cases` (`scripts/scan_edge_cases.ts`, rules in `src/edgeCases.ts`); do not edit by
hand. Every class, with up to 5 examples from different races, is in `edge-cases.json`.

107 races, 3722 stops; 2565 of 3676 judged stops have at least one fault.
Pit lane starts and cars retiring in the pits are listed as situations, not judged.

## Phases and faults

| Phase | Time covered |
|---|---|
| approach | 15 s before pit entry |
| entry | first 3 s after entry |
| travel in, box, travel out | entry to box in, stationary, box out to exit |
| lane | between entry and exit when there are no box times |
| exit | last 3 s before pit exit |
| rejoin | 15 s after exit |

Faults: jumps (over 30 m in a quarter second), too fast (over twice the limit in the lane, or over it by 30
km/h by the box), goes backwards, stalls (under 4 m in 3 s while driving), not drawn, moves while stopped.
These are screening rules: confirm a class on its examples before treating each hit as a fault.

## Making a test from a class

1. **Replay a real one:** load the example's race (`prepareRace`), follow the driver from 15 s before the
   stop's entry to 15 s after its exit, and assert the fault is gone (`drawnFaults`).
2. **Generate one:** start from a clean made-up pass (steady speed along a lane, standing at the box) and
   damage it as the cause says. The solver must give the clean pass back.

| Cause | Damage to apply to the readings | Vary |
|---|---|---|
| readings missing | remove readings | 1-30 s, in each phase, at the entry and exit lines |
| readings frozen | repeat one reading, then catch up | 2-30 s |
| readings jump | move one or a few readings away | 60-500 m, one frame to 3 s, on the lane and off it |
| readings step back | replay a short stretch in reverse | 5-80 m |
| readings away from the pit lane | shift the lane readings sideways | 40-200 m, whole stay or one phase |
| readings too fast | compress the readings in time | 1.3-6 times, either side of the box |
| display smoothing moved the car | put the car's progress from timing ahead of or behind its readings at the exit | 50-800 m |
| readings look sound: drawing step suspected | clean readings; only the timing around them changes | entry, box and exit times shifted by up to 5 s, no box times |

Add the situation to any of these: double stack, crowded lane, Safety Car, virtual Safety Car, red flag,
opening or last laps, drive through, long garage stop, pit lane start.

## Commonest classes

| Id | Phase | Fault | Possibly because | Stops | Examples (race, driver, replay time) |
|---|---|---|---|---|---|
| E001 | rejoin | jumps | readings look sound: drawing step suspected | 1366 | `2025-round-24` ALB 775.2 s; `2021-round-19` BOT 2553.7 s |
| E002 | exit | jumps | readings look sound: drawing step suspected | 648 | `2025-round-24` ALB 774.9 s; `2024-round-21` ZHO 4408.3 s |
| E003 | travel out | too fast | readings too fast | 326 | `2024-round-11` SAR 122.4 s; `2026-round-05` PIA 116.8 s |
| E004 | travel in | too fast | readings too fast | 289 | `2021-round-08` LEC 82.4 s; `2024-round-11` LEC 83.2 s |
| E005 | entry | jumps | readings look sound: drawing step suspected | 287 | `2026-round-06` BOT 98.9 s; `2021-round-19` MSC 1057.9 s |
| E006 | rejoin | jumps | display smoothing moved the car | 255 | `2026-round-08` ALO 3803.1 s; `2021-round-10` PER 2273.5 s |
| E007 | exit | jumps | display smoothing moved the car | 240 | `2026-round-08` OCO 2560.7 s; `2022-round-11` TSU 3376.9 s |
| E008 | approach | jumps | readings look sound: drawing step suspected | 218 | `2026-round-06` BOT 98.7 s; `2021-round-19` OCO 2538.5 s |
| E009 | entry | jumps | display smoothing moved the car | 131 | `2021-round-19` MAZ 602.5 s; `2022-round-11` ALO 4235.9 s |
| E010 | approach | jumps | display smoothing moved the car | 116 | `2022-round-07` STR 184.6 s; `2021-round-19` GAS 591.7 s |
| E011 | entry | goes backwards | readings step back | 64 | `2025-round-04` ANT 3239.5 s; `2026-round-10` GAS 1748 s |
| E012 | entry | goes backwards | readings look sound: drawing step suspected | 57 | `2022-round-21` BOT 2090 s; `2021-round-19` PER 3421.6 s |
| E013 | exit | goes backwards | readings look sound: drawing step suspected | 57 | `2025-round-24` ALB 774.9 s; `2021-round-10` RIC 6461.4 s |
| E014 | rejoin | not drawn | readings missing | 54 | `2022-round-18` BOT 8572.6 s; `2026-round-11` HAM 2623.5 s |
| E015 | travel out | too fast | readings missing | 48 | `2026-round-02` OCO 3070.8 s; `2025-round-16` HAD 2745.1 s |
| E016 | approach | jumps | readings step back | 38 | `2026-round-06` BEA 98 s; `2021-round-19` BOT 585.1 s |
| E017 | entry | jumps | readings step back | 38 | `2026-round-06` BEA 98.3 s; `2021-round-19` GIO 599.8 s |
| E018 | lane | too fast | readings too fast | 38 | `2021-round-19` RUS 756.8 s; `2021-round-20` VER 3636.9 s |
| E019 | travel in | too fast | readings step back | 37 | `2021-round-19` MAZ 2895.3 s; `2021-round-20` NOR 2268.4 s |
| E020 | travel in | too fast | readings missing | 37 | `2022-round-03` MSC 1394.8 s; `2022-round-11` TSU 1907.1 s |
| E021 | approach | jumps | readings jump | 36 | `2022-round-13` MSC 1858.6 s; `2026-round-15` LAW 4209.4 s |
| E022 | entry | jumps | readings missing | 34 | `2026-round-06` GAS 3550.5 s; `2026-round-02` HAD 122.1 s |
| E023 | lane | too fast | readings missing | 34 | `2022-round-11` ALO 1975.9 s; `2026-round-06` HAM 5378.6 s |
| E024 | travel in | goes backwards | readings look sound: drawing step suspected | 34 | `2021-round-19` NOR 127.5 s; `2025-round-08` BOR 125.2 s |
| E025 | box | moves while stopped | readings missing | 31 | `2026-round-06` BOR 7770.5 s |
| E026 | entry | jumps | readings jump | 31 | `2021-round-17` STR 3578 s; `2022-round-08` PER 1793.5 s |
| E027 | entry | goes backwards | readings missing | 30 | `2026-round-02` HAD 122.1 s; `2026-round-06` LAW 3493.1 s |
| E028 | travel in | goes backwards | readings too fast | 30 | `2024-round-11` LEC 85.7 s; `2021-round-08` LEC 84.2 s |
| E029 | rejoin | jumps | readings missing | 26 | `2025-round-16` HAD 2748.7 s; `2021-round-14` LAT 2077.1 s |
| E030 | exit | jumps | readings missing | 25 | `2025-round-16` HAD 2748.4 s; `2026-round-11` ALO 4889.6 s |

## Situations

| Situation | Stops | With a fault | Examples |
|---|---|---|---|
| crowded pit lane | 1075 | 747 | `2021-round-19` OCO 2538.5 s; `2021-round-10` VET 6266.8 s |
| under the Safety Car | 753 | 521 | `2021-round-19` NOR 563.2 s; `2021-round-09` GIO 108.6 s |
| both team cars in the lane (double stack) | 560 | 393 | `2021-round-19` NOR 563.2 s; `2026-round-06` LIN 5363.7 s |
| no box times (drive through or unrecorded) | 344 | 238 | `2021-round-19` NOR 563.2 s; `2026-round-11` HAM 1121.2 s |
| under the virtual Safety Car | 234 | 174 | `2021-round-19` OCO 2538.5 s; `2022-round-21` ALO 4272.7 s |
| opening laps | 123 | 94 | `2021-round-19` NOR 120.2 s; `2024-round-11` SAR 86.2 s |
| last three laps | 50 | 28 | `2021-round-19` PER 5416.5 s; `2024-round-17` RIC 5393.8 s |
| pit lane start | 46 | 0 | `2021-round-01` PER 0 s; `2021-round-07` TSU 0 s |
| long garage stop | 5 | 5 | `2021-round-10` PER 202.5 s; `2024-round-05` STR 2893.6 s |
