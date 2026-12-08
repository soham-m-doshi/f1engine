# F1 results and history APIs (as of 2026-11-17)

## Q1. Jolpica-F1 (https://api.jolpi.ca/ergast/f1)

| Item | Finding | Source |
|---|---|---|
| Qualifying | /{yr}/{rd}/qualifying.json has Q1/Q2/Q3 strings (2024 R5 OK) | tested 2026-11-17 |
| Sprint race | /{yr}/{rd}/sprint.json works 2023 R4, 2024 R5; empty for non-sprint rounds | tested 2026-11-17 |
| Sprint Shootout/SQ results | NO endpoint; sprint_qualifying etc. return 400 | tested 2026-11-17 |
| Sprint Shootout/SQ schedule | Only date/time: SprintShootout (2023), SprintQualifying (2024+) in race object | tested 2026-11-17; https://github.com/jolpica/jolpica-f1/blob/main/docs/ergast_differences.md |
| Practice results | NONE; /practice/1.json is 404. FP only start times (FirstPractice) | tested 2026-11-17 |
| Race results | 1950 to 2026-11-08 Brazilian GP present (fresh) | tested 2026-11-17 |
| Lap times | 1996 R1 OK; 1995 R1 empty; so 1996+ | tested 2026-11-17 |
| Pit stops | 2011 R1 OK; 2010 R1 empty; so 2011+ | tested 2026-11-17 |
| Pit stop fields | lap, stop, time (clock), duration (pit lane, incl. in-out) | tested 2026-11-17 |
| Standings, drivers, constructors, circuits, status, seasons | Ergast-compatible; standings need a year | https://github.com/jolpica/jolpica-f1; ergast_differences.md |
| Rate limit (docs) | 4 req/s burst, 500 req/hour sustained; may decrease | https://github.com/jolpica/jolpica-f1/blob/main/docs/rate_limits.md |
| Rate limit (tested) | 28 rapid calls OK, then 429 / Cloudflare 1015 | tested 2026-11-17 |
| Required header | Custom User-Agent requested | https://github.com/jolpica/jolpica-f1 |
| Caching | Cache-Control max-age=600; default limit 30, max 100 | tested 2026-11-17; https://sportsapis.dev/f1-api |
| CORS | access-control-allow-origin: * | tested 2026-11-17 |
| Licence | CC BY-NC-SA 4.0 (non-commercial); code Apache-2.0 | https://sportsapis.dev/f1-api; https://github.com/jolpica/jolpica-f1 |
| Maintenance | Volunteers; 707 commits; ~$45/month hosting, donations | https://github.com/jolpica/jolpica-f1 |
| Ergast shutdown | Sources conflict: end 2024 vs early 2025; ergast.com 404 on 2026-11-02 | https://docs.fastf1.dev/api_reference/jolpica.html; https://sportsapis.dev/f1-api |
| Format diffs vs Ergast | positionText R not N; times padded to 3 decimals; no XML | https://github.com/jolpica/jolpica-f1/blob/main/docs/ergast_differences.md |
| Hazard | No uptime guarantee; token tiers planned, limits may shrink | https://sportsapis.dev/f1-api |

## Q2. Other free APIs and mirrors

| Source | Free limits / auth | Coverage | CORS / licence / health | Source |
|---|---|---|---|---|
| OpenF1 | 3 req/s, 30 req/min; no key for history | 2023+; session_result, starting_grid, laps, pit | CORS *; CC BY-NC-SA 4.0; live needs paid | tested 2026-11-17; https://openf1.org/docs/ |
| OpenF1 sessions | Practice 1 (2023 Bahrain), Sprint Qualifying (2024 China) found | Sprint Shootout 2023: no match for Austria query | UNVERIFIED | tested 2026-11-17 |
| f1api.dev | Was free, no key | Unknown | DEPLOYMENT_DISABLED, HTTP 402 on every URL; treat dead | tested 2026-11-17 |
| api-sports Formula 1 | Free key, 100 req/day, reset 00:00 UTC | Free-plan season limits UNVERIFIED | Docs 403 to fetch; CORS UNVERIFIED | https://api-sports.io/sports/formula-1 |
| Sportmonks F1 / Sportradar | Free tier UNVERIFIED | UNVERIFIED | UNVERIFIED | not found |
| RapidAPI F1 APIs | UNVERIFIED | UNVERIFIED | Wrappers, key required | not found |
| Original Ergast | Gone | None | 404 2026-11-02 | https://sportsapis.dev/f1-api |
| Ergast mirror projects | Only dumps/scrapers (Apify, TracingInsights RaceData CSV) | Ergast-derived; limited verification | Not live APIs | https://huggingface.co/datasets/tracinginsights/RaceData/blob/main/drivers.csv |
| ESPN F1 scoreboard | Unofficial, no key stated | Current weekend sessions only | Terms not stated; unsupported | https://sportsapis.dev/f1-api |
| Wikidata SPARQL / Action API | No key; UA header needed | Driver/team/circuit metadata, history | CORS * on Action API; CC0 data | tested 2026-11-17 |
| Wikipedia / DBpedia | UNVERIFIED | Prose and infobox history | CC BY-SA (Wikipedia) | not tested |
| formula1.com results pages | No API; HTML only | 1950+ results pages exist (incl. 2026 sprint-qualifying) | Terms: all rights reserved; scraping clause UNVERIFIED; IP-ban risk | https://www.formula1.com/en/results/2026/races/1284/bahrain/sprint-qualifying |

## Q3. Practice, Sprint Shootout, Sprint Qualifying

| Need | Free source | Detail | Source |
|---|---|---|---|
| FP1-FP3 classification, best laps | OpenF1 only (2023+) | session_result: best-lap duration for Practice | https://openf1.org/docs/ |
| FP before 2023 | None free found | Jolpica has none | tested 2026-11-17 |
| Sprint Qualifying 2024+ times | OpenF1 session_result (SQ1/2/3 split UNVERIFIED) | Session name "Sprint Qualifying" exists | tested 2026-11-17 |
| Sprint Shootout 2023 results | Jolpica: no. OpenF1: UNVERIFIED | Ergast lists Shootout as SecondPractice | ergast_differences.md |
| Sprint race results | Jolpica 2021+ (2023, 2024 tested) | Points, grid, status | tested 2026-11-17 |
| Q1/Q2/Q3 qualifying | Jolpica 2006+ UNVERIFIED start year | Q1-Q3 verified for 2024 | tested 2026-11-17 |
| Per-driver SQ times | FastF1 library (loads from F1 feed) | Not an API; mention only | https://docs.fastf1.dev/api_reference/jolpica.html |

## Q4. Identity keys and join hazards

| Source | Driver key | Team key | Source |
|---|---|---|---|
| Jolpica | driverId slug (max_verstappen), permanentNumber, 3-letter code | constructorId slug + name | tested 2026-11-17 |
| OpenF1 | driver_number (per-session), name_acronym, team_name string | team_name only | https://openf1.org/docs/ |
| api-sports | Numeric ids UNVERIFIED | Numeric ids UNVERIFIED | UNVERIFIED |
| Wikidata | Q-id; external-id properties for Ergast/F1 UNVERIFIED | Q-id | UNVERIFIED |

| Hazard | Example | Source |
|---|---|---|
| Slug is not the surname | max_verstappen (not verstappen), but perez, hamilton | tested 2026-11-17 |
| Reserve/new drivers lack permanentNumber | paul_aron, dino_beganovic in 2026 list | tested 2026-11-17 |
| Number changes | Verstappen permanent 3 in 2024 Jolpica data (not 1 as raced) | tested 2026-11-17 |
| Number 1 reserved for champion | Raced number differs from permanentNumber | UNVERIFIED |
| Team rename chain | alphatauri, rb ("RB F1 Team") in Jolpica; Racing Bulls naming UNVERIFIED | tested 2026-11-17 |
| Sauber lineage | bmw_sauber, alfa, audi are separate constructorIds | tested 2026-11-17 |
| Force India / Racing Point / Aston Martin | force_india and aston_martin separate ids | tested 2026-11-17 |
| Renault / Alpine | alpine and renault separate ids (renault presence UNVERIFIED) | tested 2026-11-17 |
| Team names as strings | OpenF1 team_name vs Jolpica name ("Red Bull" vs "Red Bull Racing") | https://openf1.org/docs/ |
| Pit duration semantic | Jolpica duration = pit lane time; OpenF1 has lane and stationary | https://openf1.org/docs/ |
| Recommended join | Year + 3-letter code (+ number as check), map team via own table | inference |
