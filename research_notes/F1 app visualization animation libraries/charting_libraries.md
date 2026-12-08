# Charting libraries for an F1 race-companion web app (TypeScript + Vite, no framework, dark theme)

Research done 2026-11-16 with about 14 tool calls. Evidence is thinner than the brief asked for. Section "Gaps" under each question lists what could not be verified. Sizes are minified+gzipped main-export (full build) figures unless stated; the sources say modular imports are smaller.

## Library facts: version, size, licence, rendering (Q1)

### Takeaway
Licences are fine for a free public hobby site everywhere except Highcharts (commercial licence, free only for personal/non-commercial) and ApexCharts (free under $2M revenue). uPlot (22 KB, canvas, MIT) is the lightest; D3 is modular; ECharts and Plotly are the heavy ones. No source I found publishes head-to-head runtime numbers for "20 series x 70 laps" or "50k-point traces"; only uPlot's own benchmark gives a throughput figure.

### Cited Findings
- Comparison table (Bundlephobia main-export snapshot of 7 July 2026; uPlot, Vega-Lite, AG Charts read 31 July 2026; controlled-suite figures baseline 2026-10-14). Gzip / render / licence:
  - uPlot 1.6.32: 22 KB / canvas only / MIT
  - D3: 90 KB (whole bundle) / SVG or canvas / ISC
  - Chart.js 4.5.1: 45.78-59.61 KB (controlled suite) / canvas only / MIT
  - Apache ECharts 6.1.0: 156.77-177.34 KB (controlled suite) / canvas default, SVG optional / Apache-2.0
  - Observable Plot 0.6.17: 85.34-94.15 KB / SVG / ISC
  - Vega-Lite 6.4.3: 87 KB excluding the peer Vega runtime / SVG or canvas / BSD-3-Clause
  - visx: 49 KB (@visx/xychart) / SVG / MIT
  - Plotly.js: ~250 KB partial bundle, ~3.6 MB full (vendor figures) / SVG plus WebGL traces / MIT
  - Lightweight Charts: 60 KB / canvas / Apache-2.0
  - Highcharts: 100 KB / SVG, Boost WebGL / commercial, separate non-commercial terms
  - ApexCharts: 164 KB / SVG / free under $2M revenue, otherwise commercial
  - TanStack Charts (new): 43-50 KB / SVG default, canvas optional / MIT
  — [TanStack Charts comparison](https://tanstack.com/charts/latest/docs/comparison)
- Other source, same method (Bundlephobia API, 7 July 2026), different numbers because it measures the full build: ECharts 359 KB, Chart.js 67 KB, D3 90 KB, Highcharts 100 KB. Highcharts is "free only for personal and non-commercial projects"; Plotly is over 1 MB gzipped full build. The article says ECharts, Chart.js, D3 and visx are modular, so importing a few chart types ships a fraction of the headline number. — [ApexCharts blog, State of JavaScript Charting 2026](https://apexcharts.com/blog/state-of-javascript-charting-2026) (note: published by a competing vendor)
- Sources disagree on sizes. A third comparison site lists Chart.js at 71.4 KB, D3 at 96.6 KB, and ECharts far higher than TanStack's figure; a Feb 2026 blog puts uPlot at about 10 KB and tree-shaken Chart.js at about 25 KB with unclear method. — [search result summary: chartts blog](https://chartts.pages.dev/blog/best-lightweight-chart-libraries); [devpick](https://devpick.pages.dev/chart.js-vs-echarts)
- uPlot: MIT, about 50 KB minified (page states no gzip figure), "creates an interactive chart with 166,650 data points from a cold start in about 25 ms", about 100,000 points/ms afterwards (AMD Ryzen 7 PRO 5850U, Chrome 113; benchmark table uses v1.6.24 and dates from March 2023). Features: multiple series with toggling, multiple y-axes, numeric or time x-axes, zoom with auto-rescale, live legend values, cursor sync between charts, streaming, hooks/plugin API. Touch zoom is not built in; a demo shows how to add it via hooks. Page does not mention dark theme or accessibility. — [uPlot GitHub](https://github.com/leeoniya/uPlot)
- uPlot latest release page shows 1.6.32 dated "14 March" (year not shown); consistent with TanStack pinning 1.6.32 as current in July 2026. — [uPlot releases](https://github.com/leeoniya/uPlot/releases)
- ECharts is tree-shakeable: import from `echarts/core`, `echarts/charts`, `echarts/components`, `echarts/renderers` and register with `echarts.use([...])`; you must choose CanvasRenderer or SVGRenderer; TypeScript `ComposeOption` limits types to what you registered. The page gives no size figures. — [ECharts handbook: import on demand](https://echarts.apache.org/handbook/en/basics/import/)
- Observable Plot on npm is 0.6.17, licence ISC (Snyk's cached page showed 0.6.16, stale). — [npm](https://npmjs.com/package/@observablehq/plot), [jsDelivr](https://www.jsdelivr.com/package/npm/@observablehq/plot)
- TanStack's table says it publishes no cross-machine runtime performance numbers for any library. — [TanStack Charts comparison](https://tanstack.com/charts/latest/docs/comparison)

### Inferences
- Canvas-only libraries (uPlot, Chart.js, Lightweight Charts) are the safe choice for the 50k-point telemetry traces; SVG libraries (Observable Plot, D3 default, Vega-Lite default) create one DOM node per point/mark and are plausibly fine for 20 series x 70 laps (1,400 points) but not for 50k points per trace. This is reasoning from rendering model, not a measured benchmark.
- Lightweight Charts is built for financial time series (time x-axis, candlesticks); lap number as x-axis is a poor fit and it has no bar/histogram-of-stints use. Likely not recommended.
- Highcharts is technically usable for a free student site under its non-commercial terms, but the terms were not read; ranking it low because other equal options are MIT/ISC.
- Visx is React-only (the brief states this; the comparison lists it as a React component library). It fails the "no framework" constraint, although `@visx/scale`, `@visx/shape` etc. are thin wrappers over d3.

### Gaps
- Per-module gzip sizes for d3-scale, d3-shape, d3-axis, d3-array (needed for "real bundle size when only needed pieces are imported"); not retrieved. Bundlephobia pages for each module should be checked at install time.
- Real tree-shaken size for ECharts (line+bar+custom+scatter+boxplot) and Chart.js; no source with figures found.
- Any measured benchmark for 20 series x 70 laps or 50k points on non-uPlot libraries; uPlot's own benchmark is from 2023 and is vendor-authored.
- Dark theme, touch and accessibility details for ECharts, Chart.js, Plot, Vega-Lite, Plotly; not verified in this pass. (From memory only, unverified here: ECharts has a built-in dark theme and touch/tooltip support, Chart.js is canvas so accessibility needs an aria-label/fallback table.)
- Frappe Charts, Tweakpane and lil-gui: searched, nothing found on size or licence. Not verified.
- Vega-Lite 6.4.3 size excludes the Vega runtime, so its real total is larger; the total was not found.

## Best library per chart type, and one library vs a combination (Q2)

### Takeaway
No single library covers everything well. The evidence-supported combination is: D3 modules (scale/shape/axis, plus d3-array bin/quantile for histograms and box plots) for hand-built SVG or canvas charts, with uPlot (22 KB, canvas) for the dense telemetry traces. Observable Plot is a faster-to-write alternative for the distribution charts but carries ~85-94 KB.

### Cited Findings
- uPlot: cold start of 166,650 points in about 25 ms, synchronised cursors across charts, multiple y-axes, legend values — [uPlot GitHub](https://github.com/leeoniya/uPlot)
- FastF1's own tyre-strategy example draws horizontal bars per stint, coloured by compound, one row per driver (matplotlib `barh`), i.e. the strategy chart is a stacked horizontal bar chart rather than a special chart type — [FastF1 strategy example](https://docs.fastf1.dev/gen_modules/examples_gallery/plot_strategy.html)
- D3 supports both SVG and canvas output; ISC licence — [TanStack comparison](https://tanstack.com/charts/latest/docs/comparison)
- Chart.js is canvas only, MIT, and has about 46-60 KB gzip in a controlled line/bar/area/scatter suite — [TanStack comparison](https://tanstack.com/charts/latest/docs/comparison)

### Inferences (not directly sourced; the report writer should treat as recommendations)
- Lap-time / degradation lines, position-over-lap (20 series), gap-to-leader: D3 scale+shape+axis SVG (about 1,400 points) or uPlot; direct labels at line ends are easier in D3.
- Tyre strategy chart: hand-drawn rectangles on SVG or canvas with d3-scale; a charting library adds nothing (the FastF1 version is just horizontal bars).
- Telemetry traces (tens of thousands of points, several stacked synced panels for speed/throttle/brake): uPlot, because of canvas, cursor sync and the 25 ms/166k benchmark.
- Sparklines in tables: tiny hand-written SVG `<path>` using d3-shape `line`, or small canvases; no library needed.
- Histograms/box plots/violins for Monte-Carlo: d3-array `bin` and `quantile` plus d3-shape `area` for violins, or Observable Plot (`rectY`+`binX`, `boxY`) if the bundle can be lazy-loaded. Chart.js and uPlot have no native box/violin.
- Verdict: two dependencies (D3 modules + uPlot) rather than one big library; ECharts could do everything alone but is the heaviest (157-359 KB depending on method and tree-shaking).

### Gaps
- No source confirmed built-in box plot / violin support per library (ECharts has a boxplot series from memory; unverified here).

## What open-source F1 tools use for charts (Q3)

### Takeaway
Little could be confirmed. FastF1 (the data source) uses matplotlib; web dashboards vary (Recharts in one, D3 in another). The most-known live dashboard, f1-dash, shows no chart library on its repo page.

### Cited Findings
- FastF1 plotting: two team colormaps, `'fastf1'` (default, team primary/accent colours chosen for contrast) and `'official'` (broadcast colours, often more muted, can reduce readability). Driver colour equals team colour because separate per-driver colours "looked too similar" for 20 drivers; teammates are told apart with `get_driver_style()` line style and marker variants (up to four per team). It offers `get_compound_color` for tyre colours. The docs do not address colour-blindness. — [FastF1 plotting docs](https://docs.fastf1.dev/plotting.html)
- FastF1 example gallery produces its charts with matplotlib (strategy, lap times) — [FastF1 gallery](https://docs.fastf1.dev/gen_modules/examples_gallery/index.html)
- slowlydev/f1-dash: topics Next.js, TypeScript, Rust; folders `api`, `realtime`, `signalr`, `simulator`; no chart or animation library named on the repo page — [GitHub](https://github.com/Slowlydev/f1-dash). Its `dash/package.json` URL returned 404, so dependencies were not read.
- rhtnr/F1-Dash uses a D3.js front end with a FastAPI + FastF1 backend; atombarel/f1-dashboard uses Recharts — [search result](https://github.yxlr123.workers.dev/rhtnr/F1-Dash); [search result](https://gh.r-mj.com/atombarel/f1-dashboard) (secondary summaries, repos not opened)

### Inferences
- Lessons: (1) one colour per team plus line style/marker for teammates is the established practice; (2) strategy chart = per-stint bars coloured by compound; (3) the live-timing tools are mostly custom-built UI, with charts a minor part, so a small custom drawing layer is common.

### Gaps
- MultiViewer, Tracing Insights, and other "F1 Visualisation" projects: searches returned nothing about their chart stacks. Not verified.
- f1-dash's actual dependencies not read.

## Lazy-loading per tab under a 200 KB gzip first-screen budget (Q4)

### Takeaway
Feasible: uPlot (22 KB) and D3 modules are small enough to sit in the main bundle or load on demand. Heavy options (ECharts 157+ KB, Plotly 250 KB+, Vega-Lite 87 KB + Vega, Plot ~90 KB) would need dynamic `import()` per tab. Specific Vite chunking behaviour was not researched.

### Cited Findings
- Sizes for the above from [TanStack comparison](https://tanstack.com/charts/latest/docs/comparison); ECharts' registration API (`echarts.use`) lets you import only chosen charts/components/renderer — [ECharts handbook](https://echarts.apache.org/handbook/en/basics/import/)

### Inferences
- With ES modules, `const { default: uPlot } = await import('uplot')` in the telemetry tab handler yields a separate Vite chunk; same for Plot if used for the Predict tab. D3 sub-modules tree-shake because they are ES modules (reasoned, not sourced here).
- Budget fit: D3 scale/shape/axis/array subset (probably well under 30 KB gzip, unverified) + uPlot 22 KB leaves most of 200 KB for the app itself.

### Gaps
- No source on Vite dynamic-import chunking or measured sizes of d3 module subsets.

## Colour practice for 20 drivers, 10 teams, tyre compounds, dark background (Q5)

### Takeaway
Evidence says categorical palettes only stay readable up to about 8 colours (fewer for thin lines); so use team colour for the team, line style/marker for teammates, direct labels, and a compound palette separate from team colours. Okabe-Ito is the standard colour-blind-safe 8-colour set but has a dark-background issue (black) and fine-line issues.

### Cited Findings
- Okabe-Ito 8 colours: #E69F00, #56B4E9, #009E73, #F0E442, #0072B2, #D55E00, #CC79A7, #000000; popularised by Bang Wong's 2011 Nature Methods column — [ggokabeito manual / search result](https://malcolmbarrett.r-universe.dev/ggokabeito/doc/manual.html); [Concept Viz reference](https://conceptviz.app/blog/okabe-ito-palette-hex-codes-complete-reference)
- Claus Wilke: use direct labelling instead of colour when distinguishing more than about eight categories — [Fundamentals of Data Visualization, ch. 19](https://clauswilke.com/dataviz/color-pitfalls.html)
- One source suggests 5-6 lines before switching to direct labels, and notes direct labelling "can work really well in line charts"; line styles (solid/dashed/dotted) supplement colour — [color-archive guide](https://color-archive.vercel.app/guides/data-visualization-color-palettes/) (low-authority site); [data.europa.eu guide](https://data.europa.eu/apps/data-visualisation-guide/colour-for-categories)
- A blog reported that some Okabe-Ito colours are hard to tell apart for thin lines per Viz Palette — [kindatechnical](https://kindatechnical.com/data-visualization/colorblind-friendly-color-palettes-for-data-visualization.html) (secondary)
- FastF1's practice: team colour per driver, style/marker to separate teammates; `'fastf1'` colormap chosen for contrast vs. muted official colours — [FastF1 plotting docs](https://docs.fastf1.dev/plotting.html)

### Inferences
- Okabe-Ito black (#000000) is invisible on a dark theme; substitute a light grey/white. Yellow #F0E442 and orange #E69F00 are bright on dark; the dark blue #0072B2 needs lightening.
- Team colours cannot be guaranteed colour-blind-safe (e.g. red vs green teams); mitigate with line style/markers, end-of-line labels, and a hover highlight rather than recolouring.
- Tyre compounds: use shape/letter labels (S/M/H/I/W) in addition to colour so they work without colour.

### Gaps
- Not found: d3-scale-chromatic's exact schemes (Tableau10, Observable10, Set2) and ColorBrewer qualitative palettes (max 12 colours for Paired/Set3) were not fetched; Viz Palette's own guidance not retrieved. Compound hex values (FastF1's) not retrieved. A minimum contrast ratio for dark backgrounds (e.g. WCAG 3:1 for graphics) was not verified in this pass.
