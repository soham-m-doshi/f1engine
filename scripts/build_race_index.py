"""List the exported races in public/data/races.json, for the app's race picker.

Usage: .venv/Scripts/python scripts/build_race_index.py   (run after exporting rounds)
"""

import json
import re
from pathlib import Path

DATA_DIR = Path("public/data")
ROUND_FILE = re.compile(r"^(\d{4})-round-(\d{2})\.json$")
# A race is only listed if a typical car has a position for at least this share of it.
MIN_POSITION_COVERAGE = 0.5
# Seasons the app can show.
LISTED_YEARS = {2021, 2022, 2023, 2024, 2025, 2026}


def position_coverage(replay: dict) -> float:
    """The median share of frames, across drivers, with a real position (not filled in from
    timing: a race with almost no position data, like Monaco 2026, can't be fixed that way)."""
    shares = sorted(
        d.get("measuredShare", sum(x is not None for x in d["x"]) / len(d["x"])) for d in replay["drivers"]
    )
    return shares[len(shares) // 2]


def lap_timing_complete(replay: dict) -> bool:
    """Whether the median car has a timed end for at least 90% of its laps."""
    shares = sorted(
        sum(lap.get("end") is not None for lap in d["laps"]) / max(len(d["laps"]), 1) for d in replay["drivers"]
    )
    return shares[len(shares) // 2] >= 0.9


def ends_before_the_finish(replay: dict) -> bool:
    """Whether the timing stops before the winner's last lap (Mexico City 2026: laps only to 56 of 71)."""
    winner = next((r for r in replay["results"] if r["position"] == 1), None)
    return winner is not None and winner["lapsCompleted"] > replay["firstLap"] + replay["lapCount"] - 1


def main() -> None:
    races = []
    for path in sorted(DATA_DIR.glob("*-round-*.json")):
        match = ROUND_FILE.match(path.name)
        if not match or int(match.group(1)) not in LISTED_YEARS:
            continue
        replay = json.loads(path.read_text(encoding="utf-8"))
        coverage = position_coverage(replay)
        # Laps with few positions are rebuilt from their lap times (npm run bake: within ~10 m on a
        # typical lap), so a race with sparse positions is listed if its lap timing is complete.
        if coverage < MIN_POSITION_COVERAGE and not lap_timing_complete(replay):
            print(f"Skipping {path.name} ({replay['event']}): positions for only {coverage:.0%} of it, and lap timing incomplete")
            continue
        if ends_before_the_finish(replay):
            print(f"Skipping {path.name} ({replay['event']}): lap timing stops before the winner's last lap")
            continue
        races.append({
            "year": int(match.group(1)),
            "round": int(match.group(2)),
            "event": replay["event"],
            "location": replay["location"],
            "file": path.name,
        })
    (DATA_DIR / "races.json").write_text(json.dumps(races, indent=2), encoding="utf-8")
    print(f"Listed {len(races)} races in {DATA_DIR / 'races.json'}")


if __name__ == "__main__":
    main()
