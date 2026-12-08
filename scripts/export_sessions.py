"""Export a round's practice, sprint and qualifying sessions to JSON for the Predict and Strategy tabs.

Usage: .venv/Scripts/python scripts/export_sessions.py ROUND [--year YEAR]

Writes public/data/sessions/YEAR-round-NN.json with, for every session of the weekend except the
race (which export_replay.py covers): its results and every lap's timing, tyre and stint. No car
positions, so each round is a few hundred kilobytes.
"""

import argparse
import json
from pathlib import Path

import fastf1
import pandas as pd

DEFAULT_YEAR = 2026
DATA_DIR = Path("public/data/sessions")
# Every session name FastF1 uses for non-race sessions across seasons.
SESSION_NAMES = ("Practice 1", "Practice 2", "Practice 3", "Sprint Qualifying", "Sprint Shootout", "Sprint", "Qualifying")
COMPOUNDS = ("SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET")


def seconds(value) -> float | None:
    """A FastF1 time as seconds to the millisecond, or None if it's missing."""
    if value is None or pd.isna(value):
        return None
    return round(value.total_seconds(), 3)


def session_results(session) -> list[dict]:
    """Classification: position, Q1/Q2/Q3 times (qualifying), grid and status (sprint)."""
    rows = []
    for number, result in session.results.iterrows():
        rows.append({
            "number": str(number),
            "code": result["Abbreviation"],
            "team": result["TeamName"],
            "position": int(result["Position"]) if pd.notna(result["Position"]) else None,
            "q1": seconds(result.get("Q1")),
            "q2": seconds(result.get("Q2")),
            "q3": seconds(result.get("Q3")),
            "grid": int(result["GridPosition"]) if pd.notna(result.get("GridPosition")) and result["GridPosition"] > 0 else None,
            "time": seconds(result.get("Time")),
            "status": result.get("Status") or None,
            "points": float(result["Points"]) if pd.notna(result.get("Points")) else None,
        })
    return rows


def driver_laps(laps: pd.DataFrame) -> dict:
    """One driver's laps as columns (compact): lap number, lap and sector times, tyre and stint,
    pit in / out, the track status during the lap, and whether the lap time counts."""
    laps = laps.sort_values("LapNumber")

    def column(name: str, convert) -> list:
        return [convert(value) for value in laps[name]]

    return {
        "lap": column("LapNumber", int),
        "time": column("LapTime", seconds),
        "s1": column("Sector1Time", seconds),
        "s2": column("Sector2Time", seconds),
        "s3": column("Sector3Time", seconds),
        "compound": column("Compound", lambda c: c if c in COMPOUNDS else None),
        "tyreLife": column("TyreLife", lambda v: int(v) if pd.notna(v) else None),
        "freshTyre": column("FreshTyre", lambda v: bool(v) if pd.notna(v) else None),
        "stint": column("Stint", lambda v: int(v) if pd.notna(v) else None),
        "pitIn": column("PitInTime", lambda v: pd.notna(v)),
        "pitOut": column("PitOutTime", lambda v: pd.notna(v)),
        # FastF1 track status digits seen during the lap: 1 green, 2 yellow, 4 SC, 5 red, 6/7 VSC.
        "trackStatus": column("TrackStatus", lambda v: str(v) if pd.notna(v) else None),
        "deleted": column("Deleted", lambda v: bool(v) if pd.notna(v) else False),
        "accurate": column("IsAccurate", lambda v: bool(v) if pd.notna(v) else False),
    }


def weather_summary(session) -> dict | None:
    weather = session.weather_data
    if weather is None or weather.empty:
        return None
    return {
        "airTemp": round(float(weather["AirTemp"].mean()), 1),
        "trackTemp": round(float(weather["TrackTemp"].mean()), 1),
        "rain": bool(weather["Rainfall"].any()),
    }


def export_session(year: int, round_number: int, name: str) -> dict | None:
    """One session, or None if this weekend didn't have it (or it has no timing data)."""
    try:
        session = fastf1.get_session(year, round_number, name)
        session.load(laps=True, telemetry=False, weather=True, messages=False)
    except Exception as error:  # FastF1 raises different errors for sessions a weekend didn't have
        print(f"  {name}: not available ({type(error).__name__})")
        return None
    try:
        laps = session.laps
    except fastf1.exceptions.DataNotLoadedError:  # a session that hasn't been run yet
        laps = None
    if laps is None or laps.empty:
        print(f"  {name}: no lap data")
        return None
    drivers = {
        laps[laps["DriverNumber"] == number]["Driver"].iloc[0]: driver_laps(laps[laps["DriverNumber"] == number])
        for number in laps["DriverNumber"].unique()
    }
    print(f"  {name}: {len(laps)} laps, {len(drivers)} drivers")
    return {
        "name": session.name,
        "date": session.date.strftime("%Y-%m-%d %H:%M") if session.date is not None else None,
        "results": session_results(session),
        "weather": weather_summary(session),
        "drivers": drivers,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("round", type=int, help="championship round to export")
    parser.add_argument("--year", type=int, default=DEFAULT_YEAR, help="season")
    arguments = parser.parse_args()
    fastf1.Cache.enable_cache(".fastf1-cache")
    try:
        event = fastf1.get_event(arguments.year, arguments.round)
    except ValueError:
        print(f"No round {arguments.round} in {arguments.year}")
        return

    sessions = []
    for name in SESSION_NAMES:
        if name not in {event.get(f"Session{i}") for i in range(1, 6)}:
            continue
        exported = export_session(arguments.year, arguments.round, name)
        if exported:
            sessions.append(exported)

    if not sessions:
        print("No sessions with timing data (not run yet?); nothing written")
        return
    output = {
        "year": arguments.year,
        "round": arguments.round,
        "event": event["EventName"],
        "location": event["Location"],
        "country": event["Country"],
        "format": event["EventFormat"],
        "sessions": sessions,
    }
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    path = DATA_DIR / f"{arguments.year}-round-{arguments.round:02d}.json"
    path.write_text(json.dumps(output, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {path}: {len(sessions)} sessions, {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
