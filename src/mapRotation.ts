// Turns each track to the angle that lets it be drawn largest in the map area, so long diagonal
// tracks (Baku) get magnified and cars get more room. Rotating every coordinate in the race the
// same way keeps every distance, so timing, gaps and incidents are unaffected.
import type { Point, Replay } from "./replayData";

/** Angles tried, in degrees (0-179: a half turn covers every fit). */
const ANGLE_STEP_DEGREES = 1;
/** Turning the track must draw it at least this much larger (5%) to be worth it. */
const MIN_GAIN_TO_TURN = 1.05;

function rotate([x, y]: Point, [cx, cy]: Point, cos: number, sin: number): Point {
  const [dx, dy] = [x - cx, y - cy];
  return [Math.round(cx + dx * cos - dy * sin), Math.round(cy + dx * sin + dy * cos)];
}

function centre(outline: Point[]): Point {
  const sum = outline.reduce(([sx, sy], [x, y]) => [sx + x, sy + y], [0, 0]);
  return [sum[0] / outline.length, sum[1] / outline.length];
}

/** The rotation (radians) at which `outline` fits a `width` x `height` area at the largest scale. */
export function bestRotation(outline: Point[], width: number, height: number): number {
  const middle = centre(outline);
  const scaleAt = (degrees: number) => {
    const angle = (degrees * Math.PI) / 180;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const turned = outline.map((point) => rotate(point, middle, cos, sin));
    const xs = turned.map(([x]) => x);
    const ys = turned.map(([, y]) => y);
    return Math.min(width / (Math.max(...xs) - Math.min(...xs)), height / (Math.max(...ys) - Math.min(...ys)));
  };
  let best = { angle: 0, scale: scaleAt(0) };
  for (let degrees = ANGLE_STEP_DEGREES; degrees < 180; degrees += ANGLE_STEP_DEGREES) {
    const scale = scaleAt(degrees);
    if (scale > best.scale) best = { angle: (degrees * Math.PI) / 180, scale };
  }
  // Keep the track as traced unless turning it makes it noticeably bigger.
  if (best.scale < scaleAt(0) * MIN_GAIN_TO_TURN) return 0;
  return best.angle;
}

/** Turns a point by `angle` about the centre of `outline` (the track before it is turned). */
export function turnAbout(outline: Point[], angle: number): (point: Point) => Point {
  const middle = centre(outline);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return (point) => rotate(point, middle, cos, sin);
}

/** Rotates every coordinate in the race by `angle` about the track's centre, in place. */
export function rotateReplay(replay: Replay, angle: number): void {
  if (angle === 0) return;
  const turn = turnAbout(replay.track.outline, angle);
  const { track } = replay;
  track.outline = track.outline.map(turn);
  track.sectorLines = track.sectorLines.map(turn);
  track.pitLane = track.pitLane.map(turn);
  if (track.startLine) track.startLine = turn(track.startLine);
  if (replay.marshalSectors) replay.marshalSectors = replay.marshalSectors.map(turn);
  for (const driver of replay.drivers) {
    for (let frame = 0; frame < driver.x.length; frame++) {
      const [x, y] = [driver.x[frame], driver.y[frame]];
      if (x === null || y === null) continue;
      [driver.x[frame], driver.y[frame]] = turn([x, y]);
    }
    driver.drawnOnTrack = driver.drawnOnTrack?.map(([frame, x, y]) => [frame, ...turn([x, y])]);
  }
}
