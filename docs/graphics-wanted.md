# Graphics wanted: running list

Places where Soham wants an icon, animation or graphic. Soham adds to this list as he spots them; Claude
keeps it current, puts a placeholder in each place, and marks a row done only when Soham approves the art.
Art rules: `docs/design-standards.md` (no third-party images or logos, colours only for real teams).

| Where | Wanted | Today | Status |
|---|---|---|---|
| Home screen, four mode cards (Replay, Predict, Strategy, Data) | Icon per mode | Done 2026-12-01: plain line icons (play circle, rising chart, headset, database) from the app's icon set; the animation stills were tried and undone at Soham's word. | Done, awaiting Soham's look |
| Predict table, Diff column | Up / down / level arrow icons for "better / worse than predicted" | Text glyphs ▲ ▼ = in `src/predictView.ts` | Open |
| Predict, loading and empty states | Animations for the `predictLoading` and `emptyState` slots | Dashed placeholder box (`src/animationSlots.ts`) | Open |
| Strategy decision card | Animation for the `strategyDecision` slot (roadmap default: demo 12, pit stop) | Dashed placeholder box (`src/animationSlots.ts`) | Open |
| Strategy race and loading states | Animations for the `raceLoading` and `emptyState` slots ("This race can't be simulated yet") | Dashed placeholder box | Open |
| Strategy setup card, driver picker | A driver or team mark beside the code (own art, no team logos) | Team colour bar and team name in `src/strategyView.ts` | Open |
| Strategy race view, Play / Pause button | Play and pause icons | Text "Play" / "Pause" | Open |
| About page header | A small original mark for the page (no F1 logo) | None | Open |
