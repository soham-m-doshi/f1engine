# Animation slots

Named places where an animation will play. Registry: `SLOT_MOUNTS` in `src/animationSlots.ts`
(giving a slot its animation is one line there). Demo ids are from the slot catalogue in
`docs/design-standards.md` section 5.6. Today every slot mounts a plain, still placeholder.

| Slot | Where it is mounted | Approved demo | Status |
|---|---|---|---|
| `intro` | the opening screen (`showIntro` in `src/introView.ts`, called from `src/main.ts`; home address only, once per session) | 19 Four cars draw the mark | in use |
| `raceLoading` | not mounted yet (`loadReplay` in `src/main.ts`) | 8 Donuts, Senna-inspired | placeholder |
| `modeSwitch` | not mounted yet (`show` in `src/router.ts`) | 17 Chequered flag | placeholder |
| `predictLoading` | not mounted yet (Predict view loader) | 14 Start: lights and launch | placeholder |
| `strategyDecision` | not mounted yet (Strategy decision card) | 12 Pit stop | placeholder |
| `emptyState` | not mounted yet (Predict and Strategy views) | none yet | placeholder |
| `underConstruction` | `renderUnderConstruction` in `src/underConstructionView.ts` (Predict, Strategy, Data screens) | none yet | placeholder |
