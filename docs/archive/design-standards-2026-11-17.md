> Superseded by docs/design-standards.md on 2026-11-24.
> Archived copy of the 2026-11-17 standard (147 rule ids), kept for its research notes and decisions log.
> Do not apply these rules; the crosswalk in docs/design-standards.md maps every old id.

# Design standards: F1 Race Companion

Status: approved by Soham, 2026-11-17, with every recommended answer in section 13.1 (see the decisions log). Single source of truth for colour, type, motion, illustration, icons, charts, accessibility, performance and brand. Read it before any UI, animation or art change. Rules marked (inference) are the research's own, not published standards. Research: `reports/Design standards for web apps.md`, `reports/F1 app visualization animation libraries.md`. This is not legal advice.

Contents: 1 How to use | 2 Principles | 3 Tokens | 4 Typography and layout | 5 Motion | 6 Illustration and car art | 7 Icons and favicon | 8 Data visualisation | 9 Accessibility | 10 Performance and libraries | 11 Brand, IP and credits | 12 Review checklist | 13 Open questions and decisions log

---

## 1. How to use this document

- **Who reads it:** every Claude session and every subagent before UI, animation, art or chart work. Soham decides; Claude applies.
- **Rule format:** `ID` (prefix plus number), `MUST` / `SHOULD` / `MAY`, the rule, then a `Check:` line. A check is a test, a tool (Lighthouse, axe, grep, the browser pane), a script, or "by eye with section 12".
- **No check line:** a rule without its own `Check:` line is verified by eye against the section 12 checklist, under the rule's section. Adding a `Check:` line is a welcome edit. (inference)
- **IDs are never reused.** A retired rule is marked `DEPRECATED` with a dated line in section 13.
- **Source tags:** `[src]` names a published source from the research. `(inference)` means no source; treat as house style.
- **Changing a rule:** Soham asks in chat, or Claude proposes it and Soham agrees. Add a dated line to section 13 in the same commit.
- **Before committing visual work:** run section 12, and list the rule IDs checked in the commit message.

Prefixes: PRN principles, TOK tokens, TYP type, LAY layout, MOT motion, LOAD loading, TOUR intro and tour, FLASH flashing, ART illustration, ICO icons, DAT data, A11Y accessibility, PERF performance, BRD brand.

---

## 2. Principles

1. **Honour the greats with original art.** Famous cars are recognised by era shape, colour and number panel, never by a copied livery. (PRN-1)
2. **Original art only.** Every drawing, icon and sound is ours or CC0/MIT/ISC-licensed and listed in `CREDITS.md`. (PRN-2)
3. **Calm and fast.** UI motion is 400 ms or less; the map holds 55+ fps. (PRN-3)
4. **Readable at a glance.** Every car carries its 3-letter code; colour is never the only signal. (PRN-4)
5. **Nothing moves without a reason.** Each moving thing shows an event, progress, or a focal car. Decoration is short or one-off. (PRN-5)
6. **Works on a phone.** 375 px wide, no sideways scroll, 40 px controls. (PRN-6)
7. **Free and unofficial.** No ads, no logos, the unofficial footer on every page. (PRN-7)

Each principle is checked through the rules that follow; a principle with no rule under it is a gap to fix, not a free pass.

---

## 3. Tokens

### 3.1 Naming and tiers

- **TOK-1** MUST keep three tiers. Primitive: raw hex, defined once in the token block at the top of `src/style.css`. Semantic: role names used by components (`--panel`, `--text-faint`). Component: only if a component needs a value that is not a role (none today). Components MUST use semantic tokens only.
  - Check: grep component CSS for hex and px literals; each hit is either a token definition or on the migration list in 3.6.
- **TOK-2** MUST keep the existing flat names (`--background`, `--panel`, `--border`, `--text`, `--text-faint`, `--accent`, `--on-accent`). MUST NOT rename them to the research's `--color-*` examples because `src/theme.test.ts` and both preview pages read them by name. (Decision 2026-11-17, proposed.)
  - Check: `npx vitest run src/theme.test.ts` passes.
- **TOK-3** MUST write every colour token as six-digit hex (`#rrggbb`). `rgb()` / `rgba()` is allowed only for shadows and overlays, listed in 3.3.
  - Check: theme test regex `--name: #xxxxxx` finds every new colour token.
- **TOK-4** MUST NOT introduce a token name that another theme or preview defines with a different meaning.
  - Check: grep the name across `src/` and `previews/`.
- **TOK-5** MUST keep the same semantic names in every theme. Today there is one theme (dark). A light theme is out of scope until Soham asks; if added, it redefines the same names under `:root[data-theme="light"]` and `@media (prefers-color-scheme: light)` guarded by `:root:not([data-theme="dark"])` (inference, from the research's dark-mode mechanism).
  - Check: key sets of each theme are identical.
- **TOK-6** MUST NOT rename a token silently. Keep the old name as an alias for one release and add a dated line in section 13. (research D6, inference)
- **TOK-7** MAY store tokens as DTCG-shaped JSON (`$value`, `$type`, `$description`) compiled to CSS. Not required while there is one theme. [src: DTCG draft, not a W3C standard]

### 3.2 Colour tokens (current values, `src/style.css` `:root`)

| Token | Value | Role | Contrast (computed) |
|---|---|---|---|
| `--background` | `#000000` | page and map surround | base |
| `--panel` | `#0e0e0e` | cards, map area, tower | base |
| `--border` | `#2a2a2a` | dividers only | 1.46 on background: decorative, never the only edge of a control |
| `--text` | `#ffffff` | body, values | 19.30 on panel |
| `--text-faint` | `#8c8c8c` | labels, captions | 5.74 on panel, 6.25 on background |
| `--accent` | `#e8002d` | active tab, primary button, lost places | 4.47 on background (fails 4.5 as text); 4.11 on panel as text |
| `--on-accent` | `#ffffff` | text on accent | 4.70 on accent |

- **TOK-8** MUST NOT use `--accent` as text on `--background` or `--panel`; use it as fill with `--on-accent` text, or as a 3:1 graphic. (A11Y-1)
  - Check: contrast script over every `color:` that resolves to `--accent`. Current failures: `.tower-change.lost` (text on panel) and any red error text using `--accent`.
- **TOK-9** MUST keep `--background` at `#000000`. `src/theme.test.ts` guards it and Soham chose black surfaces on 2026-11-03. Research A13 suggests `#121212`; not adopted (conflict in section 13).
  - Check: theme test.

### 3.3 Other colour groups (proposed names; values as in code today)

| Group | Proposed token | Value | Where in code | Contrast on panel |
|---|---|---|---|---|
| Status good | `--status-good` | `#43b02a` | `.tower-change.gained` | 6.88 |
| Status bad | `--status-bad` | `#ff4d5e` | `.tower-change.lost` (changed 2026-11-24 from `#e8002d`, which equalled `--accent`) | 5.95 on the panel |
| Status warn | `--status-warn` | `#ffd12e` | penalty feed, safety car board, pit board | 13.25 |
| Status info | `--status-info` | `#00a0dd` | incident feed | 6.50 |
| Status error | `--status-error` | `#ff6b6b` | `.replay-title.error`, negative points | not computed |
| Status rain | `--status-rain` | `#8fb8ff` | weather, rain feed | not computed |
| Status neutral | `--status-neutral` | `#8a8aa0` | default feed border | 5.72 |
| Tyre soft | `--tyre-soft` | `#e8002d` | `COMPOUND_STYLE` in `src/colors.ts` (letter S) | see 8.4 |
| Tyre medium | `--tyre-medium` | `#ffd12e` | `src/colors.ts` (M) | |
| Tyre hard | `--tyre-hard` | `#f0f0ec` | `src/colors.ts` (H) | |
| Tyre inter | `--tyre-inter` | `#43b02a` | `src/colors.ts` (I) | |
| Tyre wet | `--tyre-wet` | `#0067ad` | `src/colors.ts` (W) | 3.26 (graphic only, never text) |
| Sector 1-3 | `--sector-1..3` | `#e8002d`, `#00a0dd`, `#ffd12e` | `SECTOR_COLORS` in `src/trackView.ts:34` | 3.28 to 6.50 |
| Kerb | `--kerb` | `#c8102e` | `KERB_COLOR` in `src/trackView.ts:43` | 3.28 |
| Car body (classic) | per livery | e.g. `#262626` | `LIVERIES` in `previews/animations.html` | Lotus `#262626` 1.28 on panel: fails |
| Retired fade | `--retired-opacity` | `0.4` (tower row) | `.tower-row.retired` | n/a (see DAT-16) |
| Chart furniture | `--chart-axis`, `--chart-grid` | `--text-faint`, `--border` | proposed | see 8.5 |
| Focus ring | `--ring` | `#ffffff` | defined in previews; not yet in `style.css` | 21 on black |
| Card hover | `--panel-raised` | `#1a1a1a` | hovered home card (`--muted`) | text-faint 5.18 |
| Mode accents | `--mode-replay`, `--mode-predict`, `--mode-strategy`, `--mode-data` | `#9d95dc`, `#6db5ad`, `#cf8a62`, `#cf8bb4` | home card glyph, top rule, hover border (graphic only) | 7.14, 8.15, 6.86, 7.36 |

- **TOK-10** Tyre hues (`--tyre-*`) MUST NOT be used for anything that is not a tyre (V10, research; inference for the reservation). Current conflicts: sector colours reuse red and yellow; `--status-good` equals tyre inter green; the accent equals tyre soft red. Listed in section 13.
  - Check: grep each tyre hex; each hit is a tyre or on the conflict list.
- **TOK-11** Team colours come from the race data (`driver.color` in `src/main.ts:173`, fallback `#888888`). MUST NOT be stored as hand-typed tokens. Every team colour used on the dark surface MUST reach 3:1 against `--panel` or get a light outline ring (A11Y-2).
  - Check: script over the team colour list from the baked data.
- **TOK-12** Canvas colours MUST come from the same values as CSS. Proposed: one module `src/tokens.ts` (not yet built) exporting the constants that `trackView.ts` and `startingGrid.ts` use.
  - Check: grep canvas files for hex literals not imported from the token module.
- **TOK-13** Shadows and overlays MAY use `rgb()` / `rgba()`. Current: `box-shadow: 0 6px 18px rgb(0 0 0 / 50%)`; overlays `rgb(10 10 14 / 90%)`, `rgb(14 14 20 / 96%)`. Proposed `--elevation-1` for the shadow.

- **TOK-14** shadcn/ui token names (`--card`, `--card-foreground`, `--foreground`, `--muted`, `--muted-foreground`, `--radius`) MAY be used by components, and MUST be aliases (`var(--...)`) of the flat tokens, never new hex values. shadcn's `--accent` is not aliased: here `--accent` is the red UI accent (TOK-2). (2026-11-17)

### 3.4 Spacing, radius, elevation, z-index

| Token (proposed) | Value | Current use |
|---|---|---|
| `--space-1` | 4px | gaps in lists, feed rows |
| `--space-2` | 8px | padding in tabs, pit rows |
| `--space-3` | 12px | header and body gaps (most common) |
| `--space-4` | 16px | page gutter (phone 16 px, roadmap) |
| `--space-6` | 24px | tour and grid padding |
| `--space-8` | 32px | starting grid side padding |

- **LAY-1** MUST use the space scale for gaps, padding and margins. Off-scale values in use (6, 10, 14, 20, 28 px) are on the migration list (3.6). (inference)
  - Check: grep `padding|margin|gap` values outside the scale.
- **LAY-2** Radius: `--radius-sm` 4px (feed rows, pit rows), `--radius-md` 6px (buttons, tabs, map buttons), `--radius-lg` 8px (panels, tower, track area, retirement card). Dots and wheels MAY be `50%`. 2px and 3px are allowed for flags and swatches only.
  - Check: grep `border-radius`.
- **LAY-3** MUST use elevation: `--elevation-1: 0 6px 18px rgb(0 0 0 / 50%)`, used only by floating cards (retirement card). On the dark theme, raise a surface by a lighter panel token, not a stronger shadow (research, Material dark theme [src]).
- **LAY-4** MUST keep z-index steps: map overlays 2 (start lights, results), map controls 3 (map buttons), floating card 5 (retirement card), full-screen grid 10. Tour stage uses its own stacking context. Proposed `--z-overlay` 2, `--z-controls` 3, `--z-card` 5, `--z-screen` 10. (inference, values as in code)
  - Check: grep `z-index`.

---

## 4. Typography and layout

### 4.1 Fonts

- **TYP-1** MUST use, once Soham confirms (Q1): `Barlow Condensed` 600 for headings and the app title; `Geist` variable for body; `Geist Mono` variable for timing, laps, gaps and points. All OFL, self-hosted via Fontsource. Latin woff2 sizes: Barlow Condensed 600 22.3 KB, Geist 29.4 KB, Geist Mono 23.1 KB [src: jsDelivr measurements, research]. Preload heading and body only.
  - Current state: packages are installed in `package.json` but not imported anywhere; `style.css` still uses `system-ui`. Migration.
  - Check: Network panel shows the three font files served from the site, no Google requests.
- **TYP-2** MUST keep tabular numerals (`font-variant-numeric: tabular-nums`) on every position, lap, gap, interval, time, points and clock column. Already on: `.tower-position`, `.tower-tyre-laps`, `.tower-interval`, `.tower-gap`, `.clock`, `.results-time`, `.results-points`, `.pit-status`, `.race-feed-time`, `.tower-change`. [src: research V14, inference]
  - Check: computed style on those classes; digits align in a screenshot.

### 4.2 Type scale

| Step | Size | Use |
|---|---|---|
| Caption | 12 px (0.75rem) | labels, sources, uppercase tags |
| Body | 14 px (0.875rem) | list rows, prose, controls |
| Body large | 16 px (1rem) | default text, buttons |
| Heading | 20 px (1.25rem) | app title |
| Display | 24 px (1.5rem) | tour and intro headings |
| Hero | 28 to 56 px, fluid (`--type-hero`) | home mode names, under-construction titles (2026-11-24, audit F16) |

- **TYP-3** MUST NOT show text under 14 px except tower codes and captions, which MAY go to 12 px. Roadmap usability rule: "text 14 px or larger". Current breaches: tower rows 0.85rem (13.6 px, shrinking with height via `cqh`), race feed 0.72rem (11.5 px), pit status 0.66rem (10.6 px), team badge 0.6rem (9.6 px). Decision in section 13 (Q13).
  - Check: computed font sizes at 375 px and 1280 px.
- **TYP-4** MUST use one body line length of 45 to 75 characters for prose (About, tour captions). (inference)
  - Check: `max-width: 65ch` on prose containers.

### 4.3 Layout

- **LAY-5** The whole app fits the window: `body` is 100 vh with no page scroll; panels that run long scroll inside themselves (existing rule, Soham). MUST NOT add page scroll.
  - Check: no vertical or horizontal scrollbar on the body at 1280x720 and 375x812.
- **LAY-6** Switching tabs MUST NOT move the map. The tower is 190 px wide, one view with no tabs (176 px with four tabs until 2026-11-20, I-040).
  - Check: map bounding box identical before and after each tab switch.
- **LAY-7** MUST keep these breakpoints: 900 px stacks the replay (existing `@media (max-width: 900px)`). Required test widths: 375 px (phone), 768 px, and laptop (1280 px) per roadmap. Phone layout has no horizontal scroll and a 16 px gutter.
  - Check: browser pane at 375, 768, 1280; no sideways scroll.
- **LAY-8** Touch and click targets: MUST be at least 24 x 24 CSS px (WCAG 2.5.8 [src]); app controls MUST be at least 40 px (roadmap usability); primary actions SHOULD be 44 px (research house rule, inference).
  - Check: bounding-box script over all `button`, `[role=button]`, `select`, tab and map button elements. Current (estimates from padding and line height, not measured): `.tab` about 33 px tall; `.race-feed-item` about 25 px. Migration.
- **PNL-1** Replay side panels (timing tower, status and race control column) MUST share one card style: panel background, radius-lg, tower padding, bold sentence-case section headers at one size, one rhythm of gaps. In code: one rule `.tower-panel, .race-side` (`--panel`, `--radius-lg`, `--tower-pad`, `--tower-gap`); the flag line and the Pit lane and Race control titles use the tower header's "Lap n/total" text (14 px, 700, `--text`); one 1 px `--border` hairline above each section; no uppercase or letter-spaced headings. (Soham, 2026-11-24)
  - Check: `src/panelStyle.test.ts`; in the browser, computed background, radius, `--tower-pad` and header font size and weight equal on both panels at 1440, 1024 and 375 widths.

---

## 5. Motion

### 5.1 Tokens

| Token | Duration | Curve | Use | Source |
|---|---|---|---|---|
| `--motion-instant` | 70 ms | `cubic-bezier(0.4, 1, 0.6, 1)` | hover, press | Carbon fast-01 [src]; curve (inference) |
| `--motion-fast` | 110 ms | `cubic-bezier(0.2, 0, 0.38, 0.9)` | fade, toggle | Carbon fast-02 and productive standard [src] |
| `--motion-base` | 150 ms | `cubic-bezier(0, 0, 0.38, 0.9)` | dropdown, small move | Carbon moderate-01 [src]; Atlassian dropdown 150 ms [src] |
| `--motion-moderate` | 250 ms | `cubic-bezier(0, 0.4, 0, 1)` | panel, toast, modal in | Carbon 240 ms, Atlassian modal 250 ms [src]; 250 chosen (inference) |
| `--motion-slow` | 400 ms | `cubic-bezier(0, 0, 0.3, 1)` | tab or page change, large expansion | Carbon slow-01 [src]; Atlassian cap [src] |
| `--motion-dim` | 700 ms | `cubic-bezier(0.2, 0, 0.38, 0.9)` | backdrop dimming | Carbon slow-02 [src] |
| `--motion-tour-travel` | 800 ms | `cubic-bezier(0.5, 0, 0.2, 1)` | tour mock cursor glide only | exception to MOT-2 (inference); value from `previews/walkthrough.html` |
| `--motion-exit-*` | 70 to 75% of enter, min 70 ms | `cubic-bezier(0.2, 0, 1, 0.9)` | any dismiss | Carbon exit curve [src]; ratio (inference) |

Expressive curve for occasional moments only: `cubic-bezier(0.4, 0.14, 0.3, 1)` (Carbon expressive [src]).
Linear: allowed only for constant-rate motion (replay playback at the chosen speed, the spinner's rotation, a progress bar's fill).

- **MOT-1** MUST use only the tokens for durations. The only exception is `--motion-tour-travel`. (Carbon, Atlassian [src])
  - Check: grep `\d+(\.\d+)?m?s\b` in CSS and TS outside the token block. Current hits to migrate: `transition: opacity 0.4s` (`.start-lights`), `0.3s` (`.results`, `.starting-grid`); the previews use many ad hoc durations (0.15 to 1.5 s) and are migrated when they move into the app.
- **MOT-2** MUST keep UI transitions at 400 ms or less. [src: Atlassian 150 to 400 ms]
- **MOT-3** Actions repeated dozens of times a day (hover, row select, play and pause, speed change) MUST be 150 ms or less. [src: Atlassian]
  - Check: list of frequent actions with their token; each is `--motion-instant` or `--motion-fast` or `--motion-base`.
- **MOT-4** MUST make exits shorter than entrances: exit = 70 to 75% of enter, minimum 70 ms. (ratio inference)
  - Check: each exit token is below its enter token.
- **MOT-5** MUST use decelerating curves for entrances and accelerating curves for exits. Raw `linear` only for constant-rate motion (MOT list above). [src: Carbon curves; Fluent 2 on linear]
  - Check: grep `linear`; each hit is on the allow list.
- **MOT-6** Expressive curves MAY be used only for: tab change, tour step, results reveal. Five places at most. (count inference)
- **MOT-7** MUST allow one focal animation at a time: while a car, scene or intro plays in the centre, no second moving element may compete, except chrome (hover, focus, cursor). [src: Atlassian one focal point]
  - Check: by eye with section 12.
- **MOT-8** List reveals SHOULD stagger 20 to 50 ms per item, total 400 ms or less. (inference: no source)
  - Check: measured total stagger.
- **MOT-9** MUST use transform and opacity only in CSS animation (PERF-4). `will-change` is set just before an animation and removed after (PERF-5).

### 5.2 Loading

- **LOAD-1** MUST NOT show a loader for waits under 1 s. [src: NN/g 0.1 s, 1 s, 10 s limits]
  - Check: throttle the network; no loader appears under 1 s.
- **LOAD-2** Between 1 and 10 s, MUST show a static skeleton or spinner with a text label ("Loading the 2026 Sepang race"). Spinners suit 2 to 10 s; skeletons suit full-view loads under 10 s. [src: NN/g]
- **LOAD-3** Over 10 s, MUST show a determinate percent bar. [src: NN/g]
- **LOAD-4** MUST NOT shimmer or pulse skeletons. A spinner MAY rotate (constant-rate, linear allowed). [src: NN/g warns on shimmer]
- **LOAD-5** Every data view MUST have four states: loading, empty, populated, error. An error says what to try. (roadmap, CLAUDE.md Usability)
  - Check: each view has all four; test with no data, no network, and a bad file.

### 5.3 Intro, tour and transitions

- **TOUR-1** MUST be skippable in one action on every step and on the intro. Current `previews/walkthrough.html` has no skip control: gap. [src: M11, inference]
  - Check: Skip button reachable with one Tab or one click at each step.
- **TOUR-2** MUST be replayable from a visible control. Roadmap: a "?" button. Preview has "Replay intro".
- **TOUR-3** MUST remember a hide choice in `localStorage`, read and written in try/catch, and fall back to showing the tour (per-viewer convenience only). Roadmap ACTIONS 11.
- **TOUR-4** Intro length: MUST NOT block the first control for more than 3 s; the preview's intro runs about 2.7 s (inference: no source).
- **TOUR-5** Whole tour SHOULD take 3 minutes or less (the preview promises "about 3 minutes", inference). Each step SHOULD fit one caption.
- **TOUR-6** Tour overlays MUST NOT cover the focused element (A11Y-6).
- **TOUR-7** Highlight popovers SHOULD use driver.js (approved, lazy); the mock-cursor intro stays custom. (research)
- **TRN-1** Tab and mode switches MAY use View Transitions where `document.startViewTransition` exists and MUST fall back to an instant change otherwise (0 KB, feature-detected). [src: MDN; caniuse 93% support]
- **TRN-2** Entrance animations for cards, dialogs and tooltips MAY use `@starting-style` with CSS transitions. [src: Baseline 2024]

### 5.4 Reduced motion

- **RM-1** MUST honour `prefers-reduced-motion: reduce` in CSS and in every canvas or `requestAnimationFrame` loop. Canvas does not follow CSS, so the app listens with `matchMedia` and a `change` listener, and redraws without a reload. [src: web.dev]
  - Check: toggle the OS setting with the page open; motion changes without reload.
- **RM-2** SHOULD offer an in-app "Reduce motion" toggle, default equal to the OS value, stored in `localStorage` (try/catch). (inference)
- **RM-3** MUST replace, not just remove, per type:

| Animation | Normal | Reduced motion |
|---|---|---|
| Car dots on the map | glide at playback speed | jump once per sample step, or cross-fade; still pausable and steppable (A11Y-11) [src: web.dev replaces motion; method inference] |
| Tab or mode switch | 250 to 400 ms transition | instant change |
| Start lights | lamps light one by one | all lamps change at once, no delay (inference) |
| Confetti (chequered flag) | burst | static banner "Chequered flag" (inference) |
| Intro, race mark, donut scenes | animated loop | the final still frame of the scene (roadmap) |
| Map auto-pan | pans to follow | a cut (inference) |
| Camera shake | shakes | removed (inference) |
| Parallax, zoom, animated gradient | present | removed [src: web.dev] |
| Hover lift (tour cards) | `translateY(-2px)` | colour change only (inference) |
| Tour cursor | glides 800 ms | cut between steps (inference) |
| Spinner | rotates | keeps rotating: it is progress feedback [src: web.dev keeps progress motion] |

- **RM-4** Feedback and progress motion MUST stay (progress bars, a press state, a focus ring). [src: web.dev]

### 5.5 Flashing and photosensitivity

- **FLASH-1** MUST NOT flash more than 3 times in any one second. [src: WCAG 2.3.1]
  - Check: frame-count script over each flashing element (to build) or Harding FPA if obtained; until then by eye with section 12.
- **FLASH-2** SHOULD flash 2 times per second or fewer. (margin, inference)
- **FLASH-3** MUST NOT flash saturated red in opposing transitions. Saturated red is R / (R+G+B) of 0.8 or more [src: WCAG 2.3.1 definition]. `--accent` `#e8002d` is 0.84, so it counts. [src]
- **FLASH-4** Start lights SHOULD light one after another and go out together once. (inference)
- **FLASH-5** Confetti MUST last 5 s or less and SHOULD avoid saturated red. (inference)
- **FLASH-6** SHOULD confirm that the walkthrough's chequered wipe (`repeating-conic-gradient` black and white, 0.35 s) is a moving pattern, not a flash (check by eye). (inference)

### 5.6 Animation slots

Source of truth for slot names: `docs/briefs.md` section 2 (`type Slot`). **`src/animationSlots.ts` and `docs/animation-slots.md` do not exist in the repo yet** (checked 2026-11-17). The table below is the design side; the registry is built with the polished finish.

| Slot | Host and call site (planned) | Proposed demo (roadmap default) | Status |
|---|---|---|---|
| `intro` | app start, starter menu | 19 Four cars draw the mark | 19 kept, F1 check pending; alt 16 turntable, 7 lights out |
| `raceLoading` | `loadReplay` | 8 Donuts, Senna-inspired | kept; alt 9 two-car donuts, 30 season-ending donuts (new, pending), 18 rain donuts (wet races), 29 parade |
| `modeSwitch` | tab handler | 7 Lights out, or 17 chequered flag | 7 kept; 17 pending fixes |
| `predictLoading` | Predict view loader | none approved (grid lineup 13 dropped) | gap: pick one |
| `strategyDecision` | Strategy decision card | 12 Pit stop | kept; pending fix (crew moving with car) |
| `emptyState` | both new views | none | gap |
| `underConstruction` | where the title is used | none | gap |

Demo catalogue (ids as in `previews/animations.html`):

| id | Demo | Tags | Status |
|---|---|---|---|
| 7 | Lights out (the one flat animation kept) | Intro, Transition | kept |
| 19 | Four cars draw the mark (race mark) | Intro | kept; pending: check against F1 logo before public use (B2) |
| 8 | Donuts, Senna-inspired | Intro, Loading | kept |
| 9 | Two-car donuts | Intro, Loading | kept |
| 30 | Season-ending donuts | Intro, Loading | new 2026-11-16; pending Soham's view |
| 12 | Pit stop | Transition, Loading | kept; pending fix: pit crew moving with the car |
| 14 | Start: lights and launch | Intro, Transition | kept |
| 15 | Overtake | Loading, Transition | kept; pending fix: cars overlapping |
| 16 | Showcase turntable | Intro | kept; pending fix: parts moving on the turntable |
| 17 | Chequered flag | Transition | kept; pending: more track, pit wall with team and board |
| 18 | Rain donuts | Loading, Intro | kept; pending: natural track, darker car |
| 20 to 28 | Classic cars (section 6.4) | Classic | pending: black Lotus and Mercedes read as dark blobs |
| 29 | Parade of classic cars | Classic, Intro, Loading | kept; pending the classic-car feedback |
| 1 to 6, 10, 11, 13 | earlier and other scenes | | dropped (11 is the figure of eight; 13 the grid lineup) |

- **SLOT-1** Each slot MUST have one approved demo before it ships, and every slot with no demo stays a spinner with a label (LOAD-2). (inference)
- **SLOT-2** A demo MUST be listed in this table with its status before it is used. Dropped demos keep their numbers.

---

## 6. Illustration and car art

### 6.1 Projection and light (as coded)

- **ART-1** MUST use one projection: true isometric, 30 degrees. Code: `isoProject` in `previews/animations.html`: screen x = cx + (x - y) x 0.866 x k; screen y = cy + (x + y) x 0.5 x k - z x k, with `DEFAULT_VIEW` k = 2.0. (The research's 2:1 pixel isometric, about 26.57 degrees, was not adopted.)
  - Check: side-by-side sheet of all cars at the same angle.
- **ART-2** MUST light every scene from one direction. Code: `LIGHT = [0.5, -0.3, 0.8]` in world units (x forward, y left, z up). On screen this reads upper right (computed from the projection). The research's top-left is inference; kept as open question Q5.
  - Check: highlights sit on the upper-right faces of all cars.
- **ART-3** Faces MUST be shaded with the code's ladder: `shade(base, 0.55 + 0.45 x max(0, normal . LIGHT))`, so no face is darker than 55% of its base colour. (The research suggested three steps; the code uses a continuous ladder. Kept.)
- **ART-4** Cars MUST be built from boxes `[x0, x1, y0, y1, z0, z1, colour]` in car units (`carBoxes`): nose at +x, wheels standing on z = 0. Classic shapes use the same units and scale (comment at `previews/animations.html:97`).
  - Check: a new car passes the same sheet check as ART-1.
- **ART-5** Tyres MUST be `#1a1a1a` boxes (`TYRE`) and MUST stand out from their surface: at least 3:1, or a light outline. Current tyre on background: 1.21 (fails). Migration.

### 6.2 Livery rules

- **ART-6** MUST keep liveries colour only: body, accent, nose, helmet, stripe, hub, wing and panel colours. No lettering, digits, sponsor marks, logos or brand names on the car. [src: research I4; inference for the specifics]
- **ART-7** A number panel MUST be a plain coloured block with no digits. (Classic cars note: "plain number panels and no lettering".)
- **ART-8** Helmets MUST be one colour, or one stripe, never a real driver's helmet design (research B5 risk; inference).
- **ART-9** Body colour MUST reach 3:1 against the surface it sits on (`--panel` `#0e0e0e` on the classic cards and map), or the car MUST carry a light trim or outline. Current failures (computed on `#0e0e0e`): Lotus 72 `#262626` 1.28, Lotus 97T `#262626` 1.28, Mercedes W11 `#262626` 1.28, and the rain donuts car `gunmetal` `#3c4249` 1.90. The `#c4c8cc` body of McLaren MP4-23 passes. This is the black Lotus problem: fix with a gold or light trim on the body edge.
  - Check: contrast script over each livery body colour and trim colour.

### 6.3 Crew, figures and track

- **ART-10** MUST build crew as box figures with `CREW` (`previews/animations.html:472`), with no faces, no names and no numbers. Crew use the team's livery colours. (inference)
- **ART-11** Track and scenery MUST be shapes only: tarmac (`#2b2b31` on the grid), white lines (`#e8e8e8`), kerbs, barriers, grandstands. No real circuit logos, no real advertising boards, no traced photos or official maps. (research: outlines from the app's own telemetry are the safest source; inference for the rest)
- **ART-12** Trackside boards MAY show generic words only ("SAFETY CAR", "PIT"). No sponsor names. (inference)
- **ART-13** Track outlines in the app come from the app's own FastF1 position data. Third-party circuit outlines (MultiViewer, Wikimedia) MUST NOT be committed until their licence is confirmed (research).

### 6.4 Classic cars

- **ART-14** The classic list is `CLASSIC_CARS` (previews line 821), nine cars, ids 20 to 28, shown as colour-only drawings with the era's shape. Each MUST read as its era at a glance:

| id | Car | Year | Must read as (from the list's notes) |
|---|---|---|---|
| 20 | Ferrari 1957 | 1957 | cigar body, long round nose, wire wheels, no wings; red with white roundel |
| 21 | Lotus 72 | 1972 | wedge nose, side radiators, tall airbox, big rear wing; black with gold lines |
| 22 | Ferrari 312T | 1975 | flat front plank, tall airbox, wide rear tyres; red with white stripe |
| 23 | Lotus 97T | 1985 | turbo era, low tub, wide low front wing; black with gold lines |
| 24 | McLaren MP4/4 | 1988 | low turbo car; white over red, red rear wing |
| 25 | Ferrari F2004 | 2004 | V10 era, raised nose, wide endplated front wing; red with white |
| 26 | McLaren MP4-23 | 2008 | high nose, wide wings, big sidepods; silver with red nose |
| 27 | Red Bull 2012 | 2012 | high stepped nose, wide wings; dark blue with yellow nose tip |
| 28 | Mercedes W11 | 2020 | hybrid era, halo, shark fin; black with teal lines |

- **ART-15** Classic cars MUST NOT carry sponsor schemes, team names, digits or lettering. Colour cues come from the table; the year is a caption above the car, not painted on it.
- **ART-16** SHOULD order the Parade (id 29) by year, with a year caption above each car. (inference for the caption rule)

### 6.5 Provenance

- **ART-17** Every drawing MUST be original: drawn in code or by hand from scratch, not traced from a photo, logo, poster or video. Each scene and car gets a line in `CREDITS.md` (BRD-9) with author, date and "original".
  - Check: `CREDITS.md` has a line for each scene id and car id.

---

## 7. Icons and favicon

- **ICO-1** MUST use Lucide (ISC, installed) for UI icons, with named imports only. Do not import the whole set (Lucide is about 115 KB gzipped whole [src]).
  - Check: grep `from "lucide"`; every import is a named symbol.
- **ICO-2** MUST use one stroke style: Lucide default stroke, 24 px grid. (inference: keep Lucide's default stroke width)
- **ICO-3** MUST use these sizes: 16 px (inline with 14 px text), 20 px (controls), 24 px (default). No other sizes. (inference)
- **ICO-4** Icon-only controls MUST have an accessible name (`aria-label` or visually hidden text) and a visible tooltip. [src: W3C 4.1.2 practice; inference]
  - Check: axe pass.
- **ICO-5** MUST draw racing glyphs that Lucide lacks (tyre, flag, DRS) as our own SVG on the same 24 px grid and stroke, inline or in `src/`. No third-party glyphs in `public/`.
- **ICO-6** MUST use `currentColor` for icons unless they encode status; a status icon also has a text label (A11Y-3).
- **FAV-1** The favicon and race mark MUST be original: a block mark (the race-mark streaks) or a neutral car silhouette. MUST NOT use the F1 logo, the "F1" wordmark, or team logos (BRD-1).
  - Check: `public/` and `index.html` review. Current state: no favicon file found in `public/` (checked 2026-11-17).
- **FAV-2** SHOULD ship an SVG favicon plus a 180 px touch icon. (inference)

---

## 8. Data visualisation

### 8.1 Chart choice

| Reader question | Chart | Notes |
|---|---|---|
| Who is ahead now? | timing tower (ordered list) | tabular numerals, codes, team dot |
| How did position change over laps? | line, 4 emphasised lines max (DAT-7) | others grey |
| Where is each car on track? | track map, animated dots | driver code on each dot |
| Which tyres, how long? | horizontal stint bars | letter plus colour (DAT-11) |
| How likely is each result? | dot-and-range (80% interval) | DAT-12 |
| How does pace relate to grid? | scatter | labelled points |

- **DAT-1** MUST pick the chart by the reader question in the table. Each chart's title states the finding. [src: FT Visual Vocabulary]
  - Check: each chart component lists its question in its doc comment.

### 8.2 Axes, colour and labels

- **DAT-2** MUST start bar and area value axes at zero. [src: Urban Institute, Analysis Function]
- **DAT-3** MUST NOT use dual axes or 3D. [src]
- **DAT-4** MUST show at most 7 categorical hues at once. For 20 cars, use grey plus one highlight, or small multiples of 2 cars per team. [src: Datawrapper, Analysis Function; layout inference]
  - Check: count distinct hues per view.
- **DAT-5** MUST NOT rely on a 20-entry legend. Use labels at the line end (direct labels) or on the dot. [src: Analysis Function; Wilke beyond about 8 categories]
- **DAT-6** Every car dot MUST show its 3-letter driver code. Teammates MUST differ by shape or line style (solid versus dashed or filled versus ring), not hue alone. [inference, driven by A11Y-3; FastF1 uses line style for teammates]
  - Check: screenshot of a full grid: all 20 codes legible, teammates distinct.
- **DAT-7** MUST keep line charts to at most 4 emphasised lines; the rest grey. Stacked or area charts: at most 5 series; pies: at most 4 slices. [src: Analysis Function, Urban Institute]
- **DAT-8** MUST keep gridlines light and at most about 10 per chart, in `--chart-grid`. [src: Analysis Function]
- **DAT-9** MUST NOT join lines across missing data; draw a gap. [src: Analysis Function]
  - Check: gap rendering test with a missing lap.
- **DAT-10** Every chart MUST have a finding title, a subtitle (data, period, units) and a text alternative (a table or a sentence) near it. [src: Analysis Function]
- **DAT-11** MUST show tyres as letter plus colour, always: S, M, H, I, W (`COMPOUND_STYLE` in `src/colors.ts`). Shape redundancy is the letter. Greyscale must still tell them apart. [src: Formula 1 tyre colours; redundancy inference]
- **DAT-12** Predict uncertainty MUST be a labelled interval (for example 80%) as a solid dot-and-range, never a dashed line. The proof page SHOULD show coverage: "the 80% range held in N of M races" (inference). [src: Analysis Function on dashes; interval labelling inference]
- **DAT-13** MUST give chart furniture its own tokens (`--chart-axis` = `--text-faint`, `--chart-grid` = `--border`), kept apart from data colours. SHOULD make thin data lines brighter or thicker than fills on the dark theme. [src: Datawrapper dark mode]
- **DAT-14** MAY use, for categories beyond the team set: Okabe-Ito or Paul Tol Bright, with black replaced by light grey on dark. [src: Okabe and Ito; Tol]

### 8.3 Track map and tower

- **DAT-15** MUST show map cars as dots with the 3-letter code; retirements and pit-lane cars keep their team colour (CLAUDE.md, 2026-10-22). Sectors use `SECTOR_COLORS` (conflict, see TOK-10). Map buttons stay in the top-left corner (`.map-buttons`).
- **DAT-16** MUST fade a retired car to a faded version of its team colour (opacity 0.4 in `.tower-row.retired`, the same idea on the map), stays where it stopped until race control clears it, then sits in its pit box (CLAUDE.md standing correction, 2026-10-22).
  - Check: the Bottas-at-Sepang case in the browser pane.
- **DAT-17** MUST show pit stops as stationary time only, never the pit-lane time, anywhere in the app (CLAUDE.md, 2026-10-14). Pit status text: `.pit-status`.
  - Check: grep for pit-lane duration labels; none.
- **DAT-18** Interval and gap columns are live gaps on track and say so ("Live gaps on track", existing `::before`). MUST NOT label them as official timing. (CLAUDE.md data decision; roadmap)
- **DAT-19** MUST use `--status-rain` for rain, with a text label ("Raining"), never colour alone.

### 8.4 Timing colours (unverified)

- **DAT-20** Purple (overall fastest), green (personal best) and yellow (slower) timing conventions are widely known but unverified. MUST NOT be codified or used until a primary source is checked. (research)
  - Note: `ARC_PURPLE` `#8b3dff` in `src/circleView.ts:21` is the pit-ghost arc, not a timing colour. Keep it that way.

### 8.5 Dark chart tokens (proposed)

| Token | Value | Notes |
|---|---|---|
| `--chart-axis` | `#8c8c8c` | = `--text-faint` |
| `--chart-grid` | `#2a2a2a` | = `--border`, decorative only |
| `--chart-label` | `#ffffff` | = `--text` |
| `--chart-highlight` | `#ffffff` | the one emphasised series |
| `--chart-dim` | `#3a3a48` | non-highlighted series (inference, value from `.retirement-card-label`) |

---

## 9. Accessibility

- **A11Y-1** MUST meet text contrast: 4.5:1 for normal text; 3:1 for text at 24 px or larger, or 18.5 px bold. No rounding. [src: WCAG 1.4.3]
  - Check: axe or Lighthouse contrast pass in the dark theme. Current failure: `--accent` text (4.47 on black, 4.11 on panel).
- **A11Y-2** MUST give graphics, UI states and focus indicators 3:1 against adjacent colours, including every team colour on the dark surface. Add a light outline ring under 3:1. [src: WCAG 1.4.11, 2.4.7]
  - Check: contrast script over team colours and the tyre set. Current: Lotus-type body 1.28 (ART-9), tyre 1.21 (ART-5), wet blue 3.26 (passes).
- **A11Y-3** MUST NOT rely on colour alone. Every colour-coded item carries a letter, shape or label. Red and green pairs always need a second cue. [src: WCAG 1.4.1]
  - Check: greyscale and colour-blindness emulation screenshot: still readable.
- **A11Y-4** MUST meet the targets in LAY-8 (24 px floor, 40 px app rule, 44 px primary).
- **A11Y-5** Focus MUST be visible: a 2 px ring in `--ring` (`#ffffff`) at 3:1 or more against the surface, through `:focus-visible`. Current `style.css` has no focus rule (zero matches): add one.
  - Check: Tab through every control; each shows the ring.
- **A11Y-6** Focused elements MUST NOT be hidden by overlays: tour popovers, results, starting grid, retirement card. [src: WCAG 2.4.11]
  - Check: tab through each overlay with the overlay open.
- **A11Y-7** Text MUST resize to 200% without loss of content or function. [src: WCAG 1.4.4]
  - Check: browser zoom at 200%.
- **A11Y-8** Motion: auto-starting motion longer than 5 s MUST have a pause or stop control, and on real-time data resume at the current state, not where it paused. [src: WCAG 2.2.2]
  - Check: intro loops and any auto-playing scene have a pause; the replay starts paused or has pause at all times.
- **A11Y-9** Interaction-triggered motion SHOULD be disableable (WCAG 2.3.3, AAA). Covered by RM-2.
- **A11Y-10** MUST label the canvas: `role="img"` with an `aria-label` that states the takeaway ("Sepang 2026, lap 12: Norris leads, Piastri second"). The HTML timing tower and race-control list are the text alternative, not canvas fallback content. [src: ApexCharts audit; table is inference]
  - Check: screen-reader pass on the replay page.
- **A11Y-11** MUST support keyboard use: Space plays and pauses, arrow keys step, Esc closes panels, Tab reaches every control; shortcuts are listed behind "?". Roadmap usability rule. [src: roadmap]
  - Check: keyboard-only run of a replay.
- **A11Y-12** MUST announce only discrete events (laps, overtakes, pit stops, flags, retirements) in a polite region (`role="status"`), coalesced at 2 to 3 s apart (inference). `assertive` only for red flag or crash. Never announce car positions at animation rate. [src: MDN live regions; throttle inference]
  - Check: log announcements over a 5-minute replay; under one per 2 s on average.
- **A11Y-13** MUST add a real border where a shadow carries meaning (for example the retirement card). [src: MDN forced-colors]
  - Check: emulate `forced-colors: active`.
- **A11Y-14** Body text SHOULD sit in the off-white range `#e6e6e6` to `#f2f2f2` (research, inference). Current `--text` is `#ffffff`. Not changed (Q14).

---

## 10. Performance and libraries

### 10.1 Budgets (from `docs/roadmap.md`, reused)

| Measure | Budget | Current (2026-11-16) |
|---|---|---|
| App code before first paint | under 200 KB gzipped | 45 KB gzipped |
| First screen visible | under 2 s, cold cache | not measured |
| Race playable after pick | under 3 s on wifi | race file about 0.9 MB gzipped, 0.3 s download |
| Replay frame rate | 55+ fps at 1x and 8x, 22 cars, 10 s at Sepang and Monaco | not measured |
| Predict or Strategy answer | under 200 ms after a click | not built |
| Every click gives feedback | within 100 ms | not measured |

- **PERF-1** MUST keep app code before first paint under 200 KB gzipped; Predict, Strategy and animations are lazy-loaded. [roadmap]
  - Check: `vite build` output sizes, gzipped.
- **PERF-2** MUST meet the budgets above. [roadmap]
- **PERF-3** SHOULD keep canvas work under 16.7 ms per frame (p95) on the target laptop and phone, driven by `requestAnimationFrame`. [16.7 ms is arithmetic at 60 fps; rAF is inference]
- **PERF-4** CSS animation MUST use only `transform` and `opacity`. [src: web.dev]
  - Check: grep `transition:` and `animation:` for other properties.
- **PERF-5** `will-change` MUST NOT appear in stylesheets; set it from JS before an animation and remove it after. [src: web.dev]
- **PERF-6** MUST meet Core Web Vitals at the 75th percentile, mobile and desktop separately: LCP 2.5 s or less, INP 200 ms or less, CLS 0.1 or less. [src: web.dev]
  - Check: Lighthouse on the live URL.
- **PERF-7** MUST load each library where it is used, by dynamic `import()`: motion after first paint, driver.js on first tour, canvas-confetti at race end, d3 modules when Predict or Strategy opens, the animations module when a slot needs it. [src: research; roadmap]
  - Check: build output shows separate chunks; first-paint chunk does not include them.
- **PERF-8** MUST use these canvas rules: draw static track once to an offscreen canvas; integer coordinates; `alpha: false` context; backing store sized by `devicePixelRatio`, capped at 2; no `shadowBlur` (use pre-rendered gradient sprites). [src: MDN canvas guide; DPR cap is inference]
- **PERF-9** MUST load one tweening library only: motion. GSAP or anime.js only if DOM SVG path-following is needed and Soham agrees. [src: research]
- **PERF-10** MUST measure each new library with a real `vite build` and its size is logged in PLAN.md before the next one is added. [research]

### 10.2 Libraries

| Library | Version in `package.json` | Use | Loads | Size (gzip, whole package unless stated) | Status |
|---|---|---|---|---|---|
| native CSS, View Transitions, `@starting-style`, WAAPI | none | tabs, entrances, intro | first paint, feature-detected | 0 KB | approved |
| `motion` | ^14.14.0 | springs, count-ups, tour cursor | dynamic import after first paint | 3.2 KB mini, 22 KB hybrid [src] | approved, not yet imported |
| `driver.js` | ^1.14.0 | guided tour popovers | on first tour | 15.2 KB measured [src] | approved |
| `canvas-confetti` | ^1.9.4 | chequered flag | at race end | 4.3 KB | approved |
| `lucide` | ^1.73.0 | UI icons | named imports | a few KB (estimate) | approved |
| `d3-scale`, `d3-shape`, `d3-axis`, `d3-array` | ^3.x | Predict and Strategy charts | dynamic import with those tabs | under 30 KB total (unmeasured) | approved |
| `@fontsource/barlow-condensed`, `@fontsource-variable/geist`, `@fontsource-variable/geist-mono` | ^5.3.0 | fonts (OFL) | preload heading and body | 22 to 29 KB each (woff2) | approved, not applied |
| `flag-icons` | ^7.5.0 | national flags on results (MIT) | per flag imported | per flag | approved, in use (`src/flags.ts`) |

**Later (needs a feature and Soham's yes):** `uplot` (50k-point telemetry, 22 KB), `@floating-ui/dom` (8.2 KB, tooltips), `zdog` (7.1 KB, stylised 3D car), `howler` (9.7 KB) or plain Web Audio with CC0 samples, `@formkit/auto-animate` (3.5 KB), `three` (lazy, only with a self-made or verified CC0 car), `@observablehq/plot` (about 90 KB, lazy).

**Not approved:** `intro.js` and `shepherd` (AGPL-3.0); `highcharts` (commercial outside non-commercial use); `apexcharts` (free only under a revenue cap, per research); `echarts`, `plotly`, `vega-lite` (heavy); `visx` (React-only); `lightweight-charts` (finance axes); `pixi.js` (282 KB), `p5`, `paper`, `konva`, `matter` (no benefit for about 20 dots); `lottie`, `dotlottie`, `rive` runtimes (31 to 87 KB plus assets); `theatre.js`, `popmotion`; `tone.js` (82.6 KB); Iconify runtime (third-party request); Google Fonts CDN (self-host instead); `tsparticles` (25.5 KB, 28 dependencies; hand-written particles instead).

- **PERF-11** A library MUST be listed in one of these tables before it is imported. A new library needs a row here and a dated line in section 13.
  - Check: grep `import` of packages not in `package.json`.

---

## 11. Brand, IP and credits

Not legal advice. These are the research's risk-averse defaults and the sources it cites; a lawyer decides the edge cases.

- **BRD-1** MUST NOT use the F1 logo, a stylised "F1" wordmark, or any Formula 1 or FIA logo as branding in the UI, favicon, README or repo. [src: F1 guidelines: no logo use without written licence]
  - Check: review of `public/`, favicon, `index.html`, README.
- **BRD-2** MUST NOT show team logos, sponsor marks or real liveries as such. Team names and colours appear only as data (a colour dot or bar next to the name). [src: research B4; F1 guidelines; inference for team colours]
  - **Current state: NON-COMPLIANT.** `public/teams/` holds 12 team logo files (`alpine.webp`, `aston-martin.webp`, `audi.webp`, `cadillac.webp`, `ferrari.webp`, `haas-f1-team.webp`, `kick-sauber.svg`, `mclaren.webp`, `mercedes.webp`, `racing-bulls.webp`, `red-bull-racing.webp`, `williams.webp`), all tracked in git and loaded by `src/teams.ts`. Decision Q2.
- **BRD-3** MUST NOT commit photos, third-party images, F1 audio or driver photos into `public/` or `src/`. [src: research B4]
  - Check: file list; only own, licensed or flag-icons assets.
- **BRD-4** MUST use team, driver and track names as plain text, used to describe data only, never styled as branding. [src: US nominative fair use summary, Ninth Circuit 15.26; circuits differ]
- **BRD-5** MAY show team colours only as small accents (a dot, a thin bar) next to a name. [inference]
- **BRD-6** MUST show the unofficial disclaimer in the footer of every page, at the top of the README, and in full on an About page. [src: F1 guidelines, OpenF1, FastF1]
  - Required line (F1, quoted in research): "This website is unofficial and is not associated in any way with the Formula 1 companies."
  - Draft long form (research, inference, Soham to confirm): "This is an unofficial fan project. It is not associated with, endorsed by or sponsored by Formula One World Championship Limited, Formula One Management, Formula One Licensing B.V., the FIA, any Formula 1 team or driver, or any track or event organiser. F1, FORMULA ONE, FORMULA 1, FIA FORMULA ONE WORLD CHAMPIONSHIP and GRAND PRIX are trade marks of Formula One Licensing B.V. Team, driver and track names are used only to describe data."
  - **Current state: NON-COMPLIANT.** The phrase "unofficial" does not appear in `index.html`, `README.md` or `src/`.
- **BRD-7** App name, domain, repo and logo SHOULD NOT contain "F1" or "Formula 1". Used only in descriptive text. (inference: F1 guidelines silent) **Current state:** `package.json` name and the repo are `f1-race-companion`. Decision Q3.
- **BRD-8** MUST keep the project non-commercial: no ads, no paid tier, no sale of data. Page source MUST have no ad or payment scripts. [src: OpenF1 and Jolpica CC BY-NC-SA, Open-Meteo terms]
  - Check: grep the built `dist` for ad and payment script hosts.
- **BRD-9** SHOULD treat donations as off-limits until the licensors are asked (inference). Q4.
- **BRD-10** `CREDITS.md` MUST list every data source, font, icon set, sound, image and drawing with its URL, licence, author and date. Research named `ATTRIBUTION.md`; the project name is `CREDITS.md`. **Current state: the file does not exist.** [src: OpenF1, openfontlicense.org]
- **BRD-11** Credits block (About and README) MUST name:
  - OpenF1: CC BY-NC-SA 4.0 [src]
  - Jolpica-F1: CC BY-NC-SA 4.0 [src]
  - Open-Meteo: CC BY 4.0, non-commercial; exact attribution text not verified (Q15) [src: open-meteo.com terms]
  - FastF1: build-time tool, needs F1TV for most features (licence not verified) [src]
  - Fonts: Barlow, Geist, Geist Mono, OFL-1.1, with licence files shipped (inference)
  - flag-icons: MIT [src: package]
- **BRD-12** Exported data files SHOULD carry a CC BY-NC-SA 4.0 licence note beside the data folder. ShareAlike reading unverified. [src: CC BY-NC-SA 4.0; legal reading inference]
- **BRD-13** Sound MUST be off by default, start only after a user gesture, and use CC0 samples only (Kenney, Freesound's CC0 filter). Pixabay audio is not used in the repo (its licence forbids standalone redistribution). [src: research]
- **BRD-14** An About page MUST show a contact address for takedown requests. The address is Soham's choice (Q16).
- **BRD-15** Data-source terms MUST be re-checked each semester; the date goes in section 13. [inference]

---

## 12. Review checklist

Run before any visual change is committed or published. Pass or fail each line; a fail blocks the commit unless Soham accepts it in section 13.

**Tokens**
- [ ] No new hex or px literal in component CSS (TOK-1, LAY-1).
- [ ] New colour tokens are six-digit hex and `src/theme.test.ts` passes (TOK-3).
- [ ] No token renamed without an alias and a dated line (TOK-6).
- [ ] Tyre hues used only for tyres (TOK-10).

**Type and layout**
- [ ] Text 14 px or more, captions 12 px or more (TYP-3).
- [ ] Timing and position columns use tabular numerals (TYP-2).
- [ ] No page scroll at 375, 768 and 1280 widths; map does not move on tab switch (LAY-5, LAY-6, LAY-7).
- [ ] Controls 40 px or more; nothing under 24 px (LAY-8).
- [ ] Replay tower and race control column share one card style and one header style (PNL-1).

**Motion**
- [ ] Durations are tokens (MOT-1).
- [ ] UI transitions 400 ms or less; frequent actions 150 ms or less (MOT-2, MOT-3).
- [ ] Exits shorter than entrances (MOT-4).
- [ ] No raw `linear` outside the allow list (MOT-5).
- [ ] One focal animation on screen at a time (MOT-7).
- [ ] No loader under 1 s; no shimmer (LOAD-1, LOAD-4).
- [ ] Four states on every data view: loading, empty, populated, error (LOAD-5).
- [ ] Tour and intro skippable and replayable (TOUR-1, TOUR-2).
- [ ] Reduced-motion fallback exists for every animation on the list (RM-1, RM-3).
- [ ] No flash over 3 per second; no saturated-red flashing (FLASH-1, FLASH-3).

**Illustration**
- [ ] One projection and one light direction on every car (ART-1, ART-2).
- [ ] Liveries colour only; no digits, lettering, logos or sponsors (ART-6, ART-7, ART-15).
- [ ] Body and tyre contrast 3:1 or outlined (ART-5, ART-9).
- [ ] Every drawing listed in `CREDITS.md` as original (ART-17, BRD-10).

**Icons**
- [ ] Named Lucide imports; icon-only controls have names (ICO-1, ICO-4).

**Data**
- [ ] Chart matches its reader question; axes start at zero for bars (DAT-1, DAT-2).
- [ ] At most 7 hues per view; every car dot has its 3-letter code; teammates differ by shape (DAT-4, DAT-6).
- [ ] Tyres show letter plus colour (DAT-11).
- [ ] Pit stops show stationary time only (DAT-17).
- [ ] Retired cars fade in team colour (DAT-16).

**Accessibility**
- [ ] Contrast: text 4.5:1 (3:1 large); graphics 3:1; no colour-only cue (A11Y-1, A11Y-2, A11Y-3).
- [ ] Focus visible and not covered (A11Y-5, A11Y-6).
- [ ] Canvas has `role="img"` with a takeaway label; HTML tower is the text alternative (A11Y-10).
- [ ] Keyboard run: Tab, Space, Esc (A11Y-11).

**Performance**
- [ ] App code before first paint under 200 KB gzipped; new library lazy and logged (PERF-1, PERF-7, PERF-10).
- [ ] Animation uses transform and opacity only (PERF-4).

**Brand**
- [ ] No F1 or team logos, sponsor marks or photos in `public/` or `src/` (BRD-1, BRD-2, BRD-3).
- [ ] Unofficial disclaimer on the page footer and README (BRD-6).
- [ ] No ad or payment script in the build (BRD-8).

**Current compliance snapshot (2026-11-17)**

| Area | State | Rules |
|---|---|---|
| Team logos in `public/teams/` | fail | BRD-2, BRD-3 |
| Unofficial disclaimer | fail | BRD-6 |
| `CREDITS.md` | missing | BRD-10 |
| Reduced-motion handling | none in app or previews | RM-1 |
| Focus style in `style.css` | none | A11Y-5 |
| Accent as text | fails 4.5:1 | TOK-8, A11Y-1 |
| Lotus, Mercedes and gunmetal bodies; tyres | fail 3:1 | ART-5, ART-9, A11Y-2 |
| Text under 14 px | in tower, feed, pit | TYP-3 |
| Targets under 40 px | tabs and feed items | LAY-8 |
| Walkthrough skip control | missing | TOUR-1 |
| Ad hoc durations | `0.3s`, `0.4s` in CSS and previews | MOT-1 |
| `src/animationSlots.ts` | not built | SLOT-1 |
| Fonts | installed, not applied | TYP-1 |
| Canvas token module | `src/tokens.ts` not built | TOK-12 |

---

## 13. Open questions and decisions log

### 13.1 Questions for Soham (recommended option first)

- **Q1 Fonts.** (a) Barlow Condensed headings, Geist body, Geist Mono numbers (recommended); (b) keep `system-ui`.
- **Q2 Team logos in `public/teams/`.** (a) Remove them and use a team colour dot with the 3-letter code (recommended, BRD-2); (b) keep them, with the reason written in section 13. The logos are on the live site now.
- **Q3 "F1" in the repo and package name.** (a) Rename to a name without "F1" (recommended, BRD-7); (b) keep and use only in text. Renaming touches the repo and the GitHub Pages URL.
- **Q4 Donation button.** (a) No (recommended, BRD-9); (b) yes, after asking OpenF1, Jolpica and Open-Meteo.
- **Q5 Light direction.** (a) Keep the code's upper right (recommended, ART-2); (b) switch to top left (research).
- **Q6 Sector colours and red accent that repeat tyre hues.** (a) Move sectors to Okabe-Ito and keep the accent for UI (recommended, TOK-10); (b) keep as is.
- **Q7 Animation picks per slot.** Confirm or change the roadmap defaults in 5.6: intro 19, raceLoading 8, modeSwitch 7 or 17, strategyDecision 12. Which demo for predictLoading (no approved demo now)?
- **Q8 Demo 11.** The preview comment says 11 was dropped, but the 2026-11-16 note says "drop 10, 11's path and 13". Confirm 11 is fully dropped.
- **Q9 Race mark.** Is "Four cars draw the mark" (19) checked against the F1 logo before it goes public? Also check the walkthrough's three-stripe logo (`previews/walkthrough.html`, `#e50914` fill).
- **Q10 Classic-car helmets.** (a) One colour per helmet (recommended, ART-8); (b) keep the striped helmets.
- **Q11 Senna name.** Keep "Senna" in the demo title and livery key `senna` (a driver's name, nominative), or rename to a neutral word? (a) keep, nominative only (recommended); (b) rename.
- **Q12 Tour length.** Accept the intro under 3 s and tour under 3 minutes (TOUR-4, TOUR-5, inference)?
- **Q13 Minimum text size.** (a) Keep 14 px as the rule and move tower and feed up (recommended, TYP-3); (b) allow 12 px for tower codes and feed text.
- **Q14 Dark base.** Keep `#000000` (guarded by the theme test, Soham's 2026-11-03 choice) rather than research's `#121212` (recommended).
- **Q15 Open-Meteo attribution.** Confirm the exact wording from open-meteo.com before publishing (BRD-11).
- **Q16 Takedown contact.** Answered 2026-11-18: Soham chose the GitHub Issues link of the project repository (https://github.com/sohammd2/f1-race-companion/issues), not his email, on the About page (BRD-14). The repo must have Issues turned on.
- **Q17 In-app reduce-motion toggle.** Add it (recommended, RM-2) or rely on the OS setting?
- **Q18 Timing colours.** Confirm the purple, green and yellow conventions from a primary source before they are used (DAT-20).

### 13.2 Decisions log

- **2026-11-24. Replay side panels share one card style (Soham: "Match the right side panel formatting with the left side"; PNL-1).** The race control column is now a card like the tower (`--panel`, `--radius-lg`, `--tower-pad` padding, from one shared rule); its flag line ("Green flag" when nothing else is out) and the Pit lane and Race control titles take the tower header's bold 14 px sentence case; weather and Overtake are faint 13 px lines, no longer uppercase; one hairline above each section; empty states are left-aligned faint lines ("No cars in the pit lane", "No race control messages yet"). On a phone the column is 360 px tall so race control scrolls inside. Guarded by `src/panelStyle.test.ts`.
- **2026-11-24. Playback bar at the toolbar size (Soham: "Match playback controls formatting (sizing and spacing) to that of the top toolbar").** Play and Speed join the header controls' shared rule (`.home-button, .race-picker, .play, .controls select`) through the `--toolbar-height` 32 px, `--toolbar-text` 0.85rem and `--toolbar-pad` 5 px 8 px tokens; the bar's gap is the picker row's `--toolbar-gap` (8 px 16 px); the Speed label uses the header labels' style; the clock is 0.85rem Geist Mono; Play keeps its red fill. This supersedes the 40 px bottom-bar controls below (LAY-8 and TYP-3 exception for these controls only); the scrubber keeps its 24 px hit area. Guarded by `src/panelStyle.test.ts` and `src/typeScale.test.ts`.
- **2026-11-24. Replay right-hand panel text 13 px (Soham, I-055; TYP-3 exception).** The status lines, Pit lane and Race control use one token, `--text-panel: 0.8125rem`, and only there (`src/typeScale.test.ts` checks); the lap counter moved to the tower's header line (I-054), whose "Lap n/total" stays 14 px; the "live gaps on track" note (DAT-18) is now the tower list's accessible name.
- **2026-11-24. Replay text 14 px, controls 40 px (TYP-3, LAY-8; fix rows 3, 4, 9).** Every Replay text is at least 0.875rem; the four slim header controls (I-037) stay 13.6 px and 32 px. Bottom-bar controls (Play, Speed) are 40 px, Speed in the picker look at 14 px; map buttons, feed rows, panel close buttons 40 px. Exceptions: the scrubber is a 24 px hit area around the browser's slim track, the tower corner switch stays 24 px (Soham placed it), and the Results panel's Official / Fantasy tabs stay 31 px and 12 px (they use the `.tower-tab` rule, frozen with the tower).
- **2026-11-24. Tower text and row sizing kept as committed at Soham's request.** The timing tower's rules (`.timing-tower`, `.tower-*`, its "Live gaps on track" label) and the shared `.team-badge` text (shown only while a logo loads or when one is missing) stay as committed, below 14 px where they were (TYP-3 exception); the tower rows still shrink to fit 22 cars instead of scrolling.
- **2026-11-20. Header controls follow the slim picker size (Soham, I-037).** Home, Season, Race and Session share one rule in `src/style.css` (`.home-button, .race-picker`) at the Season and Race pickers' original size: 32 px tall, 0.85rem (13.6 px) text, 5 px 8 px padding, 1 px `--border`, `--radius-md`. Soham's slim size wins over LAY-8's 40 / 44 px and TYP-3's 14 px for these header controls only; each stays above the 24 px WCAG 2.5.8 floor. Predict and Strategy pickers keep 44 px.
- **2026-11-20. Replay columns resized (Soham, I-040).** Tower 176 to 190 px and one view with no tabs (LAY-6 updated): position 20, badge 22, code 28, one value (gap to leader or interval, switched from the leader's cell), tyre letter 12 and an 8 px status slot with 6 px gutters, after Soham's broadcast-tower reference, race control / pit lane column 250 to 196 px; the map takes the rest.

- **2026-11-17. Home restyled to match the app (Soham: "Pane needs to match the rest of the aesthetic, keep the theme from before on the home page too, use shadcn").** The four solid colour quarters are replaced by dark shadcn/ui-style cards in plain CSS (no shadcn, React or Tailwind installed): `--card` panel background, 1 px `--border`, `--radius` 8 px, same 2x2 full-bleed layout. shadcn names added as aliases of the flat tokens (`--foreground`, `--card`, `--card-foreground`, `--muted`, `--muted-foreground`, `--radius`; TOK-2 names unchanged) plus one new primitive `--panel-raised: #1a1a1a` for hover. `--mode-*` now hold muted accents used only for the glyph, a 2 px top rule and the hover border: Replay `#9d95dc`, Predict `#6db5ad`, Strategy `#cf8a62`, Data `#cf8bb4` (3:1 or more on panel, raised and black; at least 20 degrees of hue from every tyre colour). `--on-mode` removed. Home button and Take the tour link now use the map-button look. Guarded by `src/homeModel.test.ts`.
- **2026-11-17. Approved by Soham: "go with all your recommendations".** Answers to 13.1, recommended option each time: Q1 Barlow Condensed, Geist, Geist Mono; Q2 remove team logos (colour dot plus 3-letter code); Q3 rename the repo and package without "F1" (renames the live link: do as its own step and tell Soham the new URL); Q4 no donation button; Q5 keep upper-right light; Q6 sectors move to Okabe-Ito, accent stays UI-only; Q7 slots: intro 19, raceLoading 8, modeSwitch 17, strategyDecision 12, predictLoading 14 (Claude's pick, no demo fit better; Soham may change); Q8 11 fully dropped (blue livery kept); Q9 race mark and walkthrough logo checked against the F1 logo before going public; Q10 one colour per helmet; Q11 keep "Senna" nominative; Q12 intro under 3 s, tour under 3 minutes; Q13 14 px minimum, tower and feed move up; Q14 keep `#000000`; Q15 Open-Meteo wording confirmed from open-meteo.com before publishing; Q16 takedown contact: still needed from Soham; Q17 in-app reduce-motion toggle added; Q18 timing colours confirmed from a primary source before use. Each is implemented as its own step; none is done yet.

- **2026-11-17.** Document created from `reports/Design standards for web apps.md` and `reports/F1 app visualization animation libraries.md`, checked against the code. Research (inference) rules kept as written. Flat token names kept, not `--color-*` (TOK-2). Dark-only app; light theme out of scope until asked (TOK-5). Conflicts with the research recorded in sections 3 and 9: `#000000` base kept (TOK-9); top-left light replaced by the code's upper right, pending Q5 (ART-2); the research's `ATTRIBUTION.md` replaced by `CREDITS.md` (BRD-10); the roadmap's "reduced motion means still images" combined with the research's cross-fade or jump, per item (RM-3).
- **2026-11-17.** Gaps found in the current state, listed in section 12: team logos in `public/teams/` tracked in git (BRD-2, Q2); no unofficial disclaimer (BRD-6); no `CREDITS.md`; no reduced-motion handling; no focus style; `src/animationSlots.ts` and `docs/animation-slots.md` not built.
- **2026-11-16.** Soham's animation feedback, uncommitted (`previews/animations.html` shows as modified in git): drop 10, 11's path and 13; 19 one-colour streaks with the F stem parallel to the 1; new three-car season-ending donuts (30); fix the pit crew moving with the car (12), cars overlapping (15) and parts moving on the turntable (16); more track and a pit wall with team and board (17); natural track and darker car (18); classic cars: Soham to say which look wrong (the black Lotuses and Mercedes read as dark blobs). PLAN.md asks for the feedback to be finished or redone before the planning work.
- **2026-11-16.** Classic cars tribute added: nine colour-only drawings, ids 20 to 28, with no sponsor marks (ART-14, ART-15).
- **2026-11-16.** Budgets and usability protocol adopted from `docs/roadmap.md` as written (PERF-1, PERF-2, LAY-8, TYP-3, A11Y-11).
- **2026-11-16.** Libraries installed, none yet imported; approved list in section 10.2.
- **2026-11-15.** Work routed by model and effort; data layer frozen. The frozen Replay data layer is not a visual matter and is outside this document.
- **2026-10-22, 2026-10-14.** Standing corrections on retirements (DAT-16) and stationary-only pit times (DAT-17), kept as written in CLAUDE.md.
