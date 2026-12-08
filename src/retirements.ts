import { isUnclassifiedRunner } from "./points";
import {
  flagNear,
  marshalSectorIndexRange,
  nearestOnPolyline,
  type CarCondition,
  type DriverReplay,
  type Point,
  type Replay,
} from "./replayData";
import { reportedRetirementCause } from "./retirementCauses";

/** If race control never clears the car's sector, assume the marshals have it away by then. */
const FALLBACK_RECOVERY_SECONDS = 180;
/** Race control messages this long before or after a car stops can explain why. */
const CAUSE_WINDOW_BEFORE_SECONDS = 30;
const CAUSE_WINDOW_AFTER_SECONDS = 120;
/** A car retiring into the pits reaches its garage about this long after entering the pit lane. */
const PIT_LANE_DRIVE_SECONDS = 10;
/** A car whose position data is missing this long before it's found parked had vanished... */
const VANISHED_SECONDS = 30;
/** ...and if it was in trouble this soon before vanishing, that's when it stopped. */
const TROUBLE_BEFORE_GAP_SECONDS = 60;
/** A car's first readings after a gap can't show its speed yet, for about this long. */
const REAPPEAR_SETTLE_SECONDS = 5;
/** Other cars that stopped or went off this close in time and place were in the same incident. */
export const SAME_INCIDENT_SECONDS = 10;
export const SAME_INCIDENT_DISTANCE = 3000; // 300 m, in 1/10 m units
/** A stop this long on a car's last lap, with a flag soon after, is where it crashed. */
const CRASH_STOP_SECONDS = 2;
/** Messages that name a car but never explain why it stopped. */
const NOT_A_CAUSE = /TRACK LIMITS|DELETED|SLIPPERY|NOTED|MARSHALS ON TRACK|RECOVERY VEHICLE/;

/**
 * When a car retiring in the pits turned into the pit lane for good: the first moment after `from`
 * from which it is always nearer the pit lane than the track (or has no position at all).
 */
function enteredPitLaneForGood(replay: Replay, driver: DriverReplay, from: number): number | null {
  const pitLane = replay.track.pitLane;
  if (pitLane.length < 2) return null;
  let since: number | null = null;
  for (let frame = Math.max(Math.ceil(from / replay.frameSeconds), 0); frame < replay.frameCount; frame++) {
    const [x, y] = [driver.x[frame], driver.y[frame]];
    if (x === null || y === null) continue;
    const toPitLane = nearestOnPolyline(pitLane, [x, y], false).distance;
    const toTrack = nearestOnPolyline(replay.track.outline, [x, y], true).distance;
    if (toPitLane < toTrack) since ??= frame;
    else since = null;
  }
  return since === null ? null : since * replay.frameSeconds;
}

/** A car that is out of the race: what took it out and when it leaves the track for its garage. */
export interface Retirement {
  driverNumber: string;
  code: string;
  /** "DNS", "DNF", "DSQ" or "NC" (running at the flag, but under 90% of the winner's laps). */
  label: string;
  /** Laps the car completed. */
  lap: number;
  /** When it happened: the car stopped, pulled into the pits, or (DNS) the race started. */
  incidentTime: number;
  /** From this moment the car is off the track and sits greyed out in its pit box. */
  inGarageFrom: number;
  /** What race control said about it, or a plain description. */
  cause: string;
  /** Where the car sits once it's out, until it's taken to its garage (null if unknown). */
  parkedAt: Point | null;
  /** Other cars that stopped or went off at the same place within seconds: likely a collision. */
  involved: string[];
}

/** Cars (other than `driverIndex`) in trouble within seconds and a few hundred metres of `spot`. */
export function carsInTroubleNear(
  replay: Replay,
  conditions: CarCondition[][],
  driverIndex: number,
  time: number,
  spot: Point,
): string[] {
  const [from, to] = [time - SAME_INCIDENT_SECONDS, time + SAME_INCIDENT_SECONDS].map((t) =>
    Math.min(Math.max(Math.round(t / replay.frameSeconds), 0), replay.frameCount - 1),
  );
  return replay.drivers.flatMap((other, otherIndex) => {
    if (otherIndex === driverIndex) return [];
    for (let frame = from; frame <= to; frame++) {
      const [x, y] = [other.x[frame], other.y[frame]];
      if (conditions[otherIndex][frame] === "OK" || x === null || y === null) continue;
      if (Math.hypot(x - spot[0], y - spot[1]) <= SAME_INCIDENT_DISTANCE) return [other.number];
    }
    return [];
  });
}

/** Which marshal sector (1-based) an outline point is in. */
function marshalSectorOfIndex(replay: Replay, index: number): number | null {
  for (let sector = 1; sector <= replay.marshalSectorCount; sector++) {
    const [first, after] = marshalSectorIndexRange(replay, sector);
    // The last zone wraps past the finish line, so its end can come before its start.
    const inside = first <= after ? index >= first && index < after : index >= first || index < after;
    if (inside) return sector;
  }
  return null;
}

/**
 * When the marshals have moved a car stopped at `stopTime`: race control clears the flag for its
 * marshal sector, or the safety car / VSC / red flag brought out for it ends.
 */
export function recoveryTime(replay: Replay, stopTime: number, sector: number | null): number {
  const cleared = replay.raceControl.find(
    (message) => message.time > stopTime && message.kind === "flag" && message.flag === "CLEAR" && message.sector === sector,
  );
  const neutralised = replay.trackStatus.findIndex(
    (change, i) =>
      change.start > stopTime - CAUSE_WINDOW_BEFORE_SECONDS &&
      change.start < stopTime + CAUSE_WINDOW_AFTER_SECONDS &&
      change.status !== "GREEN" &&
      change.status !== "YELLOW" &&
      replay.trackStatus[i + 1] !== undefined,
  );
  const resumed = neutralised === -1 ? null : replay.trackStatus.slice(neutralised).find((change) => change.status === "GREEN");
  const candidates = [cleared?.time, resumed?.start].filter((time): time is number => time !== undefined && time > stopTime);
  return candidates.length ? Math.min(...candidates) : stopTime + FALLBACK_RECOVERY_SECONDS;
}

/**
 * The first frame of the car's final stop: the run of not-OK frames that ends up RETIRED. If the
 * car's position data vanished for a long while just before (Hadjar at Miami crashed, then had no
 * position for 19 minutes until he showed up parked), the stop began at the trouble it was in
 * when it was last seen.
 */
function finalStopFrame(conditions: CarCondition[], driver: DriverReplay, frameSeconds: number): number | null {
  const retired = conditions.indexOf("RETIRED");
  if (retired === -1) return null;
  let frame = retired;
  while (frame > 0 && conditions[frame - 1] !== "OK") frame--;
  // Its first few frames back have no speed yet, so they read as OK: step over those first.
  let lastSeen = frame - 1;
  const settleFrames = REAPPEAR_SETTLE_SECONDS / frameSeconds;
  while (lastSeen >= Math.max(frame - settleFrames, 0) && driver.x[lastSeen] !== null) lastSeen--;
  while (lastSeen >= 0 && driver.x[lastSeen] === null) lastSeen--;
  if (lastSeen < 0 || (frame - lastSeen) * frameSeconds < VANISHED_SECONDS) return frame;
  // Look a little before the gap for the trouble it was in when it vanished.
  const lookBackFrames = TROUBLE_BEFORE_GAP_SECONDS / frameSeconds;
  for (let before = lastSeen; before >= Math.max(lastSeen - lookBackFrames, 0); before--) {
    if (conditions[before] === "OK") continue;
    while (before > 0 && conditions[before - 1] !== "OK") before--;
    return before;
  }
  return frame;
}

/**
 * The first stop on the car's last lap that race control flagged (a yellow, Safety Car or VSC
 * soon after), if it came before `stopFrame`. That's where it crashed: when a crashed car's
 * position feed freezes, the export's lap-timing fill can drive it on round the lap to a second,
 * made-up stop (Hadjar at Miami: crashed at Turn 14 at 7:43, "stopped" again by the line at 7:58).
 */
function crashStopFrame(replay: Replay, conditions: CarCondition[], driver: DriverReplay, stopFrame: number): number | null {
  const stopTime = stopFrame * replay.frameSeconds;
  const lastLap = [...driver.laps].reverse().find((lap) => lap.start <= stopTime);
  if (!lastLap) return null;
  for (let frame = Math.max(Math.ceil(lastLap.start / replay.frameSeconds), 1); frame < stopFrame; frame++) {
    if (conditions[frame] !== "STOPPED" || conditions[frame - 1] === "STOPPED") continue;
    // A real standstill, not a car still rolling after hitting something.
    const standstill = conditions.slice(frame, frame + CRASH_STOP_SECONDS / replay.frameSeconds).every((c) => c === "STOPPED");
    if (standstill && driver.x[frame] !== null && flagNear(replay, frame * replay.frameSeconds)) return frame;
  }
  return null;
}

/** Where a car that stopped for good sits: its first position once it's out of the race. */
function parkedSpot(driver: DriverReplay, conditions: CarCondition[]): Point | null {
  for (let frame = conditions.indexOf("RETIRED"); frame >= 0 && frame < conditions.length; frame++) {
    const [x, y] = [driver.x[frame], driver.y[frame]];
    if (x !== null && y !== null) return [x, y];
  }
  return null;
}

/** A car within this distance of where it ends up parked has got there. */
const AT_PARKED_SPOT_DISTANCE = 1000; // 100 m, in 1/10 m units

/**
 * When the car reached the spot where it ends up parked: the first moment, in the minute up to
 * `stopFrame`, that it was there. Usually that's `stopFrame` itself, but a car whose feed kept
 * moving it after it crashed (Hadjar at Miami) really stopped earlier.
 */
function arrivedAt(driver: DriverReplay, [parkedX, parkedY]: Point, stopFrame: number, frameSeconds: number): number {
  const from = Math.max(stopFrame - Math.round(TROUBLE_BEFORE_GAP_SECONDS / frameSeconds), 0);
  for (let frame = from; frame < stopFrame; frame++) {
    const [x, y] = [driver.x[frame], driver.y[frame]];
    if (x !== null && y !== null && Math.hypot(x - parkedX, y - parkedY) <= AT_PARKED_SPOT_DISTANCE) return frame;
  }
  return stopFrame;
}

/** Race control messages naming the car (or, failing that, an incident at the moment it stopped). */
function causeFor(replay: Replay, driver: DriverReplay, time: number, fallback: string): string {
  const near = replay.raceControl.filter(
    (message): message is Extract<typeof message, { message: string }> =>
      "message" in message &&
      message.time >= time - CAUSE_WINDOW_BEFORE_SECONDS &&
      message.time <= time + CAUSE_WINDOW_AFTER_SECONDS,
  );
  const named = near.filter(
    (message) => message.message.includes(`CAR ${driver.number} `) && !NOT_A_CAUSE.test(message.message),
  );
  const chosen = named.length
    ? named
    : near.filter((message) => message.kind === "incident" && !NOT_A_CAUSE.test(message.message)).slice(0, 2);
  return chosen.length ? chosen.map((message) => message.message).join(" · ") : fallback;
}

/**
 * When a car counts as out of the race: the moment the map fades it, so the tower and the map agree.
 * A car parked on track is out once it stops there; one that retired into the pits is out once it
 * reaches its pit box, not when it enters the pit lane (it is still driving down the lane, "PIT").
 */
export function outOfRaceFrom(retirement: Retirement): number {
  if (retirement.label === "DNF" && retirement.parkedAt === null) return retirement.inGarageFrom;
  return retirement.incidentTime;
}

/**
 * The cars out of the race at `seconds`, by driver number, with the tag the timing tower shows in
 * place of a gap: "DNS" all race, "DNF" from its final stop (the Bottas-at-Sepang standard: not
 * before), "NC" from the flag. Disqualified cars finished on track, so they keep their gaps.
 */
export function outOfRaceTags(retirements: Retirement[], seconds: number): Map<string, string> {
  const tags = new Map<string, string>();
  for (const retirement of retirements) {
    if (retirement.label === "DNS" || (retirement.label !== "DSQ" && seconds >= outOfRaceFrom(retirement))) {
      tags.set(retirement.driverNumber, retirement.label);
    }
  }
  return tags;
}

/**
 * Every car that ends up in a pit box, in box order (first in, first box), so each keeps its box. An
 * unclassified car (NC) ran to the flag and never goes to a box, so it takes no box space.
 */
export function garageOrderOf(retirements: Retirement[]): string[] {
  return [...retirements]
    .sort((a, b) => a.inGarageFrom - b.inGarageFrom)
    .filter((r) => r.label !== "NC")
    .map((r) => r.driverNumber);
}

/** Every car that didn't start or didn't finish (or finished unclassified), and how its race ended. */
export function findRetirements(replay: Replay, conditions: CarCondition[][]): Retirement[] {
  const winnerLaps = replay.results[0]?.lapsCompleted ?? 0;
  return replay.results.flatMap((result): Retirement[] => {
    if (isUnclassifiedRunner(result)) {
      const driver = replay.drivers.find((candidate) => candidate.number === result.number);
      if (!driver) return [];
      // Running at the flag, so it stays on track like a finisher; only its label changes, from the flag.
      const cause = `Not classified: ${result.lapsCompleted} of ${winnerLaps} laps, under 90% of the winner's distance`;
      const base = { driverNumber: driver.number, code: driver.code, lap: result.lapsCompleted, parkedAt: null, involved: [] };
      return [{ ...base, label: "NC", incidentTime: replay.raceFinish, inGarageFrom: Infinity, cause }];
    }
    if (result.status === "Finished" || result.status === "Lapped") return [];
    const driverIndex = replay.drivers.findIndex((driver) => driver.number === result.number);
    if (driverIndex === -1) return [];
    const driver = replay.drivers[driverIndex];
    // A team or race report's reason comes first; race control only covers what it saw.
    const reported = reportedRetirementCause(replay.year, replay.round, driver.code);
    const base = { driverNumber: driver.number, code: driver.code, lap: result.lapsCompleted };

    const notParked = { parkedAt: null, involved: [] };
    if (result.status === "Did not start") {
      return [{ ...base, ...notParked, label: "DNS", incidentTime: replay.lightsOut, inGarageFrom: 0, cause: "Did not start the race" }];
    }
    if (result.status === "Disqualified") {
      // Disqualified after the race: the car finished on track.
      const cause = causeFor(replay, driver, replay.raceFinish, "Disqualified");
      return [{ ...base, ...notParked, label: "DSQ", incidentTime: replay.raceFinish, inGarageFrom: Infinity, cause }];
    }

    const finalStop = finalStopFrame(conditions[driverIndex], driver, replay.frameSeconds);
    if (finalStop !== null) {
      // Where it crashed beats where the feed last had it stopped.
      const crash = crashStopFrame(replay, conditions[driverIndex], driver, finalStop);
      const stopFrame = crash ?? finalStop;
      const parkedAt: Point | null = crash !== null ? [driver.x[crash]!, driver.y[crash]!] : parkedSpot(driver, conditions[driverIndex]);
      const stopTime =
        (crash === null && parkedAt ? arrivedAt(driver, parkedAt, stopFrame, replay.frameSeconds) : stopFrame) * replay.frameSeconds;
      const sector =
        parkedAt === null ? null : marshalSectorOfIndex(replay, nearestOnPolyline(replay.track.outline, parkedAt, true).index);
      const involved = parkedAt === null ? [] : carsInTroubleNear(replay, conditions, driverIndex, stopTime, parkedAt);
      const codes = involved.map((number) => replay.drivers.find((other) => other.number === number)!.code);
      const raceControlSays = causeFor(replay, driver, stopTime, `Stopped on track on lap ${result.lapsCompleted + 1}, no reason given`);
      const cause = reported
        ? reported
        : codes.length
        ? `Likely a collision with ${codes.join(" and ")}: they stopped or went off at the same spot within seconds. · ${raceControlSays}`
        : raceControlSays;
      // With no spot to leave it at, it goes straight to its pit box rather than vanishing.
      const inGarageFrom = parkedAt ? recoveryTime(replay, stopTime, sector) : stopTime;
      return [{ ...base, label: "DNF", incidentTime: stopTime, inGarageFrom, cause, parkedAt, involved }];
    }

    // No stop on track: it pulled into the pits and stayed there.
    const lastStop = driver.pitStops.at(-1);
    // Laps before the data starts (formation laps behind the safety car) count from its first frame.
    const lastLapStart = Math.max(driver.laps.at(-1)?.start ?? 0, 0);
    const recordedStop = lastStop && lastStop.entry >= lastLapStart - 1 ? lastStop : null;
    const intoPits = recordedStop?.entry ?? enteredPitLaneForGood(replay, driver, lastLapStart) ?? lastLapStart;
    // It drives down the pit lane first, then is wheeled into its garage.
    const inGarageFrom = recordedStop?.boxIn ?? intoPits + PIT_LANE_DRIVE_SECONDS;
    const cause = reported ?? causeFor(replay, driver, intoPits, `Retired in the pits on lap ${result.lapsCompleted + 1}, no reason given`);
    return [{ ...base, ...notParked, label: "DNF", incidentTime: intoPits, inGarageFrom, cause }];
  });
}
