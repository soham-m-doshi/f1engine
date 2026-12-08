// The flying car test (Soham, 2026-11-28): near its box a car is certainly under the pit lane speed
// limit, so a car drawn faster than that there is wrong. The limit is truth the clean-up can't alter.
import type { PitStop, Point } from "./replayData";

/** Speed is judged over one-second stretches spent this close (m) to where the car stood. */
export const BOX_ZONE_METRES = 80;
/** A quarter second covering more than this (m, 430 km/h) from inside the zone is a jump, wherever it lands. */
export const JUMP_METRES = 30;
/**
 * Allowed above the limit (km/h). Measured over all 3,366 stops with box times on 2026-11-28: the typical drawn peak
 * near the box is 81 km/h at an 80 limit and nine in ten are under 100.
 */
export const SPEED_TOLERANCE_KMH = 30;
const STEP_SECONDS = 0.25;
const STEPS_PER_SECOND = 1 / STEP_SECONDS;
/** The car must be drawn from this long before it stops until this long after it leaves. */
const AROUND_BOX_SECONDS = 2;

/** Where a car is drawn at a replay time, in metres; null if it isn't drawn. */
export type SpotAt = (seconds: number) => Point | null;

export interface BoxPass {
  /** The fastest second near the box, in km/h. */
  peakKmh: number;
  /** When that second ended. */
  at: number;
  /** The longest quarter-second jump (m) starting or ending near the box, 0 if there is none. */
  jumpMetres: number;
  /** Quarter seconds around the stationary spell in which the car wasn't drawn. */
  hidden: number;
}

/** How a car is drawn near its box on one stop, or null if the timing has no box times for it. */
export function passByBox(spotAt: SpotAt, stop: PitStop): BoxPass | null {
  const { entry, boxIn, boxOut, exit } = stop;
  if (boxIn === null || boxOut === null) return null;
  const times = (from: number, to: number) =>
    Array.from({ length: Math.max(Math.floor((to - from) / STEP_SECONDS) + 1, 0) }, (_, i) => from + i * STEP_SECONDS);
  const hidden = times(boxIn - AROUND_BOX_SECONDS, boxOut + AROUND_BOX_SECONDS).filter((t) => !spotAt(t)).length;
  const box = spotAt((boxIn + boxOut) / 2);
  const pass: BoxPass = { peakKmh: 0, at: boxIn, jumpMetres: 0, hidden };
  if (!box) return pass;
  const near = (spot: Point) => Math.hypot(spot[0] - box[0], spot[1] - box[1]) <= BOX_ZONE_METRES;
  for (const [from, to] of [
    [entry, boxIn],
    [boxOut, exit],
  ]) {
    const samples = times(from, to).map((t) => ({ t, spot: spotAt(t) }));
    for (let end = STEPS_PER_SECOND; end < samples.length; end++) {
      const second = samples.slice(end - STEPS_PER_SECOND, end + 1);
      let metres = 0;
      for (let i = 1; i < second.length; i++) {
        const [a, b] = [second[i - 1].spot, second[i].spot];
        if (!a || !b) continue;
        const step = Math.hypot(b[0] - a[0], b[1] - a[1]);
        metres += step;
        if (step > JUMP_METRES && (near(a) || near(b))) pass.jumpMetres = Math.max(pass.jumpMetres, step);
      }
      // Further out the limit may already have ended, so only a second wholly inside the zone counts.
      if (!second.every(({ spot }) => spot && near(spot))) continue;
      const kmh = metres * 3.6;
      if (kmh > pass.peakKmh) Object.assign(pass, { peakKmh: kmh, at: samples[end].t });
    }
  }
  return pass;
}

/** What is wrong with a pass at a track with this limit, or null if nothing is. */
export function passFault(pass: BoxPass, limitKmh: number): string | null {
  if (pass.hidden > 0) return `not drawn for ${(pass.hidden * STEP_SECONDS).toFixed(2)} s at the box`;
  if (pass.jumpMetres > 0) return `jumps ${Math.round(pass.jumpMetres)} m in a quarter second by the box at ${Math.round(pass.at)} s`;
  if (pass.peakKmh <= limitKmh + SPEED_TOLERANCE_KMH) return null;
  return `${Math.round(pass.peakKmh)} km/h by the box (limit ${limitKmh}) at ${Math.round(pass.at)} s`;
}
