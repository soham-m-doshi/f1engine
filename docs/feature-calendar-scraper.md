# Plan: calendar updater, weekend weather plan and GitHub Actions

Soham's request (2026-11-24): a job driven by the F1 session calendar that runs at the start of every week, checks the weekend plan against the weather, helps plan the best course of action, and runs on GitHub Actions. Plan only; nothing is built. Related: `docs/data-sources.md` (sources, limits, licences), idea "Automatic session ingest" in `IDEAS.md`.

## Decisions to make first

| Question | Recommended answer |
|---|---|
| Scrape formula1.com pages or use APIs? | APIs only. F1's guidelines restrict bulk scraping of timing data; schedule endpoints are enough |
| Which repo runs the Actions? | The public site repo `sohammd2/f1-race-companion` (free minutes), fed with data built from no-login sources; the course repo may have Actions disabled (UNVERIFIED) |
| Commit directly or open a pull request? | Pull request for the weekly plan (Soham reviews), direct commit for session ingest data on a `data-updates` branch |
| Alert how? | A GitHub issue "Weekend plan: <race>" each Monday (no email address stored anywhere) |
| Run the F1 TV login races in Actions? | Never. No tokens in Actions; F1 TV races stay local (`scripts/f1tv-races.json`) |

## 1. Calendar updater (weekly)

- Runs Monday 06:00 UTC; also on manual start.
- Sources, in order: Jolpica schedule (`api.jolpi.ca/ergast/f1/<year>.json`: race, circuit lat/long, session dates and times) then OpenF1 `/meetings` and `/sessions` (UTC start and end per session, 2023 on) as the cross-check.
- Output `public/data/calendar-<year>.json`: rounds, circuit id, lat/long, time zone offset, sessions `{kind, startUtc, endUtc}` for FP1-3, SQ, Sprint, Q, Race, sprint flag, `fetchedAt`, `source`.
- Diff against the last file; report: rescheduled, cancelled, added, moved to another weekend; the diff goes in the pull request text.
- Checks: every round has a race; UTC times ascend within a weekend; session kinds match `src/sessionList.ts`; a changed round is flagged for a human look.

## 2. Weather plan for the coming weekend

- Looks at the next race inside 16 days (Open-Meteo forecast limit); earlier weekends get a "too early" note.
- Open-Meteo forecast API (free, no key, non-commercial, CC BY 4.0) at the circuit lat/long: hourly precipitation, precipitation probability, temperature, wind, cloud cover, weather code.
- Slice the hours into each session's window from the calendar; output `public/data/weekend-plan.json`: per session `{rainProbabilityMax, rainMm, airTempC, windKph, risk: dry|mixed|wet, confidence}`, `fetchedAt`, `attribution`.
- Re-run Thursday 06:00 and Saturday 06:00 UTC to refresh (forecasts change); the Monday run creates the pull request, later runs update it.
- Honest limits: forecasts are probabilities, not track temperature (only F1 feeds have that); mark every number "forecast".

## 3. Using it to plan the best course of action

Rules turn the plan into a ranked list of actions (stored in `weekend-plan.json`, shown on the home screen as a card "This weekend"):

| If | Then (action) | Why |
|---|---|---|
| Session ends in the next 24 h | Schedule an ingest of that session for end + 30 min | Data appears soon after the session |
| Rain probability 40% or more in the race window | Flag "wet scenario": Strategy offers intermediate and wet calls; Predict widens its ranges | Rain changes tyres, safety cars and order |
| Practice or qualifying mostly wet | Warn that practice pace is a poor guide to the dry race; down-weight it | Long runs in the wet say little about dry pace |
| Rain probability under 10% for every session | Normal dry settings | Nothing to change |
| Sprint weekend | Plan two ingests (SQ and Sprint) and warn Predict that practice is one session only | Fewer practice laps |
| Calendar changed | Re-plan all ingests; open a note in the pull request | Rescheduled sessions break timing |
| Forecast older than 36 h | Show "forecast may be stale" | Trust |

- Thresholds are first guesses (inference); the backtest below tunes them.
- Fantasy: show a "volatile weekend" label when wet; never give personal investment-style advice.

## 3b. Pit lane speed limit before each race (Soham, 2026-11-28)

Part of the automated data import, for every race, before its data is built.

1. Open the season's page under [FIA decision documents](https://www.fia.com/documents/championships/fia-formula-one-world-championship-14/season/season-2025-2071)
   and take the event's id from its link. Season pages: 2021 `season-2021-1108`, 2022 `season-2022-2005`,
   2024 `season-2024-2043`, 2025 `season-2025-2071`, 2026 `season-2026-2072`.
2. List the event's documents from `/decision-document-list/ajax/<id>` (JSON holding the page's HTML; the
   `nojs` link returns the wrong page when fetched by a script).
3. Take the latest version of "Race Director's Event Notes" (2026: "Competition Notes"), and any document
   about the pit lane speed limit published after it.
4. Read its text (`pdftotext`) and look for "Pit Lane Speed limit ... amended to NN km/h". Notes read with no
   such sentence mean 80.
5. Write the limit with the document's address and date to `public/data/pit-limits.json`;
   `pitSpeedLimits.ts` reads it instead of its hand list. Run again on race morning, since notes are reissued.
6. If the notes are missing or unreadable, keep 80, mark the race "unconfirmed" and open an issue.

Before automating, check the FIA site's terms for scripted access. Tests: saved note texts for a 60, an 80
and a reissued event. Files: `scripts/fetch_pit_limit.mjs`. Model: Sonnet medium.

## 4. How GitHub Actions automates it

| Workflow | Trigger | What it does |
|---|---|---|
| `calendar-weekly.yml` | cron `0 6 * * 1` (Mon 06:00 UTC) and manual | Runs the calendar updater and the weather plan, runs tests, opens or updates a pull request on branch `weekly-plan` |
| `weather-refresh.yml` | cron `0 6 * * 4,6` (Thu and Sat) and manual | Refreshes `weekend-plan.json` only, commits to the same pull request |
| `session-ingest.yml` | cron every 30 min on Fri to Sun, 08:00 to 22:00 UTC, and manual | Reads the calendar; if a session ended 30 to 120 minutes ago and is not ingested, fetches it (TracingInsights first, OpenF1 fallback), builds the weekend file, runs checks, commits to `data-updates`; otherwise exits in seconds |
| `deploy-site.yml` | push to `data-updates` or `main`, and manual | Runs the tests and the guard, builds, publishes to the site repo |
| `failure-issue` step in each | on failure | Opens a GitHub issue with the log link |

How each part works:
- **Schedules** are cron in UTC, at most every 5 minutes, may start late under load, and only run from the default branch. GitHub cannot schedule a run for an exact session end, so `session-ingest.yml` polls and exits early when there is nothing to do.
- **Permissions:** each workflow declares `permissions: contents: write, pull-requests: write, issues: write` and nothing else.
- **No secrets for data:** every source is free and keyless. The only secret is a token that lets `deploy-site.yml` push to the site repo: a fine-grained personal access token limited to that one repo, stored as a repository secret named `SITE_DEPLOY_TOKEN`, never in code.
- **Steps (typical):** checkout, setup Node, `npm ci`, run the scripts, `npm test` quietly, `node scripts/deployGuard...` check, commit or pull request with `github-actions[bot]`, upload logs as an artifact.
- **Retries:** scripts wait 3 seconds and retry on HTTP 429, resume from a progress file, and exit 0 with a notice when a source is down so one outage does not spam issues; two failures in a row open an issue.
- **Guard:** the deploy step runs the blocked-race guard and fails if any `2026-round-17`, `-18` or `-20` file (or a local-only prefix) is in the build.
- **Limits to know:** private repos on a free plan get 2,000 Action minutes a month (the ingest polling is about 600 minutes a month at 144 runs a week, so keep polling in the public repo); scheduled workflows in public repos pause after 60 days without repository activity; organisation policy can disable Actions (UNVERIFIED for the course repo).
- **Alternative:** a Claude Desktop scheduled task on Soham's laptop (has the F1 TV login, runs only while the app is open) for the login races.

## 5. Files to build

| File | Purpose |
|---|---|
| `scripts/fetch_calendar.mjs` + `scripts/calendarModel.mjs` | Fetch, normalise, diff and validate the calendar |
| `scripts/weekend_weather.mjs` | Open-Meteo forecast sliced by session window |
| `scripts/plan_weekend.mjs` | The rules table above, pure function `planWeekend(calendar, weather, now)` |
| `scripts/ingest_session.mjs` | Fetch, build and check one finished session (rollout steps b and c in `docs/data-sources.md`) |
| `.github/workflows/*.yml` | The four workflows |
| `public/data/calendar-<year>.json`, `weekend-plan.json` | Outputs the app reads; added to the deploy allow-list |
| `src/weekendCard.ts` | Home card "This weekend": next sessions in local time, risk labels, actions |

## 6. Tests and a backtest

- Unit tests with saved API fixtures: calendar diff cases (moved, cancelled, added), window slicing across midnight and time zones, every rule row, 429 retry, resume.
- Backtest the weather rules on 2023-2026: for every past race and session, fetch Open-Meteo's historical forecast, compare the predicted risk with the real `weather[].rain` flags in the race files and the session files; report the hit rate per risk label; tune thresholds; report honestly.
- Guard tests: the blocked rounds never reach `dist`, even from a planted file.

## 7. Build order and models

| Step | Work | Model |
|---|---|---|
| S1 | Calendar fetch, schema, diff, tests | Sonnet medium, tests Sonnet low |
| S2 | Weather forecast slicing and tests | Sonnet medium |
| S3 | Rules and backtest | Sonnet medium, review Opus high |
| S4 | Workflows, token handling, guard step | Opus xhigh (tokens and secrets) |
| S5 | Home card | Opus medium |
| S6 | Docs, map nodes, About credits (Open-Meteo, Jolpica, OpenF1) | Haiku low |
| Gate | Soham's answers to the five decisions above; OpenF1 hosting question stays open | Soham |

Finish line for Soham: on a Monday, open the pull request and see the weekend's sessions in local time, the weather risk per session and the ranked actions; after a practice ends, the session appears in the app within about an hour without running anything by hand.
