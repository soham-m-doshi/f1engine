// Pit lane speed limits (km/h). The standard is 80; the Race Director lowers it to 60 at some events
// (docs/fia-race-rules.md). Every 60 entry was read in that event's FIA Race Director's notes on
// 2026-11-28 (list in docs/pit-core-rewrite.md); an event not listed uses 80.
const STANDARD_LIMIT_KMH = 80;
const SLOW_LIMIT_KMH = 60;

/** Locations as the exports name them, with the seasons at the slow limit (null: every season). */
const SLOW_PIT_LANES: Record<string, number[] | null> = {
  Monaco: null,
  "Monte Carlo": null,
  "Le Castellet": [2021, 2022],
  Sochi: [2021],
  // 80 from 2025.
  "Marina Bay": [2022, 2024],
  // 80 from 2025.
  Zandvoort: [2021, 2022, 2024],
};

export function pitSpeedLimit(year: number, location: string): number {
  if (!(location in SLOW_PIT_LANES)) return STANDARD_LIMIT_KMH;
  const seasons = SLOW_PIT_LANES[location];
  return seasons === null || seasons.includes(year) ? SLOW_LIMIT_KMH : STANDARD_LIMIT_KMH;
}
