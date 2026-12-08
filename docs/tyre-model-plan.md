# Tyre model plan (stored for later, 2026-11-28)

Not started. Soham: keep this for later; use only the variables and methods named by their own tyre
investigation and its further exploration, not its results. Questions wait until Soham says Replay is
ready to go.

## Variables

| Availability | Variables |
|---|---|
| In the app now (108 races, 120,645 race laps) | Lap time, race time, compound (soft, medium, hard), tyre age, track and air temperature, humidity, wind speed, rain, driver, team, track, track height |
| Derived from app data | Track design score (corner sharpness, straight lengths, elevation), traffic and gaps, pit laps, Safety Car periods |
| Needs a new export | Wind direction, air pressure, new or used set (in session files, not race files), speed, throttle, brake and gear for driving style and lines, actual C1-C5 compound |
| Estimated only | Fuel mass (from lap number), tyre wear (from lap time lost) |
| Not public | Tyre mass, tread, temperature and pressure; fuel tank position; rubber elasticity; aerodynamic load; battery use |

## Methods, by depth of analysis

| Level | Method | What it adds | Cost |
|---|---|---|---|
| 1 | One variable at a time, one stint | Shows the shapes | Low |
| 2 | One joint regression: age, fuel, temperature, compound | Separates effects across cars and stints | Low |
| 3 | Pooled mixed-effects model | Driver, team and track differences, with uncertainty | Medium |
| 4 | Hidden-state (Kalman) model | Wear as it builds lap by lap, and the sudden drop-off | Medium to high |
| 5 | Gradient boosting or Gaussian process; 3D surfaces | Interactions such as age with temperature | High; harder to explain |
| 6 | Heat and wear physics with telemetry and driving lines | Cause rather than pattern | Very high; limited by non-public data |

## Rules for using it

- Within one stint, age, fuel and race time rise together: compare cars on the same lap with different
  tyre ages to separate them.
- Start with straight or squared terms; add complexity only if it predicts unseen stints, races or
  seasons better.
- Drop or flag pit laps, Safety Car laps, rain, heavy traffic, incidents and the opening laps.
- Recommended path: level 2, then 3, with 4 for Strategy's live tyre wear. The driving line work needs
  better position data first.

Related: shared models in `docs/roadmap.md` (CD0), data availability in `docs/data-sources.md`.
