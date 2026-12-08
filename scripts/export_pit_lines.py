"""Export the official pit lane timing line times, which the race exports don't keep: their pit
entry and exit are widened to when the car leaves and rejoins the track. The pit window solver
takes these as fixed (docs/pit-core-architecture.md). Reads only the local FastF1 cache.

Usage: .venv/Scripts/python scripts/export_pit_lines.py 2026-round-02 [more races]
"""

import json
import sys
from pathlib import Path

import fastf1
import numpy as np

from export_replay import DATA_DIR, SESSION, pit_stops, time_in_box

# Outside public/: only the solver's bake reads it, so it is never published.
OUTPUT = Path("solver-data/pit-lines.json")
# Both box times come from the same speed trace, so a stop that matches differs by rounding only.
MAX_BOX_MISMATCH_SECONDS = 0.05


def race_lines(race: str) -> dict[str, list[dict]]:
    """Each driver's stops as (lane time line in, line out), in the race export's replay seconds."""
    year, round_number = int(race[:4]), int(race[-2:])
    session = fastf1.get_session(year, round_number, SESSION)
    session.load(weather=False)
    exported = json.loads((DATA_DIR / f"{race}.json").read_text(encoding="utf-8"))
    stops = {}
    offsets = []
    for driver in exported["drivers"]:
        number = driver["number"]
        official = pit_stops(session.laps.pick_drivers(number))
        stops[number] = official
        for entry, exit_time in official:
            box = time_in_box(session, number, entry, exit_time)
            if box is None:
                continue
            seconds = box[0].total_seconds()
            for stop in driver["pitStops"]:
                if stop["boxIn"] is not None and abs((stop["boxOut"] - stop["boxIn"]) - (box[1] - box[0]).total_seconds()) < 0.02:
                    offsets.append(seconds - stop["boxIn"])
    if not offsets:
        raise SystemExit(f"{race}: no box times to line the clocks up with")
    # The replay's zero in session time: the offset most stops agree on.
    rounded = np.round(offsets, 1)
    values, counts = np.unique(rounded, return_counts=True)
    zero = float(np.median([offset for offset in offsets if abs(offset - values[counts.argmax()]) <= 0.1]))
    matched = sum(abs(offset - zero) <= MAX_BOX_MISMATCH_SECONDS for offset in offsets)
    boxed = sum(stop["boxIn"] is not None for driver in exported["drivers"] for stop in driver["pitStops"])
    print(f"{race}: replay zero at {zero:.2f} s of the session; {matched} of {boxed} box times agree")
    return {
        number: [
            {"in": round(entry.total_seconds() - zero, 2), "out": round(exit_time.total_seconds() - zero, 2)}
            for entry, exit_time in official
        ]
        for number, official in stops.items()
    }


def main() -> None:
    fastf1.Cache.enable_cache(".fastf1-cache")
    fastf1.Cache.offline_mode(True)
    lines = json.loads(OUTPUT.read_text(encoding="utf-8")) if OUTPUT.exists() else {}
    for race in sys.argv[1:]:
        lines[race] = race_lines(race)
    OUTPUT.write_text(json.dumps(dict(sorted(lines.items())), separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
