# Design standards: F1 Race Companion

Uniformity standard rebuilt on 2026-11-24 from what Soham approved and asked for; old ids map in section 9, old text is in [the archive](archive/design-standards-2026-11-17.md).

## 1. How to use

This section says who applies the standard and how it changes.

- **Who:** every Claude session and subagent, before any UI, art or animation change. Soham decides; Claude applies.
- **When:** read the family's row in section 2 and its master component before touching a screen.
- **Change a rule:** propose it in chat as clickable choices; on Soham's yes, add a dated row to section 4.
- **Report:** run section 7 before saying a visual change is done; paste pass or fail, with numbers, in the report.

## 2. Uniformity principle and families

Principle: every family has one master; everything else copies the master through a shared token or rule, never copied numbers.

| Family | Master | Must match | Shared token or rule in code | Check | Rules |
|---|---|---|---|---|---|
| Toolbar controls (header, map buttons and playback bar) | Season and Round pickers | height, text size, padding, border, radius, gap | `.home-button, .race-picker, .map-button, .play, .controls select`; `--toolbar-*` | `src/panelStyle.test.ts` | TBR |
| Dropdowns | Season picker | toolbar look, left-aligned text, fixed box size | `.race-picker`, `.controls select` | computed-style scan; box diff | DRP |
| Panels (tower, race control, Results, grid) | Timing tower card | background, radius, padding, gap | `.tower-panel, .race-side`; `--tower-pad`, `--tower-gap` | `src/panelStyle.test.ts`; scan | PAN |
| Panel headers | Tower "Lap n/total" (`.tower-lap`) | 14 px, weight 700, `--text`, sentence case, hairline | `.tower-lap`, `.race-section-title`, `.race-status-flag` | `src/panelStyle.test.ts` | HDR |
| Team insignia | Tower badge | one component, size, place before the code | `teamBadge` in `src/teams.ts`; `.tower-team` | grep; scan | BDG |
| Tyre icon | Tower tyre circle | one component, compound colour, letter, size | `tyreIcon` in `src/timingTower.ts`; `--tower-compound` | grep; `src/towerRetirements.test.ts` | TYR |
| Text scale and fonts | App title, tower | font family, size step | `--font-heading`, `--font-body`, `--font-mono`, `--type-hero` | `src/typeScale.test.ts` | TXT |
| Numbers | Tower gap column | tabular figures, right alignment | `tabular-nums`; `.tower-value`, `.session-table .numeric` | scan | NUM |
| Spacing, radius, elevation, z-index, motion | `:root` in `src/style.css` | every gap, corner, layer and duration | `--space-*`, `--radius-*`, `--motion-*` | grep | SPC |
| Colour and theme | `:root` tokens | surfaces, text, accents | `--background`, `--panel`, `--text-faint`; `src/tokens.ts` | `src/theme.test.ts`, `src/tokens.test.ts` | COL |
| Buttons and secondary controls | Tower switch arrow; map buttons | border, hover, focus ring | `.tower-switch`, `.map-button`, `:focus-visible` | scan; Tab run | BTN |
| Icons and graphics | Box renderer in `previews/animations.html` | projection, light, smooth solids, colour-only liveries | `isoProject`, `carBoxes`, `LIGHT` | side-by-side sheet | GFX |
| Home cards | `.home-quarter` | card style, accent use | `--card`, `--border`, `--radius`, `--mode-*` | `src/homeModel.test.ts` | HOM |
| Session and timing tables | Timing tower rows | row order, even rows, codes, badges | `.tower-row`, `.session-table` | `src/towerRetirements.test.ts`; scan | TBL |
| Footer and header | `.app-header`, `.app-footer` | height, title font, one notice | `FAN_PROJECT_NOTICE` | `src/homeModel.test.ts` | CHR |
| Empty and error states | "No race control messages yet" line | faint, left-aligned, says what to try | `--text-faint`, `--status-error` | scan; four-state run | STA |

| ID | Rule | Source | Check |
|---|---|---|---|
| TBR-1 | Home, Season, Round, Session, the map buttons, Play and Speed MUST share one rule. | I-037, 2026-11-20; toolbar parity, 2026-11-24; map buttons, Soham, 2026-11-28 | `src/panelStyle.test.ts` "toolbar controls" |
| TBR-2 | Toolbar size MUST come only from `--toolbar-height` 32 px, `--toolbar-text` 0.85rem, `--toolbar-pad` 5 px 8 px. | code; I-037 | `src/panelStyle.test.ts`; `src/typeScale.test.ts` "slim toolbar" |
| TBR-3 | Header row and playback bar MUST share `--toolbar-gap` (8 px 16 px) and one label style. | "Match playback controls formatting (sizing and spacing)" | `src/panelStyle.test.ts` "space the playback bar" |
| TBR-4 | A new toolbar control MUST take the slim picker size; pickers MUST NOT grow to match it. | "Use the season and race dropdowns as reference" | scan: every toolbar control 32 px tall |
| DRP-1 | Every dropdown MUST use the toolbar look with its text left-aligned, as before I-057. | "Undo the centering", 2026-11-24 | scan: no `select` has `text-align` or `text-align-last` center |
| DRP-2 | Changing option text MUST NOT change a dropdown's box size. | "rescale the dropdown boxes to prechanges" | box diff before and after (0.5 px) |
| DRP-3 | The round picker MUST say "Round"; options read "N · event (location)" without "Round". | I-056, 2026-11-24 | browser: read the label and first option |
| PAN-1 | Tower, race control column, Results and starting grid MUST share one card: `--panel`, `--radius-lg`, `--tower-pad`. | "Match the right side panel formatting with the left side" | `src/panelStyle.test.ts`; scan Results and grid |
| PAN-2 | Card values MUST change only in `.tower-panel, .race-side`, never per panel. | code, 2026-11-24 | `src/panelStyle.test.ts` "same background, radius and spacing" |
| PAN-3 | Panels MUST scroll vertically inside themselves, never sideways; race control newest on top; the page never scrolls. | I-055; 2026-11-24 | `src/raceStatus.test.ts`; `scrollWidth` equals `clientWidth`; no page scroll at 1280x720, 375x812 |
| PAN-4 | Tower 190 px, race control 196 px; switching a view or tab MUST NOT move the map. | I-040, 2026-11-20 | map `getBoundingClientRect` equal before and after |
| PAN-5 | Each race control item MUST be a two-line block: time and driver, then the news. | Soham, 2026-11-24 | browser: each item has two lines; `src/raceStatus.test.ts` |
| PAN-6 | A turn-specific slippery notice MUST NOT start the rain animation. | Soham, 2026-11-24 | `src/rain.test.ts` |
| PAN-7 | The pit lane list MUST keep a car, with its stop time, from pit entry to pit exit, then drop it. | Soham, 2026-11-28 | `src/raceStatus.test.ts` "holding his stop time" |
| HDR-1 | Panel titles (flag line, Pit lane, Race control) MUST match "Lap n/total": 14 px, 700, `--text`. | 2026-11-24 panel parity | `src/panelStyle.test.ts` "section titles" |
| HDR-2 | Panel headings MUST NOT be uppercase or letter-spaced; one 1 px `--border` hairline above each section. | 2026-11-24 panel parity | `src/panelStyle.test.ts` "no uppercase"; scan `border-top` |
| HDR-3 | The tower header MUST read "Lap n/total" in bold; "Live gaps on track" is only the list's accessible name. | I-054, 2026-11-24 | browser: `.tower-lap` text; list `aria-label` |
| HDR-4 | The right panel header MUST show the flag symbol (colour and shape by track status) beside the overtake on/off symbol. | Soham, 2026-11-24 | browser: both symbols on one line, each with an accessible name |
| HDR-5 | Both symbols MUST be thin rounded line icons in equal bordered tiles (`--symbol-tile`, `--symbol-icon`); race state, then weather, sit below. Double yellow is two crossed flags. | Soham, 2026-11-28 | browser: two tiles, then state, then weather |
| BDG-1 | Every team mark MUST come from `teamBadge` in `src/teams.ts`; the tower's badge is the master. | "Use the icons used in the timing tower, that is the standard" | grep `team-logo` and `team-badge` creation outside `src/teams.ts`: none |
| BDG-2 | Other views MUST size the badge like the tower: 22 px wide, row height less 8 px. | tower master | scan badge boxes per view |
| BDG-3 | The badge MUST sit before the driver code, left of names. | I-038, 2026-11-20 | DOM order in tower, session table, Results |
| TYR-1 | Tyres MUST be drawn by `tyreIcon` (circle, compound colour, letter); the tower MUST NOT show tyre age. | digest: circle tyre icon; age to a tyre history panel | grep `class="tyre"`: only `src/timingTower.ts`; `src/towerRetirements.test.ts` "never shows tyre age" |
| TXT-1 | Headings MUST use `--font-heading` (Barlow Condensed 600), body `--font-body` (Geist), numbers `--font-mono` (Geist Mono). | Q1, 2026-11-17 | grep `font-family:`: each value is a `--font-*` token or inherit |
| TXT-2 | Text MUST be 14 px (0.875rem) or more, outside the section 6 exceptions. | Q13, 2026-11-17 | `src/typeScale.test.ts` |
| TXT-3 | Font sizes MUST be steps: 12, 14, 16, 20, 24 px or `--type-hero`. | code type scale | grep `font-size`; off-step only in section 6 |
| NUM-1 | Positions, laps, gaps, times, points and clocks MUST use `tabular-nums`; gap and time columns right-aligned. | code; broadcast tower reference | scan `font-variant-numeric` and `text-align` on those classes |
| NUM-3 | Pit stops MUST show stationary time only, never pit-lane time. | CLAUDE.md, 2026-10-14 | grep `src/` for pit-lane duration labels: none |
| SPC-1 | Gaps, padding and margins MUST use `--space-*` (4, 8, 12, 16, 24; half steps 6, 10, 14). | code | grep px in `padding`, `margin`, `gap` outside `:root` |
| SPC-2 | Corners MUST use `--radius-sm` 4, `--radius-md` 6, `--radius-lg` 8 px; dots `50%`. | code | grep `border-radius` |
| SPC-3 | z-index MUST be 2 overlay, 3 map controls, 5 floating card, 10 full screen; one shadow, floating cards only. | code | grep `z-index` and `box-shadow` |
| SPC-4 | Durations MUST be `--motion-*` tokens; UI transitions 400 ms or less. | code | grep `[0-9]m?s` in CSS outside `:root` |
| COL-1 | Surfaces MUST be `--background` #000000, `--panel` #0e0e0e, hover `--panel-raised` #1a1a1a; dark theme only. | 2026-11-03; Q14 | `src/theme.test.ts` |
| COL-2 | Colours MUST be `:root` tokens; canvas colours come through `src/tokens.ts`. | code | `src/tokens.test.ts`; grep hex outside `:root` |
| COL-3 | Accent, mode and team colours MUST appear only as small marks: glyph, rule, bar, dot, leader cell, Play. | "mode colour only as small accents" | `src/homeModel.test.ts` "dark panel" |
| COL-4 | `--accent` MUST NOT be text on dark surfaces; status text uses `--status-*`. | code; contrast | `src/theme.test.ts` contrast checks |
| COL-5 | Tyre hues MUST mark tyres only; sectors use other hues. | Q6, 2026-11-17 | grep tyre hex values outside tyre code |
| BTN-1 | Icon-only and secondary buttons MUST have no border; hover fills `--panel-raised`. | "do not add the outline to it, keep it subtle" | scan: `border-width` 0 on icon-only buttons |
| BTN-2 | Bordered controls MUST use the map-button hover: border `--text-faint`, text `--text`. | home restyle, 2026-11-17 | scan hover styles |
| BTN-3 | Every control MUST show the 2 px `--ring` focus ring through `:focus-visible`. | code | Tab through each screen; `outline: none` only on headings |
| GFX-1 | Art MUST use the animations' box model: 30 degree isometric, light `[0.5, -0.3, 0.8]`, `carBoxes` units. | pane graphics: "same scale, theme and isometric style" | side-by-side sheet at one angle |
| GFX-2 | Models MUST look smooth and solid: no per-face outlines, stable draw order. | "patched and taped over", 2026-11-17 | frame-step screenshots: no seams, no face flicker |
| GFX-3 | Liveries MUST be colour only in era shapes: no lettering, digits, sponsor marks or F1 logo; one-colour helmets. | honour the greats; Q10 | grep `fillText` in art code; review each car |
| GFX-4 | Liveries MUST be serious era colours; a body under 3:1 on its surface gets a light trim. | blue and teal livery called childish | contrast script over livery colours |
| GFX-5 | UI icons MUST be named Lucide imports at 16, 20 or 24 px in `currentColor`; own glyphs on that grid. | code | grep `from "lucide"`; scan icon sizes |
| HOM-1 | Home MUST be four quarter cards: `--card`, 1 px `--border`, `--radius`; accents 3:1 and distinct hues. | "use shadcn", 2026-11-17 | `src/homeModel.test.ts` |
| HOM-2 | Pane graphics MUST follow GFX-1 at one scale, with the subjects in section 4. | 2026-11-24 digest | `previews/panes.html` side by side |
| TBL-1 | Tower rows MUST be even and fill the column; all 22 cars fit without scrolling. | I-040; Bottas hidden below the fold | row heights equal by `getBoundingClientRect` |
| TBL-2 | A tower row MUST read: position (leader red), badge, bold condensed code, one gap, tyre, status slot. | broadcast tower reference | DOM order in `.tower-row` |
| TBL-3 | The tower MUST be one view; leader cell and arrow switch Gap and Interval; gap default; choice remembered. | 2026-11-20 | `src/towerRetirements.test.ts` "one value column" |
| TBL-4 | Retired rows MUST be greyed with their status (DNF, DNS), never "x laps down"; no other row is greyed (not pit lane starters, not a missing position fix). | I-044, 2026-11-20; Soham, 2026-11-28 | `src/towerRetirements.test.ts` retired rows and greying at the start |
| TBL-5 | Session tables MUST fill the screen, show 3-letter codes only, and put the badge before names. | I-038, 2026-11-20 | browser at 1280x720: no empty band, no team names |
| TBL-6 | Retired map cars MUST follow the Bottas-at-Sepang standard: faded team colour, stay put, then pit box. | CLAUDE.md, 2026-10-22 | `src/retirements.test.ts`; Sepang 2026 in the browser |
| CHR-1 | The header MUST be 64 px with the title in `--font-heading` 20 px; About is not in it. | I-039, 2026-11-20 | scan header height; DOM |
| CHR-2 | Every screen but home MUST show the shared unofficial line from `FAN_PROJECT_NOTICE`. | 2026-11-17 approval | `src/homeModel.test.ts` "unofficial line" |
| STA-1 | Every data view MUST have loading, empty, populated and error states; errors say what to try. | CLAUDE.md Usability | open each view with no data, no network, a bad file |
| STA-2 | Empty and status lines MUST be faint and left-aligned in the panel's text; errors use `--status-error`. | 2026-11-24 panel parity | scan colour and `text-align` |

## 3. Alignment and measurement

Every alignment is measured in the browser pane, never judged by eye or copied from another value.

| ID | Rule | Source | Check |
|---|---|---|---|
| ALN-1 | Items on one line MUST share a measured centre line: midpoint = top + height / 2. | I-054: arrow midpoint = text midpoint | midpoints equal within 0.5 px |
| ALN-2 | An icon beside text MUST be one cap height tall (`1cap`). | I-054 | icon height equals measured cap height (0.5 px) |
| ALN-3 | Horizontal centres MUST line up with their column, for example the arrow over the tyre column. | I-054 | mid-x equal within 0.5 px |
| ALN-4 | Positions MUST be `calc()` over shared tokens (`--tower-*`), never copied numbers. | code: `.tower-switch` | grep px in `top`, `right`, `left` of aligned items |
| ALN-5 | A text-only change MUST NOT change any box size. | "rescale the dropdown boxes to prechanges" | box diff before and after: all equal |
| ALN-6 | Optical nudges MUST be measured, proposed in px, and asked before they are applied. | "Move the lap counter to the right a bit more" | report gives the px and Soham's answer |

```js
const box = (sel) => [...document.querySelectorAll(sel)].map((el) => { const r = el.getBoundingClientRect(); return { sel, w: r.width, h: r.height, midY: r.top + r.height / 2, midX: r.left + r.width / 2 }; });
const textBox = (el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect(); };
const capHeight = (el) => { const ctx = document.createElement("canvas").getContext("2d"); ctx.font = getComputedStyle(el).font; return ctx.measureText("H").actualBoundingBoxAscent; };
const styleOf = (sel, prop) => [...document.querySelectorAll(sel)].map((el) => getComputedStyle(el)[prop]);
```

## 4. Owner decisions register

Each row is a decision Soham made or approved; quotes are his words.

| Date | Decision | Rules | Owner words |
|---|---|---|---|
| 2026-10-14 | Pit stops show stationary time only, everywhere. | NUM-3 | "Pit stops show the stop (stationary) time only" |
| 2026-10-22 | Retirements fade in team colour, stay put, then go to the pit box. | TBL-6 | Bottas-at-Sepang standard (CLAUDE.md) |
| 2026-11-03 | Black and white surfaces, colour on controls and map. | COL-1 | black surfaces |
| 2026-11-16 | Drop demos 10, 11, 13, 29; keep 8 Senna-style donuts, 14 lights and launch, the blue car. | REJ-17, GFX-1 | "Not required." (Parade) |
| 2026-11-16 | Race mark 19: one colour, F stem parallel to the 1, no pronounced overlap, new font. | GFX-2 | "Choose a different font." |
| 2026-11-16 | Rain donuts 18: no circles or puddles; turntable 16: no crowd or clutter; 12 crew stays; 15 no overlap. | GFX-2, GFX-4, REJ-15 | "the blue livery is very childish" |
| 2026-11-16 | 17: more track, pit wall with board; 30: three Abu Dhabi cars; classics as colour-only era drawings. | GFX-1, GFX-3 | honour the greats |
| 2026-11-17 | Models smooth and solid, no patched faces. | GFX-2 | "patched and taped over" |
| 2026-11-17 | All 18 recommendations: fonts, logo removal, rename without F1, no donations, Okabe-Ito sectors, 14 px. | TXT-1, COL-5, REF-9 to REF-13 | "go with all your recommendations" |
| 2026-11-17 | Home: four dark shadcn-style cards in plain CSS; mode colour only as small accents. | HOM-1, COL-3 | "use shadcn" |
| 2026-11-18 | Hero icons rejected; files kept to repurpose. Takedown contact is the repo's GitHub Issues. | REJ-6 | hero icons "not favorable" |
| 2026-11-20 | Header controls take the slim picker size (32 px, 13.6 px text). | TBR-1, TBR-4, EXC-2 | "Use the season and race dropdowns as reference for what they should be scaled as" |
| 2026-11-20 | About leaves the header. | CHR-1 | "find somewhere else to place the About button" |
| 2026-11-20 | Tower thicker (190 px), race control thinner (196 px); one tower view, no tabs. | PAN-4, TBL-3 | "make the tower a little thicker and the race control panel thinner" |
| 2026-11-20 | Retired drivers greyed with DNF or DNS. | TBL-4 | "retired drivers are not greyed out" |
| 2026-11-20 | Practice views: full screen, 3-letter code only, badge before the names. | TBL-5, BDG-3 | I-038 |
| 2026-11-20 | Overtake Mode battery hidden from the tower; kept on `IDEAS.md`. | REJ-19 | "remove as of now, but keep it on the ideas list" |
| 2026-11-24 | Playback bar matches the top toolbar. | TBR-1 to TBR-3 | "Match playback controls formatting (sizing and spacing) to that of the top toolbar" |
| 2026-11-24 | Right column is a card like the tower. | PAN-1, PAN-2, HDR-1, HDR-2 | "Match the right side panel formatting with the left side" |
| 2026-11-24 | Right panel: no lap counter, 13 px text, scrolling race control, pit lane only while pitting. | PAN-3, EXC-1 | I-055 |
| 2026-11-24 | Race control items are two-line blocks: time and driver, then the news. | PAN-5 | two-line blocks |
| 2026-11-24 | No horizontal scroll in panels. | PAN-3 | no sideways scroll |
| 2026-11-24 | Right panel header: flag symbol (colour and shape by status) beside an overtake on/off symbol. | HDR-4 | side by side |
| 2026-11-24 | Turn-specific slippery notices show no rain animation. | PAN-6 | no rain for one turn |
| 2026-11-24 | Tower header "Lap n/total"; arrow centred on the text, one cap tall. | HDR-3, ALN-1, ALN-2 | I-054 |
| 2026-11-24 | Tower text kept as committed (undo honoured exactly). | EXC-3 | tower reverted to the committed version |
| 2026-11-24 | Dropdown says "Round"; centring undone, box sizes restored. | DRP-1 to DRP-3 | "Undo the centering" |
| by 2026-11-24 | One team badge everywhere, the tower's. | BDG-1, BDG-2 | "Use the icons used in the timing tower, that is the standard" |
| by 2026-11-24 | Tyre as the circle icon; no tyre age in the tower. | TYR-1 | tyre age goes to a tyre history panel |
| by 2026-11-24 | Switch arrow subtle, no outline. | BTN-1 | "do not add the outline to it, keep it subtle" |
| by 2026-11-24 | No session icons, no trophy; icons kept to repurpose. | REJ-4 | "No icons at all next to the session dropdown. save the icons, will repurpose them" |
| by 2026-11-24 | Panes: Replay old car with wind; Strategy pit wall gantry; Predict empty podium, three trophies; Data turntable, spec cards. | HOM-2 | Data turntable: "my idea" |
| by 2026-11-24 | Ways of working: log before building when told, clickable questions, bullets, a "to try" entry, routing table. | section 1 | "Log, do not build / fix" |
| 2026-11-24 | This document rebuilt from approved changes. | all | "rebuild the document based on the types of changes i have approved and ask for" |
| 2026-11-25 | Team logos stay; preview page and animation work moves later. | EXC-6 | "Team logos are fine as are." |
| 2026-11-28 | Right panel symbols: line icons in tiles; crossed flags for double yellow. | HDR-5 | "very blocky and dissimilar from the overall theme of the UI" |
| 2026-11-28 | Pit stop time held until the car leaves the pit lane. | PAN-7 | "Hold the pit stop time in the viewing section until the car leaves the pitlane" |
| 2026-11-28 | Only cars that did not start, or have retired, are greyed. | TBL-4 | "Only grey out racers that DNS" |
| 2026-12-01 | Home card icons: stills from the animations page were tried and undone; generic line icons from the app's icon set are used (REJ-6 hero icons stay out). | HOME | "undo, use generic icons for each" |
| 2026-12-01 | Opening screen: animation 19 (four cars draw the race mark, an original design, not the Formula 1 logo) plays once on the plain home address, then "A project by Soham Doshi" and a Next button lead to the home panes; shown once per browser session, skipped on deep links, still mark under reduced motion. Code: `src/introModel.ts`, `src/introView.ts` (lazy). The mark reads as an F and a 1, so it is a deliberate owner exception to REF-9 (no F1 wordmark as race mark); keep it clearly distinct from the real logo. | REF-9 | "use the f1 logo animation ... as the opening screen of the software as a whole, put my name under the logo, and then a next button" |

## 5. Rejected patterns (do not repeat)

Each MUST NOT below was tried or proposed and turned down.

| ID | MUST NOT | Date | ID | MUST NOT | Date |
|---|---|---|---|---|---|
| REJ-1 | Enlarge the pickers to match Home or another control. | 2026-11-20 | REJ-2 | Centre dropdown text. | 2026-11-24 |
| REJ-3 | Outline icon-only or secondary buttons. | by 2026-11-24 | REJ-4 | Put icons or a trophy beside session names or the session dropdown. | by 2026-11-24 |
| REJ-5 | Use saturated solid colour blocks on home. | 2026-11-17 | REJ-6 | Bring back the old hero icons. | 2026-11-18 |
| REJ-7 | Show tyres in the tower as a bare letter. | by 2026-11-24 | REJ-8 | Show tyre age in the tower. | by 2026-11-24 |
| REJ-9 | Label the tower "Live gaps on track". | 2026-11-24 | REJ-10 | Show retired drivers as "x laps down". | 2026-11-20 |
| REJ-11 | Give the tower tabs. | 2026-11-20 | REJ-12 | Put sponsor marks, brand lettering or the F1 logo on cars or art. | 2026-11-16 |
| REJ-13 | Draw per-face outlines or let faces swap draw order. | 2026-11-17 | REJ-14 | Use childish liveries (the blue and teal rain-donut car). | 2026-11-16 |
| REJ-15 | Add crowds, left-side clutter, marked circles or puddles to scenes. | 2026-11-16 | REJ-16 | Use uppercase or letter-spaced panel headings. | 2026-11-24 |
| REJ-17 | Revive demos 10, 11, 13 or 29. | 2026-11-16 | REJ-18 | Put the lap counter in the right panel; list pit-lane starters as pitting. | 2026-11-24 |
| REJ-19 | Show the Overtake Mode battery on the tower (idea kept in `IDEAS.md`). | 2026-11-20 | REJ-20 | Rain over the whole track for a one-turn slippery notice. | 2026-11-24 |
| REJ-21 | Draw the flag and battery as blocky filled shapes. | 2026-11-28 | REJ-22 | Use soft tinted tiles for those symbols. | 2026-11-28 |

## 6. Exceptions register

Each exception overrides a general rule only where listed.

| ID | Exception | Overrides | Approved |
|---|---|---|---|
| EXC-1 | Replay right panel text 13 px through `--text-panel`, used only there (`src/typeScale.test.ts`). | TXT-2 | Soham, I-055, 2026-11-24 |
| EXC-2 | Toolbar controls 32 px tall with 13.6 px text, the map buttons among them. | TXT-2, REF-4 (40 px) | Soham, I-037 2026-11-20; playback bar 2026-11-24; map buttons 2026-11-28 |
| EXC-3 | Tower and team-badge text below 14 px; rows shrink to fit 22 cars. | TXT-2, TXT-3 | Soham, 2026-11-24 (kept as committed) |
| EXC-4 | Tower corner arrow is a 24 px button; the scrubber is a 24 px hit area. | REF-4 (40 px) | arrow placed by Soham; logged 2026-11-24 |
| EXC-5 | Results Official and Fantasy tabs 31 px and 12 px (frozen `.tower-tab` rule). | TXT-2, REF-4 | logged 2026-11-24; fix still open |
| EXC-6 | Team logos stay as they are (owner decision 2026-11-25, overrides the earlier Q2 removal). | REF-10 | decided 2026-11-25 |
| EXC-7 | Resolved 2026-11-25: Predict and Strategy pickers now take the slim toolbar size (32 px, 13.6 px text). | TBR-4 | none |

## 7. Checklist

Run every line before a visual change is reported done; put each pass or fail, with numbers, in the agent's report.

- [ ] **Style tests (TBR, PAN, HDR, TXT, COL, HOM, CHR):** `npx vitest run src/theme.test.ts src/typeScale.test.ts src/panelStyle.test.ts src/tokens.test.ts src/homeModel.test.ts --reporter=dot`
- [ ] **Tower and panels (TBL, TYR, PAN):** `npx vitest run src/towerRetirements.test.ts src/raceStatus.test.ts src/retirements.test.ts src/rain.test.ts --reporter=dot`
- [ ] **Types:** `npx tsc --noEmit`
- [ ] **Literals (SPC, COL):** `git grep -nE "#[0-9a-fA-F]{6}|z-index|[0-9]+m?s\b" src/style.css`; each hit is in `:root` or allowed.
- [ ] **Toolbar and dropdowns (TBR, DRP):** scan `box(".home-button, .race-picker, .play, .controls select")`: every `h` is 32; no select centred.
- [ ] **Panels and headers (PAN, HDR):** `styleOf` background, border-radius, padding equal on tower, race control, Results, grid; no sideways scroll.
- [ ] **Badges and tyres (BDG, TYR):** `git grep -n "team-badge\|class=\"tyre\"" src`: created only in `src/teams.ts` and `src/timingTower.ts`.
- [ ] **Text and numbers (TXT, NUM):** `styleOf` font-family, font-size, font-variant-numeric on changed elements; values on the scale.
- [ ] **Alignment (ALN):** midpoints, mid-x and cap height measured; text-only edits show an unchanged box diff.
- [ ] **Buttons (BTN):** icon-only `border-width` 0; Tab through the screen: the ring shows on every control.
- [ ] **Layout (PAN-3, PAN-4):** at 1280x720 and 375x812, no page scroll; the map box unchanged by tab switches.
- [ ] **Graphics (GFX):** side-by-side sheet at one angle; frame-step for seams; livery contrast script.
- [ ] **States (STA):** each changed view shown loading, empty, populated and error.
- [ ] **Known fails on 2026-11-24:** PAN-1 starting grid (own background and padding); EXC-6 logos stay by decision.

## 8. Kept reference rules (appendix)

These rules stay from the old standard with their numbers unchanged; legacy ids in brackets.

- **REF-1** Text contrast MUST be 4.5:1 (3:1 at 24 px, or 18.5 px bold); graphics, states, team colours 3:1. [A11Y-1, A11Y-2, TOK-11]
- **REF-2** Colour MUST NOT be the only cue: tyres letter plus colour; direct labels, no 20-entry legend. [A11Y-3, DAT-5, DAT-6, DAT-11, DAT-19]
- **REF-3** Overlays MUST NOT hide the focused element; faded overlays leave the tab order. [A11Y-6, TOUR-6]
- **REF-4** Targets MUST be at least 24 x 24 px; controls outside toolbars at least 40 px. [LAY-8, A11Y-4]
- **REF-5** Reduced motion MUST be honoured in CSS and canvas, by replacement; in-app toggle (Q17). [RM-1 to RM-4, A11Y-9]
- **REF-6** Nothing MUST flash more than 3 times a second; no saturated-red flashing. [FLASH-1, FLASH-3]
- **REF-7** Motion tokens: instant 70, fast 110, base 150, moderate 250, slow 400 ms; exits shorter; frequent actions 150 ms. [MOT-1 to MOT-5]
- **REF-8** Keyboard: Space plays, arrows step, Esc closes; canvas `role="img"` with takeaway; polite discrete announcements. [A11Y-10 to A11Y-12, ICO-4]
- **REF-9** MUST NOT use the F1 logo or an "F1" wordmark as branding, favicon or race mark. [BRD-1, FAV-1]
- **REF-10** MUST NOT ship team logos, sponsor marks, photos, F1 audio or third-party outlines as art; sound CC0, off. [BRD-2, BRD-3, BRD-13, ART-13]
- **REF-11** The unofficial fan-project notice MUST be in every footer, the README and About. [BRD-6]
- **REF-12** `CREDITS.md` MUST list every source and original drawing; OpenF1, Jolpica CC BY-NC-SA 4.0; Open-Meteo CC BY 4.0. [BRD-10 to BRD-12, ART-17, PRN-2]
- **REF-13** Non-commercial only: no ads, payment scripts or donations. [BRD-8, BRD-9]
- **REF-14** App code before first paint MUST stay under 200 KB gzipped; libraries lazy, listed, owner-approved. [PERF-1, PERF-7, PERF-9 to PERF-11]
- **REF-15** Replay MUST hold 55+ fps at 1x and 8x; CSS animates transform and opacity only. [PERF-2 to PERF-5, MOT-9]
- **REF-16** No loader under 1 s; 1 to 10 s a labelled spinner; over 10 s a percent bar; no shimmer. [LOAD-1 to LOAD-4]
- **REF-17** Tour skippable in one action, replayable, hide remembered; intro under 3 s, tour under 3 minutes. [TOUR-1 to TOUR-5]
- **REF-18** Charts: bar axes from zero, no dual axes or 3D, at most 7 hues, 4 emphasised lines, labelled 80% intervals. [DAT-2 to DAT-4, DAT-7, DAT-12]
- **REF-19** Purple, green and yellow timing colours MUST NOT be used until a primary source confirms them. [DAT-20]

## 9. Crosswalk from the 2026-11-17 ids

Every old id maps to a new rule, an appendix rule, or a reason it was dropped.

| Old | Now | Old | Now | Old | Now |
|---|---|---|---|---|---|
| PRN-1 | GFX-3 | PRN-2 | REF-12 | PRN-3 | REF-7, REF-15 |
| PRN-4 | REF-2 | PRN-5 | dropped (no check; section 4 animation rows) | PRN-6 | PAN-3, REF-4 |
| PRN-7 | REF-11, REF-13 | TOK-1, TOK-2, TOK-3, TOK-12 | COL-2 (flat names kept) | TOK-4, TOK-6, TOK-7 | dropped (one theme; renames via section 1; DTCG never asked) |
| TOK-5, TOK-9, TOK-14 | COL-1 | TOK-8 | COL-4 | TOK-10 | COL-5 |
| TOK-11 | REF-1 | TOK-13 | SPC-3 | TYP-1 | TXT-1 |
| TYP-2 | NUM-1 | TYP-3 | TXT-2 (EXC-1 to EXC-5) | TYP-4 | dropped (prose line length; never asked) |
| LAY-1 | SPC-1 | LAY-2 | SPC-1, SPC-2 | LAY-3, LAY-4 | SPC-3 |
| LAY-5, LAY-7 | PAN-3 | LAY-6 | PAN-4 | LAY-8 | REF-4; 44 px primary rule dropped (Soham chose slim, EXC-2) |
| PNL-1 | PAN-1, PAN-2, HDR-1, HDR-2 | MOT-1 to MOT-5 | REF-7, SPC-4 | MOT-6, MOT-7, MOT-8 | dropped (inference; by eye only; never asked) |
| MOT-9 | REF-15 | LOAD-1 to LOAD-4 | REF-16 | LOAD-5 | STA-1 |
| TOUR-1 to TOUR-5 | REF-17 | TOUR-6 | REF-3 | TOUR-7, TRN-1, TRN-2 | dropped (optional library and transition notes; archive) |
| RM-1 to RM-4 | REF-5 | FLASH-1, FLASH-3 | REF-6 | FLASH-2, FLASH-4 to FLASH-6 | dropped (SHOULD or inference; REF-6 covers the limit) |
| SLOT-1, SLOT-2 | dropped (registry now `docs/animation-slots.md`) | ART-1 to ART-4, ART-10 | GFX-1 | ART-5, ART-9 | GFX-4 |
| ART-6 to ART-8, ART-11, ART-12, ART-14, ART-15 | GFX-3 | ART-13 | REF-10 | ART-16 | dropped (parade dropped, REJ-17) |
| ART-17 | REF-12 | ICO-1 to ICO-3, ICO-5, ICO-6 | GFX-5 | ICO-4 | REF-8 |
| FAV-1 | REF-9 | FAV-2 | dropped (SHOULD; inference) | DAT-1, DAT-8 to DAT-10, DAT-13 | dropped (chart detail; reopen from the archive) |
| DAT-2 to DAT-4, DAT-7, DAT-12 | REF-18 | DAT-5, DAT-6, DAT-11, DAT-19 | REF-2 | DAT-14 | HOM-1 (accents from colour-blind-safe hues) |
| DAT-15, DAT-16 | TBL-6 | DAT-17 | NUM-3 | DAT-18 | HDR-3 (label replaced; accessible name) |
| DAT-20 | REF-19 | A11Y-1, A11Y-2 | REF-1 | A11Y-3 | REF-2 |
| A11Y-4 | REF-4 | A11Y-5 | BTN-3 | A11Y-6 | REF-3 |
| A11Y-7, A11Y-8, A11Y-13 | dropped (app fits the window; replay has pause; never asked) | A11Y-9 | REF-5 | A11Y-10 to A11Y-12 | REF-8 |
| A11Y-14 | dropped (Soham kept `--text` #ffffff) | PERF-1, PERF-7, PERF-9 to PERF-11 | REF-14 | PERF-2 to PERF-5 | REF-15 |
| PERF-6, PERF-8 | dropped (not measured; canvas detail in the archive) | BRD-1 | REF-9 | BRD-2, BRD-3, BRD-13 | REF-10 |
| BRD-4, BRD-5 | COL-3 | BRD-6 | REF-11, CHR-2 | BRD-7, BRD-14 | section 4 (2026-11-17, 2026-11-18 rows) |
| BRD-8, BRD-9 | REF-13 | BRD-10 to BRD-12 | REF-12 | BRD-15 | dropped (process, not design) |
