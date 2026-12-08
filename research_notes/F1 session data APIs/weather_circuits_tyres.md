# Weather, circuits, tyres/rules sources (tested 2026-11-17)

## (a) Weather
| Source | Facts | URL |
|---|---|---|
| Open-Meteo forecast | No key; <10k/day, 5k/h, 600/min; non-commercial; CC BY 4.0 | https://open-meteo.com/en/terms |
| Open-Meteo archive | `archive-api.open-meteo.com/v1/archive`; ERA5 1940+ (~25 km), 5-day delay | https://open-meteo.com/en/docs/historical-weather-api |
| Archive extras | ERA5-Land 11 km; ECMWF IFS 9 km from 2017, no delay | same |
| Archive variables | Hourly temp, humidity, precip, rain, cloud, wind 10/100 m, gusts, pressure | same |
| Open-Meteo historical-forecast | `historical-forecast-api.open-meteo.com/v1/forecast`; from ~2022 | https://open-meteo.com/en/docs/historical-forecast-api |
| Hist-forecast resolution | Hourly; 15-min only Central Europe and N. America, else interpolated | same |
| Hist-forecast use | Better for "what forecast said" (pre-race prediction input) | same |
| Open-Meteo attribution | Wording not on terms page; UNVERIFIED; link to open-meteo.com is safe | https://open-meteo.com/en/terms |
| Open-Meteo CORS | UNVERIFIED in docs; widely used from browsers | tested 2026-11-17 |
| Open-Meteo bake offline | Yes; CC BY 4.0 allows storing with credit | terms page |
| OpenF1 `weather` | Fields: date, session_key, meeting_key, air_temperature, track_temperature, humidity, pressure, rainfall, wind_speed, wind_direction | tested 2026-11-17 api.openf1.org/v1/weather |
| OpenF1 cadence | ~1 row/min (160 rows for latest session) | tested 2026-11-17 |
| OpenF1 limits | Free: 3 req/s, 30 req/min, no auth, history 2023+ | https://openf1.org/ |
| OpenF1 live | Paid sponsor tier EUR 9.90/month, live +-30 min of session | https://openf1.org/ |
| OpenF1 licence | CC BY-NC-SA 4.0; non-commercial; credit appreciated | https://openf1.org/ |
| OpenF1 CORS | UNVERIFIED | - |
| OpenF1 bake offline | Yes; fine for non-commercial app | licence above |
| FastF1 weather | `Session.weather_data`, load with `weather=True` | https://docs.fastf1.dev/core.html |
| FastF1 columns | Time, AirTemp, Humidity, Pressure, Rainfall, TrackTemp, WindDirection, WindSpeed | same |
| FastF1 cadence | ~1/min; one or two points per lap | same |
| Track temperature | Only F1 feeds (OpenF1, FastF1) give it; no free weather API does | inferred |
| Meteostat | Station data; JSON API + CSV bulk datasets; limits/key UNVERIFIED | https://dev.meteostat.net/ |
| Meteostat fit | Weak: nearest station may be far from circuit | inferred |
| NWS api.weather.gov | No key; User-Agent required; limits unpublished | https://www.weather.gov/documentation/services-web-api |
| NWS coverage | US only (Austin, Miami, Las Vegas); UNVERIFIED in page, known | - |
| NWS CORS | UNVERIFIED | - |
| RainViewer radar | `api.rainviewer.com/public/weather-maps.json`; personal/educational only | https://rainviewer.com/api.html |
| RainViewer 2026 limits | Jan 2026: free zoom max 7, no forecast/nowcast, PNG | https://rainviewer.com/api/transition-faq.html |
| RainViewer limits detail | 5,000/day plan UNVERIFIED (third party) | https://apispine.com/rainviewer/pricing |
| RainViewer credit | Visible link to rainviewer.com required | same FAQ |
| Matching circuit to window | Lat/lon per circuit + session UTC start/end; slice hourly series | inferred |
| Matching OpenF1 | Use `date` UTC within session; join on `session_key` | tested 2026-11-17 |

## (b) Circuits
| Source | Facts | URL |
|---|---|---|
| MultiViewer API | `api.multiviewer.app/api/v1/circuits/{key}/{year}` | tested 2026-11-17 (key 22, 2024) |
| MV keys returned | pitLoss, corners, marshalLights, marshalSectors, candidateLap, circuitKey, circuitName | tested 2026-11-17 |
| MV more keys | countryIocCode, location, meetingName, raceDate, rotation, round, trackPositionTime, x, y, year | tested 2026-11-17 |
| MV x/y | Track outline arrays in F1 position-feed units; `rotation` degrees | tested 2026-11-17 |
| MV corners | Numbered corners with positions (field detail not inspected) | tested 2026-11-17 |
| MV licence/terms | UNVERIFIED; unofficial; no key; CORS UNVERIFIED | - |
| MV bake offline | Technically yes; licence unknown, credit MultiViewer | - |
| MV DRS zones | Not in key list; none found | tested 2026-11-17 |
| bacinger/f1-circuits | GeoJSON, MIT licence, 40 circuits incl. Madrid 2026 | https://github.com/bacinger/f1-circuits |
| bacinger files | f1-circuits.geojson, circuits/*.geojson, f1-locations.json (lat/lon) | same |
| bacinger use | Real lat/lon outline; good for map tiles; bake and credit | same |
| TUMFTM racetrack-database | LGPL-3.0; 25 tracks; x/y centreline + widths (m) | https://github.com/TUMFTM/racetrack-database |
| TUMFTM gaps | Local metres, not lat/lon; older tracks (Sochi, Moscow); no Madrid/Baku/Jeddah | same |
| TUMFTM extra | Computed racing lines | same |
| OpenStreetMap | `highway=raceway` ways; ODbL; attribute "(c) OpenStreetMap contributors" | https://www.openstreetmap.org/copyright |
| OSM access | Overpass API free; fair-use limits; bake JSON for ODbL share-alike | UNVERIFIED limits |
| Wikidata/Wikipedia | Lap record, length, opened year in infoboxes; CC0 (Wikidata) / CC BY-SA (Wikipedia) | https://www.wikidata.org |
| Wikimedia track maps | SVGs mostly CC BY-SA; per-file licence check needed | UNVERIFIED |
| Lap records | Wikipedia/Wikidata only; no clean F1 open dataset found | not searched deeply |
| Open-Meteo elevation | `api.open-meteo.com/v1/elevation`; 90 m Copernicus GLO-90; 100 coords/request | https://open-meteo.com/en/docs/elevation-api |
| Elevation licence | Free for non-commercial; commercial needs apikey | same |
| Open-Elevation / SRTM | UNVERIFIED; not tested | - |
| Marshal sectors | MultiViewer only (`marshalSectors`) | tested 2026-11-17 |
| Corner numbers | MultiViewer `corners`; OSM sometimes | tested 2026-11-17 |
| DRS zones | No open source found; 2026 rules drop DRS anyway (active aero); UNVERIFIED | - |

## (c) Tyres and rules
| Source | Facts | URL |
|---|---|---|
| Pirelli press site | Per-race compound selection releases, no key | https://press.pirelli.com/ |
| 2026 range | C1-C5 slicks; C6 dropped | https://techplugged.com/?p=10070540 |
| Pirelli confirm 2026 | Official F1.com range article | https://www.formula1.com/en/latest/article/pirelli-confirm-2026-tyre-compounds-as-f1-gets-set-for-a-new-era-of.6la0zKVsCYwWk9AAISz4Yw |
| Australia 2026 | C3, C4, C5 | https://tyre-trends.com/spotlight/pirelli-confirms-tyre-compound-selections-for-opening-races-of-2026-season |
| China 2026 | C2, C3, C4 | same |
| Japan 2026 | C1, C2, C3 | https://www.pitpass.com/81848/Pirelli-reveals-compounds-for-first-three-races-of-2026 |
| Zandvoort 2026 | C2, C3, C4 | https://press.pirelli.com/tyre-compounds-selected-for-zandvoort-monza-and-madrid/ |
| Monza 2026 | C3, C4, C5 | same |
| Madrid 2026 | C2, C3, C4 (debut street circuit) | same |
| Nomination dataset | No open machine-readable dataset found; parse press HTML/F1.com articles | tested 2026-11-17 |
| F1.com per-race tyre | "What tyres will the teams and drivers have for the 2026 X GP" articles | https://www.formula1.com/en/latest/article/what-tyres-will-the-teams-and-drivers-have-for-the-2026-canadian-grand-prix.2Olo6kVcWh1n3FfU0OancF |
| Pirelli reuse terms | UNVERIFIED; facts (compound names) low risk | - |
| FIA Sporting Regs | Section B Iss 07, 2026-06-25 (newer may exist) | https://api.fia.com/system/files/documents/fia_2026_f1_regulations_-_section_b_sporting_-_iss_07_-_2026-06-25.pdf |
| FIA library | Sections A/B/C and issue history | https://www.fia.com/regulation/category/110 |
| FIA licence | UNVERIFIED; cite/link, do not redistribute PDF | - |
| Community summary | TracingInsights 26Regs site (unofficial) | https://www.mintlify.com/TracingInsights/26Regs |
| Sprint weekends 2026 | Six sprint weekends; venues not confirmed here | https://www.redbull.com/id-id/f1-sprint-format-everything-you-need-to-know |
| Sprint rule tweak | Red-flagged practice can be extended, sprint weekends only | https://au.motorsport.com/f1/news/fia-addresses-common-f1-sprint-race-complaint/10783918/ |
| Sprint formats by year | NOT researched; gap | - |
| F1 "Race Rules" pages | NOT fetched; gap | - |
| Pirelli tyre sets/weekend | Sets per driver not verified; gap | - |
| Update frequency | Nominations ~2-8 weeks before race; FIA issues several per year | press site above |
| Bake offline | Yes: nominations and rule text as hand-curated JSON | inferred |

## Gaps
- Open-Meteo attribution wording, CORS, MultiViewer licence: unconfirmed
- FastF1 weather units not documented; OpenF1 units: rainfall 0/1 flag UNVERIFIED
- 2026 sprint venues, historic sprint formats, official Pirelli 2026 full nomination table
