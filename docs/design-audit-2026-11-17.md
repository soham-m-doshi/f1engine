# Design audit 2026-11-17

Scope: home, three under-construction modes, header, Replay (2026 round 3). Static script plus browser pane at 1440x900, 1024x640, 375x812.

## Summary

- 27 findings: 4 high, 12 medium, 11 low. 6 fixed, 21 open.
- New screens pass contrast, 40 px targets, focus ring and no-scroll at all three widths.
- Fixed: header fonts, header tokens, hover/focus parity, card colour transition, primary button weight.
- Worst open: hidden Replay overlays still take keyboard focus; scrubber 16 px tall.
- Replay is where continuity breaks: sub-14 px text, sub-40 px controls, unstyled Speed select.

## Findings

| id | sev | screen | rule | evidence | fixed |
|---|---|---|---|---|---|
| F1 | high | Replay | A11Y-6, A11Y-5 | Hidden results and grid overlays (opacity 0) get Tab focus | no |
| F2 | high | Replay | LAY-8 | `.scrubber` 16 px tall, under the 24 px floor | no |
| F3 | high | Replay | TYP-3 | Tower tabs 10.9 px, weather and section titles 11.2 px | no |
| F4 | high | Replay | A11Y-1 | Starting grid `.grid-position` 4.18:1 (#8c8c8c on #2b2b31) | no |
| F5 | med | header | TYP-1 | App title system-ui 700; home names use Barlow Condensed | yes |
| F6 | med | header | type scale | Screen h1 `.mode-label` 16 px; Heading step is 20 px | yes |
| F7 | med | home | PERF-4 | `.home-quarter` transitioned background and border colour | yes |
| F8 | med | Replay | LAY-8 | Tower tab 27, map button 30, pickers 31, Play 38 px tall | no |
| F9 | med | Replay | TYP-3 | Map buttons 12, race status 12.8, results note 11.5 px | no |
| F10 | med | Replay | continuity | Speed select unstyled: radius 0, bg #3b3b3b, grey border | no |
| F11 | med | Replay | RM-1 | `.start-lights`, `.results`, `.starting-grid` fades: no reduced-motion rule | no |
| F12 | med | Replay | TOK-8 | `.tower-change.lost` uses accent red as text | no |
| F13 | med | all | TYP-1 | Geist and Geist Mono never loaded; body is system-ui | no |
| F14 | med | Replay | type scale | Results and grid h2 use system-ui, not heading font | no |
| F15 | med | home | none (function) | "Take the tour" links `previews/`, not in the build: 404 live | no |
| F16 | med | under construction | type scale | h2 40 px, home names 28 to 56 px: no scale step | no |
| F17 | low | header | TOK-1, LAY-1 | `.app-header` gap and padding were px literals, rule declared twice | yes |
| F18 | low | header, home | A11Y-5 | `.home-button`, `.home-tour` hover look missing on focus-visible | yes |
| F19 | low | under construction | continuity | Back to home weight 400; Play (other red primary) 600 | yes |
| F20 | low | Replay | TOK-1 | 35 colour literals in Replay CSS; `#4ade80`, `#ff8000` not in 3.3 | no |
| F21 | low | Replay | LAY-1 | 41 off-scale spacing values (2, 3, 5, 6, 10, 14, 18, 20, 28 px) | no |
| F22 | low | Replay | LAY-2, LAY-4 | 22 radius and 5 z-index literals; `--radius-sm`, `--z-*` undefined | no |
| F23 | low | Replay | MOT-1 | `0.4s`, `0.3s` literals; `--motion-base/moderate/slow` undefined | no |
| F24 | low | Replay canvas | TYP-3, TOK-12 | Canvas text 9 to 13 px; 66 hex literals across 10 TS files | no |
| F25 | low | home | continuity | Full-bleed cards: 0 gutter, 4 px gap; Replay 16 px, 12 px | no (by design) |
| F26 | low | modes | continuity | Header h1 and page h2 repeat the mode name | no |
| F27 | low | under construction | A11Y-2 | Slot placeholder dashed border 1.46:1 (decorative placeholder) | no |

## Runtime tables

- Header, every mode, all widths: 64 px; padding 0 16 px; gap 12 px; map height unchanged.
- Home button: 91x40, radius 6, 14 px, 5.74:1; title and h1 Barlow 600 20 px.

### Home

| item | 1440x900 | 1024x640 | 375x812 |
|---|---|---|---|
| card | 718x448, radius 8, 1 px border | 510x318 | 186x404 |
| name | Barlow 56 px, 19.3:1 | scales | 28 px |
| description | 16 px, #8c8c8c on #1a1a1a 5.18:1 | 14 to 16 px | 14 px, always shown |
| tour link | 106x40, 14 px, 5.74:1 | same | same |
| focus ring | 2 px white, inside card | same | same |
| page scroll | none | none | none |
| console errors | none | none | none |

### Under construction (Predict, Strategy, Data)

| item | value | rule |
|---|---|---|
| h2 | Barlow 600, 40 px, 21:1 | off type scale (F16) |
| line | 16 px, #8c8c8c on #000, 6.25:1 | pass |
| Back to home | 146x44, white on #e8002d 4.70:1 | LAY-8, A11Y-1 pass |
| gutter | 16 px | LAY-7 pass |
| scroll | none at all widths | LAY-5 pass |

### Replay

| item | value | rule |
|---|---|---|
| body gutter / gaps | 12 16 px / 12 px | on scale |
| track area | radius 8, no border, #0e0e0e | LAY-2 pass |
| text pairs | all 4.5:1+, except grid position 4.18 | F4 |
| smallest text | tower tabs 10.9 px | F3 |
| controls under 40 px | tabs, map buttons, pickers, Play, Speed, closes | F8 |
| scrubber | 16 px tall | F2 |
| focus ring | visible on all; also on hidden overlays | F1 |
| scroll | none at 1440, 1024, 375 | LAY-5 pass |

## Continuity: new screens vs Replay

| aspect | new screens | Replay | verdict |
|---|---|---|---|
| header | shared, 64 px | shared, 64 px | match |
| heading font | Barlow Condensed | system-ui h2 in overlays | mismatch (F14) |
| secondary button | 40 px, 14 px, radius 6 | map buttons 30 px, 12 px | mismatch (F8, F9) |
| primary button | 44 px, weight 600 | Play 38 px, weight 600 | size mismatch (F8) |
| select | n/a | pickers styled; Speed native | mismatch (F10) |
| panel | card radius 8, 1 px border | panels radius 8, no border | minor |
| gutter | home 0, modes 16 px | 16 px | home by design (F25) |
| colours | tokens only | many literals | mismatch (F20) |

## Section 12 checklist

| line | result |
|---|---|
| No new hex or px literal in component CSS | fail (Replay F20, F21) |
| New colour tokens six-digit hex; theme test passes | pass |
| No token renamed without alias | pass |
| Tyre hues used only for tyres | fail (known: accent, sectors) |
| Text 14 px or more | new screens pass; Replay fail (F3, F9) |
| Tabular numerals on timing columns | pass (computed on listed classes) |
| No page scroll at 375 and 1280-class widths | pass (375, 1024, 1440) |
| Controls 40 px; nothing under 24 px | new pass; Replay fail (F2, F8) |
| Durations are tokens | new pass; Replay fail (F23) |
| UI transitions 400 ms or less; frequent 150 ms or less | pass |
| Exits shorter than entrances | not testable (no exit tokens) |
| No raw linear outside allow list | pass |
| One focal animation | pass (none on new screens) |
| No loader under 1 s; no shimmer | pass |
| Four states on every data view | not tested |
| Tour and intro skippable and replayable | not tested (F15: tour link 404 in build) |
| Reduced-motion fallback | new pass; Replay fail (F11) |
| Flashing | not tested |
| Icons: named Lucide imports; names on icon-only controls | pass (`House`, labelled button) |
| Contrast text 4.5, graphics 3:1 | fail (F4, F12) |
| Focus visible and not covered | fail (F1) |
| Canvas role img with label | fail (canvas has aria-label, no role) |
| Unofficial disclaimer on page footer | home only; Replay and modes fail |
| Animation transform and opacity only | pass after F7 fix |

## Proposed fixes still open

- F1: add `visibility: hidden` to `.results.hidden`, `.starting-grid.hidden`, with `transition: opacity, visibility 0s <dur>`.
- F2, F8: min-height 40 px on tabs, map buttons, pickers, Play, Speed; scrubber track 24 px.
- F3, F9: move tower, feed, status text to 14 px (12 px captions) per Q13.
- F4: grid position colour `--text` or lighter faint on tarmac.
- F10: give `.controls select` the `.race-picker` rule.
- F11: reduced-motion block setting `transition: none` on the three overlays.
- F12: add `--status-bad` lighter than accent for text, or use `--text` plus sign.
- F13: import Geist and Geist Mono; set body and timing font tokens.
- F14: `font-family: var(--font-heading)` on `.results-header h2`, `.grid-header h2`.
- F15: add previews as Vite inputs (plan Part 7) or hide link in build.
- F20 to F23: add `--status-*`, `--radius-sm`, `--space-8`, `--z-*`, motion tokens; migrate.
- Disclaimer: show the unofficial line in a shared footer on every screen.
- Canvas: add `role="img"` to `#track` (A11Y-10).

## Rule proposals

- Type scale: add a Hero step (28 to 56 px, fluid) for home names and screen titles.
- TYP-1: say header title and screen h1 use Barlow Condensed 600, Heading step.
- PERF-4: list colour hover changes as instant, never transitioned.
- A11Y-6: add "hidden overlays MUST NOT be focusable" with a Tab-order check.
- 3.3: add `#4ade80` (overtake battery) and `#ff8000` (car feed) to the colour groups.
