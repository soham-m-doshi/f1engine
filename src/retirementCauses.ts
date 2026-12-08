import { WIKIPEDIA_RETIREMENT_REASONS } from "./retirementReasonsWikipedia";

// Why cars retired isn't in the timing data: official results just say "Retired", and race
// control only reports the clean-up (marshals, recovery vehicles). These come from each race's
// Wikipedia article (the race classification's reason, with the race report's explanation) and,
// for Sepang, Cadillac's race report; checked 2026-10-24. By season, round and driver code; each
// starts with what kind of retirement it was (Crashed, Collision, or the part that failed). Crashes
// and collisions say what happened, where, on which lap and what it brought out (Soham's standard).
const RETIREMENT_CAUSES: Record<number, Record<number, Record<string, string>>> = {
  2026: {
    // Australia
    1: {
      HAD: "Engine: retired with an engine problem on his Red Bull debut",
      BOT: "Fuel system: retired with a mechanical problem",
      ALO: "Vibrations: retired after a fast start that gained seven places",
      PIA: "Did not start: crashed on the reconnaissance lap after an unexpected power surge",
      HUL: "Did not start: hydraulics problem before the start",
    },
    // China
    2: {
      PIA: "Did not start: power unit (electrical) problem",
      NOR: "Did not start: power unit (electrical) problem",
      BOR: "Did not start: hydraulics problem",
      ALB: "Did not start: hydraulics problem",
      VER: "Coolant leak",
      ALO: "Vibrations",
      STR: "Battery",
    },
    // Japan
    3: {
      BEA: "Crashed: took avoiding action on the grass behind Colapinto at Spoon on lap 20 and lost control",
      STR: "Water pressure",
    },
    // Miami
    4: {
      HAD: "Crashed: clipped the wall at the Turn 14 chicane on lap 5 and broke his suspension, bringing out the Safety Car",
      GAS: "Collision with Lawson on lap 5: his car flipped, adding to the Safety Car",
      LAW: "Collision with Gasly on lap 5 after an anti-stall while passing him; retired in the pits on lap 7 (gearbox)",
      HUL: "Overheating",
    },
    // Canada
    5: {
      PER: "Suspension: front-right failure",
      RUS: "Power unit: slowed and retired with a battery problem",
      NOR: "Gearbox: failed suddenly; parked at Turn 10",
      ALO: "Broken seat",
      ALB: "Collision with Piastri on lap 13",
      LIN: "Did not start: stalled on the formation lap (clutch / gearbox)",
    },
    // Monaco (not listed in the app: its position data is mostly missing)
    6: {
      SAI: "Collision damage: hit Hülkenberg, then Colapinto, after the restart; retired on lap 71",
      LEC: "Crashed: lost it at the final corner on lap 65, where Stroll had crashed, bringing out the red flag",
      STR: "Crashed: hit the barrier at the final corner on lap 57, bringing out the Safety Car",
      NOR: "Battery: lost battery power",
      BEA: "Brakes: called into the pits to retire",
      BOT: "Brakes",
      VER: "Power unit: problem at the start; retired at the end of the opening lap",
    },
    // Barcelona-Catalunya
    7: {
      LEC: "Hydraulics: power-steering problem",
      ANT: "Mechanical problem after damaging his front wing attacking Russell",
      BEA: "Electrical",
      ALO: "Battery: stopped on track, bringing out a Virtual Safety Car",
      HUL: "Safety switch: hit by a stone thrown up by Lawson's car, shutting down the electronics",
      BOT: "Overheating: called into the garage as a precaution",
      STR: "Gearbox",
    },
    // Austria
    8: {
      STR: "ERS: suspected energy recovery system problem",
      SAI: "Electrical: stopped on the start-finish straight, bringing out a Virtual Safety Car",
      PER: "Brakes: overheating, with smoke in the cockpit",
      BOT: "Brakes: brake fire",
    },
    // Great Britain
    9: {
      ALB: "Collision with Bearman at Turn 6 (penalised); kept running for data, then retired on lap 44",
      VER: "Crashed: lost the rear at Stowe and went into the gravel, bringing out the Safety Car",
      HUL: "Hydraulics: pulled over, bringing out a Virtual Safety Car",
    },
    // Belgium
    10: {
      STR: "Gearbox",
      PER: "Suspension failure",
      RUS: "Collision with Hamilton on lap 1 at Les Combes: spun into the gravel and was stranded, bringing out the Safety Car (Hamilton penalised)",
    },
    // Hungary
    11: {
      PIA: "Gearbox: failed two laps after his second stop; stopped at Turns 1-2 (Virtual Safety Car)",
      PER: "Suspension: front-left problem",
      BOT: "Brakes: overheated left-front brake caught fire",
    },
    // Netherlands
    12: {
      VER: "Crashed: lost control on the damp inside of the banked final corner on lap 1, bringing out the red flag",
      BEA: "Power unit: stopped between Turns 10 and 11 on the way to the grid for the restart",
      ALB: "Collision with his teammate Sainz on lap 70, leaving debris at Turn 5 and bringing out a Virtual Safety Car",
      OCO: "Technical problem: stopped on track, bringing out a Virtual Safety Car (Haas)",
      BOT: "Hydraulics: retired with a hydraulic problem (Bottas, formula1.com)",
      STR: "Damage: a handling problem from damage picked up early in the race (Aston Martin)",
    },
    // Italy
    13: {
      LEC: "Crashed: ran over a drainage grate, spun and hit the barrier at the Parabolica on lap 2, bringing out the red flag",
      ALO: "Mechanical",
      STR: "Hydraulics: stopped at the first chicane, bringing out a Virtual Safety Car",
    },
    // Spain (Madrid)
    14: {
      HAM: "Brakes: lost the brake pedal into Turn 5 and hit a barrier",
      STR: "Brakes: stopped at Turn 20, bringing out a Virtual Safety Car",
      PER: "Water pressure",
      SAI: "Collision damage after contact with Alonso while fighting for 17th; retired in the pits on lap 44",
    },
    // Azerbaijan
    15: {
      BOT: "Crashed late in the race, on lap 50, bringing out yellow flags (still classified 16th)",
      COL: "Collision: locked up into Turn 1 at the lap 36 restart and hit his teammate Gasly; limped back and retired in the pits",
      GAS: "Collision: hit by Colapinto at Turn 1 at the lap 36 restart, then collided with Norris and stopped, bringing out the Safety Car",
      NOR: "Collision: hit by Gasly at Turn 1 at the lap 36 restart, after Colapinto hit Gasly, and stopped, bringing out the Safety Car",
      ALB: "Crashed: ran wide passing Norris on lap 30 and hit the barriers, bringing out the Safety Car",
      ALO: "Water pressure",
      STR: "Water pressure",
    },
    // Bahrain GP at Sepang
    16: {
      BOT: "Crashed: lost the car at Turn 13 on the wet track and beached it in the gravel (lap 9), bringing out the Safety Car",
      RUS: "Power unit failure while running third behind the Safety Car",
      ALB: "Gearbox: stopped on track, bringing out a Virtual Safety Car, then the Safety Car",
    },
    // Singapore (Williams' race report)
    17: {
      ALB: "Brakes: overheating brakes all race; retired after 59 laps to save the car",
      STR: "Clutch (suspected): retired after 36 laps",
      COL: "Transmission (suspected): retired after 29 laps",
      BOR: "Gearbox: stopped near the pit exit on lap 8 and caught fire, bringing out a Virtual Safety Car",
    },
    // United States
    18: {
      BOT: "Power unit: failed on lap 49, bringing out a late Virtual Safety Car",
      COL: "Collision: contact with Lindblad at Turn 1 around lap 28 damaged his floor and sidepod beyond repair; retired after 35 laps",
      BEA: "Collision: hit Gasly at Turn 13 early in the race (10-second penalty); the damage forced him out after 24 laps",
    },
    // São Paulo
    20: {
      STR: "Battery: retired after 30 laps",
      BOT: "Did not start: the right-rear wheel nut was cross-threaded on the grid and the wheel couldn't be changed",
    },
  },
};

/**
 * The reported reason a driver retired from this race, if known. The hand-checked reasons above come
 * first (2026, in more detail); the other seasons have the short reason from each race's classification
 * on Wikipedia (src/retirementReasonsWikipedia.ts, made by scripts/fetch_retirement_reasons.mjs).
 */
export function reportedRetirementCause(year: number, round: number | undefined, code: string): string | null {
  if (round === undefined) return null;
  return RETIREMENT_CAUSES[year]?.[round]?.[code] ?? WIKIPEDIA_RETIREMENT_REASONS[year]?.[round]?.[code] ?? null;
}
