# Motion and animation design guidelines (as of Nov 2026)

## 1. What do the major design systems say about purpose, duration, easing, staggering and exit-faster-than-enter?

### Takeaway
Carbon and Atlassian publish exact numbers (Carbon 70-700 ms tokens plus cubic-beziers; Atlassian 50-150 ms interactions, 150-400 ms transitions). Material 3 and Apple values could not be fetched from the official pages, so they are marked unverified. Fluent 2 and Polaris pages give principles but no numbers. All agree: motion must be purposeful, short, scale with element size, and exits are faster than entrances.

### Cited Findings
**IBM Carbon (fetched, primary)**
- Duration tokens: fast-01 70 ms (button/toggle micro-interaction), fast-02 110 ms (fade), moderate-01 150 ms (small expansion, short distance), moderate-02 240 ms (expansion, system communication, toast), slow-01 400 ms (large expansion, important notifications), slow-02 700 ms (background dimming) — [Carbon motion](https://carbondesignsystem.com/elements/motion/overview/)
- Productive easing: standard `cubic-bezier(0.2, 0, 0.38, 0.9)`, entrance `cubic-bezier(0, 0, 0.38, 0.9)`, exit `cubic-bezier(0.2, 0, 1, 0.9)` — [Carbon motion](https://carbondesignsystem.com/elements/motion/overview/)
- Expressive easing: standard `cubic-bezier(0.4, 0.14, 0.3, 1)`, entrance `cubic-bezier(0, 0, 0.3, 1)`, exit `cubic-bezier(0.4, 0.14, 1, 1)` — [Carbon motion](https://carbondesignsystem.com/elements/motion/overview/)
- Productive = focused task moments (buttons, dropdowns, data tables); expressive = "occasional, important moments" such as new page, primary action, alerts — [Carbon motion](https://carbondesignsystem.com/elements/motion/overview/)
- Standard easing when element stays visible (expanding tiles, sorting rows); exit easing when element leaves permanently (modal, toast) — [Carbon motion](https://carbondesignsystem.com/elements/motion/overview/)
- Micro-interactions use ease-out on user input; duration scales with distance/scale change; provide alternatives to motion / consider reduced motion — [Carbon motion](https://carbondesignsystem.com/elements/motion/overview/)
- Carbon's own page is internally inconsistent: checklist says micro-interactions 90-120 ms while tokens list 70 and 150 ms — [Carbon motion](https://carbondesignsystem.com/elements/motion/overview/)

**Atlassian (fetched; page is flagged Early Access behind a feature flag)**
- Principles: Human, Clarity ("a clarifying layer, not decoration"), Accessible, Performant — [Atlassian motion](https://atlassian.design/foundations/motion)
- Interactions (hover/press) 50-150 ms (e.g. list item hover 50 ms); transitions (enter/exit/move) 150-400 ms (dropdown entrance 150 ms, modal entrance 250 ms); larger elements need longer — [Atlassian motion](https://atlassian.design/foundations/motion)
- Easings: ease-out bold `cubic-bezier(0, 0.4, 0, 1)` (Panel/Flag entrances); ease-in-out bold `cubic-bezier(0.4, 0, 0, 1)` (scaling modals, repositioning); ease-in practical `cubic-bezier(0.6, 0, 0.8, 0.6)` (exits); ease-out practical `cubic-bezier(0.4, 1, 0.6, 1)` (popups, hover fades) — [Atlassian motion](https://atlassian.design/foundations/motion)
- Exit rule: "Make exit motion faster than entrances so dismissed elements don't block someone's workflow"; use ease-in for exits; start motion immediately on interaction — [Atlassian motion](https://atlassian.design/foundations/motion)
- "If someone will trigger this motion dozens of times a day, keep it under 150ms"; one clear focal point, avoid competing simultaneous animations; reduced motion = off and instant — [Atlassian motion](https://atlassian.design/foundations/motion)
- Atlassian's older duration/curve variables are being deprecated in favour of new motion tokens (`motion.easing.out.practical` etc.) — [Atlassian variables](https://atlassian.design/components/motion/variables), [Applying motion](https://atlassian.design/foundations/motion/applying-motion)

**Fluent 2 (fetched)**
- Principles: Functional, Natural (inertia, gravity, weight, velocity), Consistent, Appealing; larger elements get more time; linear easing only where constant rate is needed, e.g. rotation — [Fluent 2 motion](https://fluent2.microsoft.design/motion)
- The fetched page lists no ms values or cubic-beziers (see Gaps).

**Apple HIG**
- The fetch returned only the page title; the points below are NOT verified quotes. Widely-known HIG themes: purposeful motion, motion optional/never the only carrier of information, respect Reduce Motion, short feedback animations — [Apple HIG motion](https://developer.apple.com/design/human-interface-guidelines/motion)

**Material Design 3 (official page fetch returned only a title)**
- Secondary sources (not official) list emphasized-decelerate `cubic-bezier(0.05, 0.7, 0.1, 1)` and emphasized-accelerate `cubic-bezier(0.3, 0, 0.8, 0.15)`; one Compose reference lists duration Short1 = 50 ms up to ExtraLong4 = 1000 ms — [docs.rs bevy_material_ui tokens](https://docs.rs/crate/bevy_material_ui/latest/source/src/tokens.rs), [camoa motion tokens](https://camoa.github.io/dev-guides/css/css-craft/motion-design-tokens). Official spec: [m3.material.io easing-and-duration tokens](https://m3.material.io/styles/motion/easing-and-duration/tokens-specs)
- From training knowledge (UNVERIFIED this session): M3 durations short1-4 = 50/100/150/200 ms, medium1-4 = 250/300/350/400, long1-4 = 450/500/550/600, extra-long1-4 = 700/800/900/1000; standard `cubic-bezier(0.2, 0, 0, 1)`, standard-decelerate `(0, 0, 0, 1)`, standard-accelerate `(0.3, 0, 1, 1)`.

### Inferences
- Across Carbon and Atlassian, micro feedback is about 70-150 ms, ordinary transitions 150-400 ms, and nothing routine exceeds ~400 ms (Carbon's 700 ms is only for background dimming).
- Entrances use decelerating (ease-out) curves; exits use accelerating (ease-in) curves and run shorter.
- No fetched source gave a stagger interval; ~20-50 ms per item is common practice but uncited here.

### Gaps
- Official M3 values, Apple HIG text, Fluent 2 tokens, Polaris motion (polaris-react.shopify.com/design/motion now 301-redirects to shopify.dev/docs/api/polaris; Polaris motion tokens not retrieved).
- Staggering numbers from any of the systems.

## 2. Loading states, skeletons, splash/intro screens, onboarding

### Takeaway
NN/g's limits are 0.1 s (instant), 1 s (flow of thought), 10 s (attention); skeletons/spinners are for roughly 1-10 s waits, percent-done bars beyond 10 s. Splash/onboarding guidance was not retrieved.

### Cited Findings
- 0.1 s = feels instantaneous; 1.0 s = flow of thought uninterrupted; 10 s = limit of keeping attention; percent-done progress indicators for operations over ~10 s — [NN/g Response Times](https://www.nngroup.com/articles/response-times-3-important-limits/) (originally 1993, updated 2014: OLD source, still the standard reference)
- Under 1 s: no skeleton or spinner needed; spinners best for 2-10 s; skeletons for waits under 10 s; progress bars strongly recommended over 10 s — [NN/g Skeleton Screens](https://www.nngroup.com/articles/skeleton-screens/)
- Skeletons are for full-page loads (single modules/cards usually get spinners); header/footer-only frame skeletons are not recommended — [NN/g Skeleton Screens](https://www.nngroup.com/articles/skeleton-screens/)
- Pulsing/shimmer skeleton animation "can potentially be distracting, annoying, or even create accessibility problems" — [NN/g Skeleton Screens](https://www.nngroup.com/articles/skeleton-screens/)

### Inferences
- For a data-heavy replay app: show a skeleton/track outline for 1-10 s loads, and a determinate progress bar for large session downloads.

### Gaps
- Splash/intro screen acceptable length and skippability; onboarding/tour length, skippable, replayable: no authoritative source retrieved.

## 3. Animation performance and Core Web Vitals

### Takeaway
Animate only `transform` and `opacity` to stay on the compositor; use `will-change` sparingly. Good Core Web Vitals at p75: LCP at most 2.5 s, INP at most 200 ms, CLS at most 0.1.

### Cited Findings
- "restrict animations to `opacity` and `transform` to keep animations on the compositing stage"; "Avoid any property that triggers layout or paint unless it's absolutely necessary" — [web.dev animations guide](https://web.dev/articles/animations-guide)
- "Use the `will-change` property sparingly, and only if you encounter a performance issue"; for occasional changes set it via JS shortly before and remove after — [web.dev animations guide](https://web.dev/articles/animations-guide)
- LCP at most 2.5 s, INP at most 200 ms, CLS at most 0.1, measured at the 75th percentile, mobile and desktop separately — [web.dev vitals](https://web.dev/articles/vitals)
- INP good at most 200 ms; needs improvement 200-500 ms; poor above 500 ms — [web.dev INP](https://web.dev/articles/inp)

### Inferences
- 60 fps frame budget is 1000/60 = 16.7 ms (arithmetic, not fetched); use requestAnimationFrame for canvas/JS-driven car dots.
- For a canvas/SVG track map, drawing cost in JS counts against the 16.7 ms budget; CSS transform tricks don't apply to canvas redraws.

### Gaps
- requestAnimationFrame guidance page not fetched.

## 4. Disney's 12 principles in UI and for a racing app

### Takeaway
The 12 principles come from Johnston and Thomas, The Illusion of Life (1981). Worth codifying for a racing app: slow in/slow out (easing), timing, anticipation, follow-through, arcs, restrained exaggeration.

### Cited Findings
- Twelve principles: squash and stretch, anticipation, staging, straight ahead/pose to pose, follow through and overlapping action, slow in and slow out, arc, secondary action, timing, exaggeration, solid drawing, appeal; introduced in The Illusion of Life (1981) — [Wikipedia](https://en.wikipedia.org/wiki/Twelve_basic_principles_of_animation)

### Inferences (not cited as UI guidance; my adaptation)
- Slow in/out: use easing tokens, never raw linear, except constant-rate motion (Fluent: linear for rotation) such as cars at steady replay speed.
- Anticipation: a short pre-roll (e.g. 100-150 ms) before a start or pit-exit.
- Follow-through: car dots settle/ease into pit boxes or faded stop positions.
- Staging/secondary action: highlight one focal car; trails or tyre-colour pulses are secondary and must not compete (Atlassian: one focal point).
- Squash/stretch: a subtle speed-based stretch of a dot along its heading conveys speed; keep it small.
- Timing: replay speed multipliers carry the sense of speed, so UI chrome stays fast (under 150 ms) while the track stays the star.

### Gaps
- No design-system source adapting the 12 principles to UI was retrieved.

## 5. Synthesised token table (ready to adopt)

| Token | ms | Easing | Origin |
|---|---|---|---|
| motion-instant (hover/press feedback) | 70 | ease-out practical `cubic-bezier(0.4, 1, 0.6, 1)` | Carbon fast-01 70 ms; curve from Atlassian |
| motion-fast (fade, toggle) | 110 | `cubic-bezier(0.2, 0, 0.38, 0.9)` | Carbon fast-02 + productive standard |
| motion-base (dropdown, small move) | 150 | entrance `cubic-bezier(0, 0, 0.38, 0.9)` | Carbon moderate-01; Atlassian dropdown 150 ms |
| motion-moderate (toast, panel, modal in) | 240-250 | entrance `cubic-bezier(0, 0.4, 0, 1)` | Carbon moderate-02 240; Atlassian modal 250; curve Atlassian ease-out bold |
| motion-slow (large expansion, tab/page change) | 400 | expressive entrance `cubic-bezier(0, 0, 0.3, 1)` | Carbon slow-01; Atlassian transition cap 400 |
| motion-exit (any dismiss) | 70-75% of enter, min 70 | exit `cubic-bezier(0.2, 0, 1, 0.9)` or Atlassian ease-in practical `cubic-bezier(0.6, 0, 0.8, 0.6)` | Carbon exit curve; Atlassian "exits faster" (the 70-75% ratio is my suggestion, not published) |
| motion-reposition (element stays visible) | 150-400 | standard `cubic-bezier(0.2, 0, 0.38, 0.9)` or Atlassian `cubic-bezier(0.4, 0, 0, 1)` | Carbon / Atlassian |
| motion-dim (backdrop) | 700 | standard | Carbon slow-02 |
| (unverified) M3 emphasized decel / accel | n/a | `cubic-bezier(0.05, 0.7, 0.1, 1)` / `cubic-bezier(0.3, 0, 0.8, 0.15)` | secondary sources only |

Rules to pair with the table: respect `prefers-reduced-motion` (Carbon, Atlassian, Fluent all say provide a low/no-motion option); anything triggered often stays under 150 ms (Atlassian); animate transform/opacity only (web.dev).
