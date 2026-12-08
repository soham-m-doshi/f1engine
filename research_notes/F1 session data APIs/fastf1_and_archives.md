## Q1. FastF1 (v3.9.2 current; tested 2026-11-17)
| Item | Finding | Source |
|---|---|---|
| Load switches | laps, telemetry, weather, messages, livedata; default all | https://docs.fastf1.dev/core.html |
| laps | Laps + session_status + track_status + total_laps (race only) | https://docs.fastf1.dev/core.html |
| telemetry | car_data and pos_data dicts by car number; t0_date | https://docs.fastf1.dev/core.html |
| weather / messages | weather_data; race_control_messages DataFrame | https://docs.fastf1.dev/core.html |
| results | Session.results for all drivers (Jolpica-backed for results) | https://docs.fastf1.dev/core.html |
| Tyre info | Laps columns (compound, stint); fixed missing tyre data in 3.8.3 | https://docs.fastf1.dev/changelog.html |
| Seasons | Default backend full support 2018 onward; pre-2018 Ergast only | https://docs.fastf1.dev/fastf1.html |
| Per-session coverage | Same loader for R, Sprint, SQ/SS, Q, FP1-3; no per-type table in docs | https://docs.fastf1.dev/core.html |
| Position column | NaN for FP1-3, Sprint Shootout, Qualifying, crash laps | https://docs.fastf1.dev/core.html |
| Position for Sprint/Sprint SQ | Docs list Shootout/Q NaN; Sprint race position UNVERIFIED | https://docs.fastf1.dev/core.html |
| Q1/Q2/Q3 split | laps.split_qualifying_sessions() needs session status; cancelled -> None | https://docs.fastf1.dev/core.html |
| SQ1-3 split | Same method presumably; UNVERIFIED for Sprint Shootout 2023 | https://docs.fastf1.dev/core.html |
| Deleted laps | Only populated if race control messages loaded | https://docs.fastf1.dev/core.html |
| Known gaps | Extra last lap on aborted sessions; +-10 m overlay error | https://docs.fastf1.dev/core.html |
| Known gaps | Interpolated merged telemetry; use get_car_data/get_pos_data for raw | https://docs.fastf1.dev/core.html |
| Load time / memory | Not documented; UNVERIFIED | - |
| Caching | SQLite raw-request cache + pickled parsed cache; on by default | https://docs.fastf1.dev/fastf1.html |
| Cache perks | Cache hits skip rate limits; offline mode serves cache only | https://docs.fastf1.dev/fastf1.html |
| Jolpica rate limits | Soft throttle; hard RateLimitExceededError (restored in 3.8.0) | https://docs.fastf1.dev/changelog.html |
| Jolpica 2026 | Live and returns 2026 qualifying (435 rows), tested 2026-11-17 | https://api.jolpi.ca/ergast/f1/2026/qualifying/?limit=1 |
| Jolpica quirk | 3.9.0: quali results include eliminated drivers' Q1 times sometimes | https://docs.fastf1.dev/changelog.html |

## Q2. FastF1 auth and login history
| Item | Finding | Source |
|---|---|---|
| 3.7.0 (27 Nov 2025) | F1TV login added; needed only for new live client | https://docs.fastf1.dev/changelog.html |
| 3.9.0 alpha (18 Oct 2026) | Auth for livetiming archive endpoints, now required | https://docs.fastf1.dev/changelog.html |
| 3.9.0 (24 Oct 2026) | Needs F1TV Access or higher; F1 added auth Oct 2026 | https://docs.fastf1.dev/changelog.html |
| Tiers | F1TV Access, Pro or Premium | https://docs.fastf1.dev/api_reference/accounts_auth.html |
| Token life | Usually 4 days; no early refresh | https://docs.fastf1.dev/api_reference/accounts_auth.html |
| Credential logins | Auto-renew token; credentials sent only to F1, not stored | https://docs.fastf1.dev/api_reference/accounts_auth.html |
| Env vars | F1_USERNAME, F1_PASSWORD, FASTF1_AUTH_METHOD | https://docs.fastf1.dev/api_reference/accounts_auth.html |
| Methods | password (default) or browser (needs add-on / f1login.fastf1.dev) | https://docs.fastf1.dev/api_reference/accounts_auth.html |
| CLI | python -m fastf1 auth f1tv [--authenticate --clear --status --method] | https://docs.fastf1.dev/api_reference/accounts_auth.html |
| Browser unsupported | Google Colab, JupyterLite | https://docs.fastf1.dev/api_reference/accounts_auth.html |
| Doc conflict | Some search summaries said archive needs no login; contradicted by 3.9.0 notes and tests below | https://docs.fastf1.dev/changelog.html |
| Other 2026 fixes | 3.9.1/3.9.2 (2 Nov 2026): Mexican GP timestamp format | https://docs.fastf1.dev/changelog.html |
| Licence / legal | MIT; "unofficial, not associated with Formula 1 companies" | https://github.com/theOehrly/Fast-F1 |
| ToS page | No terms-of-service text in FastF1 docs | https://docs.fastf1.dev/api_reference/livetiming.html |
| Implication | Pre-built static JSON in our app avoids any viewer login | INFERENCE |
| Implication | Building our JSON needs one F1TV Access sub (author's own) | INFERENCE |

## Q3. livetiming.formula1.com/static (unauthenticated, tested 2026-11-17)
| URL tested | Result | Source |
|---|---|---|
| /static/2026/Index.json | 401, 0 bytes | tested 2026-11-17 |
| /static/2025/Index.json | 401, 0 bytes | tested 2026-11-17 |
| /static/2024/Index.json | 401, 0 bytes | tested 2026-11-17 |
| /static/2018/Index.json | 401, 0 bytes | tested 2026-11-17 |
| 2025 AUS GP Race Index.json | 401 | tested 2026-11-17 |
| 2025 AUS Race SessionStatus.jsonStream | 401 | tested 2026-11-17 |
| 2025 AUS Race Position.z.jsonStream | 401 | tested 2026-11-17 |
| Older seasons open? | No; 2018 and 2024 also 401 | tested 2026-11-17 |
| File list per session | Not fetched (401); names below from docs/memory | - |
| Known feeds | Position.z, CarData.z, TimingData, TimingAppData, SessionStatus | UNVERIFIED (no 401-free listing) |
| Known feeds | TrackStatus, RaceControlMessages, TyreStintSeries, WeatherData | UNVERIFIED |
| Protocol | Live via SignalR at livetiming.formula1.com/signalr (legacy) | https://www.mintlify.com/theOehrly/Fast-F1/api/livetiming |
| Older evidence | 403 on static files from Colab was IP blocking (2025) | https://github.com/theOehrly/Fast-F1/discussions/949 |
| Redistribution | No F1 licence found for raw feed; treat as F1 property | UNVERIFIED |

## Q4. F1TV access
| Item | Finding | Source |
|---|---|---|
| Tier for FastF1 | Access or higher (cheapest) | https://docs.fastf1.dev/api_reference/accounts_auth.html |
| Official F1TV API | No public documented API found | UNVERIFIED |
| Terms | F1TV ToS not read; likely personal use only | UNVERIFIED |

## Q5. Community datasets
| Source | Coverage / files | Licence, delay | Source URL |
|---|---|---|---|
| TracingInsights/2026 | FP1-3, Q, Sprint, SQ, Race, pre-season; JSON | Apache-2.0; ~30 min after session | https://github.com/TracingInsights/2026 |
| TracingInsights/2026 | Last push 2026-11-13; has Mexico City GP folder | tested 2026-11-17 | https://api.github.com/repos/TracingInsights/2026 |
| 2026 session files | drivers, rcm, session_info, corners, weather, team_radio JSON | - | https://github.com/TracingInsights/2026 |
| 2026 per driver | laptimes.json + one {lap}_tel.json per lap | - | https://raw.githubusercontent.com/TracingInsights/2026/main/DATA_REFERENCE.md |
| Positions | x, y, z inside per-lap telemetry, interpolated from GPS | - | DATA_REFERENCE.md (same) |
| Telemetry fields | speed, rpm, gear, throttle, brake, drs, distance, acc_xyz (derived) | - | DATA_REFERENCE.md (same) |
| Lap fields | sectors, speed traps, compound, life, stint, pos, pin/pout, weather | - | DATA_REFERENCE.md (same) |
| Quali segment | qs field = Q1/Q2/Q3 or SQ1-SQ3 | - | DATA_REFERENCE.md (same) |
| Sprint folders | Sprint and Sprint Qualifying folders only on sprint weekends | - | https://github.com/TracingInsights/2026 |
| Telemetry rate | ~240 ms car, ~220 ms position (docs inconsistent) | - | DATA_REFERENCE.md (same) |
| Race pos/time | May be overwritten with Jolpica official values | - | DATA_REFERENCE.md (same) |
| TracingInsights/2025 | Fork of Archive/2025; Apache-2.0; last push 2026-10-30 | - | https://api.github.com/repos/TracingInsights/2025 |
| Seasons 2018-2024 | No per-season repos found among pinned; full org list UNVERIFIED | - | https://github.com/TracingInsights |
| TracingInsights/RaceData | 1950-present results, quali Q1-Q3, sprint results; CSV | CC0-1.0; pushed 2026-11-09 | https://api.github.com/repos/TracingInsights/RaceData |
| RaceData content | No telemetry or positions; results/laps/pit stops only | - | https://www.mintlify.com/TracingInsights/RaceData |
| OpenF1 | Historical from 2023; 18 endpoints; JSON/CSV; no auth free | Site CC BY-NC-SA 4.0; non-commercial | https://openf1.org/ |
| OpenF1 limits | Free 3 req/s, 30 req/min; live needs EUR 9.90/mo | - | https://openf1.org/ |
| OpenF1 test | 2024 Sprint Qualifying sessions returned; 2022 returned 404 none | tested 2026-11-17 | https://api.openf1.org/v1/sessions?year=2024 |
| OpenF1 test | Later 2023/2026 queries got HTTP 429 (my rate hit) | tested 2026-11-17 | - |
| OpenF1 position data | Cars location (x,y,z) ~3.7 Hz and positions; session_name field | - | https://openf1.org/ |
| Kaggle 1950-2022 official | Race, sprint, qualifying, practice, laps; ends 2022 | UNVERIFIED licence | https://baselight.app/u/kaggle/dataset/debashish311601_formula_1_official_data_19502022 |
| HF renumics/f1_dataset | One 2023 Canada race sample only | UNVERIFIED | https://huggingface.co/datasets/renumics/f1_dataset |
| f1-dash | Open source (AGPL-3.0); data source not stated on README | https://github.com/slowlydev/f1-dash |
| f1-dash folders | api/, realtime/, signalr/ suggest SignalR feed | INFERENCE | https://github.com/slowlydev/f1-dash |
| MultiViewer | Has an API; endpoints and feed details not found | UNVERIFIED | https://www.imore.com/music-movies-tv/multiviewer-for-f1-the-fan-built-formula-1-app-so-popular-even-f1-teams-use-it |

## Q6. Licence and legal for derived JSON
| Source | Redistribution note | Source URL |
|---|---|---|
| FastF1 code | MIT; data rights belong to F1 not FastF1 | https://github.com/theOehrly/Fast-F1 |
| FastF1 disclaimer | Unofficial; marks owned by Formula One Licensing B.V. | https://github.com/theOehrly/Fast-F1 |
| TracingInsights 2025/2026 | Apache-2.0 on repo; underlying F1 data rights not granted | https://api.github.com/repos/TracingInsights/2026 |
| TracingInsights | States not affiliated with F1, FIA or teams | https://www.mintlify.com/TracingInsights/2026/introduction |
| RaceData | CC0-1.0 repo licence (data originally Ergast/Kaggle) | https://api.github.com/repos/TracingInsights/RaceData |
| OpenF1 | Non-commercial/educational use; unofficial; no F1 data ownership claimed | https://openf1.org/ |
| Raw F1 feed | No public licence found; F1 may object; keep personal/educational | UNVERIFIED |
| Student app | Non-commercial course project; link F1 attribution disclaimer | INFERENCE |

## Q7. Which source gives segments and Sprint positions
| Need | Best source | Source URL |
|---|---|---|
| Q1/Q2/Q3 laps | FastF1 split_qualifying_sessions() (needs F1TV login now) | https://docs.fastf1.dev/core.html |
| Q1/Q2/Q3 laps, no login | TracingInsights 2026 `qs` field (2026 only; 2025 repo UNVERIFIED) | DATA_REFERENCE.md (above) |
| SQ1/SQ2/SQ3 | TracingInsights `qs` field; FastF1 likewise UNVERIFIED | DATA_REFERENCE.md (above) |
| Q segment times only | Jolpica qualifying results (Q1/Q2/Q3 strings) | https://api.jolpi.ca/ergast/f1/2026/qualifying/?limit=1 |
| Sprint results | Jolpica sprint endpoint; RaceData sprint_results.csv | https://www.mintlify.com/TracingInsights/RaceData |
| Sprint track positions (x,y) | TracingInsights telemetry x,y,z (2026); OpenF1 location (2023+) | https://openf1.org/ |
| Sprint positions via FastF1 | Possible with pos_data; needs login post Oct 2026 | https://docs.fastf1.dev/core.html |
| FP1-3 x,y positions | TracingInsights 2026 per-lap telemetry; FastF1 pos_data | https://github.com/TracingInsights/2026 |
| Pre-2023 x,y positions | Only FastF1 (2018+, login) | https://docs.fastf1.dev/fastf1.html |
