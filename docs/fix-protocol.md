# Fix protocol: one rule for every car, not a patch per case

The governing protocol is the 7 steps in `docs/scrutineering.md` ("Protocol for every bug"), with the bug catalogue. This file is how to work through them.

Written 2026-11-10 after the pit lane work. At Sao Paulo 2026 Soham saw 5-7 problems in Hamilton's
stops and very few in Albon's. The fixes and tests had been built around those two named cases, and
the check I trusted showed none of what Soham saw, so it was measuring the wrong thing. Other drivers,
feeds and tracks hit different faults (Spa, Baku, Madrid, Las Vegas, Yas Island), each found only
after the last patch. What Soham sees on screen is the standard; a check that passes while a
driver still looks wrong is the check's fault. A fix that is tuned to a named case is a patch; this protocol is for the other kind.

## Before touching code

1. **State the symptom as a rule over every race and driver**, in numbers. Example: "in any
   quarter second a drawn car moves at least half as far as the car did". A named driver is an
   example of the rule being broken, never the rule.
2. **Measure the baseline everywhere first**: every race, every driver, and record the counts
   (glitches per race, per driver, worst case). Save the table in `docs/fix-log.md` with the date.
3. **Check the check.** Break the drawing on purpose (freeze a car, teleport one) and confirm the
   check fails. A check that skips frames with no position, or counts zero samples as a pass, is
   fixed first. Skipped frames count as failures.

## Finding the cause

4. **Probe a spread of feeds, not the case that was reported**: the worst, the median and the best
   few drivers, and one track of each shape (long lane, tight lane, lane that doubles back).
   Print raw feed quality next to the drawn result: repeated frames, backwards steps, biggest jump.
5. **Name the cause at the data or the model**, never at the symptom. If the explanation only
   covers the reported driver, it is not the cause yet.

## Changing code

6. **One change at a time, at the source** (the bake, the lane model, the blend), never a constant
   or an exception for one race or driver. No special cases keyed on a driver code, race file or
   track name.
7. **Never move a limit, window or tolerance to make a check pass.** A limit changes only when
   all races are re-measured and the reason is written in the log.
8. **Re-measure everything after each change.** Keep it only if the total improves and no race or
   driver gets worse. Otherwise revert it and write down what was tried (the log keeps failed
   attempts, so they are not tried again).
9. **Judge by the worst driver, not the average.** The gate reports each race's worst glitch
   count and the worst drivers, so "smooth for some" is visible.

## Finishing

10. **Named cases become regression tests**, but the rule over every race is the gate.
11. **Ask for an independent review** (another model with no context) before saying it is done, and
    list its findings in the log, fixed or not.
12. **Say plainly what is unfinished** in `PLAN.md` and the commit message.
