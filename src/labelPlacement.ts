import type { Point } from "./replayData";

/** A text label's area on the canvas, in pixels: centred on (x, y). */
export interface LabelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Something a label must keep clear of: a line drawn `clearance` pixels wide either side. */
export interface Obstacle {
  path: Point[];
  closed: boolean;
  clearance: number;
}

/** How finely each line is checked against a label, in pixels. */
const SAMPLE_STEP_PX = 2;

/** Pixels from a point to the nearest edge of a box (0 if the point is inside it). */
export function distanceToBox([px, py]: Point, box: LabelBox): number {
  const dx = Math.max(Math.abs(px - box.x) - box.width / 2, 0);
  const dy = Math.max(Math.abs(py - box.y) - box.height / 2, 0);
  return Math.hypot(dx, dy);
}

/** Whether a label box keeps at least each obstacle's clearance away from all of its lines. */
export function boxIsClear(box: LabelBox, obstacles: Obstacle[]): boolean {
  for (const { path, closed, clearance } of obstacles) {
    const segments = closed ? path.length : path.length - 1;
    for (let i = 0; i < segments; i++) {
      const [ax, ay] = path[i];
      const [bx, by] = path[(i + 1) % path.length];
      const steps = Math.max(Math.ceil(Math.hypot(bx - ax, by - ay) / SAMPLE_STEP_PX), 1);
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        if (distanceToBox([ax + (bx - ax) * t, ay + (by - ay) * t], box) < clearance) return false;
      }
    }
  }
  return true;
}

/** Whether a box lies inside a `width` x `height` area with `margin` pixels to spare. */
export function boxInside(box: LabelBox, width: number, height: number, margin: number): boolean {
  return (
    box.x - box.width / 2 >= margin &&
    box.x + box.width / 2 <= width - margin &&
    box.y - box.height / 2 >= margin &&
    box.y + box.height / 2 <= height - margin
  );
}

/** Whether two boxes come within `gap` pixels of each other. */
export function boxesTouch(a: LabelBox, b: LabelBox, gap: number): boolean {
  return (
    Math.abs(a.x - b.x) < (a.width + b.width) / 2 + gap && Math.abs(a.y - b.y) < (a.height + b.height) / 2 + gap
  );
}
