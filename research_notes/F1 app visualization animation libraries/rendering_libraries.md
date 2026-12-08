# Rendering, illustration and effects libraries for the F1 race-companion web app

Research date: 2026-11-16. Many tool calls were rate-limited (bundlephobia returned HTTP 429 for Two.js, Babylon, SVG.js, regl, Pts, Snap.svg), so some libraries have no measured size. Those are listed under Gaps. Items marked "(not verified this session)" come from the researcher's background knowledge and need checking before the report relies on them.

NOTE ON SIZES: bundlephobia numbers below are for each package's main entry, NOT a tree-shaken minimal build. They are an upper bound for bundles that import everything.

## 1. Library comparison: version, size, licence, WebGL vs Canvas, fit

### Takeaway
Measured full-entry gzipped sizes: Zdog 7 KB, Rough.js 8.9 KB, Matter 25.9 KB, tsParticles slim 25.5 KB, Konva about 57 KB, Paper 122 KB, Three.js 186 KB, PixiJS 282 KB, p5 334 KB. Three.js and PixiJS are the only ones with real GPU-scale headroom. Neither is needed for about 20 dots; the small libraries (Rough.js, Zdog, tsParticles) fill the specific "look" gaps cheaply.

### Cited Findings
- three: v0.187.0, MIT, 742,263 B minified, 185,679 B gzip for the full package entry — [bundlephobia API](https://bundlephobia.com/api/size?package=three), [npm registry](https://registry.npmjs.org/three/latest)
- pixi.js: v8.23.0, MIT, 995,155 B minified, 282,430 B gzip for the full entry; unpacked package about 80 MB — [bundlephobia](https://bundlephobia.com/api/size?package=pixi.js), [npm registry](https://registry.npmjs.org/pixi.js/latest)
- zdog: v1.1.3, 27,158 B minified, 7,117 B gzip — [bundlephobia](https://bundlephobia.com/api/size?package=zdog)
- roughjs: v4.6.6, 27,291 B minified, 8,851 B gzip — [bundlephobia](https://bundlephobia.com/api/size?package=roughjs)
- konva: v10.9.1, about 190 KB minified, about 57 KB gzip, no dependencies, flagged as having side effects — [bundlephobia](https://bundlephobia.com/api/size?package=konva)
- matter-js: v0.20.0, 83,161 B minified, 25,859 B gzip, no ES-module entry, side effects — [bundlephobia](https://bundlephobia.com/api/size?package=matter-js)
- p5: v2.4.0, 1,157,164 B minified, 333,715 B gzip — [bundlephobia](https://bundlephobia.com/api/size?package=p5)
- @tsparticles/slim: v4.6.0, 88,643 B minified, 25,484 B gzip, 28 dependencies — [bundlephobia](https://bundlephobia.com/api/size?package=@tsparticles/slim)
- paper: v0.17.0, about 344.6 KB minified, about 122 KB gzip, not an ES module, side effects — [bundlephobia](https://bundlephobia.com/api/size?package=paper)
- PixiJS v8 ships as one package with one import root and better tree shaking; manual imports of specific components are supported — [Pixi v8 launch](https://pixijs.com/blog/pixi-v8-launches), [v8 migration guide](https://pixijs.com/8.x/guides/migrations/v8). 8.16.0 release notes list improved tree shaking — [Pixi 8.16.0](https://pixijs.com/blog/8.16.0)
- No measured minimal (Application + Sprite) gzip size for PixiJS v8 was found; third-party sources give about 450 KB minified for the whole library without a gzip figure; the only gzip figure found is for v7, about 226 KB (v7.3.2) — [search results above, e.g. abratabia.com](https://abratabia.com/pixijs/) (low-quality secondary source)

### Inferences
- Render split (from library design, not verified this session): Three.js, PixiJS, Babylon.js and regl are WebGL (PixiJS 8 also has WebGPU); Konva, Paper.js, Rough.js, Zdog, Matter (debug renderer) and p5 default mode are Canvas 2D; Two.js and SVG.js/Snap.svg can target SVG. Licence guesses from memory, all permissive (MIT/Apache) for these libraries except check Babylon (Apache-2.0) and Paper (MIT).
- Fit by need:
  - Smoother and more detailed animation: the app's bottleneck is draw logic, not the library. 20 dots are trivial for Canvas 2D; PixiJS only pays off with hundreds of animated sprites, filters or blur/glow shaders.
  - Isometric/3D track and cars: Zdog (7 KB) or custom canvas for stylised pseudo-3D; Three.js for real 3D and lighting.
  - Particles (tyre smoke, rain, sparks, confetti): tsParticles slim (about 25 KB gzip) or a 60-line hand-written pool on the existing canvas.
  - Vector liveries: plain SVG or Path2D; no library needed.
  - Sketch look: Rough.js (about 9 KB gzip), which draws to canvas or SVG.
  - Physics (Matter): not needed for the replay. It might suit crash debris or a gimmick; 26 KB gzip.
- Learning curve for someone who knows Java/Python/C++ with Claude writing the code: Canvas 2D, Zdog, Rough.js and Konva are least risky; Three.js has huge training-data coverage so Claude writes it reliably; Babylon and regl add more concepts for little gain here.

### Gaps
- Sizes not measured (bundlephobia rate-limit 429): Two.js, @babylonjs/core, @svgdotjs/svg.js, snapsvg, regl, Pts.js. A retry later or a local `vite build` of each is needed.
- Licence text was not fetched from each repo; only Three.js, PixiJS (MIT, npm registry) were confirmed.
- Pixi minimal tree-shaken size and exact Pixi v8 WebGPU status not verified.

## 2. Best route to an isometric or 3D track + car view with low bundle weight

### Takeaway
No measurement of a minimal modern Three.js scene was found. The full Three.js package is about 186 KB gzip, and forum evidence says tree-shaking removes little of WebGLRenderer, so budget roughly 100-185 KB gzip for Three.js. Keep the custom canvas for the default view; lazy-load a Three.js orthographic view (or Zdog at 7 KB gzip for a stylised look) behind a dynamic import.

### Cited Findings
- Whole Three.js has been put at roughly 140-150 KB gzip by a forum maintainer (older figure), and tree-shaking was not expected to bring it near regl's footprint — [Three.js forum, tree shaking thread](https://discourse.threejs.org/t/tree-shaking-three-js/1349?page=3)
- Community report: WebGLRenderer pulls in optional subsystems and shader code that tree-shaking does not remove — [Three.js forum thread 1349](https://discourse.threejs.org/t/tree-shaking-three-js/1349?page=4)
- One user's measured webpack results: 773 kB minified without three tree-shaking vs 590 kB with it (not gzip, old webpack era) — [Three.js forum](https://discourse.threejs.org/t/how-to-reduce-bundle-size-with-webpack/14607)
- A forum thread titled "8kb gzipped size increase in 0.181.0" shows Three.js size creeping up between releases (details not retrieved) — [Three.js forum](https://discourse.threejs.org/t/8kb-gzipped-size-increase-in-0-181-0-recommendation-on-tooling-to-analyze-package-size/87880)
- Current full-package gzip for 0.187.0 is 185,679 B — [bundlephobia](https://bundlephobia.com/api/size?package=three)
- Zdog is 7,117 B gzip (v1.1.3) — [bundlephobia](https://bundlephobia.com/api/size?package=zdog)

### Inferences
- Ranking for "nice isometric/3D with low weight":
  1. Keep and extend the custom canvas renderer for the main map (0 KB added). Add an isometric projection function (x' = (x - y)*cos30, y' = (x + y)*sin30 - z), pre-render the track to an offscreen canvas, and draw cars as pre-rendered sprites per heading. This is the cheapest path to isometric.
  2. Zdog (7 KB gzip): Zdog is a pseudo-3D engine with flat, round, "cartoon" shapes. It suits an illustrated, stylised car. Its model is a scene graph re-rendered each frame to canvas/SVG, and it is not designed for 20 animated complex models (performance of Zdog at this scale not verified).
  3. Three.js with OrthographicCamera, lazy-loaded: the real 3D route, with glTF cars, lights and shadows; cost is about 100-190 KB gzip, loaded only when the user opens that view.
  4. PixiJS: a 2D renderer, not a 3D one; it does not give an isometric view except through sprites/projection (which the custom canvas does anyway); heaviest of the three at 282 KB gzip full-entry.
- Lazy loading per tab: Vite code-splits any `import()` call into a separate chunk that is fetched on first use, and GitHub Pages serves static chunks fine. This is standard Vite/Rollup behaviour (not verified this session via docs fetch). Dynamic-importing a Three.js module on tab click keeps the first load unchanged.
- Recommended practical test: make a 20-line Three.js scene (WebGLRenderer, OrthographicCamera, one mesh) and run `vite build` to get the true gzip chunk size for this app.

### Gaps
- No authoritative measured size of a minimal Three.js scene on 0.18x was found. The only data are old forum posts and the 185,679 B full-package figure.
- Zdog performance with about 20 animated multi-shape cars not tested.
- Vite lazy-loading docs not fetched this session.

## 3. Licensed assets: 3D cars, 2D vector cars, track data; trademarks to avoid

### Takeaway
Kenney's Racing Kit (CC0, 110 files) is a safe generic source, but its formats and whether it has open-wheel cars were not confirmed. No confirmed CC0 glTF open-wheel F1-style car was found. For track outlines the FastF1/MultiViewer circuit data is the practical source, but no licence terms were found, so treat redistribution as unconfirmed. Do not use the F1 logo, team logos, sponsor marks or real liveries.

### Cited Findings
- Kenney Racing Kit: licence CC0, 110 files, tags racing/tile/track/vehicle/car; the page does not state file formats or whether open-wheel cars are included — [Kenney Racing Kit](https://kenney.nl/assets/racing-kit)
- A Summer Engine asset "sleek open wheel racer" is labelled CC0, listed creator Shaun Lin, described as low-poly and made with an AI image tool; file format not confirmed — [Summer Engine listing](https://www.summerengine.com/ja/asset-store/sleek-open-wheel-racer-5f432dff) (marketplace of unknown reliability, verify before use)
- Quaternius "LowPoly Car pack" is listed on OpenGameArt as CC0, tags include sports/cop/taxi; this is a third-party mirror and open-wheel cars are not mentioned — [OpenGameArt lowpoly cars](https://opengameart.org/content/lowpoly-cars)
- Most open-wheel/F1 models found on CGTrader and TurboSquid are paid or Royalty-Free-licence, not CC0/CC-BY, and should not be assumed reusable — [CGTrader F1 race car](https://www.cgtrader.com/3d-models/car/racing-car/f-1-race-car), [TurboSquid free F1 search](https://www.turbosquid.com/Search/3D-Models/formula-1-car?free=true)
- MultiViewer circuit API returns, per circuit and year: pitLoss (normal/sc/vsc), corners, marshalLights, marshalSectors (each with number, angle, length, trackPosition x/y), candidateLap, rotation (e.g. 315 for Monaco), and parallel integer x and y arrays (with trackPositionTime) that form the outline. The response carries no licence or copyright text. Example call: `https://api.multiviewer.app/api/v1/circuits/22/2024` — [MultiViewer circuits API response](https://api.multiviewer.app/api/v1/circuits/22/2024)
- FastF1 docs: `fastf1.mvapi.CircuitInfo` has corners, marshal_lights, marshal_sectors (DataFrames with X, Y, Number, Letter, Angle, Distance) and rotation (degrees to align telemetry with the official map); data was manually created, "not highly accurate but sufficient for visualization", with thanks to MultiViewer; no licence terms given — [FastF1 circuit info docs](https://docs.fastf1.dev/api_reference/circuit_info.html)
- The MultiViewer GitHub URL guessed (MultiViewer/multiviewer-circuits and MultiViewer/multiviewer) returned 404, so no repo licence was found — [attempt 1](https://api.github.com/repos/MultiViewer/multiviewer-circuits), [attempt 2](https://github.com/MultiViewer/multiviewer)
- Wikimedia Commons circuit maps: Spielberg 2017-2021 bare map SVG is CC-BY-SA-4.0 (derived from satellite imagery; sector locations from the FIA map); Yas Marina PNG is CC BY-SA 4.0; Catalunya maps by Will Pittenger labelled "own work" (licence not confirmed). All seen via mirrors; the Commons file page is authoritative — [Spielberg SVG mirror](https://en.wikipedia.com/wiki/File:Spielberg_bare_map_numbers_contextless_Formula_One_2017_to_2021.svg), [Yas Marina mirror](https://download.osmand.net/wiki/File:Yas_Marina_Circuit.png), [Catalunya mirror](https://download.osmand.net/wiki/File:Catalunya.svg)
- F1 official guidelines: F1 logos may not be used without express written licence; "F1"/"Formula 1" wordmarks may be used editorially but not to brand a site or product; unofficial fan sites should carry a footer disclaimer saying they are not associated with the Formula 1 companies; still images and screenshots belong to rights holders; team liveries are not addressed and team/driver rights questions go to the teams or drivers' management; non-commercial fan sites are treated more leniently but must make clear they are unofficial — [Formula 1 guidelines](https://www.formula1.com/en/toolbar/guidelines.html)
- F1 logo and wordmark are owned by Formula One Licensing BV/Formula One Management; a secondary glossary lists team liveries as protected IP — [Formula 1 legal notices](https://formula1.com/en/toolbar/legal-notices.html), [F1 fansite glossary (secondary)](https://f1-fansite.com/it/glossary/ip-intellectual-property/)

### Inferences
- Must NOT use: the F1 logo, team logos, sponsor marks, real team liveries and photos/screenshots of cars. Use own generic team-colour paint (flat colours plus a number) instead, which the app already does with team colour dots. Add the footer disclaimer "Unofficial fan project, not associated with the Formula 1 companies."
- Driver names and 3-letter codes are factual data, but using them is not covered by any licence found; the F1 guidelines allow editorial wording use. Keep non-commercial.
- The safest outline source is to draw the circuit shape from FastF1 telemetry position data (x/y from a lap), which the app already exports. Using the MultiViewer API at build time to bake JSON into the repo carries an unconfirmed licence risk; consider asking MultiViewer or relying on the telemetry-derived outline.
- CC BY-SA Commons maps would require attribution and share-alike for derived artwork, so they are heavier legally than CC0; avoid unless a map is needed for decoration.
- A self-made generic open-wheel car (SVG top view, or a simple low-poly glTF modelled in Blender/by Claude as procedural geometry) avoids all licence questions and fits the "no hand-writing code" workflow.

### Gaps
- No confirmed CC0/CC-BY glTF open-wheel F1-style car was found. Kenney's file formats and car types are unverified; check the zip contents.
- No licence statement for the MultiViewer circuits API was found; the repository location is unknown.
- Poly Pizza, Sketchfab (CC-BY filters), and a 2D vector car clipart source (Openclipart, Wikimedia) were not searched in depth.
- Commons file pages were seen only through mirrors, so exact licences need confirming on commons.wikimedia.org.

## 4. Performance best practice (Canvas, rAF, DPR, OffscreenCanvas, reduced motion, 55+ fps with 20 cars)

### Takeaway
MDN's canvas guidance covers most of what the app needs: pre-render static content (track) to an offscreen canvas, layer canvases, avoid shadowBlur, use integer coordinates, `alpha: false`, scale for devicePixelRatio, and use requestAnimationFrame. 20 dots is well within Canvas 2D budget.

### Cited Findings
- Pre-render repeated or static content on an offscreen canvas and copy with drawImage each frame — [MDN Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)
- Use integer coordinates to avoid sub-pixel anti-aliasing work — [MDN Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)
- Do not scale images inside drawImage each frame; cache needed sizes — [MDN Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)
- Layer multiple stacked canvases (static background, moving objects, UI) — [MDN Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)
- Use CSS for large static backgrounds and CSS transforms for scaling — [MDN Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)
- Opaque context: `canvas.getContext("2d", { alpha: false })` — [MDN Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)
- High-DPI: set backing store to `rect.size * devicePixelRatio`, `ctx.scale(dpr, dpr)`, keep display size in CSS — [MDN Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)
- Also: batch path calls, minimise state changes, redraw only changed regions, avoid shadowBlur and text where possible, use requestAnimationFrame not setInterval — [MDN Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)

### Inferences
- Concrete plan for this app: (1) draw the track, sector bands and labels once to an offscreen canvas and blit it; (2) draw only cars and effects per frame; (3) cap DPR at 2 to limit pixel fill on phones; (4) replace shadowBlur glows with pre-rendered radial-gradient sprites; (5) drive animation from `performance.now()` deltas, not frame counts, so playback speed is correct at 60 and 120 Hz.
- OffscreenCanvas in a Web Worker is useful only if main-thread work (data parsing, simulation) blocks drawing; for 20 cars it is probably unnecessary complexity (judgement; Safari/OffscreenCanvas support not verified this session).
- Reduced-motion: check `window.matchMedia('(prefers-reduced-motion: reduce)')`; when true, skip particles, camera shake and easing and show instant position updates (standard web practice, not fetched this session).

### Gaps
- OffscreenCanvas browser support in Nov 2026 and worker-render benchmarks were not researched.
- No measured fps data for 20 animated cars; the claim is an inference.
- prefers-reduced-motion docs were not fetched.

## 5. Cheap polish effects (CSS-only or nearly)

### Takeaway
No sources were fetched for this question. From background knowledge (not verified this session), glassmorphism, glows, grain overlays and design tokens are CSS-only and add zero JavaScript weight; motion blur is the one effect that needs canvas work.

### Cited Findings
- None retrieved this session.

### Inferences (all from background knowledge, not verified this session)
- CSS-only: glassmorphism (`backdrop-filter: blur()` plus a translucent background and 1px border), glows (`box-shadow`/`filter: drop-shadow` on DOM elements), shadcn-style design tokens (CSS custom properties for colour, radius and spacing in `:root`, with a dark theme override), gradients, and `prefers-color-scheme` theming.
- Grain/noise: a tiny tiled PNG or an inline SVG `feTurbulence` filter as a fixed overlay with low opacity (CSS/SVG only).
- Motion blur on moving dots: a canvas trail (fade the layer with a low-alpha fillRect each frame, or keep a short history of positions drawn with decreasing alpha); not CSS-only.
- Glows on a canvas: avoid per-frame `shadowBlur` (MDN says avoid it); use a pre-rendered radial-gradient sprite or additive `globalCompositeOperation = 'lighter'`.
- `backdrop-filter` over a full-screen animating canvas can be expensive on weak devices; keep glass panels small.

### Gaps
- All items need a source (MDN backdrop-filter, shadcn theming docs) before the report cites them.

## Shortlist (ranked, for the report writer)

1. Custom Canvas 2D (keep) plus MDN optimisation: 0 KB; offscreen track, sprite cars, isometric projection function.
2. Rough.js (about 9 KB gzip) for optional hand-drawn style on the track and menus.
3. tsParticles slim (about 25 KB gzip, 28 dependencies) or a hand-written particle pool for smoke, rain, sparks, confetti.
4. Zdog (7 KB gzip) as the cheap pseudo-3D option for a stylised car in previews.
5. Three.js orthographic view, lazy-loaded per tab: real 3D, approx 100-190 KB gzip (measure in Vite); needs a licensed or self-made glTF car.
6. PixiJS: only if sprite count or shader effects outgrow Canvas 2D; heaviest (282 KB gzip full entry).
7. Not recommended here: p5 (334 KB gzip), Paper.js (122 KB, not ESM), Konva (57 KB; scene graph unneeded), Matter (26 KB; no use except gimmicks). Babylon.js, regl, Pts.js, Two.js, Snap.svg, SVG.js: not measured.
