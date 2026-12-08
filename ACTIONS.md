# Actions

Work that's decided and concrete, in priority order. Each has a finish line: what Soham does in the
app and what should happen. Ideas that still need Soham's direction live in `IDEAS.md`.
Claude keeps this current; move an item to **Done** in `PLAN.md` once Soham has tried it.

**P1** = next up, **P2** = soon, **P3** = when there's time.

## This week (2026-11-15, from `docs/roadmap.md`): do these before anything below

- **A. Slim Predict.** *Done when:* Soham picks a 2026 race and the Predict tab shows a predicted order, each driver's real place beside it, and one accuracy score next to the qualifying-order baseline's.
- **B. Slim Strategy.** *Done when:* Soham picks a race and driver, makes one pit call at a decision lap, and sees where the car rejoins and its estimated finish beside what the team did.
- **C. Polished finish:** starter menu and tour (item 12), animations (item 11), small clipart and details, Live tab removed.
- **D. Publish** (item 2) and the video outline.

Items 3-10 below that touch the Replay data layer are frozen until after the video unless Soham asks for one.

## P1

0. **Intervals hybrid** (built 2026-10-31, waiting for Soham to try): `src/timingGaps.ts` gives official gaps at the line for modelling; the tower labels its Interval and Gap columns "Live gaps on track"; the `gaps` check passes on every race with no allowance.

1. **Soham tries the latest fixes** (built 2026-10-22 to 10-24, not yet tried):
   - Suzuka: cars slide under the bridge deck (no greying); START line on the main straight; SECTOR 3 label beside its line.
   - Shanghai and Budapest: pit lane drawn, non-starters in pit boxes; Shanghai's START line on the main straight.
   - Zandvoort: click Verstappen's car on track during the red flag and his card opens; Race control shows "Red flag · after VER stopped on track (with BOR, BOT)".
   - Retirement cards give the real reason on every 2026 race (e.g. Sepang: Russell "Power unit failure", not a collision).
   - Pit-lane-start notice where "Overtake enabled" usually shows; SC / VSC board; results open after the last car finishes; slimmer tower; Hadjar parked at Turn 14 at Miami.
   - *Done when:* Soham has looked at each and said what's wrong, if anything.
2. **Deploy to GitHub Pages** so a classmate can open the app from a link (needed for feedback and the final video).
   - *Done when:* a classmate opens the link on their own laptop, picks a race and it plays.
   - *Status:* `npm run deploy` is ready and targets the public repo `sohammd2/f1-race-companion` (the course repo can't host Pages). **Publish Monday evening (2026-10-26)** at Soham's request, then turn on Pages (Settings → Pages → `main`, root).
3. **Circle of Doom: fix the Safety Car pit loss, then Soham tries it.** Leave out stationary times over ~4 s and double-stacked stops; where a race's SC / VSC loss is outside 50-65% / ~80% of its green loss (formuladream.app, f1briefing.com), use green loss x the share measured where it looks right, marked "est.".
   - *Status 2026-10-24:* built (stops over 4 s and double-stacked stops left out; SC / VSC losses must be a believable share of the green loss, else 62% / 85% of it, marked est.). Individual SC stops still vary too much to land within 2 s (14 of 124): how far into the Safety Car a car pits changes its loss, so this check was dropped.
   - *Done when:* Soham clicks a car under a Safety Car (Sepang lap 45) and the translucent SC ghost sits much closer than the green one.
4. **Shanghai's start:** the position feed has nothing for the first seconds after lights out, so at 0:00 no cars are drawn and the tower briefly shows BOT, STR, PER on top.
   - *Done when:* at Shanghai 0:00 the tower shows the grid order and the cars sit on the grid.

## P2

5. **2024 and 2025 seasons in the app** (Soham's step 2): listed with a season picker (2026-10-25), waiting for Soham to try. Left: logos for Kick Sauber and RB (badges for now), team colours (FastF1's plotting palette, not the official one: 2025 Racing Bulls shows yellow), driver countries, retirement reasons for 2024-25.
   - *Done when:* Soham picks a 2025 race and it plays with the right teams and logos.
6. **Race reporting:** Zandvoort laps 3-4 (Lindblad P8 against official P20) and Baku lap 36 still differ from the official order; Budapest's tower is ~87% exact. Since 2026-10-26 the tower crosses the line at each car's official time; Scrutineering's `gaps` group still finds up to 8% of intervals off by over 1 s at four races (Imola, Las Vegas, Sakhir 2024; Barcelona 2026), from cars wrongly read as in the pit lane around pit windows (Hamilton, Barcelona 2026 lap 11).
   - *Done when:* those laps match the official order and Budapest is above 95%.
7. **Fantasy accuracy:** midfield teams come out too high (Monza McLaren +9, Audi +12; Suzuka Audi +21, Haas +16); drivers Piastri +6 and Lawson +7 at Suzuka, Bearman +4 at Melbourne. Likely cause: overtakes in traffic overcounted; idea: count them on timing-based progress instead.
   - *Done when:* drivers and teams are within ~3 points of the official totals at Melbourne, Suzuka and Monza.
8. **Fantasy check against Soham's real team at Sepang** (Antonelli 2x, Hülkenberg, Lindblad, Pérez, Bortoleto; Ferrari, Mercedes). Needs the official points Soham got.
   - *Done when:* the app's team total matches Soham's official total.


11. **Loading animation** (Soham, 2026-10-26): while a race loads, a corner of the screen shows small drawn cars, like Claude Code's orange mascot: Schumacher's Ferrari lapping a mini track, Alonso and Vettel doing donuts. Top-down or side views, drawn in team colours and liveries (not photos). *Done when:* opening or switching a race shows it only until the race appears, and a button hides it (remembered next time).


12. **New-user walkthrough** (Soham, 2026-11-03; designed, not built): on first visit a loading screen (see intro style below), then a choice: F1 basics, F1 and the app, or just the app. The tour runs on the real dashboard with a mock mouse cursor moving to each control, click ripples, a highlight, a short card and Next. Animated transitions throughout (chequered-flag wipe, lights out); Soham asked to remember these for loading and transitions. Intro style: original slanted-stripe logo (not the F1 mark; Soham rejected a red-lines reveal), cartoon side-view car with thick outlines zooming past once with speed lines, and the page loads as it leaves on the left (a head-on zoom was rejected as scary), unofficial-project disclaimer. Start-light gantry and lights out are kept for later. Donuts (top-down, tyre scribbles, smoke) are kept for somewhere else (Soham, 2026-11-03). Preview: previews/walkthrough.html. Replay from a ? button. *Open:* finish line, jargon tooltips, starter race (Monza 2026 suggested).

## P3

9. **Zandvoort: Bottas's and Stroll's retirement reasons** aren't in any source yet; add them to `src/retirementCauses.ts` if one turns up.
10. **Flag zones at Sepang and Madrid** use an even split of marshal sectors (no map from FastF1); a data-driven estimate was tried and was worse elsewhere.
