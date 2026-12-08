// The pit window solver's interface (docs/pit-core-architecture.md, step 1): one distance along one
// path per car and stop, from which everything drawn in the window comes. Distances are metres,
// times are replay seconds.
import type { Point, Replay } from "../replayData";

/** The way through one pit stop: the track up to the pit lane, the lane, and the track after it. */
export interface PitPath {
  /** The path's corners in metres, in driving order. */
  points: Point[];
  /** Distance along the path to each point; starts at 0 and never decreases. */
  along: number[];
  /** Where the pit lane leaves the track and rejoins it. */
  laneStart: number;
  laneEnd: number;
}

/** One exported position reading in metres; null where the feed has none. */
export interface Reading {
  time: number;
  spot: Point | null;
}

/** Official times for one stop; null where timing has none. These are fixed: they win over readings. */
export interface PitTiming {
  /** The pit lane timing lines. */
  lineIn: number | null;
  lineOut: number | null;
  /** When the car stopped in its box and when it left it. */
  boxIn: number | null;
  boxOut: number | null;
  /** Official start / finish line crossings (lap ends) inside the window. */
  lapEnds: number[];
}

/** Where on the path each timed event happens, worked out from every stop at the track. */
export interface PitPlaces {
  lineIn: number;
  lineOut: number;
  /** This car's box. */
  box: number;
  /** The start / finish line, if the path passes it. */
  finishLine: number | null;
}

export interface PitWindow {
  path: PitPath;
  places: PitPlaces;
  timing: PitTiming;
  /** One reading per frame from the window's start to its end, evenly spaced and in time order. */
  readings: Reading[];
  limitKmh: number;
  /** Where the current chain has the car at the window's edges, so the two meet without a jump. */
  startS: number | null;
  endS: number | null;
}

/**
 * How a frame's place was found: `used` its reading; `downweighted` or `rejected` it; `bridged`
 * a missing reading; `anchored` to an official time. Rejected and bridged cars are drawn faded.
 */
export type FrameStatus = "used" | "downweighted" | "rejected" | "bridged" | "anchored";

export interface SolvedFrame {
  time: number;
  /** Distance along the path; never smaller than the frame before. */
  s: number;
  status: FrameStatus;
}

/** One frame per reading, in the same order. */
export type SolvePitWindow = (window: PitWindow) => SolvedFrame[];

/** One race's official pit lane line times by car number, from solver-data/pit-lines.json. */
export type RaceLines = Record<string, { in: number; out: number }[]>;

export interface RaceWithLines {
  /** A race exactly as exported, with the outline's tiny loops removed as npm run bake does. */
  replay: Replay;
  lines: RaceLines;
}

export interface SolveRaceInput {
  race: RaceWithLines;
  /** Other seasons at the same track, to place the timed events where this race's feed can't. */
  sameTrack: RaceWithLines[];
  /** Where the current chain has a car (metres), for the window's edges; null if it isn't drawn. */
  currentSpot: (driverNumber: string, seconds: number) => Point | null;
}

/** A solved window: frames every `frameSeconds` of the race, from the first frame's time. */
export interface SolvedStop {
  driver: string;
  /** The stop's pit entry as the race has it, to tell a car's stops apart. */
  entry: number;
  path: PitPath;
  frames: SolvedFrame[];
}

export type SolveRace = (input: SolveRaceInput) => SolvedStop[];
