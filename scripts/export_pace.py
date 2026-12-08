"""Export 2026 qualifying and race pace data for the team pace report (npm run data:pace).

Usage: .venv/Scripts/python scripts/export_pace.py [--rounds 1-23] [--offline]

Writes one local file per session, .data-cache/pace/2026-round-NN-Q.json and -R.json (git-ignored,
never published), with:
  - every lap: lap and sector times, speed traps (SpeedI1, SpeedI2, SpeedFL, SpeedST), compound,
    tyre life, track status, pit in/out, deleted, and the weather reading FastF1 attaches to it;
  - each driver's fastest lap car telemetry (Distance, Speed, Throttle, Brake, nGear, X, Y and the
    lap clock), resampled to every 10 m;
  - circuit_info corners (number, letter, distance, angle) and the map rotation;
  - the session weather (AirTemp, TrackTemp, Pressure, Humidity, WindSpeed, WindDirection, Rainfall).

Source: TracingInsights/2026, which is FastF1's own output (same column meanings) published per
session. FastF1 itself can't be used here: its qualifying cache (.fastf1-cache) holds no car
telemetry, and F1's live timing feed now asks for an F1 TV login, which this script must never use.
Raw downloads are cached in .data-cache/ti/2026/ (the folder scripts/import_sessions_ti.mjs uses),
so a second run downloads nothing. Circuit shapes in latitude and longitude (bacinger/f1-circuits,
MIT) are saved too, so the report can turn the X/Y frame into compass bearings for the wind.
"""

import argparse
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

YEAR = 2026
CALENDAR = Path("public/data/calendar-2026.json")
TI_CACHE = Path(".data-cache/ti") / str(YEAR)
OUT_DIR = Path(".data-cache/pace")
TI_URL = f"https://raw.githubusercontent.com/TracingInsights/{YEAR}/main/"
GEOJSON_URL = "https://raw.githubusercontent.com/bacinger/f1-circuits/master/f1-circuits.geojson"
# Calendar names that TracingInsights files under another folder (as in import_sessions_ti.mjs).
EVENT_ALIASES = {"Brazilian Grand Prix": "São Paulo Grand Prix", "Bahrain Grand Prix in Malaysia": "Bahrain Grand Prix"}
SESSIONS = {"Q": "Qualifying", "R": "Race"}
STEP_METRES = 10
DOWNLOAD_THREADS = 8

downloaded_bytes = 0


def fetch(url: str, cache_file: Path, offline: bool) -> bytes | None:
    """The file at url, from the cache when it's there; None when the source has no such file."""
    global downloaded_bytes
    if cache_file.exists():
        return cache_file.read_bytes()
    if offline:
        return None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as response:
                body = response.read()
            break
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return None
            if attempt == 3:
                raise
        except urllib.error.URLError:
            if attempt == 3:
                raise
        time.sleep(2 ** attempt)
    downloaded_bytes += len(body)
    cache_file.parent.mkdir(parents=True, exist_ok=True)
    cache_file.write_bytes(body)
    return body


def ti_json(parts: list[str], offline: bool):
    url = TI_URL + "/".join(urllib.parse.quote(part) for part in parts)
    body = fetch(url, TI_CACHE.joinpath(*parts), offline)
    return json.loads(body) if body else None


def number(value):
    """TracingInsights writes missing values as the string "None"."""
    return None if value is None or value == "None" or (isinstance(value, float) and np.isnan(value)) else value


def lap_columns(laptimes: dict) -> dict:
    """Every lap, grouped by driver, as compact columns."""
    keys = {
        "lap": "lap", "time": "time", "s1": "s1", "s2": "s2", "s3": "s3",
        "speedI1": "vi1", "speedI2": "vi2", "speedFL": "vfl", "speedST": "vst",
        "compound": "compound", "tyreLife": "life", "trackStatus": "status",
        "pitIn": "pin", "pitOut": "pout", "deleted": "del", "segment": "qs",
        "airTemp": "wAT", "trackTemp": "wTT", "pressure": "wP", "humidity": "wH",
        "windSpeed": "wWS", "windDirection": "wWD", "rainfall": "wR",
    }
    drivers: dict = {}
    for i, code in enumerate(laptimes["drv"]):
        entry = drivers.setdefault(code, {"team": laptimes["team"][i], **{name: [] for name in keys}})
        for name, column in keys.items():
            values = laptimes.get(column)
            value = number(values[i]) if values is not None else None
            if name in ("pitIn", "pitOut"):
                value = value is not None
            entry[name].append(value)
    return drivers


def fastest_laps(drivers: dict) -> dict[str, list[int]]:
    """Each driver's timed laps, fastest first (deleted laps last)."""
    order = {}
    for code, laps in drivers.items():
        timed = [(bool(laps["deleted"][i]), laps["time"][i], laps["lap"][i]) for i in range(len(laps["lap"])) if laps["time"][i] is not None]
        order[code] = [lap for _, _, lap in sorted(timed)]
    return order


def resample(tel: dict) -> dict | None:
    """One lap's telemetry on a 10 m grid: linear for continuous channels, nearest for gear and brake."""
    distance = np.array([number(v) if number(v) is not None else np.nan for v in tel["distance"]], dtype=float)
    keep = ~np.isnan(distance)
    if keep.sum() < 50:
        return None
    distance = distance[keep]
    order = np.argsort(distance, kind="stable")
    distance = distance[order]
    grid = np.arange(0, distance[-1], STEP_METRES)

    def channel(name: str, digits: int | None) -> list | None:
        """A channel on the grid, or None when the lap has no readings for it (no position data)."""
        values = np.array([number(v) if number(v) is not None else np.nan for v in tel.get(name, [])], dtype=float)
        if len(values) != len(keep):
            return None
        values = values[keep][order]
        good = ~np.isnan(values)
        if good.sum() < 2:
            return None
        return [round(v, digits) for v in np.interp(grid, distance[good], values[good]).tolist()]

    def nearest(name: str) -> np.ndarray:
        values = np.array([number(v) if number(v) is not None else 0 for v in tel[name]], dtype=float)[keep][order]
        index = np.clip(np.searchsorted(distance, grid), 0, len(distance) - 1)
        return values[index]

    return {
        "step": STEP_METRES,
        "lapDistance": round(float(distance[-1]), 1),
        "t": channel("time", 3),
        "speed": channel("speed", 1),
        "throttle": channel("throttle", None),
        "brake": [int(v > 0) for v in nearest("brake").tolist()],
        "gear": [int(v) for v in nearest("gear").tolist()],
        "x": channel("x", None),
        "y": channel("y", None),
    }


def fastest_telemetry(folder: str, session: str, code: str, laps: list[int], offline: bool) -> dict | None:
    """The fastest lap with telemetry (tries the next fastest when a lap's file is missing)."""
    for lap in laps[:3]:
        tel = ti_json([folder, session, code, f"{lap}_tel.json"], offline)
        if tel:
            sampled = resample(tel.get("tel", tel))
            if sampled and sampled["t"] and sampled["speed"] and sampled["throttle"]:
                return {"lap": lap, **sampled}
    return None


def weather_columns(weather: dict | None) -> dict | None:
    if not weather:
        return None
    names = {"time": "wT", "airTemp": "wAT", "trackTemp": "wTT", "pressure": "wP", "humidity": "wH",
             "windSpeed": "wWS", "windDirection": "wWD", "rainfall": "wR"}
    return {name: [number(v) for v in weather.get(column, [])] for name, column in names.items()}


def export_session(event: dict, code: str, offline: bool, pool: ThreadPoolExecutor) -> dict | None:
    folder = EVENT_ALIASES.get(event["event"], event["event"])
    name = SESSIONS[code]
    info = ti_json([folder, name, "session_info.json"], offline)
    laptimes = ti_json([folder, name, "session_laptimes.json"], offline)
    if not info or not laptimes or not laptimes.get("drv"):
        print(f"  {name}: not available")
        return None
    corners = ti_json([folder, name, "corners.json"], offline) or {}
    weather = weather_columns(ti_json([folder, name, "weather.json"], offline))
    drivers = lap_columns(laptimes)
    order = fastest_laps(drivers)
    jobs = {driver: pool.submit(fastest_telemetry, folder, name, driver, laps, offline) for driver, laps in order.items()}
    fastest = {driver: job.result() for driver, job in jobs.items()}
    missing = [driver for driver, tel in fastest.items() if tel is None]
    print(f"  {name}: {sum(len(d['lap']) for d in drivers.values())} laps, {len(drivers)} drivers, "
          f"telemetry for {len(drivers) - len(missing)}" + (f" (none for {', '.join(missing)})" if missing else ""))
    return {
        "year": YEAR,
        "round": event["round"],
        "event": event["event"],
        "circuitId": event["circuitId"],
        "session": name,
        "source": "TracingInsights/2026 (FastF1 output)",
        "totalLaps": info.get("total_laps"),
        "rotation": corners.get("Rotation"),
        "corners": [
            {"number": n, "letter": letter or "", "distance": round(d, 1), "angle": round(a, 1)}
            for n, letter, d, a in zip(corners.get("CornerNumber", []), corners.get("CornerLetter", [""] * 99),
                                       corners.get("Distance", []), corners.get("Angle", []))
        ],
        "weather": weather,
        "drivers": drivers,
        "fastest": {driver: tel for driver, tel in fastest.items() if tel},
    }


def parse_rounds(text: str) -> list[int]:
    first, _, last = text.partition("-")
    return list(range(int(first), int(last or first) + 1))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--rounds", default="1-23", help="round or range, e.g. 5 or 1-23")
    parser.add_argument("--offline", action="store_true", help="read only the local cache")
    args = parser.parse_args()
    started = time.time()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    fetch(GEOJSON_URL, OUT_DIR / "circuits.geojson", args.offline)
    calendar = json.loads(CALENDAR.read_text(encoding="utf-8"))["rounds"]
    wanted = set(parse_rounds(args.rounds))
    written = 0
    with ThreadPoolExecutor(DOWNLOAD_THREADS) as pool:
        for event in calendar:
            if event["round"] not in wanted:
                continue
            print(f"Round {event['round']}: {event['event']}")
            for code in SESSIONS:
                session = export_session(event, code, args.offline, pool)
                if session:
                    path = OUT_DIR / f"{YEAR}-round-{event['round']:02d}-{code}.json"
                    path.write_text(json.dumps(session, separators=(",", ":")), encoding="utf-8")
                    written += 1
    print(f"Wrote {written} session files to {OUT_DIR}")
    print(f"Downloaded {downloaded_bytes / 1e6:.1f} MB in {time.time() - started:.0f} s")


if __name__ == "__main__":
    main()
