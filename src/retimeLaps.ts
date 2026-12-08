// Some position feeds have the right places at the wrong moments: readings bunch up mid-lap and
// spread out later, so a car races ahead of where its lap timing says it can be, then waits for it
// (Budapest 2026: Bottas covered a tenth of a lap in 5 s and drew level with Sainz, 9 s up the
// road). The line crossings stay right, so those laps are retimed from the lap timing: the car
// follows its own recorded path, at the pace the field usually runs each part of the lap.
import { buildTrackPositions, lapFraction, leavesTrack, nearestOnPolyline, trackStatusAt, type DriverReplay, type Replay, type TrackPositions } from "./replayData";

/** The lap is split into this many stretches to measure the field's usual pace through it. */
const PROFILE_BINS = 50;
/** A lap whose trace strays further than this (seconds) from its lap timing is retimed. */
const DISTORTED_LAP_SECONDS = 2;
/** Laps this much slower than the car's usual pace had a real slowdown (a spin, damage): kept. */
const SLOW_LAP_SHARE = 1.07;
/** A reading further than this round the lap from the last one is jitter, not driving (share of a lap). */
const MAX_READING_JUMP = 0.25;
/** A retimed lap needs readings within this share of a lap of the line at both ends. */
const PATH_ENDS = 0.1;
/** A pit-lane starter reaches its usual pace this many seconds (time constant) after leaving the pit exit. */
const PIT_EXIT_ACCELERATION_SECONDS = 3;
/** Each stretch takes at least this share of the lap time: no faster than 1.7x the lap's average speed. */
const MIN_STRETCH_SHARE = 1 / PROFILE_BINS / 1.7;
/** A lap with readings on fewer than this share of its frames is rebuilt from its lap timing. */
const THIN_LAP_SHARE = 0.5;
/** A filled first lap pulls away from the grid reaching full pace with this time constant (seconds). */
const STANDING_START_SECONDS = 10;
/** A retired car's last lap longer than this many usual laps stopped short of the line. */
const INCOMPLETE_LAP_SHARE = 1.3;
/** Grid slots are this far apart (1/10 m), the pole-sitter's at the start line. */
const GRID_SLOT = 80;
/** A projected car stays at least this far (1/10 m) ahead of the projected cars below it on the grid. */
const ORDER_GAP = 20;
/** The longest after lights out a car is driven to its readings; a longer silence is left alone. */
const LONGEST_START_BLACKOUT_SECONDS = 30;
/** How quickly a projected car pulls away from its slot (time constant, seconds). */
const LAUNCH_SECONDS = 3;

/**
 * Retimes the laps whose position readings disagree with the lap timing (see top of file), and
 * returns every car's track positions as they now are (only the retimed cars worked out again).
 */
export function retimeDistortedLaps(replay: Replay): TrackPositions[] {
  const positions = buildTrackPositions(replay);
  const changed = new Set<DriverReplay>();
  const green = (from: number, to: number) =>
    ["GREEN", "YELLOW"].includes(trackStatusAt(replay, from)) &&
    !replay.trackStatus.some((change) => change.start > from && change.start < to && !["GREEN", "YELLOW"].includes(change.status));
  // Only cars with mostly real readings: the export fills the rest in crudely from timing, which
  // made a nonsense profile (Monaco 2026). With none, the profile is even by distance.
  const laps = replay.drivers.filter((driver) => (driver.measuredShare ?? 1) >= THIN_LAP_SHARE).flatMap((driver) => {
    const index = replay.drivers.indexOf(driver);
    const times = driver.laps.filter((lap) => lap.end != null).map((lap) => lap.end! - lap.start).sort((a, b) => a - b);
    const usual = times[Math.floor(times.length / 2)];
    return driver.laps
      .filter((lap) => lap.end != null && lap.lap > replay.firstLap && lap.end! - lap.start < usual * SLOW_LAP_SHARE)
      .filter((lap) => !driver.pitStops.some((stop) => stop.exit > lap.start && stop.entry < lap.end!) && green(lap.start, lap.end!))
      .map((lap) => ({ driver, index, start: lap.start, end: lap.end! }));
  });
  /** A lap's readings in the order driven, skipping ones that jump back (jitter around the line). */
  const lapPath = ({ driver, index, start, end }: (typeof laps)[number]) => {
    const path: { frame: number; fraction: number; x: number; y: number }[] = [];
    for (let frame = Math.ceil(start / replay.frameSeconds); frame <= Math.floor(end / replay.frameSeconds); frame++) {
      const fraction = positions[index].fraction[frame];
      if (Number.isNaN(fraction) || driver.x[frame] === null || driver.y[frame] === null) continue;
      const previous = path.length ? path[path.length - 1].fraction : 0;
      if (fraction < previous || fraction - previous > MAX_READING_JUMP) continue;
      path.push({ frame, fraction, x: driver.x[frame]!, y: driver.y[frame]! });
    }
    return path;
  };
  const paths = laps.map(lapPath);
  // Share of the lap time at which each car first reaches each stretch.
  const reached = laps.map(({ start, end }, lapIndex) => {
    const shares = new Array<number>(PROFILE_BINS).fill(NaN);
    for (const { frame, fraction } of paths[lapIndex]) {
      const bin = Math.floor(fraction * PROFILE_BINS);
      if (Number.isNaN(shares[bin])) shares[bin] = (frame * replay.frameSeconds - start) / (end - start);
    }
    return shares;
  });
  // The field's usual share of the lap time at the start of each stretch (the middle car).
  const usual = [0];
  for (let bin = 1; bin < PROFILE_BINS; bin++) {
    const shares = reached.map((lap) => lap[bin]).filter((share) => !Number.isNaN(share)).sort((a, b) => a - b);
    const share = shares.length ? shares[Math.floor(shares.length / 2)] : bin / PROFILE_BINS;
    // Every stretch takes some time: a flat profile sent cars through a stretch at 150 m/s (Alonso,
    // Monza 2026, on his retimed first lap).
    usual.push(Math.max(share, usual[bin - 1] + MIN_STRETCH_SHARE));
  }
  usual.push(Math.max(1, usual[PROFILE_BINS - 1] + MIN_STRETCH_SHARE));
  const total = usual[PROFILE_BINS];
  for (let bin = 0; bin <= PROFILE_BINS; bin++) usual[bin] /= total;
  /** How far round the lap a car usually is at this share of its lap time. */
  const fractionAt = (share: number) => {
    let bin = 0;
    while (bin < PROFILE_BINS - 1 && usual[bin + 1] <= share) bin++;
    const span = usual[bin + 1] - usual[bin];
    return (bin + (span > 0 ? (share - usual[bin]) / span : 0)) / PROFILE_BINS;
  };
  const lapDistances = distancesAlong(replay.track.outline);
  laps.forEach(({ driver, start, end }, lapIndex) => {
    const strays = reached[lapIndex].some((share, bin) => !Number.isNaN(share) && Math.abs(share - usual[bin]) * (end - start) > DISTORTED_LAP_SECONDS);
    if (!strays) return;
    const path = paths[lapIndex];
    // Only a lap whose readings cover it from line to line can be retimed along them.
    if (path.length < 2 || path[0].fraction > PATH_ENDS || path[path.length - 1].fraction < 1 - PATH_ENDS) return;
    changed.add(driver);
    let along = 0;
    for (let frame = Math.ceil(start / replay.frameSeconds); frame <= Math.floor(end / replay.frameSeconds); frame++) {
      const target = fractionAt((frame * replay.frameSeconds - start) / (end - start));
      while (along < path.length - 2 && path[along + 1].fraction < target) along++;
      const [a, b] = [path[along], path[along + 1]];
      const t = Math.min(Math.max((target - a.fraction) / Math.max(b.fraction - a.fraction, 1e-9), 0), 1);
      driver.x[frame] = Math.round(a.x + (b.x - a.x) * t);
      driver.y[frame] = Math.round(a.y + (b.y - a.y) * t);
      keepDrawnOnTrack(replay.track.outline, driver, frame, evenlyAlong(replay.track.outline, lapDistances, target % 1));
    }
  });
  for (const driver of retimePitLaneStarts(replay, usual, fractionAt)) changed.add(driver);
  for (const driver of fillThinLaps(replay, positions, fractionAt)) changed.add(driver);
  return buildTrackPositions(replay, positions, changed);
}

/**
 * Where a retimed frame is off the track (a straight line between readings across a bend, or a
 * recorded path that strays), notes the place to draw it instead: that far round the track, which
 * moves on steadily even where the recorded path has a long hole (Russell, Bahrain 2025).
 */
function keepDrawnOnTrack(outline: [number, number][], driver: DriverReplay, frame: number, [x, y]: [number, number]): void {
  if (!leavesTrack(outline, [driver.x[frame]!, driver.y[frame]!])) return;
  (driver.drawnOnTrack ??= []).push([frame, x, y]);
}

/**
 * A pit-lane starter's first lap, from leaving the pit lane to crossing the line, retimed from
 * those two known moments at the field's usual pace through each part of the lap. Its readings on
 * that lap are cleared at the start and then far ahead of where it can be, so it stopped on track
 * and then raced faster than any car to catch them (Lawson and Alonso, Monza 2026).
 */
function retimePitLaneStarts(replay: Replay, usual: number[], fractionAt: (share: number) => number): DriverReplay[] {
  const { outline, pitLane } = replay.track;
  const retimed: DriverReplay[] = [];
  if (pitLane.length < 2) return retimed;
  const exit = lapFraction(outline, pitLane[pitLane.length - 1]);
  if (exit > 0.5) return retimed; // the pit exit is before the line: the first lap is barely driven
  // The usual share of a lap's time at which cars reach the pit exit.
  const bin = Math.min(Math.floor(exit * PROFILE_BINS), PROFILE_BINS - 1);
  const atExit = usual[bin] + (usual[bin + 1] - usual[bin]) * (exit * PROFILE_BINS - bin);
  const along = distancesAlong(outline);
  for (const driver of replay.drivers.filter((car) => car.pitLaneStart)) {
    const release = driver.pitStops.find((stop) => stop.entry < replay.lightsOut)?.exit;
    const lineAt = driver.laps.find((lap) => lap.lap === replay.firstLap)?.end;
    if (release === undefined || lineAt == null || lineAt <= release) continue;
    retimed.push(driver);
    // It pulls away from a standstill: time is stretched at first, settling to the usual pace
    // within a few seconds (speed builds as 1 - e^(-t / PIT_EXIT_ACCELERATION_SECONDS)).
    const duration = lineAt - release;
    const pulledAway = (elapsed: number) => fromStandstill(elapsed, PIT_EXIT_ACCELERATION_SECONDS);
    for (let frame = Math.ceil(release / replay.frameSeconds); frame <= Math.floor(lineAt / replay.frameSeconds); frame++) {
      const elapsed = frame * replay.frameSeconds - release;
      const share = atExit + (1 - atExit) * (pulledAway(elapsed) / pulledAway(duration));
      [driver.x[frame], driver.y[frame]] = evenlyAlong(outline, along, fractionAt(share) % 1);
    }
  }
  return retimed;
}

/**
 * Laps with readings on under half their frames are rebuilt from their official start and end, at
 * the field's usual pace through each part of the lap (Monaco 2026: readings for 4% of the race).
 * In- and out-laps are left alone: the pit lane is drawn from the stop's own timing.
 */
function fillThinLaps(replay: Replay, positions: TrackPositions[], fractionAt: (share: number) => number): DriverReplay[] {
  const { outline } = replay.track;
  const along = distancesAlong(outline);
  const filled: DriverReplay[] = [];
  const startAt = replay.track.startLine ? lapFraction(outline, replay.track.startLine) : 0;
  // The field's usual lap, to tell a retired car's last lap that stopped short from a whole one.
  const lapTimes = replay.drivers.flatMap((car) => car.laps.filter((lap) => lap.end != null).map((lap) => lap.end! - lap.start)).sort((a, b) => a - b);
  const fieldLap = lapTimes[Math.floor(lapTimes.length / 2)] ?? Infinity;
  const lapMetres = along[outline.length] / 10;
  replay.drivers.forEach((driver, index) => {
    // The export fills a car's missing positions crudely from timing, so a car with few real
    // readings (measuredShare) has every lap rebuilt, not just the empty ones, pit laps included
    // (the pit lane itself is drawn from the stop's timing).
    const mostlyFilledIn = (driver.measuredShare ?? 1) < THIN_LAP_SHARE;
    // Before lights out its readings are the crude fill too, which could put it up the road and
    // hold it ahead in the tower: cleared, so it waits in its grid slot (Stroll, Shanghai 2026).
    if (mostlyFilledIn) {
      for (let frame = 0; frame < replay.lightsOut / replay.frameSeconds; frame++) [driver.x[frame], driver.y[frame]] = [null, null];
      filled.push(driver);
    }
    const result = replay.results.find((r) => r.number === driver.number);
    const retired = result !== undefined && !result.classified;
    const lastLap = driver.laps[driver.laps.length - 1];
    for (const lap of driver.laps) {
      if (lap.end == null || lap.end <= lap.start) continue;
      // A retired car's last lap that stopped short ends where it stopped, not at the line (Hadjar,
      // Melbourne 2025); one it completed into the pits is rebuilt (Verstappen, Monaco 2026).
      if (retired && lap === lastLap && lap.end - lap.start > INCOMPLETE_LAP_SHARE * fieldLap) continue;
      if (!mostlyFilledIn && driver.pitStops.some((stop) => stop.exit > lap.start && stop.entry < lap.end!)) continue;
      const [first, last] = [Math.ceil(lap.start / replay.frameSeconds), Math.floor(lap.end / replay.frameSeconds)];
      let measured = 0;
      for (let frame = first; frame <= last; frame++) if (!Number.isNaN(positions[index].fraction[frame])) measured++;
      if (!mostlyFilledIn && measured >= (last - first + 1) * THIN_LAP_SHARE) continue;
      // The first lap starts from the car's grid slot (8 m apart behind the start line), not the line.
      const isFirst = lap.lap === replay.firstLap && driver.gridPosition !== null && !driver.pitLaneStart;
      // A start line just before the timing line (Monaco) reads near 1: count it as just behind 0.
      const startBehindLine = startAt > 0.5 ? startAt - 1 : startAt;
      const fromFraction = isFirst ? startBehindLine - ((driver.gridPosition! - 1) * 8) / lapMetres : 0;
      for (let frame = first; frame <= last; frame++) {
        const share = (frame * replay.frameSeconds - lap.start) / (lap.end - lap.start);
        // From a standing start: it pulls away, settling to its usual pace (Stroll, Shanghai 2026).
        const elapsed = frame * replay.frameSeconds - lap.start;
        const pulled = fromStandstill(elapsed, STANDING_START_SECONDS) / fromStandstill(lap.end - lap.start, STANDING_START_SECONDS);
        const fraction = isFirst ? fromFraction + (1 - fromFraction) * pulled : fractionAt(share);
        [driver.x[frame], driver.y[frame]] = evenlyAlong(outline, along, ((fraction % 1) + 1) % 1);
      }
      if (!filled.includes(driver)) filled.push(driver);
    }
  });
  return filled;
}

/** The cars the exported feed has nothing for as the lights go out. Ask before any clean-up. */
export function silentAtLightsOut(replay: Replay): Set<DriverReplay> {
  const lightsOut = Math.ceil(replay.lightsOut / replay.frameSeconds);
  return new Set(replay.drivers.filter((driver) => driver.x[lightsOut] === null));
}

/**
 * A grid car the feed is silent for as the lights go out vanished from the map until it returned
 * (Shanghai 2026: 3 to 7 s). It's driven along the track from its grid slot to its first reading,
 * pulling away from a standstill, and marked as projected until then. Grid order is kept: a car
 * moves up to stay ahead of those projected below it, but never past its own first reading, so
 * each joins its readings without a jump. No reading is written over, and cars whose start
 * readings the clean-up removed aren't `silent` and are left alone. Returns the cars changed.
 */
export function projectStartBlackouts(replay: Replay, silent: Set<DriverReplay>): DriverReplay[] {
  const { outline, startLine } = replay.track;
  if (!startLine) return [];
  const { frameSeconds } = replay;
  const along = distancesAlong(outline);
  const lapLength = along[outline.length];
  const distanceOf = (point: [number, number]) => {
    const { index, t } = nearestOnPolyline(outline, point, true);
    return along[index] + (along[index + 1] - along[index]) * t;
  };
  const startAt = distanceOf(startLine);
  /** How far past the start line a car's reading is, the short way round (negative: behind). */
  const pastStart = (driver: DriverReplay, frame: number) => {
    if (driver.x[frame] == null || driver.y[frame] == null) return null;
    const from = distanceOf([driver.x[frame]!, driver.y[frame]!]) - startAt;
    return (((from % lapLength) + 1.5 * lapLength) % lapLength) - 0.5 * lapLength;
  };
  const lightsOut = Math.ceil(replay.lightsOut / frameSeconds);
  const latest = lightsOut + Math.round(LONGEST_START_BLACKOUT_SECONDS / frameSeconds);
  const didNotStart = new Set(replay.results.filter((r) => r.status === "Did not start").map((r) => r.number));
  const grid = replay.drivers
    .filter((driver) => !driver.pitLaneStart && driver.gridPosition !== null && !didNotStart.has(driver.number))
    .sort((a, b) => b.gridPosition! - a.gridPosition!); // back of the grid first
  /** The furthest any projected car further down the grid has got, at each frame of the start. */
  const below = new Map<number, number>();
  return grid.filter((driver) => {
    if (!silent.has(driver)) return false;
    let first = lightsOut;
    while (first <= latest && driver.x[first] == null) first++;
    // Behind the car above on the grid where its readings put it further back than its slot.
    const above = replay.drivers.find((other) => other.gridPosition === driver.gridPosition! - 1 && !silent.has(other));
    const aboveAt = above ? pastStart(above, lightsOut) : null;
    const slot = Math.min(-(driver.gridPosition! - 1) * GRID_SLOT, (aboveAt ?? Infinity) - ORDER_GAP);
    const target = first > lightsOut && first <= latest ? pastStart(driver, first) : null;
    if (target === null || target <= slot) return false;
    const duration = first * frameSeconds - replay.lightsOut;
    let reached = slot;
    for (let frame = lightsOut; frame < first; frame++) {
      const elapsed = frame * frameSeconds - replay.lightsOut;
      const share = fromStandstill(elapsed, LAUNCH_SECONDS) / fromStandstill(duration, LAUNCH_SECONDS);
      const aheadOfBelow = Math.min((below.get(frame) ?? -Infinity) + ORDER_GAP, target);
      reached = Math.max(reached, slot + (target - slot) * share, aheadOfBelow);
      [driver.x[frame], driver.y[frame]] = pointAlong(outline, along, (startAt + reached + lapLength) % lapLength);
      below.set(frame, Math.max(below.get(frame) ?? -Infinity, reached));
    }
    driver.projectedUntil = first * frameSeconds;
    return true;
  });
}

/** Seconds of driving covered after `elapsed` seconds from a standstill, reaching full pace with time constant `seconds`. */
function fromStandstill(elapsed: number, seconds: number): number {
  return elapsed - seconds * (1 - Math.exp(-elapsed / seconds));
}

/** Distance round the lap at each outline point (and the full lap at the end). */
function distancesAlong(outline: [number, number][]): number[] {
  const along = [0];
  for (let i = 1; i <= outline.length; i++) {
    const [[ax, ay], [bx, by]] = [outline[i - 1], outline[i % outline.length]];
    along.push(along[i - 1] + Math.hypot(bx - ax, by - ay));
  }
  return along;
}

/**
 * The point a share of the lap round the outline, spreading each of the profile's stretches evenly
 * by distance: outline points aren't evenly spaced, so moving evenly by point gave steps of 18 m
 * then 74 m (Alonso, Monza 2026).
 */
function evenlyAlong(outline: [number, number][], along: number[], fraction: number): [number, number] {
  const length = outline.length;
  /** Distance round the lap at an outline position (a point number, possibly between points). */
  const distanceAt = (position: number) => {
    const whole = Math.min(Math.floor(position), length - 1);
    return along[whole] + (along[whole + 1] - along[whole]) * (position - whole);
  };
  const bin = Math.min(Math.floor(fraction * PROFILE_BINS), PROFILE_BINS - 1);
  const [from, to] = [distanceAt((bin / PROFILE_BINS) * length), distanceAt(((bin + 1) / PROFILE_BINS) * length)];
  return pointAlong(outline, along, from + (to - from) * (fraction * PROFILE_BINS - bin));
}

/** The point `target` (1/10 m) round the outline. */
function pointAlong(outline: [number, number][], along: number[], target: number): [number, number] {
  const length = outline.length;
  let index = 0;
  while (index < length - 1 && along[index + 1] < target) index++;
  const t = (target - along[index]) / Math.max(along[index + 1] - along[index], 1e-9);
  const [[ax, ay], [bx, by]] = [outline[index], outline[(index + 1) % length]];
  return [Math.round(ax + (bx - ax) * t), Math.round(ay + (by - ay) * t)];
}
