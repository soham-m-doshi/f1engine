// The fixed points of a pit window: official times (which win over readings) and where on the
// path each timed event happens, worked out from every stop at the track (pit-core-architecture.md).
import type { DriverReplay, LapInfo, PitStop, Point } from "../replayData";
import { readingAt } from "./observations";
import { project, RACE_UNITS_PER_METRE, type Route } from "./routeGraph";
import type { PitPath, PitPlaces, PitTiming, RaceLines, RaceWithLines } from "./types";

/** Line times this far (s) outside a stop's widened entry and exit still belong to it. */
const LINE_MATCH_SECONDS = 2;
/** Readings further than this (m) from the path say nothing about where on it an event happened. */
const MAX_EVIDENCE_OFF_PATH_METRES = 20;
/** This race's own line readings are used alone once there are this many; fewer are pooled with other seasons'. */
const MIN_OWN_LINE_SAMPLES = 3;
/** Braking into the box and pulling away from it (m/s²), for places worked out from the times alone. */
const BOX_BRAKING = 15;
const BOX_PULL_AWAY = 10;
/** A box another season places may be this much (m) further than the limit allows from a line. */
const REACH_SLACK_METRES = 10;
/** A box is kept at least this far (m) inside the timing lines. */
const BOX_INSIDE_LINES_METRES = 1;
/** A car that took this many times the race's usual time driving between the lines was held up. */
const HELD_UP_SHARE = 1.2;

/** The official line times that belong to a stop: inside its widened entry and exit, around its box times. */
export function matchLines(stop: PitStop, carLines: RaceLines[string] | undefined): { in: number; out: number } | null {
  const middle = stop.boxIn !== null && stop.boxOut !== null ? (stop.boxIn + stop.boxOut) / 2 : (stop.entry + stop.exit) / 2;
  let best: { in: number; out: number } | null = null;
  for (const pair of carLines ?? []) {
    if (pair.in >= pair.out || pair.in < stop.entry - LINE_MATCH_SECONDS || pair.out > stop.exit + LINE_MATCH_SECONDS) continue;
    if (!best || Math.abs((pair.in + pair.out) / 2 - middle) < Math.abs((best.in + best.out) / 2 - middle)) best = pair;
  }
  return best;
}

/** Official times for one stop, with the lap ends between `from` and `to`. */
export function pitTiming(stop: PitStop, carLines: RaceLines[string] | undefined, laps: LapInfo[], from: number, to: number): PitTiming {
  const lines = matchLines(stop, carLines);
  const lapEnds = laps.map((lap) => lap.end).filter((end): end is number => typeof end === "number" && end >= from && end <= to);
  return { lineIn: lines?.in ?? null, lineOut: lines?.out ?? null, boxIn: stop.boxIn, boxOut: stop.boxOut, lapEnds };
}

const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Where readings put the timed events of every stop in one race, as distances along `path`. */
interface PlaceEvidence {
  lineIn: number[];
  lineOut: number[];
  /** Where cars were at official lap ends between their pit lane lines: the finish line across the lane. */
  finish: number[];
  boxByTeam: Map<string, number[]>;
}

interface TimedStop {
  team: string;
  timing: PitTiming;
}

/** The stops of a race that count: not the start from the pit lane, which has no lines or box. */
function timedStops(race: RaceWithLines): { driver: DriverReplay; stop: PitStop; timing: PitTiming }[] {
  return race.replay.drivers.flatMap((driver) =>
    driver.pitStops
      .filter((stop) => stop.entry >= race.replay.lightsOut)
      .map((stop) => ({ driver, stop, timing: pitTiming(stop, race.lines[driver.number], [], 0, 0) })),
  );
}

function placeEvidence(race: RaceWithLines, path: PitPath): PlaceEvidence {
  const laneMiddle = (path.laneStart + path.laneEnd) / 2;
  const reach = (path.laneEnd - path.laneStart) / 2 + 300;
  const onPath = (spot: Point | null): number | null => {
    if (!spot) return null;
    const { s, distance } = project(path, spot, laneMiddle, reach);
    return distance <= MAX_EVIDENCE_OFF_PATH_METRES ? s : null;
  };
  const evidence: PlaceEvidence = { lineIn: [], lineOut: [], finish: [], boxByTeam: new Map() };
  const { replay } = race;
  for (const { driver, stop, timing } of timedStops(race)) {
    const lineIn = timing.lineIn === null ? null : onPath(readingAt(replay, driver, timing.lineIn));
    const lineOut = timing.lineOut === null ? null : onPath(readingAt(replay, driver, timing.lineOut));
    if (lineIn !== null) evidence.lineIn.push(lineIn);
    if (lineOut !== null) evidence.lineOut.push(lineOut);
    if (timing.lineIn !== null && timing.lineOut !== null)
      for (const { end } of driver.laps) {
        if (typeof end !== "number" || end < timing.lineIn || end > timing.lineOut) continue;
        const finish = onPath(readingAt(replay, driver, end));
        if (finish !== null) evidence.finish.push(finish);
      }
    if (stop.boxIn === null || stop.boxOut === null) continue;
    // Where the car stood: the middle reading of its stay, so a few bad ones are outvoted.
    const xs: number[] = [];
    const ys: number[] = [];
    for (let frame = Math.ceil(stop.boxIn / replay.frameSeconds); frame * replay.frameSeconds <= stop.boxOut; frame++) {
      const [x, y] = [driver.x[frame], driver.y[frame]];
      if (x === null || y === null) continue;
      xs.push(x / RACE_UNITS_PER_METRE);
      ys.push(y / RACE_UNITS_PER_METRE);
    }
    const [x, y] = [median(xs), median(ys)];
    const box = x === null || y === null ? null : onPath([x, y]);
    if (box !== null) evidence.boxByTeam.set(driver.team, [...(evidence.boxByTeam.get(driver.team) ?? []), box]);
  }
  return evidence;
}

/** Where a car's timed events are, given its team; worked out once per race. */
export type PlacesFor = (team: string) => PitPlaces;

/**
 * The places of every timed event at this race: from this race's readings first, then other
 * seasons' at the track (projected onto this path), then from the speed limit and the times.
 */
export function racePlaces(race: RaceWithLines, sameTrack: RaceWithLines[], route: Route, limitKmh: number): PlacesFor {
  const { path } = route;
  const own = placeEvidence(race, path);
  const others = sameTrack.map((other) => placeEvidence(other, path));
  const pooled = (pick: (evidence: PlaceEvidence) => number[]) =>
    pick(own).length >= MIN_OWN_LINE_SAMPLES ? median(pick(own)) : median([...pick(own), ...others.flatMap(pick)]);
  const stops: TimedStop[] = timedStops(race).map(({ driver, timing }) => ({ team: driver.team, timing }));
  const ownBox = (team: string) => median(own.boxByTeam.get(team) ?? []);

  const speed = limitKmh / 3.6;
  /** Metres between a line and the box at the limit, less what braking or pulling away costs. */
  const runIn = ({ lineIn, boxIn }: PitTiming) =>
    lineIn === null || boxIn === null ? null : Math.max(speed * (boxIn - lineIn - speed / (2 * BOX_BRAKING)), 0);
  const runOut = ({ lineOut, boxOut }: PitTiming) =>
    lineOut === null || boxOut === null ? null : Math.max(speed * (lineOut - boxOut - speed / (2 * BOX_PULL_AWAY)), 0);
  /** One estimate per stop from `estimate`, where it gives one; their median. */
  const fromStops = (chosen: TimedStop[], estimate: (stop: TimedStop) => number | null) =>
    median(chosen.map(estimate).filter((value): value is number => value !== null));

  /** A line the `run` metres before (-1) or after (+1) a box that this race's readings place. */
  const fromBoxes = (run: (timing: PitTiming) => number | null, side: -1 | 1) =>
    fromStops(stops, ({ team, timing }) => {
      const [box, metres] = [ownBox(team), run(timing)];
      return box === null || metres === null ? null : box + side * metres;
    });
  // Failing readings, the lines are as far from the boxes that readings place as the times say.
  const ownLineIn = pooled((evidence) => evidence.lineIn) ?? fromBoxes(runIn, -1);
  const ownLineOut = pooled((evidence) => evidence.lineOut) ?? fromBoxes(runOut, 1);
  // Failing that, as far apart as the times say, in the middle of the lane.
  const laneMiddle = (path.laneStart + path.laneEnd) / 2;
  const laneLength = path.laneEnd - path.laneStart;
  const apart = fromStops(stops, ({ timing }) => {
    if (timing.lineIn === null || timing.lineOut === null) return null;
    const [toBox, fromBox] = [runIn(timing), runOut(timing)];
    return toBox === null || fromBox === null ? speed * (timing.lineOut - timing.lineIn) : toBox + fromBox;
  });
  const half = Math.min(apart ?? laneLength, laneLength) / 2;
  let [lineIn, lineOut] = [ownLineIn ?? laneMiddle - half, ownLineOut ?? laneMiddle + half];
  if (lineOut <= lineIn) [lineIn, lineOut] = [Math.min(lineIn, lineOut, laneMiddle - 1), Math.max(lineIn, lineOut, laneMiddle + 1)];
  const [entryLine, exitLine] = [lineIn, lineOut];

  /** Whether a box place lets every stop of this team keep to the limit between the lines and it, as the times say. */
  const reachable = (box: number, teamStops: TimedStop[]) => {
    const checks = teamStops.flatMap(({ timing }) => [
      timing.lineIn === null || timing.boxIn === null ? null : box - entryLine <= speed * (timing.boxIn - timing.lineIn) + REACH_SLACK_METRES,
      timing.lineOut === null || timing.boxOut === null ? null : exitLine - box <= speed * (timing.lineOut - timing.boxOut) + REACH_SLACK_METRES,
    ]);
    return checks.every((check) => check !== false);
  };
  /** The share of the way between the lines the times put the box at (equal speeds either side of it). */
  const physicsBox = (teamStops: TimedStop[]) =>
    fromStops(teamStops, ({ timing }) => {
      const [toBox, fromBox] = [runIn(timing), runOut(timing)];
      return toBox === null || fromBox === null || toBox + fromBox <= 0 ? null : entryLine + ((exitLine - entryLine) * toBox) / (toBox + fromBox);
    });

  // Where the lane bypasses the finish line (104 of 108 races), the line across the lane is where the
  // readings put cars at their lap ends in it, as for the timing lines: the lane point nearest the
  // line on the track is 7-29 m past it (fix-log, 2026-12-05).
  const finishLine = route.lapToPath(0) ?? pooled((evidence) => evidence.finish);
  const inside = Math.min(BOX_INSIDE_LINES_METRES, (exitLine - entryLine) / 2);
  const between = (box: number) => Math.min(Math.max(box, entryLine + inside), exitLine - inside);
  /** A team's box from the evidence alone. */
  const evidenceBox = (team: string) => {
    const teamStops = stops.filter((stop) => stop.team === team);
    // Box order changes between seasons, so another season's box counts only if this race's times allow it.
    const otherSeasons = median(others.flatMap((evidence) => evidence.boxByTeam.get(team) ?? []));
    const fromOtherSeasons = otherSeasons !== null && reachable(otherSeasons, teamStops) ? otherSeasons : null;
    return between(ownBox(team) ?? fromOtherSeasons ?? physicsBox(teamStops) ?? otherSeasons ?? (entryLine + exitLine) / 2);
  };
  // Every team's box together, so that cars in the lane at the same time keep the order timing gives.
  const boxes = new Map(stops.map(({ team }) => [team, evidenceBox(team)]));
  const measured = new Set([...boxes.keys()].filter((team) => ownBox(team) !== null));
  keepLaneOrder(boxes, laneOrderGaps(stops, speed), measured, between);
  const cache = new Map<string, PitPlaces>();
  return (team) => {
    const cached = cache.get(team);
    if (cached) return cached;
    const places: PitPlaces = { lineIn: entryLine, lineOut: exitLine, box: boxes.get(team) ?? evidenceBox(team), finishLine };
    cache.set(team, places);
    return places;
  };
}

/** Metres a car covers in `seconds` pulling away from its box towards `speed` (m/s). */
const fromStandstill = (seconds: number, speed: number) =>
  seconds <= speed / BOX_PULL_AWAY ? (BOX_PULL_AWAY * seconds * seconds) / 2 : speed * (seconds - speed / (2 * BOX_PULL_AWAY));
/** Metres a car covers in `seconds` at most, coming to a stop in its box at the end. */
const intoStop = (seconds: number, speed: number) =>
  seconds <= speed / BOX_BRAKING ? (BOX_BRAKING * seconds * seconds) / 2 : speed * (seconds - speed / (2 * BOX_BRAKING));

/** The box of team `ahead` is at most `most` metres past the box of team `behind`. */
interface BoxGap {
  ahead: string;
  behind: string;
  most: number;
}

/**
 * What the official times of two cars in the pit lane together say about their boxes (Soham,
 * 2026-11-30: a pass in the pit lane changes the order): they keep their entry order until the
 * first stops, and their exit order from when the last leaves its box.
 */
function laneOrderGaps(stops: TimedStop[], speed: number): BoxGap[] {
  const gaps: BoxGap[] = [];
  type FullTiming = { [K in keyof PitTiming]: NonNullable<PitTiming[K]> };
  const complete = stops.filter(
    (stop): stop is { team: string; timing: FullTiming } =>
      stop.timing.lineIn !== null && stop.timing.lineOut !== null && stop.timing.boxIn !== null && stop.timing.boxOut !== null,
  );
  // Only cars that drove through the lane as the others did: not one held at the exit light (a red
  // flag) or crawling, whose times say nothing about where its box is.
  const driving = ({ timing: t }: { timing: FullTiming }) => t.lineOut - t.lineIn - (t.boxOut - t.boxIn);
  const usual = median(complete.map(driving)) ?? 0;
  const timed = complete.filter((stop) => driving(stop) <= usual * HELD_UP_SHARE);
  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) {
      const [a, b] = [timed[i], timed[j]];
      const [ta, tb] = [a.timing, b.timing];
      if (a.team === b.team || ta.lineIn >= tb.lineOut || tb.lineIn >= ta.lineOut) continue;
      // Until the first stops, with both driving alike: the other car, braking into its box that much
      // later, hasn't reached the first's box yet if it entered behind, and is past it if it entered ahead.
      const [first, other, tFirst, tOther] = ta.boxIn <= tb.boxIn ? [a, b, ta, tb] : [b, a, tb, ta];
      const toOtherBox = intoStop(tOther.boxIn - tFirst.boxIn, speed);
      if (tFirst.lineIn <= tOther.lineIn) gaps.push({ ahead: other.team, behind: first.team, most: toOtherBox });
      else gaps.push({ ahead: first.team, behind: other.team, most: -toOtherBox });
      // From when the last leaves its box, with both driving alike: a car that leaves the lane before it
      // has pulled away past its box; one that leaves the lane after it never catches it up.
      const [last, early, tLast, tEarly] = ta.boxOut >= tb.boxOut ? [a, b, ta, tb] : [b, a, tb, ta];
      const later = tLast.boxOut - tEarly.boxOut;
      if (tEarly.lineOut <= tLast.lineOut) gaps.push({ ahead: last.team, behind: early.team, most: fromStandstill(later, speed) });
      else gaps.push({ ahead: early.team, behind: last.team, most: -speed * later });
    }
  }
  return gaps;
}

/** Neighbouring teams' boxes are at least this far apart (m): Melbourne 2025's readings put them 16-19 m apart. */
const BOX_SPACING_METRES = 15;
/** Passes over the gaps that move boxes to meet them. */
const LANE_ORDER_PASSES = 200;

/**
 * Moves each pair of boxes too far apart for their gap towards each other until all are met: half each,
 * or all of it the one that isn't `measured` (placed by this race's own readings, which stay put). A
 * moved box is kept a box's width from the others, so two teams never share one.
 */
function keepLaneOrder(boxes: Map<string, number>, gaps: BoxGap[], measured: Set<string>, between: (box: number) => number): void {
  const evidence = new Map(boxes);
  for (let pass = 0; pass < LANE_ORDER_PASSES; pass++) {
    let worst = 0;
    // A box the times move comes no nearer another team's than a box's width (or than the evidence had
    // them), keeping to the side it is on now.
    for (const [team, box] of boxes) {
      if (Math.abs(box - evidence.get(team)!) < 0.01 || measured.has(team)) continue;
      for (const [other, otherBox] of boxes) {
        const apart = Math.abs(boxes.get(team)! - otherBox);
        const least = Math.min(BOX_SPACING_METRES, Math.abs(evidence.get(team)! - evidence.get(other)!));
        if (other === team || apart >= least) continue;
        worst = Math.max(worst, least - apart);
        const side = boxes.get(team)! >= otherBox ? 1 : -1;
        const share = measured.has(other) ? least - apart : (least - apart) / 2;
        boxes.set(team, between(boxes.get(team)! + side * share));
        if (!measured.has(other)) boxes.set(other, between(otherBox - side * share));
      }
    }
    for (const { ahead, behind, most } of gaps) {
      const [movesAhead, movesBehind] = [!measured.has(ahead), !measured.has(behind)];
      const excess = boxes.get(ahead)! - boxes.get(behind)! - most;
      if (excess <= 0 || !(movesAhead || movesBehind)) continue;
      worst = Math.max(worst, excess);
      const share = movesAhead && movesBehind ? excess / 2 : excess;
      if (movesAhead) boxes.set(ahead, between(boxes.get(ahead)! - share));
      if (movesBehind) boxes.set(behind, between(boxes.get(behind)! + share));
    }
    if (worst < 0.01) return;
  }
}
