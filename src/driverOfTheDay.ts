// Driver of the Day is a fan vote, so it isn't in the timing data. These are the official
// results announced on formula1.com after each 2026 Grand Prix (each round's "DRIVER OF THE DAY"
// article), cross-checked against fan-site season tallies, by championship round.
const DRIVER_OF_THE_DAY_2026: Record<number, string> = {
  1: "VER", // Australia
  2: "ANT", // China
  3: "PIA", // Japan (27.4% of the vote)
  4: "VER", // Miami
  5: "HAM", // Canada
  6: "ANT", // Monaco
  7: "HAM", // Barcelona-Catalunya
  8: "VER", // Austria
  9: "LEC", // Great Britain
  10: "LEC", // Belgium
  11: "VER", // Hungary
  12: "NOR", // Netherlands
  13: "ANT", // Italy
  14: "VER", // Spain (Madrid)
  15: "VER", // Azerbaijan
  16: "VER", // Bahrain GP at Sepang (25.9%, just ahead of Hamilton)
};

/** The driver code voted Driver of the Day at this race, if known. */
export function driverOfTheDay(year: number, round: number | undefined): string | null {
  if (year !== 2026 || round === undefined) return null;
  return DRIVER_OF_THE_DAY_2026[round] ?? null;
}
