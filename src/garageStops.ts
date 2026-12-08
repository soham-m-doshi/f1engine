// Long stops in the garage aren't always in the exported pit stops: Alonso sat at his garage for 15
// minutes at Melbourne 2026 (lap 13), then rejoined, and the app drew him as racing, stationary
// beside the pit lane. They're found from the readings and added as pit stops, so the tower, the
// pit lane panel and race control treat them like any other stop.
import { nearestOnPolyline, type DriverReplay, type Point, type Replay } from "./replayData";

/** A car standing still in the pit lane at least this long (seconds) is in its garage. */
const GARAGE_STOP_SECONDS = 30;
/** Moving less than this between readings (1/10 m) is standing still. */
const STILL_STEP = 5;
/** This many cars standing in the pit lane at once is a procedure (a restart queue), not a stop. */
const QUEUE_CARS = 3;
/** Red flags and the restart procedure after them (seconds after the flag ends) aren't searched. */
const AFTER_RED_FLAG_SECONDS = 600;

function distanceTo(line: Point[], point: Point, closed: boolean): number {
  const { index, t } = nearestOnPolyline(line, point, closed);
  const [ax, ay] = line[index];
  const [bx, by] = line[closed ? (index + 1) % line.length : Math.min(index + 1, line.length - 1)];
  return Math.hypot(point[0] - (ax + (bx - ax) * t), point[1] - (ay + (by - ay) * t));
}

/** Adds the long garage stops the exported pit stops miss (see top of file). */
export function addUnrecordedPitStops(replay: Replay): void {
  const { outline, pitLane } = replay.track;
  if (pitLane.length < 2) return;
  const fs = replay.frameSeconds;
  const inLane = (driver: DriverReplay, frame: number) => {
    const [x, y] = [driver.x[frame], driver.y[frame]];
    return x !== null && y !== null && distanceTo(pitLane, [x, y], false) < distanceTo(outline, [x, y], true);
  };
  const still = (driver: DriverReplay, frame: number) => {
    const [x, y, px, py] = [driver.x[frame], driver.y[frame], driver.x[frame - 1], driver.y[frame - 1]];
    return x !== null && y !== null && px !== null && py !== null && Math.hypot(x - px, y - py) < STILL_STEP;
  };
  const redFlags = replay.trackStatus.flatMap((change, i) =>
    change.status === "RED" ? [[change.start, (replay.trackStatus[i + 1]?.start ?? replay.raceFinish) + AFTER_RED_FLAG_SECONDS]] : [],
  );
  // Each car's stationary spells in the pit lane while the race runs.
  const spells = replay.drivers.map((driver) => {
    const lastLapEnd = Math.max(...driver.laps.filter((lap) => lap.end != null).map((lap) => lap.end!), 0);
    const found: [number, number][] = [];
    let start: number | null = null;
    for (let frame = Math.ceil(replay.lightsOut / fs) + 1; frame < driver.x.length; frame++) {
      const standing = still(driver, frame) && inLane(driver, frame);
      if (standing && start === null) start = frame;
      if (!standing && start !== null) {
        // Only while it's still racing: a stop after its last lap is its retirement.
        if ((frame - start) * fs >= GARAGE_STOP_SECONDS && frame * fs < lastLapEnd) found.push([start, frame]);
        start = null;
      }
    }
    return found;
  });
  replay.drivers.forEach((driver, index) => {
    for (const [from, to] of spells[index]) {
      const [boxIn, boxOut] = [from * fs, to * fs];
      if (redFlags.some(([start, end]) => start < boxOut && end > boxIn)) continue;
      if (driver.pitStops.some((stop) => stop.entry < boxOut && stop.exit > boxIn)) continue;
      const others = spells.filter((list, other) => other !== index && list.some(([a, b]) => a < to && b > from)).length;
      if (others + 1 >= QUEUE_CARS) continue;
      // The pit lane spell around it: back to where it turned off the track, on to where it rejoined.
      let entry = from;
      while (entry > 0 && (driver.x[entry - 1] === null || inLane(driver, entry - 1))) entry--;
      let exit = to;
      while (exit < driver.x.length - 1 && (driver.x[exit + 1] === null || inLane(driver, exit + 1))) exit++;
      driver.pitStops.push({ entry: entry * fs, exit: exit * fs, laneTime: (exit - entry) * fs, boxIn, boxOut });
    }
    driver.pitStops.sort((a, b) => a.entry - b.entry);
  });
}
