// What the Strategy screen shows, worked out from the simulation (src/strategySim.ts) without the DOM:
// the race list, the running order, the words on the decision and result cards, and lap-by-lap playback.

import { weatherAt, type Compound, type RaceControlMessage, type Replay, type WeatherSample } from "./replayData";
import {
  applyCall,
  type CarState,
  playableDrivers,
  wearFit,
  type Call,
  type Decision,
  type DecisionReason,
  type Difficulty,
  type Outcome,
  type RaceModel,
  type RaceState,
} from "./strategySim";

/** The season the Strategy game plays. */
export const STRATEGY_YEAR = 2026;

/** Milliseconds between laps while the race plays (about 4 laps a second). */
export const LAP_INTERVAL_MS = 250;

/** One entry of public/data/races.json. */
export interface RaceListing {
  year: number;
  round: number;
  event: string;
  location: string;
  file: string;
}

/** A race the Strategy picker offers. */
export interface StrategyRound {
  round: number;
  event: string;
  file: string;
}

/** The two difficulties, in the order the setup card shows them, with their plain-words descriptions. */
export const DIFFICULTIES: readonly { value: Difficulty; label: string; description: string }[] = [
  { value: "beginner", label: "Beginner", description: "Rivals do what they really did." },
  { value: "reaction", label: "Reaction", description: "Nearby rivals answer your stops." },
];

/** One line of the running order. */
export interface OrderRow {
  position: number;
  code: string;
  team: string;
  color: string;
  compound: Compound;
  tyreAge: number;
  /** "Leader", "+4.2", "+1 LAP" or "OUT". */
  gap: string;
  isPlayer: boolean;
  retired: boolean;
}

/** A driver the setup card offers. */
export interface DriverChoice {
  code: string;
  team: string;
  color: string;
}

const COMPOUND_NAMES: Record<Compound, string> = {
  SOFT: "Soft",
  MEDIUM: "Medium",
  HARD: "Hard",
  INTERMEDIATE: "Intermediate",
  WET: "Wet",
  UNKNOWN: "Unknown",
};

const REASON_TITLES: Record<DecisionReason, string> = {
  "pit window": "Pit window open",
  "safety car": "Safety Car",
  "virtual safety car": "Virtual Safety Car",
  rain: "Rain",
  drying: "Track drying",
  "rival pitted": "A rival is pitting",
};

/** The 2026 races in round order; a round listed twice keeps its first entry. */
export function strategyRounds(races: RaceListing[]): StrategyRound[] {
  const seen = new Set<number>();
  return races
    .filter((race) => race.year === STRATEGY_YEAR)
    .sort((a, b) => a.round - b.round)
    .filter((race) => !seen.has(race.round) && seen.add(race.round))
    .map((race) => ({ round: race.round, event: race.event, file: race.file }));
}

/** The round asked for if it is offered, otherwise the latest one; null when none are offered. */
export function chooseRound(rounds: StrategyRound[], requested: number | null): number | null {
  if (requested !== null && rounds.some((option) => option.round === requested)) return requested;
  return rounds.length ? rounds[rounds.length - 1].round : null;
}

/** Whether a race can be played: someone finished classified and at least one compound has a wear fit. */
export function canSimulate(model: RaceModel): boolean {
  const compounds: Compound[] = ["SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET"];
  return playableDrivers(model).length > 0 && compounds.some((compound) => wearFit(model, compound) !== null);
}

/** The drivers the player can take, in the real finishing order, with their team. */
export function driverChoices(model: RaceModel): DriverChoice[] {
  const playable = new Set(playableDrivers(model));
  const replay: Replay = model.replay;
  const placeOf = (number: string) => replay.results.find((result) => result.number === number)?.position ?? Infinity;
  return replay.drivers
    .filter((driver) => playable.has(driver.code))
    .sort((a, b) => placeOf(a.number) - placeOf(b.number))
    .map((driver) => ({ code: driver.code, team: driver.team, color: driver.color }));
}

/** "Soft", "Medium"... */
export function compoundName(compound: Compound): string {
  return COMPOUND_NAMES[compound];
}

/** The button text for a call. */
export function callLabel(call: Call): string {
  return call.kind === "stay" ? "Stay out" : `Pit for ${compoundName(call.compound).toLowerCase()}s`;
}

/** The decision card's heading; a neutralisation that is really a red flag on that lap says so. */
export function reasonTitle(reason: DecisionReason, lapStatus?: string): string {
  if (lapStatus === "RED" && (reason === "safety car" || reason === "virtual safety car")) return "Red flag";
  return REASON_TITLES[reason];
}

/** Seconds with one decimal and a unit, or a dash when there is no car there. */
export function formatSeconds(seconds: number | null): string {
  return seconds === null ? "–" : `${seconds.toFixed(1)} s`;
}

/** A share from 0 to 1 as a whole percentage, or a dash when it does not apply (leading). */
export function formatChance(chance: number | null): string {
  return chance === null ? "–" : `${Math.round(chance * 100)}%`;
}

/** Laps each car has completed: the field's lap while running, its real last lap once it has stopped. */
function lapsDone(model: RaceModel, state: RaceState, code: string, finished: boolean): number {
  return finished ? Math.min(state.lap, model.cars.get(code)!.lastLap) : state.lap;
}

/** The running order after the laps run so far: the leader first, cars that retired at the bottom. */
export function orderRows(model: RaceModel, state: RaceState): OrderRow[] {
  const driverOf = new Map(model.replay.drivers.map((driver) => [driver.code, driver]));
  const placed = state.cars
    .filter((car) => model.cars.get(car.code)!.startTime !== null)
    .map((car) => ({ car, laps: lapsDone(model, state, car.code, car.finished) }))
    .sort((a, b) => b.laps - a.laps || a.car.raceTime - b.car.raceTime);
  const leader = placed[0];
  return placed.map(({ car, laps }, index) => {
    const driver = driverOf.get(car.code);
    const retired = car.finished && !model.classified.has(car.code);
    const lapsBehind = leader.laps - laps;
    let gap: string;
    if (index === 0) gap = "Leader";
    else if (retired) gap = "OUT";
    else if (lapsBehind > 0) gap = `+${lapsBehind} LAP${lapsBehind > 1 ? "S" : ""}`;
    else gap = `+${(car.raceTime - leader.car.raceTime).toFixed(1)}`;
    return {
      position: index + 1,
      code: car.code,
      team: driver?.team ?? "",
      color: driver?.color ?? "#888888",
      compound: car.compound,
      tyreAge: car.tyreAge,
      gap,
      isPlayer: car.code === state.player,
      retired,
    };
  });
}

/** The order at the flag as the result has it (a broken tyre rule drops the player), renumbered. */
export function finalRows(model: RaceModel, state: RaceState, result: Outcome): OrderRow[] {
  const rank = new Map(result.order.map((code, index) => [code, index]));
  return orderRows(model, state)
    .sort((a, b) => (rank.get(a.code) ?? Infinity) - (rank.get(b.code) ?? Infinity))
    .map((row, index) => {
      const gap = result.ruleBroken && row.isPlayer ? "Penalty" : index === 0 ? "Leader" : row.gap === "Leader" ? "+0.0" : row.gap;
      return { ...row, position: index + 1, gap };
    });
}

/** The figures on the decision card, as label and value pairs. Pit cost is the time a stop loses, never lane time. */
export function decisionFacts(decision: Decision): { label: string; value: string }[] {
  return [
    { label: "Position", value: `P${decision.position}` },
    { label: "Gap ahead", value: formatSeconds(decision.gapAhead) },
    { label: "Gap behind", value: formatSeconds(decision.gapBehind) },
    { label: "Tyre age", value: `${decision.tyreAge} ${decision.tyreAge === 1 ? "lap" : "laps"}` },
    { label: "Time lost by pitting", value: formatSeconds(decision.pitLossSeconds) },
    { label: "Rejoin if you pit", value: `P${decision.rejoinPosition}` },
    { label: "Undercut chance", value: formatChance(decision.undercutChance) },
  ];
}

/** One stop as "Lap 23 · Hard". */
export function stopLine(stop: { lap: number; compound: Compound }): string {
  return `Lap ${stop.lap} · ${compoundName(stop.compound)}`;
}

/** The result card's headline: your place against the team's real one. */
export function resultHeadline(result: Outcome): string {
  const difference = result.realPlace - result.playerPlace;
  const places = Math.abs(difference) === 1 ? "place" : "places";
  const comparison =
    result.realPlace <= 0
      ? "the team's real result is not known"
      : difference === 0
        ? "the same as the team managed"
        : `${Math.abs(difference)} ${places} ${difference > 0 ? "better" : "worse"} than the team's P${result.realPlace}`;
  return `You finished P${result.playerPlace}: ${comparison}.`;
}

type LapStatus = RaceModel["lapStatus"][number];

/** Track status words, as the pit wall's flag panel says them. */
export const STATUS_LABELS: Record<LapStatus, string> = {
  GREEN: "Green flag",
  SC: "Safety Car",
  VSC: "Virtual Safety Car",
  RED: "Red flag",
};

/** A car near the player (or near where the player would rejoin) and the gap to it in seconds. */
export interface NearbyCar {
  code: string;
  team: string;
  color: string;
  compound: Compound;
  tyreAge: number;
  stops: number;
  gap: number;
}

/** Everything the pit-wall screens show between calls, worked out from the simulation's state. */
export interface PitWallReadout {
  /** Laps completed by the field. */
  lap: number;
  totalLaps: number;
  /** The lap being run now (the next one completed). */
  currentLap: number;
  status: LapStatus;
  /** Wet-weather tyres are the right ones on the current lap. */
  wet: boolean;
  /** The official weather reading at the player's race time, when the export has weather. */
  weather: WeatherSample | null;
  position: number;
  running: number;
  compound: Compound;
  tyreAge: number;
  compoundsUsed: Compound[];
  stopLaps: number[];
  /** Longest real stint on the current compound this race. */
  longestStint: number | null;
  /** Fitted wear on the current compound, seconds lost per lap of age. */
  wearPerLap: number | null;
  ahead: NearbyCar | null;
  behind: NearbyCar | null;
  /** Time a stop on the current lap loses (not lane time), or null when the race is over. */
  pitLoss: number | null;
  rejoinPosition: number | null;
  rejoinAhead: NearbyCar | null;
  rejoinBehind: NearbyCar | null;
  /** Dry race: two different dry compounds must be used. */
  twoCompoundRule: boolean;
  twoCompoundsDone: boolean;
  finished: boolean;
}

const DRY: Compound[] = ["SOFT", "MEDIUM", "HARD"];

/** The pit wall's readings after the laps run so far. */
export function pitWallReadout(model: RaceModel, state: RaceState): PitWallReadout {
  const driverOf = new Map(model.replay.drivers.map((driver) => [driver.code, driver]));
  const player = state.cars.find((car) => car.code === state.player)!;
  const running = state.cars.filter((car) => !car.finished).sort((a, b) => a.raceTime - b.raceTime);
  const nearby = (car: CarState | undefined, gap: number): NearbyCar | null => {
    if (!car) return null;
    const driver = driverOf.get(car.code);
    return {
      code: car.code,
      team: driver?.team ?? "",
      color: driver?.color ?? "#888888",
      compound: car.compound,
      tyreAge: car.tyreAge,
      stops: car.stops.length,
      gap,
    };
  };
  const currentLap = Math.min(Math.max(state.lap + 1, model.firstLap), model.totalLaps);
  const status = model.lapStatus[currentLap] ?? "GREEN";
  const index = running.indexOf(player);
  const ahead = index > 0 ? running[index - 1] : undefined;
  const behind = index >= 0 ? running[index + 1] : undefined;
  const others = running.filter((car) => car !== player);
  const loss = player.finished ? null : (model.pitLoss[currentLap]?.[status] ?? null);
  let rejoinPosition: number | null = null;
  let rejoinAhead: NearbyCar | null = null;
  let rejoinBehind: NearbyCar | null = null;
  if (loss !== null) {
    const target = player.raceTime + loss;
    const before = others.filter((car) => car.raceTime < target);
    const after = others.filter((car) => car.raceTime >= target);
    rejoinPosition = before.length + 1;
    const last = before[before.length - 1];
    rejoinAhead = last ? nearby(last, target - last.raceTime) : null;
    rejoinBehind = after[0] ? nearby(after[0], after[0].raceTime - target) : null;
  }
  const fit = wearFit(model, player.compound);
  const dryUsed = new Set(player.compoundsUsed.filter((compound) => DRY.includes(compound)));
  const position = orderRows(model, state).find((row) => row.isPlayer)?.position ?? index + 1;
  return {
    lap: Math.max(0, Math.min(state.lap, model.totalLaps)),
    totalLaps: model.totalLaps,
    currentLap,
    status,
    wet: model.lapWet[currentLap] ?? false,
    weather: weatherAt(model.replay, model.replay.lightsOut + player.raceTime),
    position,
    running: running.length,
    compound: player.compound,
    tyreAge: player.tyreAge,
    compoundsUsed: player.compoundsUsed,
    stopLaps: player.stops,
    longestStint: model.longestStint.get(player.compound) ?? null,
    wearPerLap: fit ? fit.secondsPerLap : null,
    ahead: ahead ? nearby(ahead, player.raceTime - ahead.raceTime) : null,
    behind: behind ? nearby(behind, behind.raceTime - player.raceTime) : null,
    pitLoss: loss,
    rejoinPosition,
    rejoinAhead,
    rejoinBehind,
    twoCompoundRule: model.dryRace,
    twoCompoundsDone: dryUsed.size >= 2,
    finished: player.finished,
  };
}

/** Race control messages worth a strategist's eye; deleted lap times are left out (there are dozens). */
function strategistMessage(message: RaceControlMessage): string | null {
  if (message.kind !== "penalty" && message.kind !== "incident") return null;
  if (/DELETED - TRACK LIMITS/.test(message.message)) return null;
  return message.message;
}

/**
 * The message log's new lines for the laps between two states (newest last): flags, rain, stops,
 * retirements and race control's incidents and penalties in that time.
 */
export function lapMessages(model: RaceModel, before: RaceState, after: RaceState): string[] {
  const lines: string[] = [];
  const lap = after.lap;
  if (lap < model.firstLap || lap === before.lap) return lines;
  const status = model.lapStatus[lap];
  const previous = model.lapStatus[before.lap] ?? "GREEN";
  if (status && status !== previous) {
    lines.push(status === "GREEN" ? `Lap ${lap}: Green flag, racing resumes` : `Lap ${lap}: ${STATUS_LABELS[status]}`);
  }
  const wet = model.lapWet[lap];
  if (wet !== undefined && wet !== (model.lapWet[before.lap] ?? wet)) {
    lines.push(`Lap ${lap}: ${wet ? "Rain, wet-weather tyres now quicker" : "Track drying, slicks now quicker"}`);
  }
  const earlier = new Map(before.cars.map((car) => [car.code, car]));
  for (const car of after.cars) {
    const was = earlier.get(car.code);
    if (!was) continue;
    if (car.stops.length > was.stops.length) {
      const who = car.code === after.player ? "You" : car.code;
      lines.push(`Lap ${lap}: ${who} pit${who === "You" ? "" : "s"} for ${compoundName(car.compound).toLowerCase()}s`);
    }
    if (car.finished && !was.finished && !model.classified.has(car.code)) lines.push(`Lap ${lap}: ${car.code} retires`);
  }
  const player = after.cars.find((car) => car.code === after.player);
  const playerBefore = earlier.get(after.player);
  if (player && playerBefore) {
    const from = model.replay.lightsOut + playerBefore.raceTime;
    const to = model.replay.lightsOut + player.raceTime;
    for (const message of model.replay.raceControl) {
      if (message.time <= from || message.time > to) continue;
      const text = strategistMessage(message);
      if (text) lines.push(`Lap ${lap}: Race control: ${text}`);
    }
  }
  return lines;
}

/**
 * One lap of playback towards `target` (the state `nextDecision` returned): the field runs a lap with
 * the player staying out, or `target` itself once its lap is reached, so the last frame is exactly it.
 */
export function stepToward(model: RaceModel, current: RaceState, target: RaceState): RaceState {
  if (current.lap + 1 >= target.lap) return target;
  return applyCall(model, current, { kind: "stay" });
}
