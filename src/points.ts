// Official F1 points come with the exported results; F1 Fantasy points are worked out here.
// Fantasy values are from the official F1 Fantasy 2026 game rules
// (https://fantasy.formula1.com/en/game-rules): race weekend (no sprints yet), drivers and constructors.

export interface RaceResult {
  number: string;
  firstName: string;
  lastName: string;
  team: string;
  position: number;
  /** Covered at least 90% of the winner's laps, so classified (FIA B2.5.5). */
  classified: boolean;
  status: string;
  lapsCompleted: number;
  /** Gap to the winner, for cars that finished on the lead lap (including any post-race penalty). */
  gapSeconds: number | null;
  /** Seconds added after the race (e.g. a drive-through given after the flag becomes 20 s). */
  timePenaltySeconds?: number;
  /** The winner's total race time. */
  raceTimeSeconds: number | null;
  /** Official championship points. */
  points: number;
  gridPosition: number | null;
  qualifyingPosition: number | null;
  qualifyingTimeSet: boolean;
  fastestLap: boolean;
}

export interface FantasyBreakdown {
  qualifying: number;
  raceResult: number;
  positions: number;
  overtakes: number;
  fastestLap: number;
  driverOfTheDay: number;
  notClassified: number;
  total: number;
}

export interface ConstructorBreakdown {
  /** Both drivers' qualifying points, plus the bonus for reaching Q2 / Q3. */
  qualifying: number;
  qualifyingBonus: number;
  /** Both drivers' race points (Driver of the Day doesn't count for the team). */
  race: number;
  /** Points for the team's fastest pit stop, and +5 for the fastest stop of the race. */
  pitStop: number;
  fastestPitStop: number;
  /** +15 for an official stop faster than the world record. */
  worldRecordStop: number;
  disqualified: number;
  total: number;
}

/** A team's fastest stationary pit stop, and whether it's DHL's official time or the app's estimate. */
export interface TeamPitStop {
  seconds: number;
  official: boolean;
}

const FANTASY_RACE_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const FANTASY_FASTEST_LAP = 10;
const FANTASY_NOT_CLASSIFIED = -20;
const FANTASY_NO_QUALIFYING_TIME = -5;
const FANTASY_DRIVER_OF_THE_DAY = 10;
/** Cars knocked out in Q1 and in Q2 each (22 cars in 2026: 16 reach Q2, 10 reach Q3). */
const KNOCKED_OUT_PER_SESSION = 6;
const Q3_PLACES = 10;
const FANTASY_CONSTRUCTOR_DISQUALIFIED = -20;
const FANTASY_FASTEST_PIT_STOP = 5;
const FANTASY_WORLD_RECORD_STOP = 15;
/** The world record the game's bonus is measured against: McLaren, Qatar 2023. */
export const PIT_STOP_WORLD_RECORD_SECONDS = 1.8;
/** Pit stop points by the team's fastest stop: under 2.0 s 20, 2.00-2.19 10, 2.20-2.49 5, 2.50-2.99 2. */
const PIT_STOP_BANDS: [number, number][] = [
  [2.0, 20],
  [2.2, 10],
  [2.5, 5],
  [3.0, 2],
];

/** Qualifying: P1 10 points down to P10 1 point; no time set -5. */
export function fantasyQualifyingPoints(result: RaceResult): number {
  if (!result.qualifyingTimeSet || result.qualifyingPosition === null) return FANTASY_NO_QUALIFYING_TIME;
  return Math.max(11 - result.qualifyingPosition, 0);
}

/**
 * A driver's F1 Fantasy race-weekend points. Positions gained or lost count from the
 * starting grid; a car that isn't classified gets -20 and no positions gained or lost.
 * Driver of the Day (+10) is a fan vote and isn't in the data, so it's left out.
 */
export function fantasyPoints(result: RaceResult, overtakes: number, wasDriverOfTheDay = false): FantasyBreakdown {
  const qualifying = fantasyQualifyingPoints(result);
  const raceResult = result.classified ? (FANTASY_RACE_POINTS[result.position - 1] ?? 0) : 0;
  const positions = result.classified && result.gridPosition !== null ? result.gridPosition - result.position : 0;
  const fastestLap = result.fastestLap ? FANTASY_FASTEST_LAP : 0;
  const driverOfTheDay = wasDriverOfTheDay ? FANTASY_DRIVER_OF_THE_DAY : 0;
  const notClassified = result.classified ? 0 : FANTASY_NOT_CLASSIFIED;
  return {
    qualifying,
    raceResult,
    positions,
    overtakes,
    fastestLap,
    driverOfTheDay,
    notClassified,
    total: qualifying + raceResult + positions + overtakes + fastestLap + driverOfTheDay + notClassified,
  };
}

/** Pit stop points for a team's fastest stop (seconds stationary). */
export function pitStopPoints(seconds: number): number {
  return PIT_STOP_BANDS.find(([under]) => seconds < under)?.[1] ?? 0;
}

/** The qualifying bonus: -1 neither reaches Q2, 1 / 3 one / both reach Q2, 5 / 10 one / both reach Q3. */
export function qualifyingBonus(results: RaceResult[], entrants: number): number {
  const reached = (cutoff: number) =>
    results.filter((r) => r.qualifyingTimeSet && r.qualifyingPosition !== null && r.qualifyingPosition <= cutoff).length;
  const inQ3 = reached(Q3_PLACES);
  const inQ2 = reached(entrants - KNOCKED_OUT_PER_SESSION);
  if (inQ3 === 2) return 10;
  if (inQ3 === 1) return 5;
  if (inQ2 === 2) return 3;
  if (inQ2 === 1) return 1;
  return -1;
}

/**
 * A constructor's F1 Fantasy race-weekend points from its drivers' results and Fantasy points,
 * its fastest pit stop (if it stopped) and whether that was the fastest of the race.
 */
export function constructorFantasyPoints(
  drivers: { result: RaceResult; breakdown: FantasyBreakdown }[],
  entrants: number,
  fastestStop: TeamPitStop | null,
  fastestStopOfRace: boolean,
): ConstructorBreakdown {
  const qualifying = drivers.reduce((sum, { breakdown }) => sum + breakdown.qualifying, 0);
  const bonus = qualifyingBonus(
    drivers.map(({ result }) => result),
    entrants,
  );
  const race = drivers.reduce(
    (sum, { breakdown }) => sum + breakdown.total - breakdown.qualifying - breakdown.driverOfTheDay,
    0,
  );
  const pitStop = fastestStop ? pitStopPoints(fastestStop.seconds) : 0;
  const fastestPitStop = fastestStopOfRace ? FANTASY_FASTEST_PIT_STOP : 0;
  // Only DHL's official time can set a world record, never the app's estimate.
  const worldRecordStop =
    fastestStop?.official && fastestStop.seconds < PIT_STOP_WORLD_RECORD_SECONDS ? FANTASY_WORLD_RECORD_STOP : 0;
  const disqualified =
    drivers.filter(({ result }) => result.status === "Disqualified").length * FANTASY_CONSTRUCTOR_DISQUALIFIED;
  return {
    qualifying,
    qualifyingBonus: bonus,
    race,
    pitStop,
    fastestPitStop,
    worldRecordStop,
    disqualified,
    total: qualifying + bonus + race + pitStop + fastestPitStop + worldRecordStop + disqualified,
  };
}

/**
 * A car still running at the flag that the official result leaves unclassified: under 90% of the
 * winner's laps (B2.5.5). Its status still says "Lapped" (Albon, Barcelona 2026: 55 of 66 laps).
 */
export function isUnclassifiedRunner(result: Pick<RaceResult, "classified" | "status">): boolean {
  return !result.classified && (result.status === "Finished" || result.status === "Lapped");
}

/** The time column of the results: race time for the winner, the gap, laps down, NC, DNF or DNS. */
export function resultTimeText(result: RaceResult, winnerLaps: number): string {
  if (result.status === "Did not start") return "DNS";
  if (isUnclassifiedRunner(result)) return "NC";
  if (result.status !== "Finished" && result.status !== "Lapped" && !result.status.startsWith("+")) return "DNF";
  if (result.raceTimeSeconds !== null) return formatRaceTime(result.raceTimeSeconds);
  const lapsDown = winnerLaps - result.lapsCompleted;
  if (lapsDown > 0) return `+${lapsDown} Lap${lapsDown > 1 ? "s" : ""}`;
  if (result.gapSeconds === null) return "";
  const penalty = result.timePenaltySeconds ? ` (incl. ${result.timePenaltySeconds} s pen.)` : "";
  return `+${result.gapSeconds.toFixed(3)}s${penalty}`;
}

function formatRaceTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = (seconds % 60).toFixed(3).padStart(6, "0");
  return `${hours}:${String(minutes).padStart(2, "0")}:${rest}`;
}
