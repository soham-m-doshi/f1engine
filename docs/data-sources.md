# Data sources design (2026-11-17)
- Facts: `reports/F1 session data APIs.md`. Nothing is fetched at runtime unless stated. Codes: FF1 FastF1, OF1 OpenF1, JOL Jolpica, TI TracingInsights/2026, RD TracingInsights/RaceData, OM Open-Meteo.

## 1. Source roles
| Source | Role | What for | Years | Run when | Licence gate |
|---|---|---|---|---|---|
| FF1 | primary | Race replays, existing session files, pre-2023 timing | 2018+ | Offline build, Soham's laptop | F1TV login: output stays local (guard) |
| OF1 | primary 2023+ timing; fallback positions | Non-race sessions, tyres, weather, race control, positions | 2023-26 | Offline build, throttled | CC BY-NC-SA; positions local until answered |
| JOL | primary results | Race, Q1-Q3, sprint results, standings, history | 1950-2026 | Offline build | CC BY-NC-SA; credit |
| TI 2026 | fallback | Positions and laps without F1TV login; `qs` segments | 2026 | Offline build | Apache-2.0 repo; data rights not granted: local |
| RD | enrichment | CSV history cross-check, CC0 | 1950-2026 | Offline build | CC0 |
| OM | enrichment | Weather for Predict and Strategy; forecasts | 1940+ | Offline build | CC BY 4.0, non-commercial |
| MultiViewer | enrichment | Circuit outline, corners, marshal sectors | per circuit | Offline build | UNVERIFIED; credit |
| bacinger/f1-circuits | enrichment | Lat/lon circuit shapes, Madrid | 2026 | Offline build | MIT |
| Pirelli press | enrichment | Tyre nominations, hand-typed JSON | 2026 | Manual | UNVERIFIED; facts only, no text copied |
| Wikidata | fallback | Lap records, circuit length | all | Offline build | CC0 |
| TUMFTM, Overpass | fallback | Track centreline when others fail | old | Offline build | LGPL / ODbL: avoid unless needed |
| Kaggle 1950-2022 | fallback | Pre-2023 practice results only | to 2022 | Offline build | UNVERIFIED: do not use yet |
| livetiming static, formula1.com, ESPN | avoid | None | n/a | never | 401 / all rights reserved |
| OF1 paid, RainViewer, Meteostat, api-sports | avoid | None (Live dropped) | n/a | never | cost or UNVERIFIED |
| f1api.dev, Ergast | avoid | Dead | n/a | never | 402 / 404 |
## 2. Need matrix
Cell = chosen source / fallback. Existing = current files from `export_replay.py`, `export_sessions.py`.
| Activity | Positions | Laps, sectors, tyres | Results | Weather | Race control | Static (track, teams) |
|---|---|---|---|---|---|---|
| Replay map (race) | Existing FF1 / TI 2026, OF1 | Existing race file | Existing race file / JOL | Existing / OF1 | Existing / OF1 | Outline in race file |
| Replay map (non-race) | TI 2026 / OF1 (local) | Session file | Session file | Session file | OF1 / TI rcm | Outline from race file |
| Replay timing views | none | Session file: FF1 / OF1 / TI | JOL / OF1 session_result | Session file | OF1 `qualifying_phase` | Team table |
| Session dropdown | none | `sessions/index.json` | none | none | none | Round map |
| Predict | none | Session files, tyre stints | JOL history, results index | OM forecast / OF1 | none | Circuits, nominations |
| Strategy | Race file | Race file, wear fit | Race file | Race file / OM | Race file | Pit loss, circuits, nominations |
| Data encyclopedia | none | none | JOL / RD history | none | none | Teams, circuits, `docs/fia-race-rules.md` |
| "i" help | none | none | none | none | none | Own text in `src/help/entries.ts` |
## 3. Session coverage plan
- R results, L laps+sectors, T tyres, W weather, RC race control, P positions, Q segments. Existing = current files.

| Session | 2018-2022 (FF1, login: local) | 2023-2025 (OF1 gap fill) | 2026 (existing first) |
|---|---|---|---|
| FP1-FP3 | R none; L,T,W,RC,P FF1 | R,L,T,W,RC OF1; P OF1 local | Existing; TI or OF1 behind; FP2/3 only 19 of 25 rounds |
| SQ | none (no Shootout before 2023) | 2023 name "Sprint Qualifying"; R,L,T,W,RC OF1; Q phase UNVERIFIED | Existing; Q TI `qs`; P TI or OF1 local |
| Sprint | R JOL (2021+); rest FF1 | R JOL or OF1; rest OF1; P 2025 retest | Existing; R JOL; P TI or OF1 local |
| Q | R JOL Q1-Q3; L,T,W,RC FF1; Q FF1 split | R JOL or OF1; rest OF1; Q OF1 phase UNVERIFIED | Existing; Q TI `qs` or OF1 phase; P TI or OF1 local |
| Race | R JOL; rest FF1 (baked 2021+) | R JOL; rest existing FF1 race file | Existing race file; TI if no login |
- 2018-2020 races export fine but are not in `races.json` today.
- Rounds 17, 18, 20 are login-exported: stay local. Bahrain and Saudi 2026 are `is_cancelled` in OF1: skip.
## 4. Canonical keys and mappings
### Keys
- Driver join key: `year` + 3-letter code; fallback `year` + car number.
- Team key: stable `teamId` per lineage; names are per-year records.
- Session key: `year`, `round`, canonical code (below).
- Session ids: `ids: { ff1, of1: {meetingKey, sessionKey}, jol: {season, round, circuitId} }`.
### Canonical session codes
| Code | Display | FF1 | OF1 | JOL | TI folder |
|---|---|---|---|---|---|
| FP1, FP2, FP3 | Practice 1-3 | Practice 1-3 | Practice 1-3 | none | UNVERIFIED |
| SQ | Sprint Qualifying | Sprint Qualifying (2023: Sprint Shootout) | Sprint Qualifying (2023 too) | schedule only | Sprint Qualifying |
| SPR | Sprint | Sprint | Sprint | `sprint.json` | Sprint |
| Q | Qualifying | Qualifying | Qualifying | `qualifying.json` | Qualifying |
| R | Race | Race | Race | `results.json` | Race |
### Team lookup table (`public/data/teams.json`)
- One row per lineage: `teamId`, `lineage: [{from, to, name, colour, ff1Name, of1Name, jolId}]`.
- Examples (general knowledge): Toro Rosso to Racing Bulls; Sauber to Audi; Renault to Alpine.
- Colours are data accents only (BRD-5); no logos.
- Build fails if an unmapped source team name appears.
### Round and meeting mapping
- Key on race date within 1 day plus circuit; never on round number.
- Cancelled rounds shift JOL and FF1 numbering from OF1 `meeting_key`: map table stores both.
- Map lives in `public/data/rounds.json`: `{year, round, jolRound, of1MeetingKey, date, circuitId}`.
### Time bases
- Canonical: seconds from `t0Utc` (session start, UTC) stored in every file.
- FF1 SessionTime is relative to feed start: convert with `session.t0_date`.
- OF1 `date` is UTC ISO: subtract `t0Utc`.
- Existing race replays start at lights out: add `t0Utc` on next export (inference).
- Cross-source clock check: session start within 60 s, else reject.
### Coordinate alignment
- FF1 coordinates are 1/10 m; OF1 units UNVERIFIED (docs: approximate, arbitrary origin).
- Fit affine (rotation, scale, shift, optional mirror) from one fast lap to the race-file outline.
- Accept if median residual at most 15 m and 95th percentile at most 40 m (inference).
- Otherwise reject the session and show the timing view only.
- Store the fitted matrix and residuals in the positions file.
### Units
- Times: seconds, 3 decimals. Temperatures: Celsius. Speeds: km/h.
- Compounds: upper case SOFT, MEDIUM, HARD, INTERMEDIATE, WET.
- Pit stops: stationary seconds only; never lane time (CLAUDE.md).
## 5. Merge rules
| Field | Priority (first wins) | Note |
|---|---|---|
| Official results, Q1-Q3 | JOL, OF1 session_result, FF1 | JOL quirk: eliminated drivers' Q1 times |
| Laps, sectors | FF1 (existing), TI, OF1 | One source per session file, never mixed per lap |
| Tyre compound per lap | FF1, TI, OF1 stints | OF1 derived per lap: est. |
| `freshTyre` | FF1 only | null from OF1 |
| Tyre age | FF1, TI, OF1 `tyre_age_at_start` + laps | est. from OF1 |
| Weather | Session source, then OM | OM is grid data: est. |
| Race control | FF1, OF1, TI rcm | |
| Q1-Q3 windows | OF1 `qualifying_phase`, TI `qs`, FF1 split | Lap bucketing by `date_start`: est. |
| Pit stop time | OF1 `stop_duration` | null: show nothing; never JOL |
| Standings, history | JOL, RD | |
| Circuit outline | Race file, MultiViewer, bacinger | |
| Nominations | Hand-curated JSON | est. until checked |
### Cross-check tests (build fails or flags)
- Lap count per driver differs by at most 1 between sources.
- Best lap matches JOL Q time within 5 ms (inference).
- Classification order equals JOL except penalties.
- Race total laps equals JOL lap count.
- Weather temperature within 3 C of OM.
### Conflict policy
- Higher priority wins; never average two sources.
- Disagreement beyond tolerance: keep winner, add `disputed` entry to provenance.
- Log every conflict in `.bake/conflicts.json`; count shown by the build.
### Provenance in every output file
```
"provenance": { "source": "of1", "sources": {"laps":"of1","results":"jol"},
  "fetchedAt": "ISO", "licence": "CC BY-NC-SA 4.0", "login": false,
  "estimated": ["laps[].freshTyre"], "builder": "fetch_openf1.py@hash" }
```
- UI shows "est." next to: OF1-derived tyre age, resampled positions, aligned coordinates.
- Also "est." for: Open-Meteo weather, bucketed Q windows, hand-curated nominations, lap records.
## 6. Pipeline
### New files (all static, built offline)
| File | Shape | Relates to |
|---|---|---|
| `sessions/index.json` | `{year, round, sessions:[{code, has:{R,L,T,W,RC,P,Q}, source, local}]}` | Drives dropdown; points at weekend files |
| `sessions/<y>-round-NN.json` | Existing `Weekend` plus `provenance`, `t0Utc`, `segments` | Extends existing 2026 files; adds 2023-25 |
| `positions/<y>-round-NN-<code>.json` | `{t0Utc, hz:2, fit, drivers:{CODE:[[t,x,y]]}, windows}` | Aligned to race-file outline |
| `rounds.json` | Round map (section 4) | Joins all sources |
| `teams.json` | Lineage table | Replaces colour constants in `src/teams.ts` over time |
| `history/results-<y>.json` | Per round: results, Q1-Q3, sprint | JOL; extends `results-2026.json` |
| `history/standings-<y>.json` | Driver and constructor points per round | Data mode |
| `circuits/<circuitId>.json` | Outline, corners, length, lap record, `pitLossRef` | Points to `pit-loss-history.json` |
| `weather/<y>-round-NN.json` | OM hourly for race day, plus forecast for upcoming | Predict |
| `tyres/nominations-<y>.json` | `{round, C1..C5 -> hard, medium, soft}` | Predict, Strategy |
| `sources.json` | Sources, versions, licences, run log | Credits page |
### OpenF1 rate plan
- Budget 24 calls per minute (sleep 2.5 s): under 30/min and 3/s.
- Resume file `.bake/openf1-progress.json`: one line per finished call, keyed by URL.
- Raw responses cached in `.bake/openf1-cache/` (gitignored); rebuilds make no calls.
- On 429: wait 3 s, retry, double the wait up to 60 s, 5 tries then stop and keep progress.
- Empty result is HTTP 404: record as `empty`, not an error.
- Timing per session about 8 light calls; 2023-25 non-race about 280 sessions, about 1.6 h (inference).
- Positions: per-driver whole session about 44 heavy calls; about 15 h overnight for all (inference).
### Size budgets (gzipped, inference)
| Family | Budget |
|---|---|
| One session timing file | 150 KB |
| All `sessions/` | 25 MB |
| One positions file | 1 MB |
| `history/` + `circuits/` + `teams` + `tyres` + `weather` | 10 MB together |
| Before-first-paint code | stays 200 KB; data fetched on demand |
### Deploy and guard
| Family | `deploy_site.mjs` | Blocked-race guard |
|---|---|---|
| `sessions/` | Add to allow list (today it deletes them); drop local-only rounds | Match by round prefix |
| `positions/` | Deleted from dist until gate opens | Refuse any in dist |
| `history/`, `circuits/`, `teams`, `rounds`, `tyres`, `weather`, `sources` | Allow list | Not race data; `rounds.json` must omit blocked rounds |
- Today the guard matches `2026-round-17.` prefixes; widen to `-` so `2026-round-17-q.json` is caught.
- Exporters append local-only files to `scripts/local-only.json`: any `login: true` file lands there automatically.
- Guard also scans every `index.json` for local-only names.
## 7. Failure and fallback states
| Case | Replay | Predict | Strategy | Data |
|---|---|---|---|---|
| Session missing | "No timing data for this session yet." greyed in dropdown | "No practice data for this race yet." | "This race can't be simulated yet." | n/a |
| No positions | Timing view; "Car positions not available for this session." | n/a | n/a | n/a |
| Position fit rejected | Timing view; "Map not available: track alignment failed." | n/a | n/a | n/a |
| Local-only round | "Not published online; runs on the author's laptop." | Same | Same | n/a |
| History year missing | n/a | Form uses earlier rounds only; line says so | n/a | "No history for this season." |
| No weather file | Weather strip hidden | "No weather forecast; assuming session conditions." | Race file weather | n/a |
| Nominations missing | n/a | Compounds from practice stints, "est." | Same | n/a |
| Data file fetch fails | "Could not load. Retry." button | Same | Same | Same |
## 8. Legal and credits
### Credit lines (credits page and `CREDITS.md`)
- "Timing data: OpenF1 (openf1.org), CC BY-NC-SA 4.0."
- "Results and history: Jolpica-F1 (api.jolpi.ca), CC BY-NC-SA 4.0; TracingInsights/RaceData, CC0."
- "Weather: Open-Meteo.com, CC BY 4.0, non-commercial" (exact wording UNVERIFIED).
- "Telemetry tooling: FastF1 (MIT). Data belongs to Formula 1."
- "2026 positions: TracingInsights/2026, Apache-2.0" (only if shown).
- "Circuit data: MultiViewer; bacinger/f1-circuits, MIT."
- Required: "This website is unofficial and is not associated in any way with the Formula 1 companies."
- Our derived data is released CC BY-NC-SA 4.0 (BRD-12); ShareAlike reading UNVERIFIED.
### Gates
- OF1 "personal use" versus CC BY-NC-SA: ask maintainers before publishing OF1-derived files.
- Position files stay local like the F1 TV races until OF1 and TI answer.
- Timing files from OF1: publish after the question is asked (see open question 1).
- No token, password or key committed; FF1 login only through env vars on local builds.
## 9. Rollout
| Step | Finish line | Check | Soham tries |
|---|---|---|---|
| a. Timing views from existing files | `sessions/index.json` built; dropdown lists real sessions; deploy keeps `sessions/` | Round 1 and round 2 lists correct; guard test refuses blocked round | Opens round 2, picks Sprint Qualifying, reads Q1-Q3 columns |
| b. TI 2026 positions spike, one Q | `export_positions_ti.py` writes one local file with fit | Residual under tolerance; file under 1 MB gz; guard refuses it in dist | Watches Q3 dots follow the track |
| c. OF1 gap fill 2023-25 | Resume-safe fetch writes non-race weekends; cross-checks pass | Best laps match JOL; lap counts match; conflicts log reviewed | Picks a 2024 round, sees practice and qualifying timing |
| d. JOL and RD history | `history/` files, `teams.json`, `rounds.json` | Totals match RD; every team name mapped | Data mode lists a season's champions and teams |
| e. Weather, circuits, nominations | Three file families, hand-curated nominations | Every 2026 round has a circuit and nominations; OM within 3 C | Predict shows forecast and tyre choices for one round |
## 10. Open questions for Soham
1. Ask OpenF1 and TracingInsights about public hosting? Recommended: yes, before step (c) publishes.
2. Publish OF1 timing files online? Recommended: yes after asking; positions stay local.
3. Cover 2018-2022 practice and qualifying timing? Recommended: no; races only, via your F1TV login, local.
4. Which sessions get positions first? Recommended: 2026 Q and Sprint Qualifying via TI.
5. Keep your F1TV login for 2026 races? Recommended: yes, for rounds TI lacks; files stay local.
6. Hand-curate Pirelli nominations for 2026 only? Recommended: yes, 2026 only.
7. Replace `src/teams.ts` colours with `teams.json`? Recommended: yes, in step (d).
8. Should "est." show in the UI or only on the credits page? Recommended: small "est." marker in the UI.

## 11. Soham's answers (2026-11-18)
1. No hosting request now. Publishing is only for the classwork to be graded. Revisit when the project is done and published to Soham's personal GitHub.
2. Same: OF1 timing files published only for grading.
3. Approved: Predict trains and tests on 2023-26 (practice exists); 2018-2022 races give history only.
4. Approved: positions first for 2026 Q and Sprint Qualifying via TracingInsights, local files.
5. Yes: keep the F1TV login for 2026 races; files stay local.
6. Approved: hand-typed Pirelli nominations for 2026 only (done 2026-11-18).
7. Yes: replace `src/teams.ts` colours with `teams.json` in step (d).
8. "est." and all attributions live only on a new About page for the whole project, in a Credits section.

Post-grading idea (Soham, 2026-11-18): a "fetch it yourself" mode where the app downloads OpenF1 data to each user's own browser, so we publish no OpenF1 files. Catches to check first: OpenF1 free-tier rate limits, whether its API allows browser (CORS) requests; TracingInsights positions still need permission.

## 12. Importer as built (2026-12-03)
- One importer: `npm run data` (`scripts/data.mjs`, `scripts/data/`, `scripts/import_sessions_ti.mjs`). Also `data:setup` and `data:weekly`; commands in the README, downloader notes in `docs/own-data.md`.
- Non-race timing: TracingInsights (2024-2026), not OpenF1 as section 3 planned: same file format, no rate-limit hours. OpenF1 gives calendar end times, and qualifying times while Jolpica has none (Qatar 2026).
- Race results: `history/results-<year>.json` (Jolpica). `results-2026.json` takes rounds without a race file from it, marked `local: true`.
- Calendar: `calendar-<year>.json` (step S1 of `docs/feature-calendar-scraper.md`).
- Cross-checks: every official Q1-Q3 time must be an imported lap (5 ms); sprint lap counts within 1. Log: `.bake/conflicts.json`. Practice and sprint qualifying have no official source to check against.
- Coverage: 2024 and 2025 each 96 of 96 practice, qualifying, sprint qualifying and sprint sessions (192). One conflict: 2024 round 15 qualifying, SAR is classified by Jolpica but has no entry or laps.
- Source gaps filled: 2024 entry lists without car numbers (from the laps), 2026 practice lists without teams (from the race result; reserves "Unknown"), missing weather files (from the readings on each lap).
- Deploy guard now also holds back: any session file without a provenance block except 2026 rounds 1-16; results entries marked `local`; `history/`, `calendar-*` and `weekend-plan*` in a build.
- Not committed (gitignored): `history/`, `calendar-*.json`, 2018-2025 session files, `.data-cache/`.
- The app does not show 2024-2025 sessions yet: the Replay picker offers the Race only and Predict covers 2026.
