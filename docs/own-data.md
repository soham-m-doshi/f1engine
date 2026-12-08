# Getting your own data (2026-12-03)

For someone who downloads the code and wants the data fetched from its sources, with their own access, instead of from this repository. Sources and licences: `docs/data-sources.md`.

## What comes from where

| Data | Needs | Command |
|---|---|---|
| Calendar, race results | nothing (Jolpica, OpenF1 free tier) | `npm run data:setup` |
| Practice, qualifying and sprint timing, tyres, weather | nothing (TracingInsights, Jolpica) | `npm run data:setup -- --years 2024,2025,2026` |
| Race replays (car positions) | your own FastF1 setup, and your own account if FastF1 asks | `npm run data -- --years 2026 --rounds 19 --replay-export` |
| Fantasy prices | nothing (the game's public feeds) | `node scripts/fetch_fantasy.mjs` |
| Team table, track turns, tyre nominations, pit tables | stays in git (small, hand-made or derived) | none |

Your own keys, if any, go in `.env` (see `.env.example`); none is required. This project's F1 TV login is never used or shared. What the sources publish is under their own terms (mostly non-commercial); fetching it does not give you the right to republish it.

## A light download today

```bash
git clone --depth 1 --filter=blob:none --no-checkout <repository address> f1
cd f1
git sparse-checkout set --no-cone '/*' '!/public/data/20*-round-*.json' '!/public/data/sessions/' '!/.claude-sessions/'
git checkout main
npm install
npm run data:setup
npm run dev:lite
```

In Git Bash on Windows, put `MSYS_NO_PATHCONV=1` before the `sparse-checkout` line.

## Sizes (measured 2026-12-03)

| | Download | On disk (without `node_modules`) |
|---|---|---|
| Full clone | about 197 MB (packed history) | 546 MB of files at the last commit, plus `.git` |
| Light clone above | 1.5 MB | 5 MB |
| `data:setup` for 2026 | 13 MB | 3.6 MB, plus a 15 MB cache that can be deleted |
| `data` for 2024 and 2025 timing | about 24 MB | 6.5 MB |

- Light clone plus 2026 setup: about 15 MB instead of 197 MB, roughly 92% less.
- At the last commit, race files are 302 MB of files (98 MB packed) and session transcripts 237 MB (88 MB packed).
- The light clone was measured against a local copy of this repository at depth 1; the setup was run into a scratch folder.

## Limits of a light download

- Replay can't open a race until you export it; the race list still shows every race. Not yet tried in a browser.
- After exporting replays run `npm run bake` before `npm run dev:lite`. Plain `npm run dev` also solves pit stops, and is expected to fail while race files named in `solver-data/pit-lines.json` are missing.
- `npm test` needs the full race files.
- The first data setup relies on sources that can change their formats or go away; a failed run keeps what it fetched.

## Suggested further builds

Foundations first (most structural and disruptive, then lighter ones). Each is done whole or dropped.

| # | Build | Why | Effort | Risk |
|---|---|---|---|---|
| 1 | Replay files from open sources: build race files from TracingInsights or OpenF1 positions | Replays without anyone's F1 TV access; the main thing a downloader still lacks | 1-2 weeks | High: reopens the frozen Replay data layer; position quality and data rights unproven. Done whole or dropped |
| 2 | Lite public code repository with fresh history (no race files, no transcripts) | A normal clone becomes a few MB without rewriting this repository's history | 1-2 days | Medium: two repositories can drift; check that no data or private file is copied. Done whole or dropped |
| 3 | Tests on small fixtures, race files untracked | `npm test` works without 300 MB of races; git stops growing | 3-5 days | High: much of the suite reads real races. Past history keeps its size. Done whole or dropped |
| 4 | App and build tolerate missing races: list only races on this machine, say how to get the others, solver skips absent ones | A light download looks complete and `npm run dev` works | 1-2 days | Medium: touches startup and the solver, which solves every race again once. Done whole or dropped |
| 5 | Prebuilt data releases (a download per season with checksums) | Faster than fetching and baking | 1-2 days | High legally: redistributing needs the sources' permission; never F1 TV exports. Done whole or dropped |
| 6 | "Fetch it yourself" in the browser (OpenF1 to the user's own storage) | No install for a visitor, no data published by us | 3-5 days | Medium: free-tier limits and cross-origin access to confirm. Done whole or dropped |
| 7 | Show 2024-2025 sessions in the session picker and Predict | The imported timing becomes visible | 1 day | Low-medium: Predict assumes 2026. Done whole or dropped |
| 8 | Cache care: size shown, prune command, resume of "not published" answers | Fewer repeat requests, less disk | half a day | Low. Done whole or dropped |
| 9 | Licence files: a code licence, a data notice, credits for TracingInsights 2024-2025 and Jolpica | Others may legally use the code and know the data terms | half a day, plus asking the sources | Low to build; the answers may limit builds 1, 5 and 6. Done whole or dropped |
