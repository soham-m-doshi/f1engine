# Credits and provenance

This file lists every data source, font, library and file behind the app, as of 2026-11-24. Items marked UNVERIFIED are not confirmed against the licence text.

## Unofficial fan project statement

| Where | Wording |
|---|---|
| Home strip and the footer of every other screen (`FAN_PROJECT_NOTICE` in `src/homeModel.ts`) | "Unofficial fan project, not affiliated with Formula 1" |
| Home strip, the footer of every other screen and the About page (`COPYRIGHT_NOTICE` in `src/homeModel.ts`) | "© 2026 Soham Doshi. All rights reserved." |
| About page (`src/aboutModel.ts`) | "This website is unofficial and is not associated in any way with the Formula 1 companies." |

## Data sources and attributions

| Family | Name and address | Use in the app | Licence (as listed in the app) |
|---|---|---|---|
| OpenF1 | OpenF1, openf1.org | Timing, tyre stints, weather, race control | CC BY-NC-SA 4.0 |
| Jolpica | Jolpica-F1, api.jolpi.ca | Official results and season history | CC BY-NC-SA 4.0 |
| F1 Fantasy | Public game feeds, fantasy.formula1.com/feeds | Prices, selection shares and points for the team planner (`scripts/fetch_fantasy.mjs`) | UNVERIFIED |
| RaceData | TracingInsights/RaceData, github.com/TracingInsights/RaceData | Race history cross-check | CC0 (public domain) |
| Open-Meteo | Open-Meteo, open-meteo.com | Weather for Predict and Strategy (grid estimate) | CC BY 4.0, non-commercial use. Exact attribution text UNVERIFIED |
| TracingInsights | TracingInsights/2026, github.com/TracingInsights/2026 | 2026 laps and car positions, kept on the author's laptop | Apache-2.0 for the repository; no rights to the data granted |
| MultiViewer | MultiViewer circuit data, multiviewer.app | Circuit outlines, corners, marshal sectors | UNVERIFIED |
| bacinger | bacinger/f1-circuits, github.com/bacinger/f1-circuits | Circuit shapes, including Madrid | MIT |
| Pirelli | Pirelli press releases, pirelli.com | 2026 tyre nominations, typed by hand (facts only) | UNVERIFIED |
| FastF1 | FastF1, docs.fastf1.dev | Local build tool that reads timing into JSON; not run by the website | MIT (per `docs/data-sources.md` section 8; UNVERIFIED per BRD-11) |

- Derived data files in `public/` are released CC BY-NC-SA 4.0 (BRD-12); the ShareAlike reading is UNVERIFIED.

## Fonts

| Font | Package | Version | Licence | Used where |
|---|---|---|---|---|
| Barlow Condensed | `@fontsource/barlow-condensed` (via Fontsource) | 5.3.0 | OFL-1.1 | `src/homeView.ts` (600 weight) |
| Geist | `@fontsource-variable/geist` (via Fontsource) | 5.3.0 | OFL-1.1 | Declared in `package.json`; no import found in `src/` (not loaded yet) |
| Geist Mono | `@fontsource-variable/geist-mono` (via Fontsource) | 5.3.0 | OFL-1.1 | Declared in `package.json`; no import found in `src/` (not loaded yet) |

## Libraries

| Name | Version | Licence | Used where |
|---|---|---|---|
| flag-icons | 7.5.0 | MIT | `src/flags.ts` (4x3 country flag SVGs) |
| lucide | 1.73.0 | ISC | `src/router.ts` (icons) |
| canvas-confetti | 1.9.4 | ISC | Declared; no import found in `src/` or `scripts/` |
| d3-array | 3.2.5 | ISC | Declared; no import found |
| d3-axis | 3.0.1 | ISC | Declared; no import found |
| d3-scale | 4.0.3 | ISC | Declared; no import found |
| d3-shape | 3.2.1 | ISC | Declared; no import found |
| driver.js | 1.14.0 | MIT | Declared; no import found |
| motion | 14.14.0 | MIT | Declared; no import found |
| TypeScript | 7.0.2 | Apache-2.0 | Build and type check (dev) |
| Vite | 8.3.4 | MIT | Build and dev server (dev) |
| Vitest | 5.0.3 | MIT | Tests (dev) |
| @types/node | 26.6.5 | MIT | Type definitions (dev) |
| @types/d3-array | 3.2.2 | MIT | Type definitions (dev) |
| @types/d3-axis | 3.0.6 | MIT | Type definitions (dev) |
| @types/d3-scale | 4.0.9 | MIT | Type definitions (dev) |
| @types/d3-shape | 3.2.0 | MIT | Type definitions (dev) |
| @types/canvas-confetti | 1.9.0 | MIT | Type definitions (dev) |

## Original artwork

| Item | Made by | Source file |
|---|---|---|
| Mode heroes and racing icons (`src/assets/icons/`: hero-replay, hero-predict, hero-strategy, hero-data, chequered-flag, helmet, pit-board, rain-cloud, safety-car-light, stopwatch, trophy, tyre-stack) | Project code, generated | `scripts/make_icons.mjs` |
| Home pane graphics (`src/assets/panes/`: pane-replay, pane-predict, pane-strategy, pane-data) | Project code, generated | `scripts/make_panes.mjs` |
| Classic car shapes (used in pane graphics) | Project code, copied from the project's own previews | `scripts/make_panes.mjs` (lines 39 onward) |

- Both scripts use the shared renderer `scripts/isoRender.mjs`; no third-party artwork is used.

## Third-party files in the repository, pending removal (design standards BRD-2)

| File | Type | Note |
|---|---|---|
| `public/teams/alpine.webp` | Team logo | Remove (Q2); BRD-2 |
| `public/teams/aston-martin.webp` | Team logo | Remove (Q2); BRD-2 |
| `public/teams/audi.webp` | Team logo | Remove (Q2); BRD-2 |
| `public/teams/cadillac.webp` | Team logo | Remove (Q2); BRD-2 |
| `public/teams/ferrari.webp` | Team logo | Remove (Q2); BRD-2 |
| `public/teams/haas-f1-team.webp` | Team logo | Remove (Q2); BRD-2 |
| `public/teams/kick-sauber.svg` | Team logo | Remove (Q2); BRD-2 |
| `public/teams/mclaren.webp` | Team logo | Remove (Q2); BRD-2 |
| `public/teams/mercedes.webp` | Team logo | Remove (Q2); BRD-2 |
| `public/teams/racing-bulls.webp` | Team logo | Remove (Q2); BRD-2 |
| `public/teams/red-bull-racing.webp` | Team logo | Remove (Q2); BRD-2 |
| `public/teams/williams.webp` | Team logo | Remove (Q2); BRD-2 |
| `public/baked/`, `public/data/` (about 240 JSON files) | Data derived from the sources above | Not artwork; kept under the data licences listed above |

- No other files in `public/` were found.
## Takedown contact

GitHub Issues, as on the About page (`TAKEDOWN_URL` in `src/aboutModel.ts`): https://github.com/sohammd2/f1-race-companion/issues
