// The rule that switches the new pit solver on (Soham, 2026-12-01): each stop uses it only where it
// measures no worse than the old drawing, with no handover jump, and no race may end up worse. The
// measures are taken by scripts/pitMeasure.ts.

/** How one pit stop is drawn. */
export interface StopMeasure {
  /** Each fault found, as "phase: fault" (src/edgeCases.ts). */
  faults: string[];
  /** It fails the flying car test (src/pitSpeedCheck.ts). */
  flying: boolean;
  /** The car jumps at an edge of the solver's window. */
  edgeJump: boolean;
}

/** Whether the new drawing of a stop is no worse than the old one: no fault the old one doesn't have, and no jump at an edge. */
export function stopNoWorse(drawn: StopMeasure, old: StopMeasure): boolean {
  return !drawn.edgeJump && (!drawn.flying || old.flying) && drawn.faults.every((fault) => old.faults.includes(fault));
}

/**
 * Whether a stop ended up worse, whoever draws it: a stop left to the old drawing can still differ from
 * it, drawn among the new windows and shared places.
 */
export function stopEndedWorse(drawn: StopMeasure, old: StopMeasure): boolean {
  return !stopNoWorse({ ...drawn, edgeJump: drawn.edgeJump && !old.edgeJump }, { ...old, edgeJump: false });
}

/** A race's totals: for every one, fewer is better. */
export interface RaceTotals {
  faultyStops: number;
  flying: number;
  edgeJumps: number;
  /** Pairs of cars the map and the timing tower order differently, in half-second steps. */
  disagreements: number;
  /** Quarter seconds in which two cars in the pit lane hide one another. */
  hidden: number;
  /** Quarter seconds in which a racing car isn't drawn. */
  vanished: number;
}

/** The totals on which a race is worse than with the old drawing. */
export function worseTotals(drawn: RaceTotals, old: RaceTotals): (keyof RaceTotals)[] {
  return (Object.keys(old) as (keyof RaceTotals)[]).filter((total) => drawn[total] > old[total]);
}
