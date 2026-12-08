# UI/aesthetic tooling and free data APIs for an F1 race-companion web app (research as of 2026-11-16)

Method note: sizes, licences and CORS headers marked "(measured)" were fetched live on 2026-11-16 by me (npm registry/jsDelivr package.json, Bundlephobia API, Fontsource API, and `curl -H "Origin: https://example.github.io"` against the APIs). Everything else is from the cited page. Bundlephobia sizes are for the whole package's main entry, NOT tree-shaken icon subsets.

## Fonts: which OFL typefaces, self-host vs Google Fonts, best pair

### Takeaway
Self-host through Fontsource (no Google request, so no visitor-IP exposure, and the cost is a few KB per weight). Best pair for a motorsport/technical look: Barlow Condensed or Chakra Petch for headings, Geist (variable) or Inter (variable) for body, and Geist Mono or JetBrains Mono for timing tables. The cheapest strong option is Barlow (headings and body in one family) plus Geist Mono for numbers.

### Cited Findings
- All candidate families are OFL-1.1 on Fontsource: Barlow, Barlow Condensed, Chakra Petch, Rajdhani, Titillium Web, Space Grotesk, JetBrains Mono, Inter, Geist, Oxanium, Saira (measured) — [Fontsource API](https://api.fontsource.org/v1/fonts/barlow) (same endpoint pattern per font); Barlow page confirms OFL-1.1, 9 weights, self-hostable — [Fontsource Barlow](https://fontsource.org/fonts/barlow)
- Static (non-variable) on Fontsource: Barlow, Barlow Condensed, Chakra Petch (300-700), Rajdhani (300-700), Titillium Web (200-900 in 6 weights). Variable: Space Grotesk, JetBrains Mono, Inter, Geist, Oxanium, Saira (measured) — [Fontsource API](https://api.fontsource.org/v1/fonts/chakra-petch)
- Latin-subset woff2 sizes via jsDelivr (measured): Barlow 400 = 22.2 KB, Barlow 600 = 22.8 KB, Barlow Condensed 600 = 22.3 KB, Chakra Petch 600 = 10.0 KB, Titillium Web 600 = 12.1 KB, Rajdhani 600 = 15.7 KB — [jsDelivr @fontsource/barlow](https://cdn.jsdelivr.net/npm/@fontsource/barlow/files/barlow-latin-600-normal.woff2)
- Variable latin woff2 (all weights in one file; measured): Inter 48.3 KB, JetBrains Mono 40.4 KB, Space Grotesk 22.3 KB, Geist 29.4 KB, Geist Mono 23.1 KB — [jsDelivr @fontsource-variable/geist](https://cdn.jsdelivr.net/npm/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2)
- Fontsource default subset is latin (extra subsets such as latin-ext, cyrillic are separate files loaded only when needed via unicode-range) — [Fontsource API](https://api.fontsource.org/v1/fonts/barlow)
- Fonts are not JavaScript, so they do not count against the 200 KB JS budget (inference below).

### Inferences
- Google Fonts privacy: the browser requests CSS from fonts.googleapis.com and files from fonts.gstatic.com, which exposes visitor IPs to Google (well-known; a German court ruled this a GDPR issue in 2022; I did not re-verify in this session). Self-hosting avoids it entirely and works on GitHub Pages.
- Recommended pair A (distinctive, small): headings Barlow Condensed 600/700 (about 22 KB each) or Chakra Petch 600 (10 KB) for a technical, squared look; body Geist variable (29 KB); numbers Geist Mono variable (23 KB). Total about 75-85 KB of fonts, loaded as CSS, not JS.
- Pair B (cheapest): Barlow 400 + 600 (about 45 KB) for everything, tabular figures through `font-variant-numeric: tabular-nums` if the font has `tnum` (not verified for Barlow, test it; Geist and Inter do advertise tabular figures but I did not verify in this session). Use a mono face for lap-time columns if tnum is missing.
- Use `font-display: swap` (Fontsource CSS default; not verified in this session) and preload only the one heading weight and the body font to limit layout shift. Install only the weights used (for example `@fontsource/barlow-condensed/600.css`) rather than the whole family.
- Titillium Web is the face used by F1 itself in older branding era (general knowledge, unverified here); Rajdhani and Chakra Petch are more "digital dashboard"; Space Grotesk is quirky and less race-like.

### Gaps
- Per-font `tnum` feature support not verified. Real Lighthouse/CLS numbers for font-display not measured.
- Google Fonts licence page and a current statement of the GDPR ruling were not fetched.

## Icons: Lucide, Phosphor, Tabler, Heroicons, Iconify

### Takeaway
Lucide (ISC) is the best fit: vanilla-JS package, tree-shakeable, tiny per icon, matches shadcn-style design. Tabler (MIT) has the most icons; Phosphor (MIT) has multiple weights. All are free with no attribution required beyond keeping the licence in the repo/bundle comment where applicable.

### Cited Findings
- Lucide: ISC licence (measured, package.json) and the docs footer states "Released under the ISC License"; supports tree-shaking, using icons via data attributes or creating/inserting SVG elements from JS, no framework dependency — [Lucide vanilla guide](https://lucide.dev/guide/packages/lucide)
- Whole-package main-entry size (not tree-shaken, so a worst-case ceiling): lucide 1.73.0 = 501 KB min / 115 KB gz; @phosphor-icons/core 2.1.1 = 323 KB / 47 KB gz; @tabler/icons 3.52.0 = 1.28 MB / 177 KB gz (measured) — [Bundlephobia lucide](https://bundlephobia.com/api/size?package=lucide)
- Licences (measured): Phosphor core MIT, Tabler Icons MIT — [jsDelivr package.json @tabler/icons](https://cdn.jsdelivr.net/npm/@tabler/icons/package.json)

### Inferences
- Importing 10-20 named icons from `lucide` (e.g. `import { Flag, Timer } from 'lucide'`) ships a few KB; never import the whole set. Alternative with zero JS: copy the needed SVG files into one inline sprite (`<symbol>` + `<use href>`), cost about 0.3-0.5 KB per icon and no runtime.
- Heroicons (MIT) and Iconify (runtime fetches icons from an API, an extra third-party request) were not checked here; Iconify's runtime is a poorer fit for a static, privacy-minded site (inference). Racing-specific glyphs (flags, tyres, helmets, DRS) are mostly absent from general sets, so plan a few custom SVGs (the project already has clipart per the milestone).

### Gaps
- Heroicons and Iconify licence/size not fetched. Actual per-icon tree-shaken size not measured (estimate only).

## CSS/UI tooling and the product tour

### Takeaway
Keep plain CSS with shadcn-style custom-property tokens (zero JS, zero dependency). For the walkthrough, Driver.js is the least-effort fit: MIT, no dependencies, about 15 KB gz, and a one-call highlight with a popover card. Intro.js and Shepherd.js are both AGPL-3.0 on npm, which is a problem to avoid.

### Cited Findings
- Driver.js: MIT, free for personal and commercial use, no attribution required, no dependencies, TypeScript, supports product tours, highlights and popovers with title/description — [driverjs.com](https://driverjs.com/); measured package size 1.14.0 = 47 KB min / 15.2 KB gz — [Bundlephobia driver.js](https://bundlephobia.com/api/size?package=driver.js)
- Intro.js 8.6.0: npm licence AGPL-3.0 (measured), 69 KB min / 19.2 KB gz — [Bundlephobia intro.js](https://bundlephobia.com/api/size?package=intro.js); its own licence page returned 404 so the commercial-licence terms were not read
- Shepherd.js 16.0.0: npm and repo package.json say AGPL-3.0, 27.5 KB min / 10.7 KB gz (measured) — [Shepherd package.json](https://raw.githubusercontent.com/shipshapecode/shepherd/master/package.json), [Bundlephobia shepherd.js](https://bundlephobia.com/api/size?package=shepherd.js). Older Shepherd versions were MIT (from memory, unverified); do not rely on that.
- Floating UI `@floating-ui/dom` 1.8.0: MIT, 21 KB min / 8.2 KB gz (measured) — [Bundlephobia](https://bundlephobia.com/api/size?package=@floating-ui/dom)
- Open Props 1.7.23: MIT, 93 KB / 22 KB gz whole package (CSS variables, import only what is used); Pico.css 2.1.1: MIT, 202 KB / 15.5 KB gz CSS (measured) — [Bundlephobia open-props](https://bundlephobia.com/api/size?package=open-props), [Bundlephobia pico](https://bundlephobia.com/api/size?package=@picocss/pico)
- Shoelace 2.20.1: 470 KB / 107 KB gz whole package (measured; individual components lazy-loadable) — [Bundlephobia](https://bundlephobia.com/api/size?package=@shoelace-style/shoelace). Its licence (MIT, from memory) was not verified here.

### Inferences
- AGPL on a public static site would oblige source offer for the combined work; since the repo is public on GitHub it might be technically satisfiable, but it is an avoidable complication for a student project. Choose Driver.js (MIT).
- Driver.js `driver({steps:[...]})` with `showProgress` gives a multi-step tour; it positions its own popover, so Floating UI is only needed if tooltips are wanted elsewhere (map dots, sector hovers). Floating UI at 8 KB gz is fine for that.
- Pico/Open Props/Shoelace/Tailwind add a second styling system on top of the existing shadcn-style tokens; the lowest-risk choice is to add nothing and keep hand-written CSS. Tailwind v4 and Radix web components were not researched.
- JS budget: Driver.js 15 KB + Floating UI 8 KB + about 5 KB of Lucide icons is about 28 KB gz, well under 200 KB. Load the tour with dynamic `import()` on first visit so it is outside the first-paint budget.

### Gaps
- Tailwind v4/Vite, Radix, Web Awesome, Intro.js commercial terms not researched or fetched.

## Sound: licensed sources and playback libraries

### Takeaway
Use CC0 sources (Freesound CC0-filtered, Kenney) so no attribution is needed; Pixabay is also attribution-free but is its own licence, not CC0, and has a standalone-redistribution ban that matters for a public repo. Play with native Web Audio / HTMLAudio (zero KB) or Howler (9.7 KB gz); default sound to off and start audio only after a user gesture.

### Cited Findings
- Freesound licences: CC0 (use freely incl. commercially, cannot claim authorship), CC-BY (credit required), CC-BY-NC (non-commercial plus credit), legacy Sampling+; downloading requires a logged-in account; each credit needs title, uploader, link, licence — [Freesound FAQ](https://freesound.org/help/faq/)
- Kenney: all assets on its pages are CC0, free in commercial projects, no attribution required (credit appreciated) — [Kenney support](https://kenney.nl/support)
- Pixabay Content License: no attribution required, commercial use allowed, modification allowed, but content may not be sold or distributed standalone (unchanged), and it does not say it is CC0 — [Pixabay license summary](https://pixabay.com/service/license-summary/)
- Howler.js 2.2.4: MIT, 36.5 KB min / 9.7 KB gz; Tone.js 15.5.72: 350 KB / 82.6 KB gz (measured) — [Bundlephobia howler](https://bundlephobia.com/api/size?package=howler), [Bundlephobia tone](https://bundlephobia.com/api/size?package=tone)

### Inferences
- Because Pixabay prohibits standalone redistribution, committing raw Pixabay files to a public repo is a grey area; prefer CC0 files in the repo. Check each Freesound file's licence individually (filter `license:"Creative Commons 0"`); avoid NC ones.
- Tone.js is too large and unnecessary; engine/pit-radio effects are short samples. Native Web Audio can synthesise simple UI blips with no files at all.
- "Default off" is also what browsers require anyway (autoplay policies need a user gesture), so keep a persistent mute toggle stored in localStorage, initial value off.
- Specific F1-style assets (engine loop, radio beep) not identified: no specific CC0 file URLs were verified.

### Gaps
- No verified CC0 engine/pit-radio files; Kenney audio pack names unconfirmed (page did not list them). Pixabay's full Terms were not read.

## Data APIs: OpenF1, Jolpica-F1, FastF1, MultiViewer, Open-Meteo, Wikimedia

### Takeaway
All browser-facing APIs tested send `access-control-allow-origin: *`, so a static page can call them directly. Historical results (Jolpica) and weather (Open-Meteo) are free and keyless; OpenF1 history from 2023 is free and keyless but real-time data needs the paid Sponsor tier (EUR 9.90/month), which matches the decision to drop Live. FastF1 now requires an F1TV subscription, so it stays a build-time script only, with exported JSON shipped.

### Cited Findings
- OpenF1: 18 endpoints (car_data, drivers, intervals, laps, location, meetings, overtakes, pit, position, race_control, sessions, session_result, starting_grid, stints, team_radio, weather, championship beta) — [OpenF1 docs](https://openf1.org/docs/)
- OpenF1 free tier: historical data from the 2023 season, no authentication; "live" means 30 minutes before to 30 minutes after a session; live needs the Sponsor tier at EUR 9.90/month (6 req/s, 60 req/min, up to 10 MQTT/WebSocket connections); free = 3 req/s and 30 req/min — [OpenF1](https://openf1.org/)
- OpenF1 latency: real-time about 3 s after the event, race positions refresh every 4 s; car telemetry 3.7 Hz — [OpenF1](https://openf1.org/)
- OpenF1 terms: site licensed CC BY-NC-SA 4.0, data for non-commercial analysis and fan engagement, other uses need contacting them; link back appreciated; unofficial, not affiliated with F1/FIA — [OpenF1](https://openf1.org/)
- OpenF1 CORS (measured): `access-control-allow-origin: *` on `https://api.openf1.org/v1/meetings?year=2024`; docs show a browser `fetch()` example — [OpenF1 docs](https://openf1.org/docs/)
- Jolpica-F1: Apache-2.0 code, Ergast-compatible API at api.jolpi.ca/ergast/f1/, volunteer-run, about USD 45/month hosting funded by donations — [Jolpica repo](https://github.com/jolpica/jolpica-f1)
- Jolpica limits: unauthenticated 4 req/s burst and 500 req/hour sustained, with a warning limits "will decrease in the future"; tokens planned — [Jolpica rate limits](https://raw.githubusercontent.com/jolpica/jolpica-f1/main/docs/rate_limits.md)
- Jolpica terms: data CC BY-NC-SA 4.0, free for non-commercial use, blocking possible without notice, no uptime/accuracy guarantee — [Jolpica TERMS](https://raw.githubusercontent.com/jolpica/jolpica-f1/main/TERMS.md). CORS (measured): `access-control-allow-origin: *`.
- FastF1 3.9.2: lap timing, telemetry, positions, tyres, weather, schedule, results; unofficial; "now requires an F1TV Access subscription (or higher plan) for most of its features"; auth added in 3.9.0 — [FastF1 docs](https://docs.fastf1.dev/)
- MultiViewer circuit API: `https://api.multiviewer.app/api/v1/circuits/{circuitKey}/{year}` returned JSON with corners (number, angle, trackPosition x/y) and pit-loss values (normal/SC/VSC); CORS `*` (measured, e.g. circuit 22, 2024). OpenF1 credits MultiViewer for circuit info — [OpenF1 docs](https://openf1.org/docs/). I found no published licence or terms for this endpoint.
- Open-Meteo: free API non-commercial only (no ads/subscriptions; educational and private/non-profit sites count as non-commercial); limits 600/min, 5,000/h, 10,000/day, 300,000/month per IP; CC BY 4.0 so attribute — [Open-Meteo terms](https://open-meteo.com/en/terms); free tier includes forecast, historical weather, historical forecast and ensemble APIs — [Open-Meteo pricing](https://open-meteo.com/en/pricing)
- Open-Meteo CORS and no key (measured): forecast and archive-api endpoints returned 200 with `access-control-allow-origin: *` and `X-RateLimit-Limit: 600` and no key supplied.
- Wikipedia REST summary and Commons API (measured) both send `access-control-allow-origin: *`; upload.wikimedia.org images send it too (thumbnail size restrictions apply, 400 on a non-standard size).
- F1 trademarks: F1 states third parties may not use its trademarks without written licence; logos need express licence; word marks only as attributive modifiers; licensing contact brandprotection@f1.com — [F1 guidelines](https://www.formula1.com/en/toolbar/guidelines.html) (via search snippet, page not fetched in full). Typical fan-project disclaimer: unofficial, F1/FORMULA 1/GRAND PRIX marks belong to Formula One Licensing B.V. — [FastF1 docs](https://docs.fastf1.dev/)

### Inferences
- Live tab: only OpenF1 Sponsor (paid) offers an approved-looking live feed; not viable on the "no paid, no key in client" constraint (a Sponsor token would be exposed in client code). Matches the roadmap that Live is dropped.
- Historical/replay: pre-export via FastF1 (needs F1TV account on the author's machine only) or OpenF1 history (2023+, free, keyless), ship static JSON. OpenF1 free limit of 30 req/min is too tight for many browser calls; precomputed JSON avoids this.
- Predict inputs: Jolpica for results/standings/track history (500 req/h cap; cache in static JSON); Open-Meteo for race-weekend forecast (up to 16 days ahead is typical, unverified here) and historical conditions via the archive API.
- Open-Meteo gives air weather, not track temperature; I found no free track-temperature feed except OpenF1's weather endpoint (historical 2023+ free, includes track temperature per its docs listing "weather"; field list not verified).
- Non-commercial licences (CC BY-NC-SA for OpenF1 and Jolpica data, non-commercial Open-Meteo) are fine for a free, ad-free student site; attribution footer: Open-Meteo.com (CC BY 4.0), OpenF1, Jolpica, plus "unofficial, not affiliated with Formula 1" disclaimer. Do not use official F1 logos.
- Wikimedia circuit photos: each file has its own licence (many CC BY-SA, some public domain); attribution and share-alike apply per file, so prefer MultiViewer track outlines (draw as SVG) and avoid photos unless each file's licence is recorded. I did not fetch Wikimedia licence terms in this session.

### Gaps
- F1's actual terms on timing/telemetry data reuse could not be found. FastF1's own licence not stated on fetched page. OpenF1 and Jolpica data provenance liability is unaddressed.
- MultiViewer API terms not found (GitHub repo URL guess returned 404).
- Open-Meteo forecast horizon and Jolpica 2026-season completeness not verified. OpenF1 CORS behaviour verified by one request only.
- Whether OpenF1 limits are enforced per IP for browser clients was not tested.

## Claude/MCP plugins, skills and design tooling for polish

### Takeaway
Playwright MCP (Apache-2.0, Microsoft) lets Claude drive a real browser to check the UI; Anthropic's marketplace lists Playwright and a Frontend Design plugin. Evidence for the pairing is mostly community sources.

### Cited Findings
- Playwright MCP: lets an LLM control a browser via accessibility-tree snapshots (default) rather than screenshots; `browser_take_screenshot` exists; Apache-2.0; install `claude mcp add playwright npx @playwright/mcp@latest` — [playwright-mcp](https://github.com/microsoft/playwright-mcp)
- Anthropic's marketplace page lists a Playwright plugin (browser automation/E2E) and a Frontend Design plugin ("production-grade frontends with distinctive design that avoids generic AI aesthetics") — [claude.com marketplace Playwright](https://claude.com/marketplace/plugins/playwright)
- Community visual-testing skills exist (visual regression, responsive checks) but are third-party listings; read their instructions before installing — [skills.sh playwright-visual-testing](https://www.skills.sh/manutej/crush-mcp-server/playwright-visual-testing)

### Inferences
- The session already has a built-in Browser pane (screenshots, resize to mobile/tablet, dark colour scheme) which covers the same visual checks without installing anything; Playwright MCP adds scripted, repeatable runs.
- Lighthouse (built into Chrome DevTools, free; not verified in this session) can verify the JS budget, CLS from fonts, and contrast. The shadcn CLI/registry was not researched.

### Gaps
- The frontend-design plugin's own repo page (guessed URL) returned 404, so its exact behaviour, licence and install steps are unverified. shadcn MCP, Lighthouse CI and other design systems not researched.

## Ranked shortlist (summary for the writer)
1. Fonts: self-host via Fontsource; Barlow Condensed 600/700 or Chakra Petch headings + Geist variable body + Geist Mono numbers; Barlow-only as budget fallback.
2. Icons: Lucide named imports or a hand-built inline SVG sprite; custom SVGs for racing glyphs.
3. Tour: Driver.js (MIT, 15 KB gz, lazy-loaded). Avoid Intro.js and Shepherd 16 (AGPL-3.0 on npm). Add Floating UI only if tooltips need it.
4. CSS: stay with hand-written shadcn-style tokens; Open Props only for easing/shadow tokens if desired.
5. Sound: native Web Audio + CC0 samples (Kenney, Freesound CC0), default off, mute toggle in localStorage.
6. Data: Jolpica + Open-Meteo + MultiViewer outlines + pre-exported FastF1/OpenF1 JSON; OpenF1 live is paid (EUR 9.90/month) so skip. All have CORS `*`; credit sources and add "unofficial" disclaimer.
7. Tooling: built-in Browser pane or Playwright MCP for visual checks.
