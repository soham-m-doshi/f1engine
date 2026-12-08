// Readings around the start that can't be real positions, cleared before anything uses them so
// smoothing places those cars from their progress instead.
import { lapFraction, nearestOnPolyline, type Point, type Replay } from "./replayData";

/** Readings this many cars share exactly at one moment are a feed placeholder, not real positions. */
const SHARED_PLACEHOLDER_CARS = 3;

/**
 * Clears frames where several cars report exactly the same point: the feed's placeholder when it
 * has no fix (Shanghai 2026 just after lights out). Smoothing then places those cars from their
 * progress instead of piling them on one spot. Only around the start, the one place it has been
 * seen (all 2024-2026 races: 6 readings, all Shanghai 2026), so a race loads faster.
 */
export function dropSharedPlaceholders(replay: Replay): void {
  const last = Math.min(Math.ceil((replay.lightsOut + START_CHECK_SECONDS) / replay.frameSeconds), replay.frameCount);
  for (let frame = 0; frame < last; frame++) {
    const counts = new Map<string, number>();
    for (const driver of replay.drivers) {
      if (driver.x[frame] !== null) counts.set(`${driver.x[frame]},${driver.y[frame]}`, (counts.get(`${driver.x[frame]},${driver.y[frame]}`) ?? 0) + 1);
    }
    for (const driver of replay.drivers) {
      if ((counts.get(`${driver.x[frame]},${driver.y[frame]}`) ?? 0) >= SHARED_PLACEHOLDER_CARS) {
        driver.x[frame] = null;
        driver.y[frame] = null;
      }
    }
  }
}

/** Around the start, readings are checked for this long after lights out (seconds). */
const START_CHECK_SECONDS = 120;
/** The hardest a car accelerates off the line (1/10 m per second squared, ~1.5 g). */
const START_ACCELERATION = 150;
/** The fastest a car covers ground off the line (1/10 m per second, ~340 km/h), plus slack. */
const START_TOP_SPEED = 950;
const START_SLACK = 300;
/** Further than this from the racing line around the start (1/10 m) is the pit lane, not the grid. */
const START_OFF_LINE = 150;
/** A car on the grid or in the pit lane is at most this far behind the start line (1/10 m). */
const GRID_DEPTH = 6000;

/**
 * Clears readings near the start that put a car further from the start line than it can be
 * (Shanghai 2026: both Cadillacs and Stroll read out in sector 2 at lights out, which put them
 * at the top of the tower). Smoothing then places them from their progress.
 */
export function dropImpossibleStartReadings(replay: Replay): void {
  const { outline, startLine } = replay.track;
  if (!startLine) return;
  const startFraction = lapFraction(outline, startLine);
  let lapLength = 0;
  outline.forEach(([x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length];
    lapLength += Math.hypot(nx - x, ny - y);
  });
  const last = Math.min(Math.ceil((replay.lightsOut + START_CHECK_SECONDS) / replay.frameSeconds), replay.frameCount);
  for (let frame = 0; frame < last; frame++) {
    const sinceLightsOut = Math.max(frame * replay.frameSeconds - replay.lightsOut, 0);
    // From a standstill: accelerating at most START_ACCELERATION, up to top speed.
    const allowedAhead =
      Math.min(0.5 * START_ACCELERATION * sinceLightsOut ** 2, sinceLightsOut * START_TOP_SPEED) + START_SLACK;
    for (const driver of replay.drivers) {
      const [x, y] = [driver.x[frame], driver.y[frame]];
      if (x === null || y === null) continue;
      const ahead = ((lapFraction(outline, [x, y]) - startFraction + 1) % 1) * lapLength;
      // Off the racing line at the start means the pit lane beside the grid, which projects onto
      // the track level with the front row (Lawson and Alonso at Monza 2026).
      if ((ahead > allowedAhead && lapLength - ahead > GRID_DEPTH) || distanceFrom(outline, [x, y], true) > START_OFF_LINE) {
        driver.x[frame] = null;
        driver.y[frame] = null;
      }
    }
  }
}

/** A pit-lane starter is standing at the pit exit at least this long before lights out (seconds). */
const PIT_EXIT_WAIT_SECONDS = 5;
/** A car this close to the drawn pit lane (1/10 m) is in it. */
const PIT_LANE_NEAR = 160;
/** Grid boxes are staggered ~4 m either side of the racing line; a car over 10 m off it isn't on the grid (1/10 m). */
const PIT_LANE_OFF_LINE = 100;
/** More cars than this read in the pit lane at lights out is a misread start. */
const MAX_PIT_LANE_STARTERS = 4;
/** A pit-lane starter has driven off once it is this far (1/10 m) from where it waited. */
const PIT_EXIT_MOVED = 200;

/** How far a point is from a line (the track outline, or the pit lane), in 1/10 m. */
function distanceFrom(line: Point[], point: Point, closed: boolean): number {
  const { index, t } = nearestOnPolyline(line, point, closed);
  const [ax, ay] = line[index];
  const [bx, by] = line[closed ? (index + 1) % line.length : Math.min(index + 1, line.length - 1)];
  return Math.hypot(point[0] - (ax + (bx - ax) * t), point[1] - (ay + (by - ay) * t));
}

/**
 * When the last car from the main grid has passed the pit exit (seconds), from its readings; the
 * lights-out time if that can't be told. `pitLaneStarters` are the car numbers left out.
 */
function gridPassesPitExit(replay: Replay, pitLaneStarters: string[]): number {
  const { outline, pitLane } = replay.track;
  const exit = lapFraction(outline, pitLane[pitLane.length - 1]);
  const lightsOutFrame = Math.round(replay.lightsOut / replay.frameSeconds);
  const last = Math.min(Math.ceil((replay.lightsOut + START_CHECK_SECONDS) / replay.frameSeconds), replay.frameCount);
  let latest = replay.lightsOut;
  for (const driver of replay.drivers) {
    if (pitLaneStarters.includes(driver.number) || driver.pitLaneStart || driver.gridPosition === null) continue;
    for (let frame = lightsOutFrame; frame < last; frame++) {
      const [x, y] = [driver.x[frame], driver.y[frame]];
      if (x === null || y === null) continue;
      // Just past the exit (within a tenth of a lap), so a car still on the grid behind the line
      // (reading near 1) doesn't count.
      const past = (lapFraction(outline, [x, y]) - exit + 1) % 1;
      if (past < 0.1) {
        latest = Math.max(latest, frame * replay.frameSeconds);
        break;
      }
    }
  }
  return latest;
}

/**
 * Marks cars sitting in the pit lane at lights out as pit-lane starters, with a pit-lane spell
 * until they drive off, and never before the whole grid has passed the pit exit. The timing data
 * doesn't always flag them (Lawson and Alonso at Monza 2026), which left them drawn on the grid.
 * Run before dropImpossibleStartReadings, which clears those pit-lane readings.
 */
export function markPitLaneStarters(replay: Replay): void {
  const { outline, pitLane } = replay.track;
  if (pitLane.length < 2) return;
  const lightsOutFrame = Math.min(Math.round(replay.lightsOut / replay.frameSeconds), replay.frameCount - 1);
  const last = Math.min(Math.ceil((replay.lightsOut + START_CHECK_SECONDS) / replay.frameSeconds), replay.frameCount);
  const found: { driver: (typeof replay.drivers)[number]; exit: number }[] = [];
  for (const driver of replay.drivers) {
    if (driver.pitStops.some((stop) => stop.entry <= replay.lightsOut && stop.exit > replay.lightsOut)) continue;
    const [x, y] = [driver.x[lightsOutFrame], driver.y[lightsOutFrame]];
    if (x === null || y === null) continue;
    // In the pit lane: off the racing line, and near the drawn pit lane. That lane may be borrowed
    // from another season, so it's only roughly where the car is (Pérez, Budapest 2026: 15 m away).
    if (distanceFrom(outline, [x, y], true) <= PIT_LANE_OFF_LINE || distanceFrom(pitLane, [x, y], false) > PIT_LANE_NEAR) continue;
    // Waiting at the pit exit: standing still before lights out (not rolling behind the Safety Car).
    const waitFrame = Math.max(lightsOutFrame - Math.round(PIT_EXIT_WAIT_SECONDS / replay.frameSeconds), 0);
    const [wx, wy] = [driver.x[waitFrame], driver.y[waitFrame]];
    if (wx === null || wy === null || Math.hypot(wx - x, wy - y) > START_SLACK) continue;
    // Released when it drives off (it may wait close beside the track, so distance from the track
    // can't tell).
    let leaves: number | null = null;
    for (let frame = lightsOutFrame + 1; frame < last; frame++) {
      const [fx, fy] = [driver.x[frame], driver.y[frame]];
      if (fx !== null && fy !== null && Math.hypot(fx - x, fy - y) > PIT_EXIT_MOVED) {
        leaves = frame;
        break;
      }
    }
    if (leaves !== null) found.push({ driver, exit: leaves * replay.frameSeconds }); // null: never left, didn't start
  }
  // The rules hold pit-lane starters until the whole grid has passed the pit exit, so a feed that
  // has one leaving earlier is late for the grid cars (or early for it): it waits.
  const gridPassed = gridPassesPitExit(replay, found.map(({ driver }) => driver.number));
  for (const starter of found) starter.exit = Math.max(starter.exit, gridPassed);
  // Most of the field "in the pit lane" means the start was misread (Spa 2025's start behind the
  // Safety Car), not that they all started there.
  if (found.length > MAX_PIT_LANE_STARTERS) return;
  // Pit-lane starters fill the back of the grid, so a car qualified further up wasn't one: the
  // start was misread instead (Silverstone and Spa 2025's wet starts put front-runners here).
  let backSlots = replay.drivers.filter((driver) => driver.pitLaneStart).length;
  found.sort((a, b) => (b.driver.gridPosition ?? Infinity) - (a.driver.gridPosition ?? Infinity));
  for (const { driver, exit } of found) {
    if (driver.gridPosition !== null && driver.gridPosition <= replay.drivers.length - backSlots - 1) break;
    backSlots++;
    driver.pitLaneStart = true;
    driver.pitStops.unshift({ entry: 0, exit, laneTime: exit, boxIn: null, boxOut: null });
  }
}
