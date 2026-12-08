| Q1 Endpoints: fields, rate, coverage | Source |
|---|---|
| Base `https://api.openf1.org/v1/<endpoint>`; 18 endpoints on free tier | https://openf1.org/docs ; https://openf1.org/ |
| sessions/meetings: ids, names, dates, circuit, country, is_cancelled; refresh daily 00:00 UTC | docs |
| drivers: number, names, acronym, team_name, team_colour, headshot; 19-22 rows/session | tested 2026-11-17 |
| laps: date_start, sector durations, lap_duration, i1/i2/st speed, is_pit_out_lap, segments_sector_1-3 | docs; tested 2026-11-17 |
| laps segments: 2048 yellow, 2049 green, 2051 purple, 2064 pitlane; none in races | docs |
| location: x,y,z ~3.7 Hz, approximate, arbitrary origin, no lateral offset | docs |
| car_data: speed, rpm, gear, throttle, brake, drs ~3.7 Hz | docs |
| position: position changes only (event-based, 65-1300 rows/session) | tested 2026-11-17 |
| intervals: gap_to_leader, interval ~4 s; races/sprints only | docs; tested |
| pit: lane_duration, stop_duration, lap_number; stop_duration only from 2024 US GP | docs |
| stints: compound, lap_start/end, tyre_age_at_start, stint_number | docs |
| weather: air/track temp, humidity, pressure, rain, wind; every minute | docs |
| race_control: category, flag, message, lap_number, sector, qualifying_phase | docs |
| session_result: position, dnf/dns/dsq, duration, gap_to_leader, number_of_laps | docs |
| starting_grid: position, driver_number, lap_duration | docs |
| team_radio: recording_url per clip; F1 does not publish all; fewer clips from 2026 | docs |
| overtakes: overtaking/overtaken driver, position, date; races only, "may be incomplete" | docs |
| championship_drivers/teams (beta): points/position start+current; race sessions only | docs |
| Cars in 2026 data: 22 drivers (11 teams) | tested 2026-11-17 |

| Q1b Row counts per session type (tested 2026-11-17) | Result |
|---|---|
| Seasons with data: 2023, 2024, 2025, 2026 all have sessions | tested 2026-11-17 |
| Session names: Practice 1/2/3, Qualifying, Race, Sprint, Sprint Qualifying | tested 2026-11-17 |
| "Sprint Shootout" name returns nothing in 2023; 2023 shootouts are "Sprint Qualifying" (6) | tested 2026-11-17 |
| 2026 calendar: 25 Races, 6 Sprints, 6 Sprint Qualifying, 25 Q; Practice 1=25, P2/P3=19 | tested 2026-11-17 |
| 2026 also has "Day 1/2/3" (pre-season tests, 2 each) | tested 2026-11-17 |
| 2026 Bahrain and Saudi races flagged is_cancelled (keys 11261, 11269) | tested 2026-11-17 |
| 2026 remaining: US(Las Vegas) 11420 20-22 Nov, Qatar 11428, Abu Dhabi 11436 | tested 2026-11-17 |
| 2023 Practice1: laps, location, car_data, position, stints, weather, rc, result, radio; no pit rows | tested 2026-11-17 |
| 2023 Sprint Quali (Belgium): adds pit 55, stints 55, grid 20 | tested 2026-11-17 |
| 2024 P1: pit 81, stints 81, location 18832, car_data 18401 (driver-wide, all drivers) | tested 2026-11-17 |
| 2024 Sprint (Austria): pit 0 rows (404), stints 20, intervals 8758, overtakes 30 | tested 2026-11-17 |
| 2024 Race: pit 36, stints 55, intervals 20689, overtakes 211, radio 120 | tested 2026-11-17 |
| 2025 Sprint (Belgium): location 429-rate-limited at test time; retest UNVERIFIED | tested 2026-11-17 |
| 2025 P1 car_data: rate-limited at test; retest UNVERIFIED | tested 2026-11-17 |
| 2026 P1/Q/SQ: pit 404 (no rows); stints present (94/98/56) | tested 2026-11-17 |
| 2026 Race (Japan): pit 29, stints 51, intervals 28324, overtakes 218; radio 0 | tested 2026-11-17 |
| 2026 Sprint (Canada): pit 6 only, radio 13, overtakes 91 | tested 2026-11-17 |
| Row counts above for location/car_data are one driver (driver_number=1) only | tested 2026-11-17 |
| pit/stints/laps in practice show garage visits as pit rows (2024-25 P1 pit 81/87) | tested 2026-11-17 |
| 2026 pit stop_duration: some rows null (driver 87, lap 16 stop null) | tested 2026-11-17 |
| 2023 pit rows: lane/stop duration null in sample (9161 qualifying row) | tested 2026-11-17 |
| starting_grid keyed to the qualifying/SQ session_key, not Race/Sprint (404 for race keys) | tested 2026-11-17 |
| Sprint grid lives under Sprint Qualifying key (2024 Austria 9545: 20 rows) | tested 2026-11-17 |
| Race grid: use Qualifying session_key of same meeting | tested 2026-11-17 |
| championship_* present for 2024-26 Race and Sprint; 2023 UNVERIFIED (404 for 2023 P1/SQ) | tested 2026-11-17 |
| championship 2026 intermittent: Sprint teams 429, Race drivers 429 (rate limit, not absent) | tested 2026-11-17 |
| Rate-limited results above (429) are inconclusive, not missing data | tested 2026-11-17 |

| Q2 Query mechanics | Source |
|---|---|
| Filters on any non-array attribute: =, <, <=, >=, > | docs |
| `session_key` / `meeting_key` accept `latest` | docs |
| Date filter e.g. `date>=2026-03-28T06:00:00&date<2026-03-28T06:00:01` works | tested 2026-11-17 |
| Filter `speed>=300&driver_number=1` works (388 KB car_data) | tested 2026-11-17 |
| `csv=true` returns text/csv; arrays serialised as quoted lists | tested 2026-11-17 |
| Pagination: none documented, none seen | docs; tested 2026-11-17 |
| No documented row cap; heavy queries rejected | docs |
| Whole-race `location` all drivers (no driver filter): HTTP 422 "asking for too much data" | tested 2026-11-17 |
| One driver, whole race location: 35735 rows, 200 OK, ~3.4 s | tested 2026-11-17 |
| Efficient full session: one request per driver for location+car_data (22 x 2) | tested 2026-11-17 |
| Or slice by `date` windows (e.g. 10 min) across all drivers | UNVERIFIED size limit |
| Light endpoints (laps, stints, race_control): 0.3-0.5 s each | tested 2026-11-17 |
| Responses gzip-encoded | tested 2026-11-17 |
| Time-ordered by date | tested 2026-11-17 |
| Empty result: HTTP 404 `{"detail":"No results found."}` (not 200 [] ) | tested 2026-11-17 |
| Full session cost: ~14 light + 44 heavy calls; at 30/min about 2 min minimum | inferred from limits |

| Q3 Limits and access | Source |
|---|---|
| Free (Community) tier: 3 req/s and 30 req/min | https://openf1.org/ |
| Sponsor tier EUR 9.90/month: 6 req/s, 60 req/min, live REST/MQTT/WebSocket | https://openf1.org/ |
| Burst of 12 parallel requests: 3 returned 200, 9 returned 429 | tested 2026-11-17 |
| 4 sequential requests in 0.7 s: 3x200 then 429 | tested 2026-11-17 |
| 429 clears after ~3 s wait (retry worked) | tested 2026-11-17 |
| Historical data needs no key or login | https://openf1.org/ |
| "Live" = 30 min before session start to 30 min after end; paid only | https://openf1.org/ |
| Live latency ~3 s on paid tier | https://openf1.org/ |
| CORS: `access-control-allow-origin: *` on GET responses | tested 2026-11-17 |
| Browser fetch from GitHub Pages works in principle; 429s need client throttling | inferred |
| HEAD returns 405 (allow: GET, POST); no preflight tested | tested 2026-11-17 |
| Cache-Control / ETag / Last-Modified: absent | tested 2026-11-17 |
| So no HTTP caching; bake data offline or cache client-side | inferred |

| Q4 Terms | Source |
|---|---|
| Repo LICENSE file text = CC BY-NC-SA 4.0 | https://raw.githubusercontent.com/br-g/openf1/main/LICENSE |
| Site footer: content licensed CC BY-NC-SA 4.0 | https://openf1.org/ |
| README names no licence and states no data terms | https://github.com/br-g/openf1 |
| Intended: education, personal learning, research, non-commercial fan use | https://openf1.org/ |
| Other uses: contact project for licensing | https://openf1.org/ |
| Attribution not required, appreciated; link to openf1.org suggested | https://openf1.org/ |
| circuit_info_url data: "Data provided by MultiViewer" | https://openf1.org/docs |
| Redistributing baked copy: no explicit rule found; NC-SA implies credit + same licence + non-commercial | inferred; UNVERIFIED legally |
| Free tier described as "personal use" | https://openf1.org/ |
| Hosting a public free site with baked JSON may exceed "personal use": ask maintainers | inferred; UNVERIFIED |
| Trademark: unofficial, not affiliated with F1 companies; marks owned by Formula One Licensing B.V. | https://github.com/br-g/openf1 |
| Data "not intended to replace official feeds" | https://openf1.org/ |
| Deprecated: drivers.country_code and pit.pit_duration removed end of 2026 | https://openf1.org/docs |
| Use pit.lane_duration/stop_duration; project rule: show stop_duration only | project CLAUDE.md |

| Q5 Qualifying segments and garage | Source |
|---|---|
| race_control `qualifying_phase` = 1/2/3 (null for off-session notes) | tested 2026-11-17 (key 11249) |
| 2026 Q: P1 06:00-06:18, P2 06:25-06:40, P3 06:47 start (UTC) | tested 2026-11-17 |
| Phase starts: "SESSION STARTED" + "GREEN LIGHT - PIT EXIT OPEN" | tested 2026-11-17 |
| Phase ends: "SESSION FINISHED" + "CHEQUERED FLAG" | tested 2026-11-17 |
| Same mechanism for Sprint Qualifying SQ1-3 | UNVERIFIED (only 2026 Q tested) |
| Older seasons (2023-24) qualifying_phase populated | UNVERIFIED |
| session_result.duration = [Q1,Q2,Q3] best laps (seconds) | tested 2026-11-17 |
| session_result.gap_to_leader = [Q1,Q2,Q3] gaps; 0 for fastest in that phase | tested 2026-11-17 |
| Eliminated drivers: later array entries expected null | UNVERIFIED |
| SQ result has same 3-array shape (key 11282) | tested 2026-11-17 |
| starting_grid (qualifying key) gives final grid + lap_duration | tested 2026-11-17 |
| Laps: bucket by `date_start` against phase windows from race_control | inferred |
| laps.is_pit_out_lap marks out-laps; lap_duration null for aborted/out laps | tested 2026-11-17 |
| Garage: location rows x=y=z=0 from session start until car leaves pit (driver 1: 3333 of 17096 rows) | tested 2026-11-17 |
| Zero rows span 05:48:41 to 06:03:09, ending just before lap-1 date_start 06:03:14 | tested 2026-11-17 |
| Zero-rows seen only pre-first-run; garage periods between runs and Q1/Q2 gaps | UNVERIFIED |
| Treat (0,0,0) as "in garage/not on track" and hide the dot | inferred |
| Pit-lane laps in segments show 2064 | docs |
