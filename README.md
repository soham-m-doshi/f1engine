# f1engine

A fan-made F1 race engine to replay, simulate and learn about the sport from real data and information.

This repo is a private copy of the F1 Race Companion source. Race and session data are not included (regenerate them with the commands below); 2026 rounds 17-22 and F1 TV exports stay on the author's machine.

## F1 Race Companion

A web app for following Formula 1 races: replay a session as cars moving around a track map, with a timing tower, tyres, gaps, flags, pit stops and penalties. Predict, Strategy and Live tabs are planned (see `PLAN.md`).

## Run the app

Needs [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

`npm run dev` and `npm run build` first prepare the race data, including the pit stop solver's windows (`npm run bake:solver`, written to `public/solved/`). The first time takes about 20 minutes; after that only changed inputs are redone. Each pit stop uses the new solver only where it measures no worse than the old drawing; add `?solver=old` to the address to see the old drawing everywhere. `npm run compare:solver` measures both again over every race.

## Host it from this laptop

```bash
npm run host
```

Builds the app and serves the finished version (no dev server) at http://localhost:4173, and on the Wi-Fi network at the "Network" address it prints (e.g. `http://192.168.1.111:4173`), so someone on the same network can open it. Windows may ask whether to allow Node.js through the firewall; allow it on private networks for others to connect. Stop it with Ctrl+C.

## Test and build

```bash
npm test
npm run build
```

`npm run build` type-checks the code and writes the site to `dist/`.

## Publish it online (GitHub Pages)

The course repository is private and can't host GitHub Pages, so the built site goes to a separate public repository (its URL is `config.siteRepo` in `package.json`), which holds only the website, not the source code.

```bash
npm run deploy
```

Builds the app, keeps only the data the site uses (the listed races, and their pit solver files), and pushes it to the site repository as a normal commit. The first time, turn on Pages in that repository: Settings → Pages → Deploy from a branch → `main`, folder `/ (root)`. The site then appears at `https://<username>.github.io/<repository>/` a minute or two after each deploy.

## Regenerate the replay data (optional)

The replay data for each race (`public/data/2026-round-NN.json`) and the race list (`public/data/races.json`) are committed, so the app runs without this step. To rebuild them from FastF1 (needs Python 3.12+):

```bash
py -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt
.venv/Scripts/python scripts/export_replay.py 16
.venv/Scripts/python scripts/build_race_index.py
.venv/Scripts/python scripts/export_sessions.py 16
```

`export_replay.py` takes the championship round to export (default 16, Sepang) and `--year` for the season (default 2026; FastF1 has car positions from 2018). `export_sessions.py` saves a round's practice, sprint and qualifying sessions (results and every lap's timing, tyres and stints, no car positions) to `public/data/sessions/`, for the Predict and Strategy tabs; it takes `--year` too. `build_race_index.py` lists every exported round for the app's race picker, leaving out races whose position data is mostly missing (Monaco 2026). The first export of a round downloads it into `.fastf1-cache/` (ignored by git), which takes a few minutes.

## Import timing, results and the calendar

These come from sources that need no login (TracingInsights, Jolpica, OpenF1's free tier). What they write is local only: `npm run deploy` leaves it out. See `docs/own-data.md`.

```bash
npm run data -- --years 2024,2025,2026 [--sessions fp,q,sprint,results] [--rounds 1,3-5]
npm run data:weekly                      # calendar, newly finished sessions and results, short summary
npm run data:setup -- [--years 2026]     # a new download: fetch its data; --plan only explains, --into DIR tries it elsewhere
npm run dev:lite                         # start the app without preparing race replays
```

Runs can be stopped and run again; `--force` imports again. Cross-check conflicts with Jolpica are logged in `.bake/conflicts.json`. Optional keys of your own go in `.env` (copy `.env.example`). `--replay-export` (with `--rounds`) is your own opt-in to export race replays with FastF1 under your own access; races not already on the race list are added to `scripts/local-only.json`, so they are never published. `npm run data:weekly` also fetches the rounds of the last 14 days again, to pick up corrections.

A session file made with `export_sessions.py` has no provenance block, so apart from 2026 rounds 1-16 it is not published unless you add `"provenance": {"localOnly": false}` to it.

## Refresh the fantasy prices

The team planner on the Predict tab reads `public/data/fantasy-2026.json`. After each race, rebuild it from the F1 Fantasy game's public feeds (no login):

```bash
node scripts/fetch_fantasy.mjs
```

## Credits

Timing and position data from [FastF1](https://github.com/theOehrly/Fast-F1). Team logos are from formula1.com and belong to their teams; they're used here for a class project.

## Licence

© 2026 Soham Doshi. All rights reserved; see [LICENSE](LICENSE). Data, fonts, libraries and logos keep their own licences ([CREDITS.md](CREDITS.md)).

## Documentation

Documentation hub: [docs/README.md](docs/README.md).
