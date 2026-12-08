// The fault harness's made-up world (docs/pit-core-architecture.md): a track loop with a pit lane beside
// its main straight, one clean pit pass whose true distance is known at every moment, and the damage
// each fault family of docs/edge-cases.md does to it. World coordinates are metres.
import { AROUND_SECONDS, phaseWindows, type Cause, type Phase } from "./edgeCases";
import type { PitStop, Point, Replay } from "./replayData";
import type { PitPath, PitPlaces, PitTiming, PitWindow } from "./solver/types";

export const FRAME_SECONDS = 0.5;
const LIMIT_KMH = 80;
const LIMIT_SPEED = LIMIT_KMH / 3.6;
/** Speed on the open track (m/s), the same everywhere. */
const RACING_SPEED = 75;
/** Accelerations (m/s2): off the grid and out of the box, into the lane, into the box, after the exit line. */
const PULL_AWAY = 12;
const LANE_BRAKING = 25;
const BOX_BRAKING = 15;
const REJOINING = 10;
/** Braking for the lane ends this far (m) before the entry timing line. */
const BRAKED_BEFORE_LINE = 15;
const BOX_SECONDS = 2.5;

/** The loop is a rounded rectangle; its bottom straight runs along y = 0 and is driven towards +x. */
const HALF_STRAIGHT = 750;
const HEIGHT = 500;
const RADIUS = 150;
const TRACK_STEP = 12;
const FINISH_X = -100;
/** The pit lane leaves the straight here, runs LANE_OFFSET inside it and rejoins. */
const LANE_FROM_X = -300;
const LANE_TO_X = 250;
const LANE_STEP = 5;
const LANE_OFFSET = 20;
const LANE_RAMP = 70;
/** The timing lines are this far inside each end of the lane; the box this far along it. */
const LINE_INSET = 80;
const BOX_ALONG = 240;
/** The path covers this much track before and after the lane. */
const PATH_BEFORE = 1400;
const PATH_AFTER = 1450;

const LIGHTS_OUT = 10;
const GRID_BEHIND = 8;
const LAPS = 6;
/** The stop is made as this lap ends, the line being crossed in the pit lane. */
const PIT_LAP = 3;

export type FaultFamily =
  | "clean"
  | Exclude<Cause, "readings look sound: drawing step suspected">
  | "timing shifted"
  | "no readings";

export type LanePhase = "entry" | "travel in" | "box" | "travel out" | "exit";
export type PassPhase = Exclude<Phase, "lane">;
/** The moment or stretch of the stop a damage is aimed at. */
export type Hit = PassPhase | "entry line" | "exit line" | "whole stay";

export interface World {
  /** The race as exported, with its one car, undamaged. */
  replay: Replay;
  path: PitPath;
  places: PitPlaces;
  /** The true stop and official times. */
  stop: PitStop & { boxIn: number; boxOut: number };
  timing: PitTiming;
  limitKmh: number;
  /** The window's frame times, from before pit entry to after pit exit. */
  times: number[];
  /** The car's true distance along the path. */
  trueS: (seconds: number) => number;
}

/** Everything a chain is given. */
export interface DamagedPass {
  /** The race as exported, with the damage in it. */
  replay: Replay;
  window: PitWindow;
  /** The car's timing progress moved ahead of (negative: behind) its readings from this moment. */
  progressShift: { metres: number; at: number } | null;
}

export interface DamageCase {
  family: FaultFamily;
  hit: Hit;
  detail: string;
  input: DamagedPass;
  world: World;
}

const length = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);

function distancesAlong(points: Point[]): number[] {
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + length(points[i - 1], points[i]));
  return along;
}

/** The segment of a path holding distance `s`, and how far along it (0-1). */
function segmentAt({ points, along }: Pick<PitPath, "points" | "along">, s: number) {
  let i = 1;
  while (i < points.length - 1 && along[i] < s) i++;
  const t = Math.min(Math.max((s - along[i - 1]) / (along[i] - along[i - 1] || 1), 0), 1);
  return { from: points[i - 1], to: points[i], t };
}

export function pointOnPath(path: Pick<PitPath, "points" | "along">, s: number): Point {
  const { from, to, t } = segmentAt(path, s);
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
}

/** `metres` to the left of the path at `s` (towards the garages on the straight). */
function besidePath(path: PitPath, s: number, spot: Point, metres: number): Point {
  const { from, to } = segmentAt(path, s);
  const size = length(from, to) || 1;
  return [spot[0] - ((to[1] - from[1]) / size) * metres, spot[1] + ((to[0] - from[0]) / size) * metres];
}

/** The loop's corners, starting at the finish line. */
function loopPoints(): Point[] {
  const line = (from: Point, to: Point): Point[] => {
    const steps = Math.ceil(length(from, to) / TRACK_STEP);
    return Array.from({ length: steps }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps]);
  };
  const arc = ([x, y]: Point, startTurns: number): Point[] => {
    const steps = Math.ceil((RADIUS * Math.PI) / 2 / TRACK_STEP);
    return Array.from({ length: steps }, (_, i) => {
      const angle = ((startTurns + i / steps) * Math.PI) / 2;
      return [x + RADIUS * Math.cos(angle), y + RADIUS * Math.sin(angle)];
    });
  };
  const [right, left] = [HALF_STRAIGHT, -HALF_STRAIGHT];
  const [low, high] = [RADIUS, HEIGHT - RADIUS];
  return [
    ...line([FINISH_X, 0], [right, 0]),
    ...arc([right, low], -1),
    ...line([right + RADIUS, low], [right + RADIUS, high]),
    ...arc([right, high], 0),
    ...line([right, HEIGHT], [left, HEIGHT]),
    ...arc([left, high], 1),
    ...line([left - RADIUS, high], [left - RADIUS, low]),
    ...arc([left, low], 2),
    ...line([left, 0], [FINISH_X, 0]),
  ];
}

function lanePoints(): Point[] {
  return Array.from({ length: (LANE_TO_X - LANE_FROM_X) / LANE_STEP + 1 }, (_, i) => {
    const x = LANE_FROM_X + i * LANE_STEP;
    const share = Math.min((x - LANE_FROM_X) / LANE_RAMP, (LANE_TO_X - x) / LANE_RAMP, 1);
    return [x, LANE_OFFSET * share * share * (3 - 2 * share)];
  });
}

/** A car's drive as stretches of constant acceleration, built up in order from a standing start. */
function drive(startDistance: number) {
  const stretches: { time: number; distance: number; speed: number; acceleration: number }[] = [];
  let [time, distance, speed] = [0, startDistance, 0];
  const hold = (seconds: number, acceleration = 0) => {
    stretches.push({ time, distance, speed, acceleration });
    time += seconds;
    distance += speed * seconds + (acceleration * seconds * seconds) / 2;
    speed += acceleration * seconds;
  };
  const distanceAt = (seconds: number) => {
    const stretch = stretches.filter(({ time }) => time <= seconds).at(-1) ?? stretches[0];
    const since = seconds - stretch.time;
    return stretch.distance + stretch.speed * since + (stretch.acceleration * since * since) / 2;
  };
  return {
    stand: (seconds: number) => hold(seconds),
    changeSpeed(target: number, rate: number) {
      hold(Math.abs(target - speed) / rate, Math.sign(target - speed) * rate);
      speed = target;
    },
    cruiseTo: (target: number) => hold((target - distance) / speed),
    now: () => time,
    distanceAt,
    /** When the car first reaches `target`. */
    timeAt(target: number) {
      let [low, high] = [0, time];
      for (let i = 0; i < 60; i++) {
        const middle = (low + high) / 2;
        if (distanceAt(middle) >= target) high = middle;
        else low = middle;
      }
      return high;
    },
  };
}

/** The distance covered while changing between two speeds at `rate`. */
const speedChangeMetres = (from: number, to: number, rate: number) => Math.abs(from * from - to * to) / (2 * rate);

export function cleanWorld(): World {
  const loop = loopPoints();
  const closed = [...loop, loop[0]];
  const loopPath = { points: closed, along: distancesAlong(closed) };
  const lap = loopPath.along[loop.length];
  const onLoop = (distance: number) => pointOnPath(loopPath, ((distance % lap) + lap) % lap);
  const lane = lanePoints();
  const laneAlong = distancesAlong(lane);
  const laneLength = laneAlong[lane.length - 1];
  /** What the lane's bends add to the distance driven, against the straight beside it. */
  const laneExtra = laneLength - (LANE_TO_X - LANE_FROM_X);

  // Race distance counts metres driven from the finish line; the lane replaces a stretch of the straight.
  const laneFrom = PIT_LAP * lap - (FINISH_X - LANE_FROM_X);
  const pathFrom = laneFrom - PATH_BEFORE;
  const laneTo = PIT_LAP * lap + (LANE_TO_X - FINISH_X);
  const trackStretch = (from: number, to: number): Point[] => {
    const inside: Point[] = [];
    for (let turn = Math.floor(from / lap); turn * lap < to; turn++) {
      loop.forEach((point, i) => {
        const distance = turn * lap + loopPath.along[i];
        if (distance > from + 0.5 && distance < to - 0.5) inside.push(point);
      });
    }
    return [onLoop(from), ...inside, onLoop(to)];
  };
  const points = [
    ...trackStretch(pathFrom, laneFrom).slice(0, -1),
    ...lane,
    ...trackStretch(laneTo, laneTo + PATH_AFTER).slice(1),
  ];
  const along = distancesAlong(points);
  const path: PitPath = { points, along, laneStart: along[points.indexOf(lane[0])], laneEnd: along[points.indexOf(lane[lane.length - 1])] };
  const laneAt = (x: number) => path.laneStart + laneAlong[(x - LANE_FROM_X) / LANE_STEP];
  const places: PitPlaces = {
    lineIn: path.laneStart + LINE_INSET,
    lineOut: path.laneEnd - LINE_INSET,
    box: laneAt(LANE_FROM_X + BOX_ALONG),
    finishLine: laneAt(FINISH_X),
  };
  const raceDistance = (s: number) => pathFrom + s;
  const lapLine = (number: number) =>
    number === PIT_LAP ? raceDistance(places.finishLine!) : number * lap + (number > PIT_LAP ? laneExtra : 0);

  const car = drive(-GRID_BEHIND);
  car.stand(LIGHTS_OUT);
  car.changeSpeed(RACING_SPEED, PULL_AWAY);
  car.cruiseTo(raceDistance(places.lineIn) - BRAKED_BEFORE_LINE - speedChangeMetres(RACING_SPEED, LIMIT_SPEED, LANE_BRAKING));
  car.changeSpeed(LIMIT_SPEED, LANE_BRAKING);
  car.cruiseTo(raceDistance(places.box) - speedChangeMetres(LIMIT_SPEED, 0, BOX_BRAKING));
  car.changeSpeed(0, BOX_BRAKING);
  const boxIn = car.now();
  car.stand(BOX_SECONDS);
  const boxOut = car.now();
  car.changeSpeed(LIMIT_SPEED, PULL_AWAY);
  car.cruiseTo(raceDistance(places.lineOut));
  car.changeSpeed(RACING_SPEED, REJOINING);
  car.cruiseTo(lapLine(LAPS) + 20 * RACING_SPEED);

  const reaches = (s: number) => car.timeAt(raceDistance(s));
  const ends = Array.from({ length: LAPS }, (_, i) => car.timeAt(lapLine(i + 1)));
  const [lineIn, lineOut] = [reaches(places.lineIn), reaches(places.lineOut)];
  const stop = { entry: reaches(path.laneStart), exit: reaches(path.laneEnd), laneTime: lineOut - lineIn, boxIn, boxOut };
  const firstFrame = Math.ceil((stop.entry - AROUND_SECONDS) / FRAME_SECONDS);
  const lastFrame = Math.floor((stop.exit + AROUND_SECONDS) / FRAME_SECONDS);
  const times = Array.from({ length: lastFrame - firstFrame + 1 }, (_, i) => (firstFrame + i) * FRAME_SECONDS);
  const timing: PitTiming = {
    lineIn,
    lineOut,
    boxIn,
    boxOut,
    lapEnds: ends.filter((end) => end >= times[0] && end <= times[times.length - 1]),
  };

  const raceFinish = ends[LAPS - 1];
  const frameCount = Math.ceil((raceFinish + 10) / FRAME_SECONDS);
  const spotAt = (seconds: number): Point => {
    const distance = car.distanceAt(seconds);
    if (distance >= pathFrom && distance <= raceDistance(along[along.length - 1])) return pointOnPath(path, distance - pathFrom);
    // After the lane, race distance includes the little the lane's bends added.
    return onLoop(distance > laneFrom ? distance - laneExtra : distance);
  };
  const spots = Array.from({ length: frameCount }, (_, frame) => spotAt(frame * FRAME_SECONDS));
  const outline = loop.map(([x, y]): Point => [Math.round(x * 10), Math.round(y * 10)]);
  const replay: Replay = {
    event: "Fault harness",
    year: 2026,
    location: "Nowhere",
    session: "Race",
    firstLap: 1,
    lapCount: LAPS,
    totalLaps: LAPS,
    raceFinish,
    lightsOut: LIGHTS_OUT,
    frameSeconds: FRAME_SECONDS,
    frameCount,
    track: {
      outline,
      sectorLines: [0, 1, 2].map((third) => outline[Math.floor((third * outline.length) / 3)]),
      pitLane: lane.map(([x, y]): Point => [Math.round(x * 10), Math.round(y * 10)]),
      startLine: outline[0],
    },
    trackStatus: [],
    marshalSectorCount: 15,
    raceControl: [],
    results: [
      {
        number: "1",
        firstName: "Test",
        lastName: "Driver",
        team: "Harness",
        position: 1,
        classified: true,
        status: "Finished",
        lapsCompleted: LAPS,
        gapSeconds: 0,
        raceTimeSeconds: raceFinish - LIGHTS_OUT,
        points: 25,
        gridPosition: 1,
        qualifyingPosition: 1,
        qualifyingTimeSet: true,
        fastestLap: true,
      },
    ],
    drivers: [
      {
        number: "1",
        code: "TST",
        team: "Harness",
        color: "#00a0dd",
        gridPosition: 1,
        pitLaneStart: false,
        pitStops: [stop],
        laps: ends.map((end, i) => ({ lap: i + 1, start: i === 0 ? LIGHTS_OUT : ends[i - 1], end, compound: "MEDIUM" as const, tyreLaps: i + 1 })),
        x: spots.map(([x]) => Math.round(x * 10)),
        y: spots.map(([, y]) => Math.round(y * 10)),
      },
    ],
  };
  return { replay, path, places, stop, timing, limitKmh: LIMIT_KMH, times, trueS: (seconds) => car.distanceAt(seconds) - pathFrom };
}

interface Changes {
  /** Edits the window's readings (metres), one per frame. */
  readings?: (spots: (Point | null)[]) => void;
  /** Official times that are wrong in the data. */
  stop?: Partial<PitStop>;
  lines?: Partial<Pick<PitTiming, "lineIn" | "lineOut">>;
  progressShift?: DamagedPass["progressShift"];
}

function damaged(world: World, family: FaultFamily, hit: Hit, detail: string, changes: Changes): DamageCase {
  const replay = structuredClone(world.replay);
  const driver = replay.drivers[0];
  const firstFrame = Math.round(world.times[0] / FRAME_SECONDS);
  const spots = world.times.map((_, i): Point | null => [driver.x[firstFrame + i]! / 10, driver.y[firstFrame + i]! / 10]);
  changes.readings?.(spots);
  // Readings are exported in whole tenths of a metre.
  const exported = spots.map((spot): Point | null => spot && [Math.round(spot[0] * 10), Math.round(spot[1] * 10)]);
  exported.forEach((spot, i) => {
    driver.x[firstFrame + i] = spot?.[0] ?? null;
    driver.y[firstFrame + i] = spot?.[1] ?? null;
  });
  const stop: PitStop = { ...world.stop, ...changes.stop };
  const timing: PitTiming = { ...world.timing, boxIn: stop.boxIn, boxOut: stop.boxOut, ...changes.lines };
  stop.laneTime = timing.lineOut! - timing.lineIn!;
  driver.pitStops = [stop];
  const window: PitWindow = {
    path: world.path,
    places: world.places,
    timing,
    readings: world.times.map((time, i) => ({ time, spot: exported[i] && [exported[i][0] / 10, exported[i][1] / 10] })),
    limitKmh: world.limitKmh,
    startS: null,
    endS: null,
  };
  return { family, hit, detail, world, input: { replay, window, progressShift: changes.progressShift ?? null } };
}

/** The stretch of time a hit names (a moment for the timing lines). */
function hitSpan({ stop, timing }: World, hit: Hit): { from: number; to: number } {
  if (hit === "entry line") return { from: timing.lineIn!, to: timing.lineIn! };
  if (hit === "exit line") return { from: timing.lineOut!, to: timing.lineOut! };
  if (hit === "whole stay") return { from: stop.entry, to: stop.exit };
  return phaseWindows(stop).find((window) => window.phase === hit)!;
}

const middleOf = (world: World, hit: Hit) => {
  const { from, to } = hitSpan(world, hit);
  return (from + to) / 2;
};

/** The window frames covering `seconds` centred on the middle of a hit. */
function framesAbout(world: World, hit: Hit, seconds: number): number[] {
  const count = Math.max(Math.round(seconds / FRAME_SECONDS), 1);
  const first = Math.round((middleOf(world, hit) - ((count - 1) * FRAME_SECONDS) / 2 - world.times[0]) / FRAME_SECONDS);
  return Array.from({ length: count }, (_, i) => first + i).filter((frame) => frame >= 0 && frame < world.times.length);
}

/** The window frames within a hit's stretch of time. */
function framesWithin(world: World, hit: Hit): number[] {
  const { from, to } = hitSpan(world, hit);
  return world.times.flatMap((time, frame) => (time >= from && time <= to ? [frame] : []));
}

export const cleanPass = (world: World) => damaged(world, "clean", "whole stay", "undamaged", {});

export const missingReadings = (world: World, hit: Hit, seconds: number) =>
  damaged(world, "readings missing", hit, `${seconds} s`, {
    readings: (spots) => framesAbout(world, hit, seconds).forEach((frame) => (spots[frame] = null)),
  });

/** The feed repeats the last reading for `seconds`, then catches up. */
export const frozenReadings = (world: World, hit: Hit, seconds: number) =>
  damaged(world, "readings frozen", hit, `${seconds} s`, {
    readings: (spots) => {
      const frames = framesAbout(world, hit, seconds);
      const held = spots[Math.max(frames[0] - 1, 0)];
      for (const frame of frames) spots[frame] = held;
    },
  });

export type JumpDirection = "ahead" | "behind" | "aside";

/** A few readings land `metres` away: further along or back down the path, or off it to the side. */
export const jumpedReadings = (world: World, hit: Hit, metres: number, seconds: number, direction: JumpDirection) =>
  damaged(world, "readings jump", hit, `${metres} m ${direction} for ${seconds} s`, {
    readings: (spots) => {
      for (const frame of framesAbout(world, hit, seconds)) {
        const s = world.trueS(world.times[frame]);
        spots[frame] =
          direction === "aside"
            ? besidePath(world.path, s, pointOnPath(world.path, s), metres)
            : pointOnPath(world.path, s + (direction === "ahead" ? metres : -metres));
      }
    },
  });

/** Frames a step back takes to reach its furthest point. */
const STEP_BACK_FRAMES = 3;

/** From the middle of the hit the readings run `metres` backwards, then return to the car. */
export const steppedBackReadings = (world: World, hit: Hit, metres: number) =>
  damaged(world, "readings step back", hit, `${metres} m`, {
    readings: (spots) => {
      const start = Math.round((middleOf(world, hit) - world.times[0]) / FRAME_SECONDS) - 1;
      const from = world.trueS(world.times[start]);
      for (let k = 1; k <= STEP_BACK_FRAMES; k++) spots[start + k] = pointOnPath(world.path, from - (metres * k) / STEP_BACK_FRAMES);
    },
  });

/** The readings of one phase (or the whole stay) sit `metres` to the side of the lane (negative: the track side). */
export const readingsOffLane = (world: World, hit: LanePhase | "whole stay", metres: number) =>
  damaged(world, "readings away from the pit lane", hit, `${metres} m`, {
    readings: (spots) => {
      for (const frame of framesWithin(world, hit)) {
        const spot = spots[frame];
        if (spot) spots[frame] = besidePath(world.path, world.trueS(world.times[frame]), spot, metres);
      }
    },
  });

/** The phase's driving is read `factor` times too soon, then the readings wait for the car. */
export const compressedReadings = (world: World, hit: Exclude<PassPhase, "box">, factor: number) =>
  damaged(world, "readings too fast", hit, `${factor} times`, {
    readings: (spots) => {
      const { from, to } = hitSpan(world, hit);
      for (const frame of framesWithin(world, hit)) {
        const shown = Math.min(from + factor * (world.times[frame] - from), to);
        spots[frame] = pointOnPath(world.path, world.trueS(shown));
      }
    },
  });

/** Sound readings, but the timing progress the current chain smooths by is `metres` off at the exit. */
export const shiftedProgress = (world: World, hit: "exit" | "rejoin", metres: number) =>
  damaged(world, "display smoothing moved the car", hit, `${metres} m`, {
    progressShift: { metres, at: middleOf(world, hit) },
  });

/** Sound readings, but the official times at one end of the stay or at the box are `seconds` late. */
export function shiftedTiming(world: World, hit: "entry" | "box" | "exit", seconds: number): DamageCase {
  const { stop, timing } = world;
  const changes: Record<typeof hit, Changes> = {
    entry: { stop: { entry: stop.entry + seconds }, lines: { lineIn: timing.lineIn! + seconds } },
    box: { stop: { boxIn: stop.boxIn + seconds, boxOut: stop.boxOut + seconds } },
    exit: { stop: { exit: stop.exit + seconds }, lines: { lineOut: timing.lineOut! + seconds } },
  };
  return damaged(world, "timing shifted", hit, `${seconds} s`, changes[hit]);
}

export const noBoxTimes = (world: World) =>
  damaged(world, "timing shifted", "box", "no box times", { stop: { boxIn: null, boxOut: null } });

export const noReadings = (world: World) =>
  damaged(world, "no readings", "whole stay", "whole window", { readings: (spots) => spots.fill(null) });

const PASS_PHASES: PassPhase[] = ["approach", "entry", "travel in", "box", "travel out", "exit", "rejoin"];
const LANE_PHASES: LanePhase[] = ["entry", "travel in", "box", "travel out", "exit"];

const changesAnything = ({ input, world }: DamageCase, clean: DamagedPass) =>
  input.progressShift !== null ||
  JSON.stringify([input.window.readings, input.window.timing, input.replay.drivers[0].pitStops]) !==
    JSON.stringify([clean.window.readings, world.timing, clean.replay.drivers[0].pitStops]);

/** Every fault family over its ranges and phases. Damage that would change nothing is left out. */
export function allDamageCases(world: World = cleanWorld()): DamageCase[] {
  const withLines: Hit[] = [...PASS_PHASES, "entry line", "exit line"];
  const cases = [
    ...withLines.flatMap((hit) => [1, 3, 10, 30].map((seconds) => missingReadings(world, hit, seconds))),
    ...PASS_PHASES.flatMap((hit) => [2, 10, 30].map((seconds) => frozenReadings(world, hit, seconds))),
    ...PASS_PHASES.flatMap((hit) =>
      [60, 500].flatMap((metres) =>
        [0.5, 3].flatMap((seconds) =>
          (["ahead", "behind", "aside"] as const).map((direction) => jumpedReadings(world, hit, metres, seconds, direction)),
        ),
      ),
    ),
    ...PASS_PHASES.flatMap((hit) => [5, 30, 80].map((metres) => steppedBackReadings(world, hit, metres))),
    ...([...LANE_PHASES, "whole stay"] as const).flatMap((hit) => [40, 200, -40, -200].map((metres) => readingsOffLane(world, hit, metres))),
    ...PASS_PHASES.filter((hit) => hit !== "box").flatMap((hit) => [1.3, 2, 6].map((factor) => compressedReadings(world, hit, factor))),
    ...(["exit", "rejoin"] as const).flatMap((hit) => [50, 250, 800, -50, -250, -800].map((metres) => shiftedProgress(world, hit, metres))),
    ...(["entry", "box", "exit"] as const).flatMap((hit) => [-5, -2, 2, 5].map((seconds) => shiftedTiming(world, hit, seconds))),
    noBoxTimes(world),
    noReadings(world),
  ];
  const clean = cleanPass(world);
  return [clean, ...cases.filter((damage) => changesAnything(damage, clean.input))];
}
