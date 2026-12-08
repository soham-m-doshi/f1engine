"""Export one race's car positions to JSON for the Replay tab.

Usage: .venv/Scripts/python scripts/export_replay.py [round]   (default: round 16, Sepang)
"""

import argparse
import json
import re
import subprocess
from pathlib import Path

import fastf1
import fastf1.plotting
import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

DEFAULT_YEAR = 2026
DEFAULT_ROUND = 16  # Bahrain Grand Prix in Malaysia (Sepang)
SESSION = "R"
LAP_COUNT = None  # racing laps to export from lights out; None = the whole race
FRAME_SECONDS = 0.5  # time between animation frames (the app blends between them)
SECONDS_AFTER_FINISH = 120  # keep going after the chequered flag so every car crosses the line
SECONDS_BEFORE_LIGHTS_OUT = 7.0  # time on the grid before the start, for the starting lights
MAX_DISTANCE_FROM_TRACK = 1000  # position units are 1/10 m, so 100 m
MAX_SECONDS_WITHOUT_FIX = 2.0
MIN_GRID_STOP = pd.Timedelta(seconds=20)  # a launch after a stop this long is a (re)start
MAX_GRID_STOP = pd.Timedelta(minutes=5)  # standing longer is the garage, grid procedure or a red flag
RACING_PACE_SHARE = 1.25  # a lap within 25% of the pole-sitter's median lap is at racing pace
MAX_PIT_STOP = pd.Timedelta(minutes=3)
PIT_ROAD_DISTANCE = 80  # the pit road is more than 8 m from the racing line, in 1/10 m units
PIT_ROAD_SEARCH = pd.Timedelta(seconds=15)  # how far around the official pit times to look for it
PENALTY_WORDS = ("PENALTY", "INVESTIGATION", "DELETED", "NOTED", "WARNING", "STEWARDS")
# Race control messages that explain a flag: why it's out, if not a particular car.
INCIDENT_WORDS = ("MARSHALS ON TRACK", "DEBRIS", "STOPPED", "RECOVERY VEHICLE", "OIL")
SLIPPERY_SECTOR = re.compile(r"SLIPPERY IN TRACK SECTOR (\d+)")
KNOWN_COMPOUNDS = {"SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET"}
# Where the position feed puts a car this far (share of a lap) from where its own timing and
# speed say it is, the feed is wrong (Budapest 2026 jumps half a lap and back) and timing wins.
TIMING_DISAGREEMENT_LAPS = 0.03
MIN_TIMING_LINE_SPOTS = 50
# If a car's speed trace adds up to a distance this far off the real length of a stretch of lap,
# the speed feed froze too (Sainz at Budapest reads 0 km/h on a normal lap), so progress through
# that stretch is spread evenly over its official time instead.
MAX_SPEED_DISTANCE_ERROR = 0.15
MAX_MARSHAL_MARKER_DISTANCE = 1000  # flag-zone markers sit beside the track: within 100 m  # lap ends with a position, needed to place the finish line
# A lap whose positions sit a steady distance from timing has a timing clock problem, not a bad
# feed (Leclerc at Sepang: his lap times are ~24 s late), so the feed is kept. Scattered by more
# than this (median deviation, share of a lap), the feed is what's wrong.
STEADY_OFFSET_SPREAD_LAPS = 0.01
TRACK_STATUS = {"1": "GREEN", "2": "YELLOW", "4": "SC", "5": "RED", "6": "VSC", "7": "VSC_ENDING"}
DATA_DIR = Path("public/data")


def race_window(laps: pd.DataFrame, first_lap: int, lap_count: int) -> tuple[pd.Timedelta, pd.Timedelta]:
    """Return (start, end) session times covering `lap_count` laps from `first_lap`.

    `laps` has one row per driver per lap. Useful columns:
      - LapNumber:     1, 2, 3, ...
      - LapStartTime:  session time when that lap started (a pd.Timedelta)
      - Time:          session time when that lap ended (a pd.Timedelta)

    start: when `first_lap` began.
    end:   when the leader (the first car) finished the last of those laps.
    """
    start = laps[laps["LapNumber"] == first_lap]["LapStartTime"].min()
    end = laps[laps["LapNumber"] == first_lap + lap_count - 1]["Time"].min()
    return (start, end)


def on_track_positions(session, number: str) -> pd.DataFrame:
    """A driver's position samples, without the (0, 0) placeholders sent when there's no fix."""
    pos = session.pos_data[number]
    return pos[(pos["X"] != 0) | (pos["Y"] != 0)]


def position_at(pos: pd.DataFrame, time: pd.Timedelta) -> np.ndarray:
    nearest = (pos["SessionTime"] - time).abs().idxmin()
    return np.array([pos.at[nearest, "X"], pos.at[nearest, "Y"]], dtype=float)


def timing_line(session) -> np.ndarray | None:
    """Where the timing line is: the median spot cars are at the moment their lap ends.

    Sector timestamps are on the position data's clock, so no offset is needed. This is often
    not where the grid is: at Shanghai the pole slot is 10% of a lap past the line. Laps into
    the pits end at the pit lane's timing line, so they're left out. None if too few laps have
    position data to tell (Monaco 2026)."""
    spots = []
    for number in session.drivers:
        pos = on_track_positions(session, number)
        if len(pos) < 2:
            continue
        seconds = pos["SessionTime"].dt.total_seconds().to_numpy()
        laps = session.laps.pick_drivers(number)
        for lap_end in laps[laps["PitInTime"].isna()]["Sector3SessionTime"].dropna():
            spots.append([
                np.interp(lap_end.total_seconds(), seconds, pos["X"].to_numpy(dtype=float)),
                np.interp(lap_end.total_seconds(), seconds, pos["Y"].to_numpy(dtype=float)),
            ])
    if len(spots) < MIN_TIMING_LINE_SPOTS:
        return None
    return np.median(np.array(spots), axis=0)


def marshal_sector_starts(session, outline: list[list[int]]) -> list[list[int]] | None:
    """Where each marshal sector (flag zone) is, in order, from FastF1's circuit info; race control
    names yellow flags by these. None for circuits FastF1 has no info for (Sepang, Madrid), or if
    the markers don't sit beside the traced track."""
    try:
        markers = session.get_circuit_info().marshal_sectors.sort_values("Number")
    except Exception:  # FastF1 raises several kinds of error when a circuit has no info
        return None
    points = markers[["X", "Y"]].to_numpy(dtype=float)
    distance, _ = cKDTree(np.array(outline)).query(points)
    if len(points) < 2 or np.median(distance) > MAX_MARSHAL_MARKER_DISTANCE:
        return None
    return points.round().astype(int).tolist()


def grid_start_line(session, lights_out: pd.Timedelta, location: str, year: int) -> np.ndarray:
    """Where the front of the grid sat at lights out: the pole-sitter's position, or, if its feed
    had no reading then, the next car on the grid that did. A reading more than
    GRID_READING_SECONDS from lights out is from a car already moving, so it doesn't count. If the
    front-row cars all report one identical point, the feed was frozen (Shanghai 2026), so the
    same track's start line from an earlier season is used."""
    order = session.results.sort_values("GridPosition")
    readings = []
    for number in [str(n) for n, grid in zip(order.index, order["GridPosition"]) if grid > 0]:
        pos = on_track_positions(session, number)
        if pos.empty:
            continue
        nearest = (pos["SessionTime"] - lights_out).abs().idxmin()
        if abs((pos.at[nearest, "SessionTime"] - lights_out).total_seconds()) <= GRID_READING_SECONDS:
            readings.append((float(pos.at[nearest, "X"]), float(pos.at[nearest, "Y"])))
        if len(readings) == FRONT_ROW_READINGS:
            break
    if len(readings) == 1 or len(set(readings)) > 1:
        return np.array(readings[0], dtype=float)
    earlier = earlier_track_value(location, year, lambda track: track.get("startLine"))
    if earlier is not None:
        return np.array(earlier, dtype=float)
    return position_at(on_track_positions(session, pole_sitter(session)), lights_out)


# Readings from this many of the front cars are compared to spot a frozen feed.
FRONT_ROW_READINGS = 2
# A grid position reading this far from lights out is from a car already moving.
GRID_READING_SECONDS = 2


def pole_sitter(session) -> str:
    # A pole-sitter who never started has no launch to find (Leclerc, Monaco 2021): the next car does.
    drove = session.results.index.isin(session.laps["DriverNumber"].unique())
    starters = session.results[(session.results["GridPosition"] > 0) & drove]
    return starters.sort_values("GridPosition").index[0]


def find_lights_out(session, pole_number: str) -> pd.Timedelta:
    """The start: the pole-sitter's last launch, after standing still for between MIN_GRID_STOP
    and MAX_GRID_STOP, before its first lap at racing pace.

    Cars wait on the grid for about a minute before lights out. Longer stands are something
    else: the garage, the grid procedure before the formation lap, or a red-flag stoppage in the
    pit lane (Zandvoort 2026, restarted from the pit lane after lap 2). At Sepang 2026 the
    formation laps broke down behind the safety car and the standing start came after two slow
    laps, which is why it's the last launch before a racing lap rather than the first.
    """
    car = session.car_data[pole_number]
    launches = []
    stop_began = None
    for time, speed in zip(car["SessionTime"], car["Speed"]):
        if speed < 1 and stop_began is None:
            stop_began = time
        elif speed >= 1 and stop_began is not None:
            if MIN_GRID_STOP <= time - stop_began <= MAX_GRID_STOP:
                launches.append(time)
            stop_began = None

    # The pole-sitter's first lap at racing pace ends on the position clock at its sector 3 time.
    laps = session.laps.pick_drivers(pole_number).dropna(subset=["LapTime", "Sector3SessionTime"])
    racing_pace = laps["LapTime"].median() * RACING_PACE_SHARE
    first_racing_lap_end = laps[laps["LapTime"] <= racing_pace]["Sector3SessionTime"].min()
    before = [time for time in launches if time < first_racing_lap_end]
    return before[-1] if before else launches[0]


def timing_offset(session, finish_line: np.ndarray) -> pd.Timedelta:
    """How far the position data runs behind lap timing.

    For every lap end in the timing, find when that car's position data passes the
    finish line; the offset is the median difference.
    """
    offsets = []
    for number in session.drivers:
        pos = on_track_positions(session, number)
        seconds = pos["SessionTime"].dt.total_seconds().to_numpy()
        distance = np.hypot(pos["X"].to_numpy() - finish_line[0], pos["Y"].to_numpy() - finish_line[1])
        for lap_end in session.laps.pick_drivers(number)["Time"].dropna():
            near = np.abs(seconds - lap_end.total_seconds() - 20) < 40
            if near.sum() < 5:
                continue
            closest = np.argmin(distance[near])
            if distance[near][closest] < 300:  # within 30 m, i.e. on track rather than in the pits
                offsets.append(seconds[near][closest] - lap_end.total_seconds())
    if not offsets:
        print("No lap ends could be matched to position data; leaving lap timing unshifted")
        return pd.Timedelta(0)
    return pd.Timedelta(seconds=float(np.median(offsets)))


def aligned_laps(
    session, offset: pd.Timedelta, lights_out: pd.Timedelta, pole_number: str
) -> tuple[pd.DataFrame, int]:
    """Lap timing moved onto the position data's clock; returns (laps, first racing lap).

    The first racing lap is the one the pole-sitter is on just after lights out; every
    driver's copy of it starts at lights out. Only lap start / end times are shifted: pit
    times and sector timestamps are already on the position clock (checked: lap start +
    offset + official sector 1 time lands within 0.4 s of Sector1SessionTime).
    """
    laps = pd.DataFrame(session.laps)
    for column in ("LapStartTime", "Time"):
        laps[column] = laps[column] + offset
    # A lap ends when its sector 3 ends, which is already on the position clock; some cars' lap
    # times are off (Leclerc's at Sepang 2026 are 19.6 s late, so he looked two places lower).
    # Each lap then starts where the car's previous lap ended.
    laps["Time"] = laps["Sector3SessionTime"].fillna(laps["Time"])
    laps = laps.sort_values(["DriverNumber", "LapNumber"])
    previous_end = laps.groupby("DriverNumber")["Time"].shift()
    laps["LapStartTime"] = previous_end.fillna(laps["LapStartTime"])
    # Position at the end of each lap: the order cars crossed the line on that lap.
    official = laps["Position"].copy()
    laps["Position"] = laps.groupby("LapNumber")["Time"].rank(method="first")
    both = official.notna() & laps["Position"].notna()
    print(f"Lap positions recomputed from crossing order: {(official[both] == laps['Position'][both]).mean():.1%} unchanged")
    just_after = lights_out + pd.Timedelta(seconds=5)
    pole_laps = laps[laps["DriverNumber"] == pole_number]
    first_lap = int(pole_laps[pole_laps["Time"] > just_after]["LapNumber"].min())
    laps.loc[laps["LapNumber"] == first_lap, "LapStartTime"] = lights_out
    return laps, first_lap


def pit_stops(laps: pd.DataFrame) -> list[tuple[pd.Timedelta, pd.Timedelta]]:
    """One driver's (pit lane entry, pit lane exit) times, oldest first."""
    entries = sorted(laps["PitInTime"].dropna())
    exits = sorted(laps["PitOutTime"].dropna())
    stops = []
    for entry in entries:
        exit_time = next((e for e in exits if entry < e <= entry + MAX_PIT_STOP), None)
        if exit_time is not None:
            stops.append((entry, exit_time))
    return stops


def nearest_index(outline: np.ndarray, point: np.ndarray) -> int:
    return int(np.argmin(((outline - point) ** 2).sum(axis=1)))


MIN_OUTLINE_SAMPLES_PER_SECOND = 2  # position data arrives ~4 times a second; less means gaps
MAX_OUTLINE_GAP = pd.Timedelta(seconds=1.5)  # no holes in the lap the track is traced from
MAX_OUTLINE_STEP = 1500  # 150 m between samples means the position jumped (1/10 m units)
MAX_STILL_SHARE = 0.2  # more repeated positions than this means the position froze


def clean_trace(lap_pos: pd.DataFrame, lap_seconds: float) -> bool:
    """Whether a lap's position samples trace the track cleanly: enough of them, no time
    gaps, no frozen stretches and no sudden jumps."""
    if len(lap_pos) < lap_seconds * MIN_OUTLINE_SAMPLES_PER_SECOND:
        return False
    if lap_pos["SessionTime"].diff().max() > MAX_OUTLINE_GAP:
        return False
    steps = np.hypot(lap_pos["X"].diff().to_numpy()[1:], lap_pos["Y"].diff().to_numpy()[1:])
    return steps.max() <= MAX_OUTLINE_STEP and (steps == 0).mean() <= MAX_STILL_SHARE


def with_point_on_track(points: np.ndarray, target: np.ndarray) -> np.ndarray:
    """The closed outline with a new point inserted where `target` projects onto it, rolled so
    that point comes first. Used to put the finish line exactly on the timing line rather than
    at the nearest sample (which can be tens of metres away on a fast straight).

    `points` may carry extra columns after X and Y (e.g. height); they're interpolated too."""
    best = (np.inf, 0, points[0])
    for i in range(len(points)):
        a, b = points[i], points[(i + 1) % len(points)]
        segment = b[:2] - a[:2]
        t = np.clip(np.dot(target - a[:2], segment) / (np.dot(segment, segment) or 1), 0, 1)
        projected = a + t * (b - a)
        distance = np.linalg.norm(target - projected[:2])
        if distance < best[0]:
            best = (distance, i, projected)
    _, index, projected = best
    inserted = np.insert(points, index + 1, projected, axis=0)
    return np.roll(inserted, -(index + 1), axis=0)


def track_outline(
    session, laps: pd.DataFrame, finish_line: np.ndarray
) -> tuple[list[list[int]], list[list[int]], list[int]]:
    """Trace the track from the fastest lap that has complete position data; return
    (outline, sector_lines, heights). Heights (Z, in 1/10 m) show which road is on top where
    the track crosses itself, like Suzuka's bridge.

    Usually that's the winner's fastest lap, but position data has gaps for some drivers
    (Monaco 2026's winner has none for most of the race), so laps are tried fastest first.
    The outline starts at the finish line, and sector_lines holds the three outline points
    where sectors 1, 2 and 3 begin.
    """
    for _, lap in laps.dropna(subset=["LapTime"]).sort_values("LapTime").iterrows():
        pos = on_track_positions(session, lap["DriverNumber"])
        lap_pos = pos[(pos["SessionTime"] >= lap["LapStartTime"]) & (pos["SessionTime"] < lap["Time"])]
        if clean_trace(lap_pos, lap["LapTime"].total_seconds()):
            break
    else:
        raise ValueError("no lap has complete position data to trace the track from")
    with_height = with_point_on_track(lap_pos[["X", "Y", "Z"]].to_numpy(dtype=float), finish_line)
    points, heights = with_height[:, :2], with_height[:, 2]

    sector_points = [points[0]]
    for boundary in (lap["Sector1SessionTime"], lap["Sector2SessionTime"]):
        sector_points.append(points[nearest_index(points, position_at(lap_pos, boundary))])
    return points.astype(int).tolist(), np.array(sector_points).astype(int).tolist(), heights.astype(int).tolist()


def pit_road_times(
    pos: pd.DataFrame, track: cKDTree, entry: pd.Timedelta, exit_time: pd.Timedelta
) -> tuple[pd.Timedelta, pd.Timedelta]:
    """Widen official pit lane times to when the car actually leaves and rejoins the track.

    The timing lines sit inside the pit lane, so a car is already on the pit road (off the
    racing line) a few seconds before its official entry time and after its exit time.
    """
    nearby = pos[(pos["SessionTime"] >= entry - PIT_ROAD_SEARCH) & (pos["SessionTime"] <= exit_time + PIT_ROAD_SEARCH)]
    if nearby.empty:
        return entry, exit_time
    distance, _ = track.query(nearby[["X", "Y"]].to_numpy(dtype=float))
    times = nearby["SessionTime"].to_numpy()
    off_track = distance > PIT_ROAD_DISTANCE
    first = int(np.searchsorted(times, entry.to_timedelta64()))
    last = int(np.searchsorted(times, exit_time.to_timedelta64())) - 1
    while first > 0 and off_track[first - 1]:
        first -= 1
    while last < len(times) - 1 and off_track[last + 1]:
        last += 1
    return pd.Timedelta(min(times[first], entry.to_timedelta64())), pd.Timedelta(max(times[last], exit_time.to_timedelta64()))


def earlier_track_value(location: str, year: int, pick):
    """`pick(track)` from the newest earlier season exported for the same track, for a race whose
    own data froze (Shanghai 2026's pit lane and grid). FastF1 uses the same coordinates for a
    circuit from year to year (Shanghai's outlines match within about 6 m)."""
    for path in sorted(Path("public/data").glob("*-round-*.json"), reverse=True):
        if int(path.name[:4]) >= year:
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("location") == location and (value := pick(data["track"])):
            return value
    return None


def earlier_pit_lane(location: str, year: int) -> list[list[int]]:
    """The pit lane exported for the same track in the newest earlier season (see earlier_track_value)."""
    lane = earlier_track_value(location, year, lambda track: track.get("pitLane") if len(track.get("pitLane", [])) >= MIN_PIT_LANE_POINTS else None)
    return lane or []


# A traced pit lane shorter than this from end to end (in 1/10 m) is a frozen feed, not a pit lane.
MIN_PIT_LANE_EXTENT = 2000
# ...and one with fewer distinct points than this froze part of the way.
MIN_PIT_LANE_POINTS = 20


def pit_lane_outline(session, lights_out: pd.Timedelta, track: cKDTree) -> list[list[int]]:
    """Trace the pit road from the first ordinary pit stop of the race (after the start chaos)
    whose position feed kept moving: a feed that froze during the stop gives one repeated point
    (Shanghai and Budapest 2026), so that trace is skipped for the next stop."""
    # Ordinary stops after the start chaos first; failing those, any stop that wasn't a long one.
    stops = [
        (number, entry, exit_time)
        for number in session.drivers
        for entry, exit_time in pit_stops(session.laps.pick_drivers(number))
        if exit_time - entry < pd.Timedelta(seconds=60)
    ]
    stops.sort(key=lambda stop: (stop[1] <= lights_out + pd.Timedelta(minutes=10), stop[2] - stop[1] >= pd.Timedelta(seconds=45)))
    for number, entry, exit_time in stops:
        pos = on_track_positions(session, number)
        road_entry, road_exit = pit_road_times(pos, track, entry, exit_time)
        lane = pos[(pos["SessionTime"] >= road_entry) & (pos["SessionTime"] <= road_exit)][["X", "Y"]].to_numpy()
        moving = len(np.unique(lane, axis=0)) >= MIN_PIT_LANE_POINTS
        if moving and np.hypot(*(lane.max(axis=0) - lane.min(axis=0))) >= MIN_PIT_LANE_EXTENT:
            return lane.astype(int).tolist()
    return []


def track_status_changes(session, start: pd.Timedelta, end: pd.Timedelta) -> list[dict]:
    """Flag / safety car status changes in the window, plus the status in force at its start."""
    status = session.track_status
    before = status[status["Time"] <= start].tail(1)
    during = status[(status["Time"] > start) & (status["Time"] < end)]
    changes = []
    for _, row in pd.concat([before, during]).iterrows():
        changes.append({
            "start": max(round((row["Time"] - start).total_seconds(), 2), 0.0),
            "status": TRACK_STATUS.get(str(row["Status"]), "GREEN"),
        })
    return changes or [{"start": 0.0, "status": "GREEN"}]


def race_control(session, start: pd.Timedelta, end: pd.Timedelta) -> list[dict]:
    """Sector flags and Overtake enabled / disabled messages (from the whole session up to
    `end`, so the state at the start is known), plus Safety Car / VSC, penalty / steward and
    incident messages inside the window, in seconds into the replay."""
    messages = []
    for _, row in session.race_control_messages.iterrows():
        time = row["Time"] - session.t0_date
        if time >= end:
            continue
        seconds = round((time - start).total_seconds(), 2)
        text = str(row["Message"])
        if row["Category"] == "Flag" and row["Scope"] == "Sector" and pd.notna(row["Sector"]):
            messages.append({"time": seconds, "kind": "flag", "flag": row["Flag"], "sector": int(row["Sector"])})
        elif slippery := SLIPPERY_SECTOR.search(text):
            # From the whole session (like flags): wet or oily patches, cleared with the sector's flag.
            messages.append({"time": seconds, "kind": "slippery", "sector": int(slippery.group(1))})
            if time >= start:
                messages.append({"time": seconds, "kind": "incident", "message": text})
        elif time >= start and "RAIN" in text:
            messages.append({"time": seconds, "kind": "weather", "message": text})
        elif text in ("OVERTAKE ENABLED", "OVERTAKE DISABLED"):
            # From the whole session, so the state in force at the start is known.
            messages.append({"time": seconds, "kind": "overtake", "enabled": text == "OVERTAKE ENABLED"})
        elif time >= start and row["Category"] == "SafetyCar":
            # "SAFETY CAR DEPLOYED", "SAFETY CAR IN THIS LAP", "VSC DEPLOYED", "VSC ENDING".
            messages.append({"time": seconds, "kind": "safetyCar", "message": text})
        elif time >= start and any(word in text for word in PENALTY_WORDS):
            messages.append({"time": seconds, "kind": "penalty", "message": text})
        elif time >= start and any(word in text for word in INCIDENT_WORDS):
            messages.append({"time": seconds, "kind": "incident", "message": text})
    return messages


def weather_samples(session, start: pd.Timedelta, end: pd.Timedelta) -> list[dict]:
    """The official weather (about once a minute) in the window, plus the reading in force at its
    start: whether it's raining, and air / track temperature, humidity and wind."""
    weather = session.weather_data
    before = weather[weather["Time"] <= start].tail(1)
    during = weather[(weather["Time"] > start) & (weather["Time"] < end)]
    return [
        {
            "time": max(round((row["Time"] - start).total_seconds(), 1), 0.0),
            "rain": bool(row["Rainfall"]),
            "airTemp": round(float(row["AirTemp"]), 1),
            "trackTemp": round(float(row["TrackTemp"]), 1),
            "humidity": round(float(row["Humidity"])),
            "windSpeed": round(float(row["WindSpeed"]), 1),
        }
        for _, row in pd.concat([before, during]).iterrows()
    ]


def time_in_box(session, number: str, entry: pd.Timedelta, exit_time: pd.Timedelta) -> tuple[pd.Timedelta, pd.Timedelta] | None:
    """When the car stopped in its pit box and left it: the longest run of zero speed in the stop."""
    car = session.car_data[number]
    stop = car[(car["SessionTime"] >= entry) & (car["SessionTime"] <= exit_time)]
    longest = None
    stopped_since = None
    for time, speed in zip(stop["SessionTime"], stop["Speed"]):
        if speed < 1 and stopped_since is None:
            stopped_since = time
        elif speed >= 1 and stopped_since is not None:
            if longest is None or time - stopped_since > longest[1] - longest[0]:
                longest = (stopped_since, time)
            stopped_since = None
    return longest


POST_RACE_PENALTIES = (5, 10, 20, 30)  # seconds added after the race (FIA B1.9.6d)


def post_race_penalty(session, number: str, official_gap: float | None) -> int:
    """Seconds of time penalty added after the race: the official gap minus the gap when the
    car actually crossed the line. Only clean 5 / 10 / 20 / 30 s amounts count, so a glitch
    in the timing feed isn't mistaken for a penalty."""
    if official_gap is None:
        return 0
    last_lap = session.laps[session.laps["LapNumber"] == session.laps["LapNumber"].max()]
    crossed = last_lap[last_lap["DriverNumber"] == number]["Time"]
    if crossed.empty or pd.isna(crossed.iloc[0]):
        return 0
    road_gap = (crossed.iloc[0] - last_lap["Time"].min()).total_seconds()
    difference = official_gap - road_gap
    return next((penalty for penalty in POST_RACE_PENALTIES if abs(difference - penalty) < 0.5), 0)


def sector_count(session) -> int:
    """The highest marshal sector race control mentioned, or 0 if it mentioned none (Monaco 2021)."""
    highest = session.race_control_messages["Sector"].max()
    return int(highest) if pd.notna(highest) else 0


def race_results(session, qualifying) -> list[dict]:
    """The official classification, with official points and what F1 Fantasy scoring needs:
    grid and qualifying positions, whether a qualifying time was set, and the fastest lap."""
    fastest = session.laps.pick_fastest()
    winner_time = session.results["Time"].iloc[0]
    rows = []
    for number, row in session.results.iterrows():
        quali = qualifying.results.loc[number] if number in qualifying.results.index else None
        classified = str(row["ClassifiedPosition"]).isdigit()
        if row["Status"] == "Finished":
            # The winner's Time is the race time; everyone else's is the gap to the winner.
            seconds = row["Time"].total_seconds()
            gap = None if row["Position"] == 1 else round(seconds, 3)
        else:
            gap = None
        rows.append({
            "number": number,
            "firstName": row["FirstName"],
            "lastName": row["LastName"],
            "team": row["TeamName"],
            # Older results can leave a car unplaced: it goes after the cars listed before it.
            "position": int(row["Position"]) if pd.notna(row["Position"]) else len(rows) + 1,
            "classified": classified,
            "status": row["Status"],
            "lapsCompleted": int(row["Laps"]) if pd.notna(row["Laps"]) else 0,
            "gapSeconds": gap,
            "timePenaltySeconds": post_race_penalty(session, number, gap),
            "raceTimeSeconds": round(winner_time.total_seconds(), 3) if row["Position"] == 1 else None,
            "points": float(row["Points"]),
            "gridPosition": int(row["GridPosition"]) if row["GridPosition"] > 0 else None,
            "qualifyingPosition": int(quali["Position"]) if quali is not None and pd.notna(quali["Position"]) else None,
            "qualifyingTimeSet": bool(quali is not None and pd.notna(quali["Q1"])),
            "fastestLap": number == fastest["DriverNumber"],
        })
    return rows


def driver_laps(laps: pd.DataFrame, start: pd.Timedelta, end: pd.Timedelta) -> list[dict]:
    """One driver's laps that begin before `end`: start and end times (seconds into the replay),
    tyre compound, laps the tyre has done, and the official position at the end of the lap."""
    started = laps[laps["LapStartTime"] < end].sort_values("LapNumber")
    return [
        {
            "lap": int(lap["LapNumber"]),
            "start": round((lap["LapStartTime"] - start).total_seconds(), 2),
            # FastF1 sometimes has no compound, written as NaN or the text "None".
            "compound": lap["Compound"] if lap["Compound"] in KNOWN_COMPOUNDS else "UNKNOWN",
            "tyreLaps": int(lap["TyreLife"]) if pd.notna(lap["TyreLife"]) else None,
            "end": round((lap["Time"] - start).total_seconds(), 2) if pd.notna(lap["Time"]) else None,
            "position": int(lap["Position"]) if pd.notna(lap["Position"]) else None,
        }
        for _, lap in started.iterrows()
    ]


FROZEN_SPEED_KMH = 30  # position repeating while the car does more than this = frozen feed


def outline_fractions(outline: np.ndarray) -> np.ndarray:
    """How far round the lap each outline point is, 0 at the finish line, by distance."""
    steps = np.linalg.norm(np.diff(np.vstack([outline, outline[:1]]), axis=0), axis=1)
    return np.concatenate([[0], np.cumsum(steps)])[:-1] / steps.sum()


def point_at_fraction(outline: np.ndarray, fractions: np.ndarray, fraction: float) -> np.ndarray:
    """The point `fraction` of the way round the lap, between outline points."""
    closed = np.vstack([outline, outline[:1]])
    along = np.concatenate([fractions, [1.0]])
    return np.array([np.interp(fraction % 1, along, closed[:, 0]), np.interp(fraction % 1, along, closed[:, 1])])


def timing_fractions(
    car: pd.DataFrame,
    laps: pd.DataFrame,
    frame_times: np.ndarray,
    sector_fractions: list[float],
    first_lap: int,
    lap_metres: float,
) -> np.ndarray:
    """Where a car is around the lap at each frame by its own timing: its speed trace added up
    into distance, pinned to the moments it crossed the line and the sector boundaries. Those
    come from sector timestamps, which are on the position clock (lap start / end times can be
    off: Leclerc's at Sepang are ~24 s late). NaN where timing doesn't say: unfinished laps,
    pit laps, and the first racing lap (it starts from the grid, not the line)."""
    result = np.full(len(frame_times), np.nan)
    if car.empty:
        return result
    car_seconds = car["SessionTime"].dt.total_seconds().to_numpy()
    speed = car["Speed"].to_numpy(dtype=float) / 3.6
    distance = np.concatenate([[0], np.cumsum((speed[1:] + speed[:-1]) / 2 * np.diff(car_seconds))])
    previous_line = None
    for _, lap in laps.sort_values("LapNumber").iterrows():
        crossed_line_before, previous_line = previous_line, lap["Sector3SessionTime"]
        if lap["LapNumber"] <= first_lap or pd.isna(lap["LapTime"]):
            continue
        if pd.notna(lap["PitInTime"]) or pd.notna(lap["PitOutTime"]):
            continue
        lap_start = crossed_line_before if pd.notna(crossed_line_before) else lap["LapStartTime"]
        lap_end = lap["Sector3SessionTime"] if pd.notna(lap["Sector3SessionTime"]) else lap["Time"]
        anchors = [(lap_start, 0.0), (lap["Sector1SessionTime"], sector_fractions[1]),
                   (lap["Sector2SessionTime"], sector_fractions[2]), (lap_end, 1.0)]
        anchors = [(time.total_seconds(), fraction) for time, fraction in anchors if pd.notna(time)]
        for (t0, f0), (t1, f1) in zip(anchors, anchors[1:]):
            if t1 <= t0:
                continue
            d0, d1 = np.interp([t0, t1], car_seconds, distance)
            frames = (frame_times >= t0) & (frame_times < t1)
            if abs((d1 - d0) / ((f1 - f0) * lap_metres) - 1) > MAX_SPEED_DISTANCE_ERROR:
                result[frames] = f0 + (f1 - f0) * (frame_times[frames] - t0) / (t1 - t0)
            else:
                result[frames] = f0 + (f1 - f0) * (np.interp(frame_times[frames], car_seconds, distance) - d0) / (d1 - d0)
    return result


def correct_with_timing(
    x: list[int | None],
    y: list[int | None],
    by_timing: np.ndarray,
    laps: pd.DataFrame,
    frame_times: np.ndarray,
    outline: np.ndarray,
    fractions: np.ndarray,
) -> int:
    """Lap by lap, put the car where its timing says on frames whose position disagrees with it
    by more than TIMING_DISAGREEMENT_LAPS, or that have no position at all. If the lap's positions
    sit a steady distance from timing, that's the timing clock (not the feed) being off, so frames
    are compared after that shift and filled with it. Returns how many frames changed."""
    track = cKDTree(outline)
    changed = 0
    for _, lap in laps.iterrows():
        if pd.isna(lap["LapStartTime"]) or pd.isna(lap["Time"]):
            continue
        frames = np.flatnonzero(
            (frame_times >= lap["LapStartTime"].total_seconds()) & (frame_times < lap["Time"].total_seconds())
            & ~np.isnan(by_timing)
        )
        seen = [frame for frame in frames if x[frame] is not None]
        if not len(frames):
            continue
        offsets = np.zeros(0)
        if seen:
            _, indexes = track.query(np.array([[x[frame], y[frame]] for frame in seen], dtype=float))
            offsets = (fractions[indexes] - by_timing[seen] + 0.5) % 1 - 0.5
        steady = len(offsets) > 0 and np.median(np.abs(offsets - np.median(offsets))) < STEADY_OFFSET_SPREAD_LAPS
        shift = float(np.median(offsets)) if steady else 0.0
        disagrees = dict(zip(seen, np.abs(offsets - shift) > TIMING_DISAGREEMENT_LAPS))
        for frame in frames:
            if x[frame] is not None and not disagrees[frame]:
                continue
            x[frame], y[frame] = (int(round(v)) for v in point_at_fraction(outline, fractions, by_timing[frame] + shift))
            changed += 1
    return changed


def drop_frozen(pos: pd.DataFrame, car: pd.DataFrame) -> pd.DataFrame:
    """Drop position samples that repeat the previous one while the car's own speed says it is
    moving: the position feed sometimes freezes for seconds (Hungary 2026), which would
    otherwise look like a car stopped on track. A car that really stopped has ~0 speed."""
    if pos.empty or car.empty:
        return pos
    repeated = (pos["X"].diff() == 0) & (pos["Y"].diff() == 0)
    speed = np.interp(
        pos["SessionTime"].dt.total_seconds().to_numpy(),
        car["SessionTime"].dt.total_seconds().to_numpy(),
        car["Speed"].to_numpy(dtype=float),
    )
    return pos[~(repeated.to_numpy() & (speed > FROZEN_SPEED_KMH))]


def resample_positions(
    pos: pd.DataFrame, frame_times: np.ndarray, outline: list[list[int]]
) -> tuple[list[int | None], list[int | None]]:
    """X/Y at every frame time. Samples far from the track are bad fixes and are dropped;
    frames with no good sample nearby are None so the car is hidden, not drawn somewhere wrong."""
    points = pos[["X", "Y"]].to_numpy(dtype=float)
    if len(points) == 0:
        return [None] * len(frame_times), [None] * len(frame_times)
    distance_from_track, _ = cKDTree(np.array(outline)).query(points)
    good = pos[distance_from_track < MAX_DISTANCE_FROM_TRACK]
    seconds = good["SessionTime"].dt.total_seconds().to_numpy()
    if len(seconds) < 2:
        # No usable position data (e.g. a car that never left the garage): hide it throughout.
        return [None] * len(frame_times), [None] * len(frame_times)

    after = np.clip(np.searchsorted(seconds, frame_times), 1, len(seconds) - 1)
    nearest_sample_gap = np.minimum(np.abs(frame_times - seconds[after - 1]), np.abs(seconds[after] - frame_times))
    has_fix = nearest_sample_gap <= MAX_SECONDS_WITHOUT_FIX

    def resample(column: str) -> list[int | None]:
        values = np.interp(frame_times, seconds, good[column]).round().astype(int)
        return [int(value) if fix else None for value, fix in zip(values, has_fix)]

    return resample("X"), resample("Y")


def pit_stop_entry(
    session, number: str, pos: pd.DataFrame, track: cKDTree, entry: pd.Timedelta, exit_time: pd.Timedelta, start: pd.Timedelta
) -> dict:
    """A pit stop for the JSON: when the car is on the pit road, the official pit lane time,
    and when it stopped in and left its pit box (the stationary time is the difference)."""
    road_entry, road_exit = pit_road_times(pos, track, entry, exit_time)
    box = time_in_box(session, number, entry, exit_time)

    def seconds(time: pd.Timedelta) -> float:
        return round((time - start).total_seconds(), 2)

    return {
        "entry": seconds(road_entry),
        "exit": seconds(road_exit),
        "laneTime": round((exit_time - entry).total_seconds(), 1),
        "boxIn": seconds(box[0]) if box else None,
        "boxOut": seconds(box[1]) if box else None,
    }


def driver_data(
    session,
    laps: pd.DataFrame,
    frame_times: np.ndarray,
    start: pd.Timedelta,
    end: pd.Timedelta,
    lights_out: pd.Timedelta,
    outline: list[list[int]],
    sector_lines: list[list[int]],
    first_lap: int,
) -> list[dict]:
    """Every driver's identity, grid slot, laps, pit stops, and X/Y on the shared frame times."""
    track = cKDTree(np.array(outline))
    outline_array = np.array(outline, dtype=float)
    fractions = outline_fractions(outline_array)
    sector_fractions = [float(fractions[track.query(line)[1]]) for line in sector_lines]
    closed = np.vstack([outline_array, outline_array[:1]])
    lap_metres = float(np.linalg.norm(np.diff(closed, axis=0), axis=1).sum()) / 10  # outline is in 1/10 m
    drivers = []
    for number in session.drivers:
        info = session.get_driver(number)
        pos = drop_frozen(on_track_positions(session, number), session.car_data[number])
        stops = pit_stops(session.laps.pick_drivers(number))
        x, y = resample_positions(pos, frame_times, outline)
        measured_share = sum(value is not None for value in x) / len(x)
        driver_laps_timed = laps[laps["DriverNumber"] == number]
        by_timing = timing_fractions(
            session.car_data[number], driver_laps_timed, frame_times, sector_fractions, first_lap, lap_metres
        )
        changed = correct_with_timing(x, y, by_timing, driver_laps_timed, frame_times, outline_array, fractions)
        if changed:
            print(f"  {info['Abbreviation']}: {changed} frames placed from timing ({changed * FRAME_SECONDS:.0f} s)")
        drivers.append({
            "number": number,
            "code": info["Abbreviation"],
            "team": info["TeamName"],
            "color": fastf1.plotting.get_team_color(info["TeamName"], session),
            "gridPosition": int(info["GridPosition"]) if info["GridPosition"] > 0 else None,
            "pitLaneStart": any(entry <= lights_out <= exit_time for entry, exit_time in stops),
            "pitStops": [
                pit_stop_entry(session, number, pos, track, entry, exit_time, start)
                for entry, exit_time in stops
                if exit_time > start and entry < end
            ],
            "laps": driver_laps(laps[laps["DriverNumber"] == number], start, end),
            # Share of frames with a real position before any were filled from timing.
            "measuredShare": round(measured_share, 3),
            "x": x,
            "y": y,
        })
    return drivers


def output_path(year: int, round_number: int) -> Path:
    return DATA_DIR / f"{year}-round-{round_number:02d}.json"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("round", type=int, nargs="?", default=DEFAULT_ROUND, help="championship round to export")
    parser.add_argument("--year", type=int, default=DEFAULT_YEAR, help="season (FastF1 has positions from 2018)")
    parser.add_argument("--offline", action="store_true", help="read only the local FastF1 cache")
    arguments = parser.parse_args()
    year, round_number = arguments.year, arguments.round
    fastf1.Cache.enable_cache(".fastf1-cache")
    if arguments.offline:
        fastf1.Cache.offline_mode(True)
    session = fastf1.get_session(year, round_number, SESSION)
    session.load(laps=True, telemetry=True, weather=True, messages=True)
    qualifying = fastf1.get_session(year, round_number, "Q")
    qualifying.load(laps=False, telemetry=False, weather=False, messages=False)

    # Lap timing and car positions arrive on clocks that disagree. The finish line is found from
    # where cars are when their sector 3 time ends (on the position clock), and lap times are
    # shifted to match. The start is where the pole-sitter sat on the grid, which can be well
    # away from the finish line (Shanghai).
    pole_number = pole_sitter(session)
    lights_out = find_lights_out(session, pole_number)
    start_line = grid_start_line(session, lights_out, session.event["Location"], arguments.year)
    found_line = timing_line(session)
    finish_line = start_line if found_line is None else found_line
    offset = timing_offset(session, finish_line)
    laps, first_lap = aligned_laps(session, offset, lights_out, pole_number)
    print(f"Lights out at {lights_out} (lap {first_lap}), timing shifted by {offset.total_seconds():.2f} s")

    # Shortened races end before the scheduled distance (Spa 2021, Suzuka 2022).
    laps_run = int(laps["LapNumber"].max())
    lap_count = LAP_COUNT or min(int(session.total_laps), laps_run) - first_lap + 1
    race_start, finish = race_window(laps, first_lap, lap_count)
    start = pd.Timedelta(race_start) - pd.Timedelta(seconds=SECONDS_BEFORE_LIGHTS_OUT)
    end = pd.Timedelta(finish) + pd.Timedelta(seconds=SECONDS_AFTER_FINISH)
    frame_times = np.arange(start.total_seconds(), end.total_seconds(), FRAME_SECONDS)
    outline, sector_lines, heights = track_outline(session, laps, finish_line)

    replay = {
        "event": session.event["EventName"],
        "year": year,
        "round": round_number,
        "date": session.date.strftime("%Y-%m-%d"),
        "country": session.event["Country"],
        "location": session.event["Location"],
        "session": session.name,
        "firstLap": first_lap,
        "lapCount": lap_count,
        "raceFinish": round((pd.Timedelta(finish) - start).total_seconds(), 2),
        "totalLaps": int(session.total_laps),
        "lightsOut": SECONDS_BEFORE_LIGHTS_OUT,
        "frameSeconds": FRAME_SECONDS,
        "frameCount": len(frame_times),
        "track": {
            "outline": outline,
            "sectorLines": sector_lines,
            "heights": heights,
            "startLine": start_line.astype(int).tolist(),
            "pitLane": pit_lane_outline(session, lights_out, cKDTree(np.array(outline)))
            or earlier_pit_lane(session.event["Location"], arguments.year),
        },
        "trackStatus": track_status_changes(session, start, end),
        "marshalSectorCount": sector_count(session),
        "marshalSectors": marshal_sector_starts(session, outline),
        "raceControl": race_control(session, start, end),
        "weather": weather_samples(session, start, end),
        "results": race_results(session, qualifying),
        "drivers": driver_data(session, laps, frame_times, start, end, lights_out, outline, sector_lines, first_lap),
    }
    path = output_path(year, round_number)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(replay))
    print(f"Wrote {path}: {len(replay['drivers'])} drivers, {len(frame_times)} frames")
    # Official turn numbers go in their own file (public/data/turns/); a failure there keeps the export.
    subprocess.run(["node", "scripts/build_turns.mjs", path.name], check=False)


if __name__ == "__main__":
    main()
