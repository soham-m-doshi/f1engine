# F1 session data APIs (as of 2026-11-17)

## 1. Answer
- OpenF1 is the only free REST source for all 7 session types, 2023-2026, CORS `*`, no key.
- Pre-2023 session data (2018-2022 laps, x/y, tyres, weather) only via FastF1; needs F1TV Access login since Oct 2026.
- Bake static JSON offline with Python (OpenF1 + Jolpica + FastF1); GitHub Pages then needs no live API calls.
- Jolpica gives race, Q1-Q3 and Sprint results history; it has no practice or Sprint Shootout results.
- Non-commercial licences (OpenF1, Jolpica CC BY-NC-SA 4.0; Open-Meteo CC BY 4.0) fit a course project; keep credits and F1 disclaimer.

## 2. Coverage matrix
Key: OF1 = OpenF1 (2023-26). JOL = Jolpica. FF1 = FastF1 (2018+, F1TV login). TI = TracingInsights/2026 (Apache-2.0).

| Session | Results | Laps + sectors | Tyres | Weather | Race control | Positions x/y | Telemetry | Q segments |
|---|---|---|---|---|---|---|---|---|
| FP1 | OF1 session_result best lap 2023-26; none pre-2023 | OF1 2023-26; FF1 2018+; TI 2026 | OF1 stints 2023-26; FF1 2018+ | OF1 2023-26; FF1 2018+ | OF1 2023-26; FF1 2018+ | OF1 location 2023-26; TI 2026; FF1 2018+ | OF1 car_data 2023-26; TI 2026; FF1 | n/a |
| FP2 | same as FP1 (2026: 19 of 25 rounds) | same | same | same | same | same | same | n/a |
| FP3 | same as FP1 (2026: 19 of 25 rounds) | same | same | same | same | same | same | n/a |
| SQ / Shootout | OF1 session_result 3-array; no JOL results; 2023 name is "Sprint Qualifying" in OF1 | OF1 2023-26; FF1; TI 2026 | OF1 stints (2026: 56 rows); FF1 | OF1; FF1 | OF1 `qualifying_phase`; SQ UNVERIFIED | OF1 2023-26; TI 2026; FF1 | OF1; TI 2026; FF1 | OF1 arrays; TI `qs` SQ1-3; FF1 split UNVERIFIED |
| Sprint | JOL sprint.json 2021+ (2023, 2024 tested); OF1 2023-26 | OF1 2023-26; FF1; TI 2026 | OF1 stints (2024 Austria: 20); FF1 | OF1; FF1 | OF1; FF1 | OF1 2023-26 (2025 retest UNVERIFIED); TI 2026; FF1 | OF1; TI 2026; FF1 | n/a |
| Q | JOL qualifying.json Q1-Q3 (2024 tested); OF1 2023-26 | OF1 2023-26; FF1 2018+; TI 2026 | OF1 stints; FF1 | OF1; FF1 | OF1 `qualifying_phase` 1/2/3 (2026 tested) | OF1 2023-26; TI 2026; FF1 | OF1; TI 2026; FF1 | JOL strings; OF1 arrays; TI `qs`; FF1 `split_qualifying_sessions()` |
| Race | JOL 1950 to 2026-11-08; OF1 2023-26 | JOL laps 1996+; OF1 2023-26; FF1 2018+ | OF1 stints 2023-26; FF1 2018+ | OF1; FF1; Open-Meteo any year | OF1 2023-26; FF1 2018+ | OF1 2023-26; TI 2026; FF1 2018+ | OF1 2023-26; FF1 2018+ | n/a |

Extra data:
- Pit stops: JOL 2011+ (pit-lane time only); OF1 lane + stop duration.
- OF1 `stop_duration` only from 2024 US GP; project shows stop time only.
- Intervals: OF1 races and sprints only; overtakes races only, "may be incomplete".
- Grid: OF1 `starting_grid` is keyed to Qualifying/SQ session_key, not Race/Sprint.
- Standings: JOL (year required); OF1 championship_* beta, 2024-26 verified.
- History: JOL 1950+; TracingInsights/RaceData CSV (CC0) 1950+.
- Circuits: MultiViewer outline + corners; bacinger GeoJSON (MIT); TUMFTM (LGPL).
- Tyre nominations: Pirelli press HTML only; no machine-readable dataset.

## 3. Source cards
| Name | URL | Gives | Years | Auth | Rate limit | CORS | Licence | Reliability | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| OpenF1 | https://api.openf1.org/v1 | 18 endpoints, all session types, x/y 3.7 Hz | 2023-26 | none (history) | 3/s, 30/min; 429 clears ~3 s | `*` tested | CC BY-NC-SA 4.0 | Fresh to 2026; no HTTP caching; 404 on empty | use (bake offline) |
| OpenF1 paid | https://openf1.org/ | Live REST/MQTT/WebSocket, ~3 s latency | live | key | 6/s, 60/min; EUR 9.90/mo | `*` | same | Live only +-30 min of session | avoid (Live dropped) |
| Jolpica-F1 | https://api.jolpi.ca/ergast/f1 | Results, Q1-Q3, sprint, laps 1996+, pits 2011+, standings | 1950-2026 | none; custom User-Agent | 4/s burst, 500/h; 429 after ~28 rapid | `*` | Data CC BY-NC-SA 4.0; code Apache-2.0 | Volunteer-run, no uptime guarantee; max-age=600 | use (bake offline) |
| FastF1 3.9.2 | https://docs.fastf1.dev/core.html | Python lib: laps, telemetry, pos, weather, messages | 2018+ | F1TV Access+ login (Oct 2026) | Jolpica limits; cache skips them | n/a | MIT code; F1 owns data | Token ~4 days; 401 without login | use (offline build) |
| livetiming static | https://livetiming.formula1.com/static/2026/Index.json | Raw F1 feeds | 2018-26 | 401 unauthenticated | unknown | unknown | none found; F1 property | All tested years 401 | avoid (direct) |
| TracingInsights/2026 | https://github.com/TracingInsights/2026 | Per-driver laps, per-lap telemetry x/y/z, `qs`, weather, rcm | 2026 | none | GitHub raw | raw host | Apache-2.0; data rights not granted | ~30 min after session; pushed 2026-11-13 | fallback (no F1TV login) |
| TracingInsights/2025 | https://github.com/TracingInsights/2025 | Fork of Archive/2025 | 2025 | none | GitHub | raw host | Apache-2.0 | Pushed 2026-10-30; contents UNVERIFIED | fallback |
| TracingInsights/RaceData | https://github.com/TracingInsights/RaceData | CSV results, Q1-Q3, sprint, laps, pits | 1950-2026 | none | GitHub | raw host | CC0-1.0 | Pushed 2026-11-09; no telemetry | use (history) |
| Open-Meteo | https://open-meteo.com/en/docs/historical-weather-api | Hourly ERA5 archive (5-day delay); forecasts | 1940+; hist-forecast ~2022+ | none | <10k/day, 5k/h, 600/min | UNVERIFIED | CC BY 4.0; non-commercial | Stable, widely used | use (Predict weather) |
| MultiViewer API | https://api.multiviewer.app/api/v1/circuits/22/2024 | Track outline x/y, corners, marshal sectors, pitLoss | per circuit/year | none | unknown | UNVERIFIED | UNVERIFIED | Unofficial; no DRS zones | use (bake; credit) |
| bacinger/f1-circuits | https://github.com/bacinger/f1-circuits | GeoJSON lat/lon, 40 circuits incl. Madrid | 2026 | none | GitHub | raw host | MIT | Static | use |
| TUMFTM racetrack-database | https://github.com/TUMFTM/racetrack-database | Centreline + widths, 25 tracks, local metres | old | none | GitHub | raw host | LGPL-3.0 | No Madrid/Baku/Jeddah | fallback |
| OpenStreetMap Overpass | https://www.openstreetmap.org/copyright | `highway=raceway` ways | all | none | fair use | UNVERIFIED | ODbL share-alike | Variable quality | fallback |
| Wikidata / Wikipedia | https://www.wikidata.org | Lap record, length, driver/team metadata | all | none; UA header | unpublished | `*` Action API | CC0 / CC BY-SA | Only lap-record source | fallback |
| Pirelli press | https://press.pirelli.com/ | Per-race compound nominations (C1-C5) | 2026 | none | n/a | n/a | UNVERIFIED | Hand-curate JSON | use (manual) |
| FIA regulations | https://www.fia.com/regulation/category/110 | Sporting Regs Section B Iss 07 (2026-06-25) | 2026 | none | n/a | n/a | UNVERIFIED; link only | Newer issues may exist | use (link only) |
| Open-Meteo elevation | https://open-meteo.com/en/docs/elevation-api | 90 m elevation, 100 coords/request | static | none | shared | UNVERIFIED | Free non-commercial | Optional | fallback |
| NWS | https://www.weather.gov/documentation/services-web-api | US forecasts | US only | User-Agent | unpublished | UNVERIFIED | US gov | Austin/Miami/Las Vegas only | fallback |
| RainViewer | https://rainviewer.com/api.html | Radar tiles, zoom max 7 | now | none | unknown | UNVERIFIED | Personal/educational; credit link | 2026 limits cut | avoid |
| Meteostat | https://dev.meteostat.net/ | Station weather | historic | UNVERIFIED | UNVERIFIED | UNVERIFIED | UNVERIFIED | Station may be far | avoid |
| api-sports F1 | https://api-sports.io/sports/formula-1 | Race data | UNVERIFIED | free key | 100/day | UNVERIFIED | UNVERIFIED | Docs 403 | avoid |
| f1api.dev | n/a | Unknown | n/a | n/a | n/a | n/a | n/a | HTTP 402 DEPLOYMENT_DISABLED | avoid (dead) |
| Ergast original | n/a | Old results | n/a | n/a | n/a | n/a | n/a | 404 on 2026-11-02 | avoid (dead) |
| ESPN F1 scoreboard | https://sportsapis.dev/f1-api | Current weekend only | now | none | unknown | unknown | Terms not stated | Unsupported | avoid |
| formula1.com results | https://www.formula1.com/en/results/2026/races/1284/bahrain/sprint-qualifying | HTML only | 1950+ | none | IP-ban risk | n/a | All rights reserved | Scraping clause UNVERIFIED | avoid |
| Kaggle F1 1950-2022 | https://baselight.app/u/kaggle/dataset/debashish311601_formula_1_official_data_19502022 | Race, sprint, quali, practice, laps | 1950-2022 | none | n/a | n/a | UNVERIFIED | Ends 2022 | fallback (pre-2023 FP) |

## 4. Conflicts and resolution
- OpenF1 CORS: tested `*` vs "UNVERIFIED" in weather note; tested wins; still throttle for 429.
- FastF1 archive login: summaries said none; 3.9.0 notes plus 401 tests say required; login needed.
- Ergast shutdown: end 2024 vs early 2025; moot, ergast.com 404, Jolpica replaces it.
- OpenF1 2023 shootout: "no match for Austria" vs 6 "Sprint Qualifying" sessions; query that name.
- OpenF1 2022 404 vs "history from 2023"; treat 2023 as first season.
- TracingInsights telemetry rate ~240 ms car vs ~220 ms position; docs inconsistent, accept 0.22-0.24 s.
- OpenF1 pit rows: 2024 Sprint 0 vs 2026 Sprint 6; do not assume sprint pit data.
- OpenF1 "personal use" vs CC BY-NC-SA; public baked site is non-commercial; ask maintainers to be safe.
- Pit duration: Jolpica = pit-lane time; OpenF1 has stop_duration; use stop_duration only (project rule).
- Jolpica lists SQ only as schedule times; Ergast treated Shootout as SecondPractice; no results there.

## 5. Gaps and UNVERIFIED
- No free practice results before 2023 (Jolpica none; Kaggle to 2022, licence UNVERIFIED).
- Sprint Shootout 2023 results: no Jolpica endpoint; OpenF1 session_result UNVERIFIED.
- `qualifying_phase` tested on 2026 Q only; SQ and 2023-24 UNVERIFIED.
- Eliminated drivers' later Q array entries (null?) UNVERIFIED.
- Jolpica 3.9.0 quirk: eliminated drivers' Q1 times sometimes included in quali results.
- 2025 Sprint location and P1 car_data returned 429; retest needed.
- OpenF1 whole-race all-driver location: HTTP 422; use per-driver calls (35,735 rows, ~3.4 s each).
- OpenF1 full session: ~14 light + 44 heavy calls, ~2 min minimum at 30/min.
- OpenF1 `date`-window slicing size limit UNVERIFIED.
- OpenF1 championship_* for 2023 UNVERIFIED; 2026 left: Las Vegas 20-22 Nov, Qatar, Abu Dhabi.
- 2026 Bahrain and Saudi races flagged is_cancelled in OpenF1.
- OpenF1 pit stop_duration sometimes null (2026 driver 87 lap 16; 2023 sample).
- Garage rows x=y=z=0: hide dot; mid-session garage periods UNVERIFIED.
- FastF1: Sprint race Position column, SQ split, load time, memory UNVERIFIED.
- TracingInsights 2018-2024 repos not found; full org list UNVERIFIED.
- Raw livetiming feed names UNVERIFIED; no F1 redistribution licence found.
- Licences UNVERIFIED: MultiViewer, Pirelli, FIA PDFs, Wikimedia SVG maps, Open-Meteo credit wording.
- CORS UNVERIFIED: Open-Meteo, MultiViewer, NWS, RainViewer.
- No open DRS-zone or lap-record dataset; 2026 rules drop DRS.
- Not researched: historic sprint formats, 2026 sprint venues, Pirelli tyre sets per weekend.
- F1TV ToS not read; no official F1TV API found.
- Baking FastF1 JSON needs author's own F1TV Access subscription (inference).

## 6. Source list
- https://openf1.org/
- https://openf1.org/docs
- https://api.openf1.org/v1/sessions?year=2024
- https://raw.githubusercontent.com/br-g/openf1/main/LICENSE
- https://github.com/br-g/openf1
- https://api.jolpi.ca/ergast/f1/2026/qualifying/?limit=1
- https://github.com/jolpica/jolpica-f1
- https://github.com/jolpica/jolpica-f1/blob/main/docs/rate_limits.md
- https://github.com/jolpica/jolpica-f1/blob/main/docs/ergast_differences.md
- https://sportsapis.dev/f1-api
- https://docs.fastf1.dev/core.html
- https://docs.fastf1.dev/fastf1.html
- https://docs.fastf1.dev/changelog.html
- https://docs.fastf1.dev/api_reference/accounts_auth.html
- https://docs.fastf1.dev/api_reference/jolpica.html
- https://docs.fastf1.dev/api_reference/livetiming.html
- https://github.com/theOehrly/Fast-F1
- https://github.com/theOehrly/Fast-F1/discussions/949
- https://www.mintlify.com/theOehrly/Fast-F1/api/livetiming
- https://github.com/TracingInsights/2026
- https://raw.githubusercontent.com/TracingInsights/2026/main/DATA_REFERENCE.md
- https://api.github.com/repos/TracingInsights/2026
- https://api.github.com/repos/TracingInsights/2025
- https://api.github.com/repos/TracingInsights/RaceData
- https://www.mintlify.com/TracingInsights/RaceData
- https://www.mintlify.com/TracingInsights/2026/introduction
- https://www.mintlify.com/TracingInsights/26Regs
- https://baselight.app/u/kaggle/dataset/debashish311601_formula_1_official_data_19502022
- https://huggingface.co/datasets/renumics/f1_dataset
- https://github.com/slowlydev/f1-dash
- https://api-sports.io/sports/formula-1
- https://www.formula1.com/en/results/2026/races/1284/bahrain/sprint-qualifying
- https://open-meteo.com/en/terms
- https://open-meteo.com/en/docs/historical-weather-api
- https://open-meteo.com/en/docs/historical-forecast-api
- https://open-meteo.com/en/docs/elevation-api
- https://dev.meteostat.net/
- https://www.weather.gov/documentation/services-web-api
- https://rainviewer.com/api.html
- https://rainviewer.com/api/transition-faq.html
- https://api.multiviewer.app/api/v1/circuits/22/2024
- https://github.com/bacinger/f1-circuits
- https://github.com/TUMFTM/racetrack-database
- https://www.openstreetmap.org/copyright
- https://www.wikidata.org
- https://press.pirelli.com/
- https://press.pirelli.com/tyre-compounds-selected-for-zandvoort-monza-and-madrid/
- https://www.formula1.com/en/latest/article/pirelli-confirm-2026-tyre-compounds-as-f1-gets-set-for-a-new-era-of.6la0zKVsCYwWk9AAISz4Yw
- https://api.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_b_sporting_-_iss_07_-_2026-06-25.pdf
- https://www.fia.com/regulation/category/110
- https://www.redbull.com/id-id/f1-sprint-format-everything-you-need-to-know
