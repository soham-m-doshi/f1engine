// Position readings in the pit lane arrive unevenly: the same spot for half a second, then a jump,
// and sometimes a step back (Antonelli, Spa 2026). Cars crawl there, so the map showed them
// stopping and starting. While a car is on the pit lane its readings are put back in order along
// the lane (never going backwards) and spread evenly, whatever the track or feed.
import { nearestOnPolyline, type DriverReplay, type Point, type Replay } from "./replayData";

/** A reading this close to the pit lane (1/10 m), and nearer it than the track, is on it. */
const ON_LANE_DISTANCE = 80;
/** Readings this long (seconds) either side of a stop are looked at. */
const AROUND_STOP_SECONDS = 15;
/** The even spreading looks this far (seconds) either side of each reading. */
const SPREAD_SECONDS = 1;

/** Cumulative distance along the lane (1/10 m) at each trace point. */
function laneDistances(lane: Point[]): number[] {
  const along = [0];
  for (let i = 1; i < lane.length; i++) along.push(along[i - 1] + Math.hypot(lane[i][0] - lane[i - 1][0], lane[i][1] - lane[i - 1][1]));
  return along;
}

function laneAt(lane: Point[], along: number[], distance: number): Point {
  let i = 1;
  while (i < lane.length - 1 && along[i] < distance) i++;
  const t = Math.min(Math.max((distance - along[i - 1]) / (along[i] - along[i - 1] || 1), 0), 1);
  return [lane[i - 1][0] + (lane[i][0] - lane[i - 1][0]) * t, lane[i - 1][1] + (lane[i][1] - lane[i - 1][1]) * t];
}

/** The closest non-decreasing values to `values` (pool adjacent violators). */
function nonDecreasing(values: number[]): number[] {
  const blocks: { sum: number; count: number }[] = [];
  for (const value of values) {
    blocks.push({ sum: value, count: 1 });
    while (blocks.length > 1) {
      const [a, b] = [blocks[blocks.length - 2], blocks[blocks.length - 1]];
      if (a.sum / a.count <= b.sum / b.count) break;
      blocks.splice(-2, 2, { sum: a.sum + b.sum, count: a.count + b.count });
    }
  }
  return blocks.flatMap(({ sum, count }) => Array<number>(count).fill(sum / count));
}

function smoothRun(driver: DriverReplay, frames: number[], lane: Point[], along: number[], half: number): void {
  const spots = frames.map((frame) => {
    const found = nearestOnPolyline(lane, [driver.x[frame]!, driver.y[frame]!], false);
    return along[found.index] + (along[found.index + 1] - along[found.index]) * found.t;
  });
  const ordered = nonDecreasing(spots);
  frames.forEach((frame, i) => {
    const near = ordered.slice(Math.max(i - half, 0), i + half + 1);
    const even = near.reduce((sum, value) => sum + value, 0) / near.length;
    // Sideways position (into a box) is kept; only the way along the lane is evened out.
    const [from, to] = [laneAt(lane, along, spots[i]), laneAt(lane, along, even)];
    driver.x[frame] = driver.x[frame]! + to[0] - from[0];
    driver.y[frame] = driver.y[frame]! + to[1] - from[1];
  });
}

/** Evens out every pit stop's readings along the pit lane (see top of file). */
export function smoothPitLaneReadings(replay: Replay): void {
  const { outline, pitLane } = replay.track;
  if (pitLane.length < 2) return;
  const along = laneDistances(pitLane);
  const half = Math.max(Math.round(SPREAD_SECONDS / replay.frameSeconds), 1);
  const distance = (line: Point[], point: Point, closed: boolean) => nearestOnPolyline(line, point, closed).distance;
  for (const driver of replay.drivers) {
    for (const stop of driver.pitStops) {
      if (stop.entry < replay.lightsOut) continue; // pit-lane starts have their own handling
      const first = Math.max(Math.floor((stop.entry - AROUND_STOP_SECONDS) / replay.frameSeconds), 0);
      const last = Math.min(Math.ceil((stop.exit + AROUND_STOP_SECONDS) / replay.frameSeconds), driver.x.length - 1);
      let run: number[] = [];
      const finish = () => {
        if (run.length > 2) smoothRun(driver, run, pitLane, along, half);
        run = [];
      };
      for (let frame = first; frame <= last; frame++) {
        const [x, y] = [driver.x[frame], driver.y[frame]];
        const onLane = x !== null && y !== null && distance(pitLane, [x, y], false) <= ON_LANE_DISTANCE && distance(pitLane, [x, y], false) < distance(outline, [x, y], true);
        if (onLane) run.push(frame);
        else finish();
      }
      finish();
    }
  }
}
