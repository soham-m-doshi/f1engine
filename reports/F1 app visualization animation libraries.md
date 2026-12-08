# Spend zero first-paint kilobytes on polish

The best visualization and animation stack for this app is mostly the browser itself: keep the hand-written canvas track map, use CSS, View Transitions and the Web Animations API for motion, and self-host fonts. Then lazy-load a few small MIT-licensed libraries only when a feature needs them. The libraries worth adding now are Motion for springs, count-ups and the tour cursor (about 3-22 KB gzipped), driver.js for the guided tour (15 KB measured, not the 5 KB its author claims), canvas-confetti for the chequered-flag finish (4 KB), Lucide for a handful of named icons (a few KB), and a few d3 modules for the Predict and Strategy charts. Everything else is either heavier than the job deserves (Three.js, PixiJS, Rive, Lottie, ECharts, Plotly), legally awkward (Intro.js and Shepherd are AGPL, Highcharts is commercial), or unnecessary for about 20 moving dots (Konva, Matter, p5). The research found that the animation libraries are not the budget risk. Even Motion, anime.js, confetti and driver.js together come to roughly 72-85 KB gzipped, so the app's own code and race JSON are what could break the 200 KB limit. The main discipline is therefore to load one tweening library, never several, and to measure each addition with a real `vite build`. The notes' size figures are whole-package numbers from Bundlephobia and vendor docs, so treat them as ceilings.

## The browser already replaces most animation libraries

Same-document View Transitions work in Chrome and Edge 111+, Safari 18+ and Firefox 144+, covering **93.17% of global usage** in October 2026 ([caniuse](https://caniuse.com/view-transitions)). The standard pattern is to call `document.startViewTransition(update)` when it exists and otherwise just run `update()` ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API)). That gives tab switches a cross-fade or slide for **0 KB**. `@starting-style` is Baseline 2024, so entrance animations for cards, dialogs and tooltips need only CSS transitions ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/@starting-style)). The intro timeline can use `element.animate()` with `finished` promises, and count-ups can use `requestAnimationFrame`. Scroll-driven animations just became Baseline with Firefox 159, but this rests on one search summary of a web.dev post ([web.dev](https://web.dev/blog/web-platform-10-2026)), and a tabbed single-screen app barely needs them.

Libraries still earn their place in four spots: spring physics with velocity, complex sequenced timelines, motion along an SVG path, and the mock-cursor choreography in a tour. For those, Motion is the pick. It is MIT, declares `sideEffects: false` so it tree-shakes, and its `animate()` comes in a **3.2 KB mini** and a **22 KB hybrid** version ([Motion docs](https://motion.dev/docs/animate)). The alternatives are credible but heavier or caveated. GSAP 3.15.1 is **27.4 KB gzipped** for the core and now includes the formerly paid plugins (MotionPath, Flip, DrawSVG and others) under a "no charge" licence, but Webflow owns it and can change terms for future versions ([GSAP licence](https://gsap.com/community/standard-license/); [Bundlephobia](https://bundlephobia.com/api/size?package=gsap@3.15.1)). anime.js 4.5.0 is MIT at **40.5 KB gzipped** with timelines and SVG motion-path helpers ([anime.js docs](https://animejs.com/documentation/getting-started/)). Only add anime.js or GSAP if DOM-based SVG path-following becomes necessary; the cars themselves are drawn in the app's own canvas loop, which no DOM tweening library touches. Popmotion looks unmaintained since about 2022 and Theatre.js is an authoring tool that is overkill here.

Heavy animation runtimes are poor value. lottie-web is 76.8 KB gzipped, dotLottie 31.4 KB, and Rive's canvas runtime 86.6 KB plus a WASM binary and the animation files ([Bundlephobia Rive](https://bundlephobia.com/api/size?package=@rive-app/canvas@2.50.0)). Original SVG animated by Motion or CSS avoids both the runtime weight and the asset-licence question. If a free Lottie is ever wanted, LottieFiles' Simple License allows commercial use without attribution but bars building a competing service ([LottieFiles](https://lottiefiles.com/page/license)), while Rive Community files are CC BY and need a visible credit ([Rive](https://www.rive.app/docs/community/marketplace-overview)).

## Canvas stays Canvas 2D, with polish done cheaply

For about 20 dots, a GPU engine buys nothing. MDN's canvas guidance already covers the plan: pre-render the static track and sector bands to an offscreen canvas and blit it, stack canvases for background, cars and UI, use integer coordinates, open the context with `alpha: false`, and size the backing store by `devicePixelRatio` ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)). MDN also says to avoid `shadowBlur`, so glows should be pre-rendered radial-gradient sprites or additive compositing; capping DPR at 2 and driving motion from `performance.now()` deltas are sensible additions from the notes' own reasoning (not sourced). Motion trails are a fading low-alpha `fillRect` or a short position history. None of this costs a kilobyte. A hand-written particle pool of roughly 60 lines can cover smoke, sparks and rain; the packaged alternative, tsParticles slim, is 25.5 KB gzipped with 28 dependencies ([Bundlephobia](https://bundlephobia.com/api/size?package=@tsparticles/slim)).

An isometric or pseudo-3D view is cheapest as a projection function on the existing canvas (the notes give the formula), with pre-rendered car sprites per heading. If a stylised car preview is wanted, Zdog is **7.1 KB gzipped** ([Bundlephobia](https://bundlephobia.com/api/size?package=zdog)), though its speed with 20 animated multi-shape cars is untested. Real 3D means Three.js 0.187.0 at **185.7 KB gzipped** for the full package ([Bundlephobia](https://bundlephobia.com/api/size?package=three)); forum evidence says tree-shaking removes little of the renderer ([Three.js forum](https://discourse.threejs.org/t/tree-shaking-three-js/1349?page=4)). It would only ever be a lazy chunk behind a click, and it also needs a glTF car that nobody has confirmed as free to use. PixiJS 8.23.0 is **282 KB gzipped** full-entry ([Bundlephobia](https://bundlephobia.com/api/size?package=pixi.js)) and only pays off with hundreds of sprites or shader filters. Rough.js (8.9 KB) gives an optional sketched look but is decoration. Konva, Paper, p5 and Matter solve problems this app does not have.

Most remaining polish is CSS: glass panels, glows, grain overlays and shadcn-style custom-property tokens. These come from the researcher's background knowledge, with no sources fetched, so confirm them in practice. One caution is that `backdrop-filter` over a full-screen animating canvas can be costly on weak devices, so keep glass panels small.

## Charts need two small tools, not one big library

Canvas-only libraries suit dense traces, and SVG suits the small charts. uPlot 1.6.32 is MIT and canvas-only, and its own benchmark reports a cold start of 166,650 points in about 25 ms, with synced cursors and multiple y-axes ([uPlot](https://github.com/leeoniya/uPlot)). That benchmark is vendor-authored, from 2023, on one machine. Its gzip size is **22 KB** in TanStack's comparison ([TanStack](https://tanstack.com/charts/latest/docs/comparison)). For lap-time lines, position-over-lap, gap charts, histograms and box plots, D3's modules (ISC licence, SVG or canvas) are enough; the whole D3 bundle is 90 KB, but only scale, shape, axis and array are needed, probably under 30 KB (unmeasured). The tyre-strategy chart is just horizontal per-stint bars coloured by compound, exactly how FastF1's own example draws it ([FastF1](https://docs.fastf1.dev/gen_modules/examples_gallery/plot_strategy.html)), so rectangles and a d3 scale suffice. Heavy options (ECharts 157-359 KB depending on method, Plotly about 250 KB or more, Vega-Lite 87 KB plus the Vega runtime) are poor fits, Highcharts needs a commercial licence outside non-commercial use, and visx is React-only. Observable Plot (0.6.17, about 85-94 KB, ISC) is a faster way to write distribution charts but belongs behind a dynamic `import()` if used at all.

For colour, FastF1 colours each driver by team and separates teammates with line style and markers, because per-driver colours "looked too similar" across 20 drivers ([FastF1 plotting](https://docs.fastf1.dev/plotting.html)). Claus Wilke advises direct labels beyond roughly eight categories ([Wilke](https://clauswilke.com/dataviz/color-pitfalls.html)). That supports team colour plus dashes, end-of-line labels and hover highlight, with tyre compounds shown as S/M/H/I/W letters as well as colour. Okabe-Ito's black is invisible on a dark theme, so substitute light grey. The notes could not verify FastF1's compound hex values or a contrast threshold.

## Fonts, icons, the tour and sound add polish for almost no JavaScript

Fonts are not JavaScript, so they sit outside the 200 KB budget, but they still affect load time. Self-hosting through Fontsource avoids sending visitor IPs to Google and works on GitHub Pages. All candidates are OFL-1.1, and the measured Latin woff2 sizes are: Barlow Condensed 600 at 22.3 KB, Chakra Petch 600 at 10.0 KB, Geist variable at 29.4 KB, and Geist Mono variable at 23.1 KB ([jsDelivr](https://cdn.jsdelivr.net/npm/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2)). A heading face (Barlow Condensed or Chakra Petch), Geist body and Geist Mono for timing tables totals about 75-85 KB. Whether the faces support tabular figures was not verified, so test lap-time columns before committing. Lucide is ISC and tree-shakeable, so named imports of 10-20 icons cost a few KB, although the whole package is 115 KB gzipped ([Lucide](https://lucide.dev/guide/packages/lucide)); a hand-built inline SVG sprite costs nothing at runtime. Racing glyphs such as tyres, flags and DRS are missing from general sets and need custom SVG.

For the tour, driver.js 1.14.0 is MIT with no dependencies, and Bundlephobia measures it at **15.2 KB gzipped** ([driverjs.com](https://driverjs.com/); [Bundlephobia](https://bundlephobia.com/api/size?package=driver.js)). The about-5 KB figure in another note is a maintainer claim found through a search summary, and the measured figure wins. Intro.js 8.6.0 and Shepherd 16.0.0 are both AGPL-3.0 on npm, so avoid them ([Shepherd package.json](https://raw.githubusercontent.com/shipshapecode/shepherd/master/package.json)). Floating UI (8.2 KB, MIT) is only needed for map-dot tooltips. For sound, native Web Audio costs 0 KB and Howler is 9.7 KB gzipped; sound must default to off and start after a user gesture. Prefer CC0 sources (Kenney, Freesound's CC0 filter) over Pixabay, whose licence forbids standalone redistribution ([Pixabay](https://pixabay.com/service/license-summary/); [Kenney](https://kenney.nl/support); [Freesound](https://freesound.org/help/faq/)).

## Legal and data constraints shape what artwork is safe

F1's guidelines bar its logos without a written licence, allow the "F1" wordmarks only editorially, and expect fan sites to say they are unofficial ([Formula 1](https://www.formula1.com/en/toolbar/guidelines.html)). That matches the brief: flat team-colour paint plus a number, an original SVG open-wheel car, and a footer disclaimer. No confirmed CC0 glTF open-wheel car exists. Kenney's Racing Kit is CC0 but its file formats and car types are unconfirmed ([Kenney](https://kenney.nl/assets/racing-kit)), and the Summer Engine and most CGTrader or TurboSquid models are paid or unverified. The safest track outline is the one drawn from the app's own FastF1 telemetry positions. MultiViewer's circuit API returns outlines and corners with CORS open, but no licence was found ([MultiViewer API](https://api.multiviewer.app/api/v1/circuits/22/2024)), so baking its data into the repo carries an unconfirmed risk. Wikimedia circuit maps are CC BY-SA and heavier legally.

For data, the browser-callable APIs tested all send `access-control-allow-origin: *`. Jolpica-F1 serves Ergast-style results at 4 requests per second and 500 per hour, under CC BY-NC-SA ([Jolpica](https://raw.githubusercontent.com/jolpica/jolpica-f1/main/docs/rate_limits.md)). Open-Meteo is free for non-commercial use and needs CC BY attribution ([Open-Meteo](https://open-meteo.com/en/terms)). OpenF1 history from 2023 is free, but live data costs EUR 9.90 a month ([OpenF1](https://openf1.org/)), consistent with dropping Live. FastF1 needs an F1TV subscription ([FastF1](https://docs.fastf1.dev/)), so it stays a build-time script and the app ships exported JSON. Attribute Open-Meteo, OpenF1 and Jolpica in the footer.

## Conclusion

The research reverses the usual instinct: the library question matters less than the platform question. View Transitions, WAAPI, `@starting-style`, offscreen canvases and CSS tokens already cover most of the "animation and aesthetic" wish list at zero cost, so each library has to justify itself against a native alternative. Where one wins (springs, a tour, confetti, d3 scales), it is small, MIT or ISC-licensed, and loaded after first paint. The decisions that will most affect quality are the self-made car and track art, the font pairing and the colour system, none of which need a dependency.

The practical risk is not any library's size but unmeasured assembly: no source measured a tree-shaken Vite build, a minimal Three.js scene, or fps with 20 animated cars. The right workflow is to add one thing at a time, run `vite build` with a visualiser, and record the real chunk size in PLAN.md before adding the next.

## Add now

| Package | Why | Rough gzipped cost | When loaded |
|---|---|---|---|
| Native CSS, View Transitions, `@starting-style`, WAAPI | Tab transitions, entrances, intro timeline, hover effects | 0 KB | First paint, feature-detected |
| `@fontsource/barlow-condensed` (or `chakra-petch`), `@fontsource-variable/geist`, `@fontsource-variable/geist-mono` (OFL, self-hosted) | Motorsport look, no Google requests; only needed weights | About 75-85 KB of font files, not JS | First paint; preload heading and body only |
| `motion` (vanilla; `animate`) | Springs, count-ups, tour cursor; tree-shakes | 3.2 KB mini, 22 KB hybrid | Dynamic `import()` after first paint |
| `lucide` (named imports) | 10-20 UI icons | A few KB (estimate); do not import the whole set | Main bundle or per tab |
| `d3-scale`, `d3-shape`, `d3-axis`, `d3-array` | Predict and Strategy charts, tyre bars, histograms | Probably under 30 KB total (unmeasured) | Dynamic `import()` when those tabs open |
| `driver.js` | Guided tour | 15.2 KB measured | Dynamic `import()` on first visit or tour click |
| `canvas-confetti` | Chequered-flag finish | 4.3 KB | Dynamic `import()` at race end |
| Hand-written canvas techniques (offscreen track, sprite glows, trails, particle pool, DPR cap) and an original SVG car | Smoothness and look with no licences | 0 KB | First paint |

## Later

- `uplot` (22 KB, MIT, canvas): only when 50k-point telemetry traces with synced cursors are built.
- `@floating-ui/dom` (8.2 KB, MIT): if map-dot or sector tooltips need positioning.
- `zdog` (7.1 KB): only if a stylised 3D car preview is wanted.
- `howler` (9.7 KB) or plain Web Audio, with CC0 samples, default off, mute toggle in localStorage: if sound is added.
- `@formkit/auto-animate` (3.5 KB): only if lists need add and remove animation.
- `three` (about 100-186 KB, lazy): only for a real 3D view, and only with a self-made or verified-CC0 car.
- `@observablehq/plot` (about 90 KB, lazy): only if hand-built distribution charts prove slow to write.
- anime.js or GSAP: only if DOM SVG path-following is needed; choose one, and never alongside Motion without cause.
- Playwright MCP (Apache-2.0) for scripted visual checks; the built-in browser pane covers ad-hoc checks now.

## Do not use

- Intro.js and Shepherd.js: AGPL-3.0 on npm.
- Highcharts (commercial outside non-commercial terms) and ApexCharts (free only under $2M revenue).
- ECharts, Plotly and Vega-Lite: heavy for this need.
- visx: React-only.
- Lightweight Charts: built for finance time series, a poor fit for lap-number axes.
- PixiJS (282 KB), p5 (334 KB), Paper.js (122 KB, not ESM), Konva (57 KB), Matter (26 KB): no benefit for about 20 dots.
- Lottie, dotLottie and Rive runtimes: 31-87 KB plus assets, unneeded when SVG is original.
- Theatre.js and Popmotion: authoring-tool overkill and apparently unmaintained, respectively.
- Tone.js (82.6 KB): unnecessary for short samples.
- Iconify runtime: extra third-party request.
- Google Fonts CDN: use self-hosting instead.
- F1 logos, team logos, sponsor marks, real liveries, car photos and official-looking assets: trademark and licensing risk.
- Wikimedia CC BY-SA circuit maps and Pixabay audio in the repo: attribution and share-alike or redistribution complications.
- OpenF1 Sponsor token in client code: it would be exposed.

## Unverified

- Real tree-shaken sizes in this app's Vite build for Motion, d3 modules, Lucide icons, GSAP plugins, anime.js, ECharts and Chart.js; all figures here are whole-package or vendor numbers.
- The size of a minimal Three.js 0.187 scene, and Zdog or PixiJS 8 performance with about 20 animated items; no fps was measured for the canvas map.
- Bundle sizes for Two.js, Babylon, regl, Pts, SVG.js and Snap.svg (Bundlephobia returned HTTP 429), plus licences of most rendering libraries beyond Three.js and PixiJS.
- Cross-document View Transitions, `view-transition-class`, `view-transition-scope`, `allow-discrete`, CSS `linear()` easing and OffscreenCanvas browser support.
- Firefox 159 scroll-driven animation support; it comes from one search summary of a web.dev post.
- Tabular-figure support in Barlow, Geist and Chakra Petch; font-display defaults; the 2022 German GDPR ruling on Google Fonts.
- Licences and exact attribution wording for Rive CC BY files, Lordicon, Shoelace, Heroicons and Iconify.
- Any CC0 or CC-BY glTF open-wheel car; Kenney Racing Kit file formats; MultiViewer API terms; Wikimedia Commons file licences (seen only through mirrors).
- F1's terms on reuse of timing and telemetry data; FastF1's own licence; Open-Meteo and OpenF1 forecast and field details; whether OpenF1 limits apply per IP for browser clients.
- Real chart benchmarks (20 series by 70 laps, 50k points) for anything except uPlot's own 2023 vendor benchmark; dark-theme, touch and accessibility support in the chart libraries; frontend-design plugin details.
- Cheap CSS effects (glassmorphism, grain, tokens) were described from background knowledge with no fetched sources.
