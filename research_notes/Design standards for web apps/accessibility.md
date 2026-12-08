# Accessibility standards for animation, colour and visuals (dark-themed, motion-heavy, colour-coded web app)

## 1. WCAG 2.2 success criteria (number, level, practical rule)

### Takeaway
Adopt 2.3.1 (A), 2.2.2 (A), 1.4.1 (A), 1.4.3 (AA), 1.4.11 (AA), 1.4.4 (AA), 2.4.7 (AA), 2.4.11 (AA), 2.5.8 (AA) as hard requirements, and 2.3.3 (AAA) and 1.4.6 (AAA) as targets. Each is checkable with a numeric threshold or a yes/no test.

### Cited Findings
- 2.3.1 Three Flashes or Below Threshold (A): no more than three general flashes and/or red flashes in any one-second period. Alternatively passes if concurrent flashing covers no more than 0.006 steradians within any 10 degree visual field (25% of that field). Reference: 341 x 256 px at 1024x768 approximates 10 degrees = 87,296 square CSS px. — [W3C Understanding 2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)
- General flash: pair of opposing luminance changes of 10% or more of max relative luminance (1.0), where the darker image is below 0.80 relative luminance. In cd/m2 (ITU-R BT.1702): change of 20 cd/m2 or more when darker image is below 160 cd/m2; HDR darker state at or above 160 cd/m2 uses Michelson contrast >= 1/17. — same source
- Red flash: any pair of opposing transitions involving a saturated red; WCAG 2.2 defines saturated red as R/(R+G+B) >= 0.8 and chromaticity difference between states > 0.2 (CIE 1976 UCS). — same source
- 2.3.1 exception: fine balanced patterns (white noise, checkerboards with squares smaller than 0.1 degree). Test at largest viewable scale, loops analysed while looping. Tools named: Harding FPA, Trace Center PEAT (technique G15). — same source
- 2.2.2 Pause, Stop, Hide (A): moving/blinking/scrolling content that (1) starts automatically, (2) lasts more than five seconds and (3) is presented in parallel with other content needs a mechanism to pause, stop or hide it, unless essential. Auto-updating content: mechanism can instead control update frequency; no 5-second exception. — [W3C Understanding 2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html)
- 2.2.2 practical: one control that affects all motion is preferred; do not stop motion only on focus/hover; for real-time data, resume at the current state not where paused; a sole-content loading animation is generally exempt. — same source
- 2.3.3 Animation from Interactions (AAA): "Motion animation triggered by interaction can be disabled, unless the animation is essential to the functionality or the information being conveyed." Sufficient techniques C39 (CSS prefers-reduced-motion), SCR40 (same query via JS). Essential = removal would fundamentally change information or functionality. Scrolling is essential; added parallax is not. — [W3C Understanding 2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)
- 1.4.3 Contrast (Minimum) (AA): 4.5:1 normal text; 3:1 large text (>= 18 pt or 14 pt bold, about 24 px and 18.5 px). Ratios not rounded (4.499 fails). — [W3C Understanding 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
- 1.4.6 Contrast (Enhanced) (AAA): 7:1 for normal text (the page does not state the large-text figure; the commonly cited 4.5:1 is not verified here). — same source
- 1.4.11 Non-text Contrast (AA): UI components/states and graphical objects needed to understand content need at least 3:1 against adjacent colours. Chart lines need 3:1 against background but not against each other if little overlap; pie slices must be distinguishable unless labels/values convey the same info; focus and selected states must meet 3:1; hover must not reduce contrast; disabled components exempt. — [W3C Understanding 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
- 1.4.1 Use of Color (A): "Color is not used as the only visual means of conveying information." For charts: add pattern, shape or direct label (G111, G14); legend; text alternative includes colour-conveyed info (F13 failure); a lightness difference of at least 3:1 counts as an extra cue, but add another indicator for hue pairs like red/green. — [W3C Understanding 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)
- 1.4.4 Resize Text (AA): text resizable up to 200% without loss of content or functionality (excluding captions and images of text); no loss at any incremental step. — [W3C Understanding 1.4.4](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html)
- 2.4.7 Focus Visible (AA): keyboard focus indicator visible; indicator is non-text content so must meet 1.4.11 3:1; removing focus by script or invisible outline is a failure. — [W3C Understanding 2.4.7](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html)
- 2.4.11 Focus Not Obscured (Minimum) (AA): "When a user interface component receives keyboard focus, the component is not entirely hidden due to author-created content." Partial obscuring allowed. — [W3C Understanding 2.4.11](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)
- 2.5.8 Target Size (Minimum) (AA): pointer targets at least 24 x 24 CSS px, except: spacing (24 px circle centred on each undersized target must not overlap another target/circle), equivalent control, inline, user-agent control, essential. 2.5.5 Enhanced uses 44 x 44 CSS px (recommended for important controls; level not stated on the fetched page). — [W3C Understanding 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)

### Inferences
- A moving-dots track map that auto-plays for more than 5 seconds needs a global pause control (2.2.2); a replay that is the app's core function may be argued "essential", but a pause control is cheap and removes the argument.
- Safe design target for checks: flashes at most 2 per second, or keep flashing area well under 87,296 CSS px (about 341x256).
- Suggested house rule: 44 px targets for primary controls, never below 24 px.

### Gaps
- 1.4.6 large-text ratio, 2.4.13 Focus Appearance numeric thresholds and 1.4.10 Reflow text were not confirmed on fetched pages (not in the page text returned). Check Understanding pages directly.

## 2. prefers-reduced-motion, prefers-color-scheme, prefers-contrast, forced-colors

### Takeaway
Treat reduced motion as "reduce and replace", not "remove": keep essential/feedback motion, drop decorative and large-area motion, and handle JS/canvas animation via matchMedia with a change listener.

### Cited Findings
- Values: `reduce`, `no-preference`. CSS: `@media (prefers-reduced-motion: reduce) {...}` or the inverse `no-preference` pattern, which also covers browsers lacking support. — [web.dev](https://web.dev/articles/prefers-reduced-motion); [W3C C39](https://www.w3.org/WAI/WCAG22/Techniques/css/C39.html)
- JS: `const mq = window.matchMedia('(prefers-reduced-motion: reduce)'); mq.addEventListener('change', ...)`; parentheses required; CSS updates automatically but JS animations (canvas/requestAnimationFrame) do not, so listen for changes. — [web.dev](https://web.dev/articles/prefers-reduced-motion)
- web.dev: reduce decorative effects (parallax, zooming, animated gradients), autoplaying/background video, unneeded reveals; keep motion that gives feedback or communicates progress; animated images can be placed behind a `<picture>` source with `media="(prefers-reduced-motion: no-preference)"` and a static `<img>` fallback. The article does not name replacement patterns (fades) — that is a design choice. — same source
- C39 test: enable the OS reduce-motion setting and confirm each motion is either essential or suppressed. SCR40 is the JS equivalent (per 2.3.3 page). — [C39](https://www.w3.org/WAI/WCAG22/Techniques/css/C39.html)
- forced-colors: `none` | `active`. In active mode browser overrides color, background-color, border-color, outline-color, SVG fill/stroke; box-shadow and text-shadow forced to none; non-URL background-image none; use system colours (Canvas, CanvasText, ButtonText) and `forced-color-adjust: auto|none|preserve-parent-color`. MDN advises small fixes only, not a separate design; e.g. add a real border where a shadow carried meaning. — [MDN forced-colors](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/forced-colors)
- prefers-contrast values (`no-preference`, `more`, `less`, `custom`) — stated from general knowledge in the MDN fetch, not verified from a page.
- Chrome DevTools Rendering tab can emulate prefers-color-scheme, forced-colors (active/none), prefers-contrast (more/less/custom), prefers-reduced-motion (reduce), prefers-reduced-transparency (Chrome 118+). — [Chrome DevTools docs](https://developer.chrome.com/docs/devtools/rendering/emulate-css)

### Inferences
- Replacements for this app: dots jump (or cross-fade) between positions instead of gliding at high speed; confetti becomes a static banner/fade; start lights switch on instantly with no flashing; camera shake removed; map auto-pan becomes a cut. Canvas pixels are not changed by forced-colors, so keep non-colour cues (letters, shapes) in the canvas itself.
- Also provide an in-app "Reduce motion" toggle defaulting to the OS value (satisfies 2.3.3 for users whose OS setting is not set).

### Gaps
- `prefers-contrast` page on MDN not fetched; `prefers-color-scheme` details not separately fetched.

## 3. Photosensitivity (flash thresholds, design rules)

### Takeaway
The WCAG numbers are: 3 flashes/second maximum, general flash = 10% relative-luminance swing with darker state below 0.80, red flash = saturated red transition, area limit about 341x256 px (25% of 10 degrees). Design to stay well below them rather than test at the limit.

### Cited Findings
- All thresholds as in section 1 (2.3.1) — [W3C Understanding 2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)
- The Harding FPA and Trace Center PEAT are named as test tools; the page does not describe the Harding test procedure itself. — same source

### Inferences (design rules, not sourced)
- Start lights: light up one at a time (sequential on-state, no on/off flicker); lights going out is a single transition, not repeated; keep each lamp small.
- Confetti: avoid saturated-red high-contrast particles; limit count/area and duration under 5 s (2.2.2); skip entirely under reduced motion.
- Full-screen colour flashes (e.g. red flag, yellow flag): use a slow fade or a static banner/border, never repeated on/off; at most one transition per second.
- Camera shake: remove under reduced motion, otherwise small amplitude and short duration.

### Gaps
- Harding test internals (pattern/duration criteria) not found in fetched sources.

## 4. Colour-blind-safe design

### Takeaway
Use a vetted palette (Okabe-Ito or Tol) for at most about 7-9 hues and add redundant encodings; for 20 drivers/10 teams, colour alone cannot work, so pair team colour with driver code letters, shape/line style, and interaction-based highlighting.

### Cited Findings
- Okabe-Ito (Wong) palette: orange #E69F00, sky blue #56B4E9, bluish green #009E73, yellow #F0E442, blue #0072B2, vermillion #D55E00, reddish purple #CC79A7, black #000000 (some packages substitute grey #999999). — [ConceptViz reference](https://conceptviz.app/blog/okabe-ito-palette-hex-codes-complete-reference) (secondary source; matches R package tables, e.g. [colorblindr](https://rdrr.io/github/clauswilke/colorblindr/src/R/palettes.R))
- Okabe-Ito design guidance: alternate warm and cool colours; when pairing two warm/cool colours make brightness or saturation clearly different; avoid low-saturation/low-brightness combos; avoid colours between yellow and green; use darker blue/orange for thin lines and small objects instead of sky blue/yellow; do not rely on colour alone (shapes, positions, line types, hatching). — [Okabe & Ito, J*Fly](https://jfly.uni-koeln.de/color/)
- Paul Tol qualitative schemes — [Tol notes](https://sronpersonalpages.nl/~pault/):
  - Bright (7): #4477AA #EE6677 #228833 #CCBB44 #66CCEE #AA3377 #BBBBBB (colour-blind safe; poor in greyscale)
  - High-contrast (3): #004488 #DDAA33 #BB5566 (works in greyscale)
  - Vibrant (7): #EE7733 #0077BB #33BBEE #EE3377 #CC3311 #009988 #BBBBBB
  - Muted (9): #CC6677 #332288 #DDCC77 #117733 #88CCEE #882255 #44AA99 #999933 #AA4499 (grey #DDDDDD for bad data)
  - Light (9): #77AADD #EE8866 #EEDD88 #FFAABB #99DDFF #44BB99 #BBCC33 #AAAA00 #DDDDDD (for labelled fills, not lines on white)
- WCAG: colour must not be the only cue; add pattern/shape/direct labels; legend; 3:1 lightness difference counts as a cue. — [1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)
- Testing: Chrome DevTools emulation page fetched did not list vision-deficiency options — [DevTools](https://developer.chrome.com/docs/devtools/rendering/emulate-css) — but the Rendering tab does include them per general knowledge (unverified here).

### Inferences
- Tyre compounds (3): encode as letter (S/M/H) plus shape (e.g. circle/ring/square) in addition to red/yellow/white; only 3 hues, so redundancy is easy.
- 10 teams exceed any safe hue count (max about 7-9): treat team colour as a secondary cue; primary identity = 3-letter driver code label on the dot; teammates differ by shape (filled vs ring) or line style (solid vs dashed).
- 20 chart series: direct end-of-line labels, highlight-on-hover/focus (dim others to low opacity), selectable subsets, small multiples by team (2 series each); never rely on a 20-entry legend.
- Official team colours can fail 3:1 against a dark background (e.g. dark blue teams); lighten or add a light outline ring and verify ratio.

### Gaps
- Viridis hex values and ColorBrewer qualitative sets not fetched (viridis is sequential, not suited to categorical data anyway). Coblis not fetched. Okabe-Ito hexes come from secondary sources, not the original paper.

## 5. Canvas accessibility and live announcements

### Takeaway
A canvas is opaque to assistive tech: give it a role and name, provide a real table/text alternative outside the canvas, add keyboard operation, and announce only meaningful race events via a throttled polite live region.

### Cited Findings
- Canvas is a single image by default; use `role="img"` with `aria-label` stating the takeaway; fallback content inside `<canvas>` is read as one run (no table navigation), so prefer a separate navigable data table (visually hidden or in `<details>`); keyboard needs tabindex plus key handling or overlaid focusable elements; a live region can announce the focused data point. — web-search synthesis ([ApexCharts audit](https://apexcharts.com/blog/charting-library-accessibility-audit/), [mgifford best practices](https://mgifford.github.io/ACCESSIBILITY.md/examples/CHARTS_GRAPHS_ACCESSIBILITY_BEST_PRACTICES.html), [Paul J. Adam canvas demo](https://pauljadam.com/demos/canvas.html)); lower-authority third-party sources, not read in full.
- Live regions: `aria-live="polite"` is the normal choice; `assertive` only for critical, sparingly; `role="status"`/`log` are implicit polite regions; `role="alert"` for errors; `aria-atomic="true"` announces the whole region; put regions in initial markup or delay content injection with setTimeout. — [MDN Live regions](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions)
- MDN gives no explicit throttling advice; debouncing to announce only the settled value or announcing only meaningful state changes is general practice. — same source

### Inferences
- Do not put the 20 cars' positions in a live region at animation rate. Announce discrete events only (lap changes, overtakes, pit stops, flags, retirements) from a `role="log"` or polite region, with a minimum gap (about 2-3 s) and queue/coalesce; use `assertive` only for red flag/crash.
- Provide a timing-tower HTML table (positions, gaps, tyre letter) updated at most once per lap/few seconds as the text alternative; keyboard shortcuts for play/pause, step, speed, focus driver.

### Gaps
- No W3C/MDN canonical page on canvas alternatives was fetched (WCAG technique pages for canvas not read). Throttling interval values are unsourced recommendations.

## 6. Dark-theme specifics

### Takeaway
Use a dark grey base, not pure black, with off-white text; raise surfaces with lighter shades; desaturate accents; still verify every pair numerically (4.5:1 text, 3:1 graphics).

### Cited Findings
- Material dark theme: surface #121212; white on it is 15.8:1; avoid pure black #000000 background; elevation shown by lighter overlays rather than shadows only; use desaturated accents; keep at least 4.5:1. — [Material Design dark theme](https://m2.material.io/design/color/dark-theme.html)
- In forced-colors mode box-shadow is removed, so shadow-based elevation disappears; add borders. — [MDN forced-colors](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/forced-colors)

### Inferences
- Use off-white (about #E6E6E6 to #F2F2F2) for body text instead of #FFFFFF to reduce glare/halation; muted secondary text must still reach 4.5:1.
- Accents: lighten and reduce saturation (e.g. HSL saturation about 50-70%) so they stay above 3:1 on the base without vibrating; check each team colour.

### Gaps
- Apple HIG, NN/g and Deque dark-mode pages not fetched; Material's overlay percentage table not captured from the fetch.
