import { carsInTroubleNear, type Retirement } from "./retirements";
import { reportedRetirementCause } from "./retirementCauses";
import {
  garageTime,
  GARAGE_STOP_SECONDS,
  MIN_REAL_STOP_SECONDS,
  nearestOnPolyline,
  RETIRED_AFTER_SECONDS,
  sectorStartIndexes,
  timingSectorOfIndex,
  type CarCondition,
  type Replay,
} from "./replayData";

export interface Notification {
  /** Seconds after the replay starts. */
  time: number;
  kind: "pit" | "penalty" | "incident" | "car" | "weather" | "safetyCar" | "redFlag";
  /** Driver code and car number, when the notification is about one driver. */
  code?: string;
  driverNumber?: string;
  /** Other cars in the same incident (stopped or off at the same spot within seconds). */
  involved?: string[];
  text: string;
}

/** Race control text without the code prefix and clock-time suffixes, e.g. "16:41:19" or "(16:40:50)". */
export function cleanRaceControlText(message: string): string {
  return message
    .replace(/^CAR \d+ \(\w+\) /, "")
    .replace(/\s*\(\d{2}:\d{2}:\d{2}\)/g, "")
    .replace(/\s+\d{2}:\d{2}:\d{2}.*$/, "")
    .trim();
}

/** The driver a race control message names first, e.g. "GAS" in "CAR 10 (GAS) TIME ... DELETED". */
export function firstDriverCode(message: string): string | undefined {
  return message.match(/\(([A-Z]{3})\)/)?.[1];
}

/** Every driver a race control message names, e.g. COL and HAM in "INCIDENT INVOLVING CARS 43 (COL) AND 44 (HAM)". */
export function driverCodes(message: string): string[] {
  return [...new Set([...message.matchAll(/\(([A-Z]{3})\)/g)].map((match) => match[1]))];
}

/** A car has to be in trouble this long before it gets a notification. */
const MIN_INCIDENT_SECONDS = 2;
/** Breaks shorter than this don't split one incident into two. */
const INCIDENT_MERGE_SECONDS = 3;
/** The same kind of trouble for the same car within this long is one notification, not several. */
const REPEAT_NOTIFICATION_SECONDS = 120;

const CAR_INCIDENT_TEXT: Record<Exclude<CarCondition, "OK">, string> = {
  STOPPED: "Stopped on track",
  OFF_TRACK: "Off track",
  CRAWLING: "Slow under yellow",
  RETIRED: "Out of the race",
};

interface ConditionRun {
  condition: Exclude<CarCondition, "OK">;
  from: number;
  to: number;
}

/** Stretches of frames where a car is in the same kind of trouble, with short breaks merged. */
function conditionRuns(conditions: CarCondition[], frameSeconds: number): ConditionRun[] {
  const runs: ConditionRun[] = [];
  conditions.forEach((condition, frame) => {
    if (condition === "OK") return;
    const last = runs[runs.length - 1];
    if (last && last.condition === condition && (frame - last.to) * frameSeconds < INCIDENT_MERGE_SECONDS) {
      last.to = frame;
    } else {
      runs.push({ condition, from: frame, to: frame });
    }
  });
  const lasting = runs.filter((run) => (run.to - run.from) * frameSeconds >= MIN_INCIDENT_SECONDS);
  // A car stuck in the same trouble (e.g. parked after retiring) flickers in and out of it;
  // report it once rather than every time it comes back.
  return lasting.filter((run, index) => {
    const previous = lasting.slice(0, index).reverse().find((other) => other.condition === run.condition);
    return !previous || (run.from - previous.to) * frameSeconds > REPEAT_NOTIFICATION_SECONDS;
  });
}

/**
 * A notification each time a car stops on track, goes off, or crawls under a yellow for a while,
 * listing any other cars in trouble at the same spot within seconds (a likely collision).
 */
export function carIncidents(replay: Replay, conditions: CarCondition[][]): Notification[] {
  const starts = sectorStartIndexes(replay);
  return replay.drivers.flatMap((driver, index) =>
    conditionRuns(conditions[index], replay.frameSeconds).map((run): Notification => {
      const [x, y] = [driver.x[run.from], driver.y[run.from]];
      const time = run.from * replay.frameSeconds;
      const seen = x !== null && y !== null;
      const sector = seen ? timingSectorOfIndex(starts, nearestOnPolyline(replay.track.outline, [x, y], true).index) : null;
      const involved = seen ? carsInTroubleNear(replay, conditions, index, time, [x, y]) : [];
      return {
        time,
        kind: "car",
        code: driver.code,
        driverNumber: driver.number,
        ...(involved.length ? { involved } : {}),
        text: `${CAR_INCIDENT_TEXT[run.condition]}${sector ? ` · Sector ${sector}` : ""}`,
      };
    }),
  );
}

/** How long after a car is out its own incident reports still make sense (stopped, then out). */
const REPORTS_AFTER_RETIRING_SECONDS = 90;

/**
 * Once a car is out of the race, nothing more is reported about it: a parked car whose position
 * data comes back (Hadjar at Miami, 19 minutes after crashing) would otherwise be reported as
 * stopping again. Every retirement still gets one "Out of the race" line.
 */
export function withoutReportsAfterRetiring(notifications: Notification[], retirements: Retirement[]): Notification[] {
  const outAt = new Map(
    retirements.filter((r) => r.label === "DNF" && r.parkedAt !== null).map((r) => [r.driverNumber, r] as const),
  );
  const kept = notifications.filter((n) => {
    const retirement = n.kind === "car" && n.driverNumber ? outAt.get(n.driverNumber) : undefined;
    return !retirement || n.time <= retirement.incidentTime + REPORTS_AFTER_RETIRING_SECONDS;
  });
  for (const retirement of outAt.values()) {
    const saidOut = kept.some((n) => n.driverNumber === retirement.driverNumber && n.text.startsWith(CAR_INCIDENT_TEXT.RETIRED));
    if (saidOut) continue;
    kept.push({
      time: retirement.incidentTime + RETIRED_AFTER_SECONDS,
      kind: "car",
      code: retirement.code,
      driverNumber: retirement.driverNumber,
      ...(retirement.involved.length ? { involved: retirement.involved } : {}),
      text: CAR_INCIDENT_TEXT.RETIRED,
    });
  }
  return kept.sort((a, b) => a.time - b.time);
}

/**
 * Every pit stop, penalty, race control incident and car incident in the replay, oldest
 * first. Pit stops appear when the car leaves the pit lane.
 */
export function buildNotifications(replay: Replay, conditions: CarCondition[][]): Notification[] {
  const numberOf = new Map(replay.drivers.map((driver) => [driver.code, driver.number]));
  const notifications: Notification[] = carIncidents(replay, conditions);
  for (const driver of replay.drivers) {
    for (const stop of driver.pitStops) {
      if (stop.exit < 0) continue;
      const startedFromPitLane = driver.pitLaneStart && stop.entry < replay.lightsOut;
      const seconds = stop.boxIn !== null && stop.boxOut !== null ? stop.boxOut - stop.boxIn : null;
      const penalty = servedPenalty(replay, driver.code, stop.entry, driver.pitStops);
      const text = startedFromPitLane
        ? "Started from the pit lane"
        : penalty
          ? penalty
          : seconds === null || seconds < MIN_REAL_STOP_SECONDS
            ? "Pit stop (time not measured)"
            : seconds >= GARAGE_STOP_SECONDS
              ? `Back out after ${garageTime(seconds)} in the garage`
              : `Pit stop ${seconds.toFixed(1)} s`;
      notifications.push({ time: stop.exit, kind: "pit", code: driver.code, driverNumber: driver.number, text });
    }
  }
  for (const message of replay.raceControl) {
    if (message.kind === "flag" || message.kind === "overtake" || message.kind === "slippery" || message.time < 0) {
      continue;
    }
    const [code, ...others] = driverCodes(message.message);
    const involved = others.flatMap((other) => numberOf.get(other) ?? []);
    notifications.push({
      time: message.time,
      kind: message.kind,
      code,
      driverNumber: code ? numberOf.get(code) : undefined,
      ...(involved.length ? { involved } : {}),
      text: cleanRaceControlText(message.message),
    });
  }
  notifications.push(...redFlags(replay, notifications));
  return notifications.sort((a, b) => a.time - b.time);
}

/**
 * "Drive-through" or "Stop-go" when race control gave this car that penalty since its previous
 * stop: the only time a pit-lane visit is shown as a penalty (stops the speed trace measures
 * under 1.5 s are ordinary stops it under-measured; none of 93 had a penalty).
 */
function servedPenalty(replay: Replay, code: string, entry: number, stops: { entry: number }[]): string | null {
  const previous = Math.max(-Infinity, ...stops.filter((stop) => stop.entry < entry).map((stop) => stop.entry));
  for (const message of replay.raceControl) {
    if (message.kind !== "penalty" || message.time >= entry || message.time <= previous) continue;
    if (!message.message.includes(`(${code})`) || /SERVED/.test(message.message)) continue;
    if (/DRIVE.?THROUGH/.test(message.message)) return "Drive-through";
    if (/STOP.?(AND|&|\/).?GO/.test(message.message)) return "Stop-go";
  }
  return null;
}

/** Car incidents this long before a red flag are taken as what caused it. */
const RED_FLAG_CAUSE_SECONDS = 120;

/**
 * A notice for each red flag, naming the car incidents just before it: race control's own message
 * only says "RED FLAG" (Zandvoort 2026: Verstappen's lap 1 crash with Bortoleto and Bottas).
 */
function redFlags(replay: Replay, notifications: Notification[]): Notification[] {
  const flags: Notification[] = [];
  replay.trackStatus.forEach((change, i) => {
    if (change.status !== "RED" || replay.trackStatus[i - 1]?.status === "RED" || change.start < 0) return;
    const causes = notifications.filter(
      (n) => n.kind === "car" && n.time <= change.start && n.time >= change.start - RED_FLAG_CAUSE_SECONDS,
    );
    const first = causes[0];
    const others = [...new Set(causes.flatMap((n) => [n.driverNumber, ...(n.involved ?? [])]))].filter(
      (number): number is string => number !== undefined && number !== first?.driverNumber,
    );
    const codeOf = (number: string) => replay.drivers.find((driver) => driver.number === number)?.code ?? number;
    const withOthers = others.length ? ` (with ${others.map(codeOf).join(", ")})` : "";
    // No incident seen in the readings (Monaco 2026's are rebuilt from lap times): the race report's
    // retirement reason that says it brought out the red flag.
    const reported = first
      ? null
      : replay.drivers.find((driver) => /red flag/i.test(reportedRetirementCause(replay.year, replay.round, driver.code) ?? ""));
    const reportedText = reported && reportedRetirementCause(replay.year, replay.round, reported.code)!;
    flags.push({
      time: change.start,
      kind: "redFlag",
      code: first?.code ?? reported?.code,
      driverNumber: first?.driverNumber ?? reported?.number,
      ...(others.length ? { involved: others } : {}),
      text: first
        ? `Red flag · after ${first.code} ${first.text.toLowerCase()}${withOthers}`
        : reported
          ? `Red flag · after ${reported.code}: ${reportedText!.charAt(0).toLowerCase()}${reportedText!.slice(1)}`
          : "Red flag",
    });
  });
  return flags;
}

/** Every notification that has happened by `seconds`, newest first (`all` is in time order). */
export function recentNotifications(all: Notification[], seconds: number): Notification[] {
  return all.filter((n) => n.time <= seconds).reverse();
}
