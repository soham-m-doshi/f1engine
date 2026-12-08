import {
  type DriverReplay,
  nearestOnPolyline,
  type PitStop,
  positionAt,
  type CarCondition,
  type Point,
  type Replay,
  type SectorFlag,
  type Standing,
} from "./replayData";
import type { SolvedDrawing, SolvedSpot } from "./solver/drawing";
import type { SharedPlaces } from "./solver/sharedPlace";
import { boxesTouch, boxInside, boxIsClear, type LabelBox, type Obstacle } from "./labelPlacement";
import { findCrossings, sideBySidePartners, type Crossing } from "./smoothing";
import { COLOR_TOKENS } from "./tokens";

const PADDING = 20;
/** Grid slots are this far apart (metres). */
const GRID_SLOT_METRES = 8;
/** Seconds a released pit-lane starter takes to ease from its queue spot onto the track. */
const PIT_LANE_RELEASE_SECONDS = 3;
/** Teams' boxes are spread along this middle stretch of the pit lane (shares of its length). */
const PIT_BOXES_FROM = 0.25;
const PIT_BOXES_TO = 0.75;
/** Frames (about 1.5 s at 60 per second) a moved tag's usual spot must stay clear before it goes back. */
const TAG_RETURN_FRAMES = 90;
/** Pixels of dark ground kept between two side-by-side stretches of the lap as drawn. */
const SIDE_BY_SIDE_GAP_PX = 4;
/** Passes of 1-2-1 smoothing that ease the push apart in and out at each end of a stretch. */
const PUSH_EASING_PASSES = 4;
/** Car labels sit to the right of their dots, so the map keeps this much more room on the right. */
const LABEL_SIDE_PADDING = 60;
/** Room kept clear along the top of the map for its buttons (Starting grid, Results, Circle of Doom). */
export const MAP_BUTTONS_PX = 40;
// Dark map with coloured sectors and kerbs (Soham, 2026-11-03).
export const SECTOR_COLORS = [COLOR_TOKENS.accent, "#00a0dd", COLOR_TOKENS.statusWarn];
const FLAG_YELLOW = COLOR_TOKENS.statusWarn;
/** The pit boxes: a row beside the pit lane, this much further out than the pit lane itself. */
const GARAGE_EXTRA_PX = 30;
/** A pit box drawn around a parked car, and how close a click must be to pick it. */
const GARAGE_BOX_PX = 14;
const GARAGE_HIT_PX = 12;
/** Outline points either side of a crossing that are redrawn as the bridge. */
const BRIDGE_POINTS = 2;
export const KERB_COLOR = "#c8102e";
const KERB_WHITE = COLOR_TOKENS.trackPaint;
/** A bend sharper than this (radians over CORNER_SPAN points each side) counts as a corner. */
const CORNER_ANGLE = 0.35;
const CORNER_SPAN = 2;
/** Clicks within this many pixels of the finish line count as clicking it. */
const FINISH_LINE_HIT_PX = 18;
/** Sector labels stay at least this far inside the map's edges. */
const LABEL_MARGIN_PX = 8;
/** A sector's label is tried this many outline points past its start line first, then further on. */
const SECTOR_LABEL_OFFSET_POINTS = 8;
/** How far from the track's centre line a sector label is tried, in pixels (nearest first). */
const SECTOR_LABEL_DISTANCES_PX = [16, 22, 28, 36, 46, 58, 72];
/** Labels keep this much space from the edge of the track, the pit lane and each other. */
const SECTOR_LABEL_GAP_PX = 5;
const PIT_LABEL_FONT = "600 10px system-ui, sans-serif";
const PIT_LABEL_HEIGHT_PX = 12;
const SECTOR_LABEL_FONT = "600 11px system-ui, sans-serif";
const SECTOR_LABEL_HEIGHT_PX = 13;
const TRACK_WIDTH = 12;
const PIT_LANE_WIDTH = 6;
/** Full drawn widths, edges included: the track's kerb-coloured border, the pit lane's outline. */
export const DRAWN_TRACK_WIDTH = TRACK_WIDTH + 4;
export const DRAWN_PIT_LANE_WIDTH = PIT_LANE_WIDTH + 2;
/** The real pit lane is ~15 m from the straight, under a dot's width, so it's drawn this far out. */
const PIT_LANE_GAP_PX = 16;
/** Two cars moving within this much of each other on the map (pixels a second) count as the same speed. */
const SAME_SPEED_PX_PER_SECOND = 5;
/** The drawn pit lane eases in to its full gap from the track over this share of it at each end. */
const PIT_LANE_EASE_SHARE = 0.08;
/** The drawn move onto the pit lane builds up, and fades away, over this many seconds at each end of a stop. */
const LANE_BLEND_SECONDS = 3;
/** The speed (m/s) the blend lengths in seconds are turned into distances with: a car in the pit lane or just out of it. */
const LANE_BLEND_SPEED = 15;
/** The move takes this long (seconds) for each metre the drawn lane sits from the track at that end, if that's longer. */
const LANE_BLEND_SECONDS_PER_METRE = 0.4;
const LANE_BLEND_MAX_SECONDS = 8;
/** Within this long (seconds) of a stop's exit, the car is on the last LANE_EXIT_SHARE of the lane. */
const LANE_EXIT_WINDOW_SECONDS = 1;
const LANE_EXIT_SHARE = 0.15;
/** The drawn lane's move from the track is averaged over this many lane points either side. */
const LANE_SHIFT_SMOOTHING_POINTS = 10;
/** The shift onto the lane changes by at most this share of the lane's own step, so it can't cancel a car's motion. */
const MAX_SHIFT_CHANGE_SHARE = 0.35;
const SHIFT_LIMIT_PASSES = 4;
/** Outline points at each end of the pit lane over which it eases out from the track. */
const PIT_LANE_RAMP_POINTS = 4;
/** With the new solver, the shared place and the current chain's drawing are blended at a handover only this close (m). */
const HANDOVER_BLEND_MAX_METRES = 50;
/** With the new solver, a car beside another in the pit lane (in its box, or two abreast) is drawn a dot's width out. */
const LANE_ABREAST_PX = 12;
/** Two cars closer than this along the drawn pit lane (px, a dot and a half) are drawn side by side. */
const LANE_ABREAST_WITHIN_PX = 18;
/** A car moves into its box over this much of the drawn lane (px) before it, and out over as much after. */
const BOX_EASE_PX = 15;
/** Cars drawn side by side in the pit lane come back into line over this share of it at each end. */
const LANE_ABREAST_ENDS_SHARE = 0.03;
/** The drawn lane's direction for a car beside it is taken over this many of its points either side. */
const LANE_DIRECTION_POINTS = 4;
/** A car beside the lane must still be nearest a lane point within this many of its own... */
const LANE_OWN_STRETCH_POINTS = 8;
/** ...else its move beside the lane is halved, up to this many times, and then not made. */
const LANE_BESIDE_TRIES = 3;

/** Cars out of the race (or that never started) are drawn in a faded team colour, this faint. */
const OUT_ALPHA = 0.55;
/**
 * An estimated car (the new pit solver, or a start projected over a feed blackout) keeps its full-colour
 * rim over a see-through fill, unlike a retired one.
 */
const ESTIMATED_FILL_ALPHA = 0.3;
/** Cars a clicked Race control notice isn't about are drawn this faint. */
const UNFOCUSED_ALPHA = 0.25;
/** How far a retired car's colour is moved towards grey: still recognisably its team. */
const OUT_FADE = 0.45;
/** How solid the bridge deck is when drawn over a car passing under it (it shows through a little). */
const BRIDGE_DECK_OVER_CARS_ALPHA = 0.85;
/** A car within this many pixels of a crossing may be on the road underneath. */
const UNDER_BRIDGE_PX = 22;

/** A colour moved `share` (0-1) of the way to black and white: 1 is fully greyscale. */
export function desaturate(hex: string, share: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  if ([r, g, b].some(Number.isNaN)) return "#888888";
  const level = 0.299 * r + 0.587 * g + 0.114 * b;
  const mix = (channel: number) =>
    Math.round(channel + (level - channel) * share)
      .toString(16)
      .padStart(2, "0");
  return `#${mix(r)}${mix(g)}${mix(b)}`;
}

/** A retired car's colour: its team colour, faded part of the way to grey. */
export function faded(hex: string): string {
  return desaturate(hex, OUT_FADE);
}

const CONDITION_STYLE: Record<Exclude<CarCondition, "OK" | "RETIRED">, { color: string; tag: string }> = {
  CRAWLING: { color: COLOR_TOKENS.statusWarn, tag: "SLOW" },
  STOPPED: { color: COLOR_TOKENS.accent, tag: "STOPPED" },
  OFF_TRACK: { color: "#ff8000", tag: "OFF" },
};

/** Cars that need drawing differently this frame. */
export interface CarStates {
  /** Ringed: the cars a clicked notification is about. */
  focused: string[];
  /** Out of the race and taken off the track: drawn in a pit box. */
  inGarage: Set<string>;
  /** Out of the race and still on track: where each sits, for when its position data is missing. */
  parked: Map<string, Point>;
  /** Replay seconds being drawn, to move pitting cars along the pit lane by time. */
  seconds: number;
  /** Cars that didn't start: not drawn at all. */
  didNotStart: Set<string>;
}

const NO_CAR_STATES: CarStates = { focused: [], inGarage: new Set(), parked: new Map(), seconds: 0, didNotStart: new Set() };

/** Draws the track, pit lane, flags and one marker per car on a canvas. */
export class TrackView {
  private readonly context: CanvasRenderingContext2D;
  /** The traced track. */
  private readonly trueOutline: Point[];
  /** The track as drawn: the traced one, with side-by-side stretches pushed apart (see resize). */
  private outline: Point[];
  /** How far each outline point is pushed to draw it (track units), and whether any is. */
  private pushes: Point[] = [];
  private pushed = false;
  /** For each outline point, the point running side by side with it (Baku's boulevard), or null. */
  private readonly partners: (number | null)[];
  private readonly sectorStartIndexes: number[];
  private readonly centre: Point;
  /** Where the track crosses itself; the upper road is redrawn over the lower one as a bridge. */
  private readonly crossings: Crossing[];
  /** This frame's focused, garaged and parked cars. */
  private cars: CarStates = NO_CAR_STATES;
  /** Where each car in the garage is parked this frame, by car number. */
  private garageSlots = new Map<string, Point>();
  /** Runs of outline points that are corners, each with the side (+1/-1 along the normal) its outside is on. */
  private readonly corners: { indexes: number[]; outside: number }[];
  /** Outline indexes where the pit lane leaves and rejoins the track, or null if unknown. */
  private readonly pitLane: { entry: number; exit: number; side: number } | null;
  /** The real pit lane from the data (track coordinates) and how far along it each point is. */
  private laneTrace: Point[] = [];
  private laneDistances: number[] = [];
  /**
   * The real pit lane as drawn (canvas pixels), one point per trace point, pushed out from the track
   * only where it would otherwise sit on it, with the direction away from the track at each point.
   */
  private drawnLane: { point: Point; outward: Point }[] = [];
  /** How far (canvas pixels) the drawn lane sits from where the track's drawing would put each lane point, smoothed. */
  private laneShift: Point[] = [];
  /** Seconds the move onto the lane takes at the entry, and back off it at the exit. */
  private laneBlendIn = LANE_BLEND_SECONDS;
  private laneBlendOut = LANE_BLEND_SECONDS;
  /** How far along the drawn lane (pixels) each of its points is. */
  private drawnLaneDistances: number[] = [];
  /** Which side of the drawn lane (+1 left, -1 right, going along it) is mostly away from the track: its garages. */
  private laneGarageSide = 1;
  /** Pit-lane starters by grid position: the queue at the pit exit before lights out. */
  private readonly pitLaneStarters: string[];
  /** Car tags drawn so far this frame, so a tag that would cover one can move aside. */
  private tagBoxes: { left: number; top: number; width: number; height: number }[] = [];
  /** Which spot each car's tag is in (0 = right of the dot) and for how many frames its usual spot has been clear. */
  private readonly tagSpots = new Map<string, { spot: number; clearFrames: number }>();
  /** Each driver's team, in the data's order: decides where along the pit lane each team's box is. */
  private readonly teamOrder: string[];
  /** When the lights go out. */
  private readonly lightsOut: number;
  /** Pit windows from the new solver, drawn in place of the current chain when set. */
  private solved: SolvedDrawing | null = null;
  /** With the new solver, each car's place on track, shared with the timing tower (when set). */
  private shared: SharedPlaces | null = null;
  /** With the new solver, how far (px) beyond the drawn pit lane each car in it is drawn this frame. */
  private laneSides = new Map<string, number>();
  /** Each driver's index in the replay, for the shared places. */
  private readonly driverIndexes: Map<string, number>;
  /** Outline index of the drawn start / finish line. */
  private readonly lineIndex: number;
  private scale = 1;
  private offset: Point = [0, 0];
  /** Where each sector's label goes at the current size; worked out again after a resize. */
  private sectorLabels: LabelBox[] | null = null;
  /** Where the PIT label goes at the current size. */
  private pitLabel: LabelBox | null = null;
  /** Each car's drawn spot last frame, to tell which of two cars is the slower. */
  private readonly lastSpots = new Map<string, { spot: Point; seconds: number }>();
  /** Where each car's dot was drawn this frame (canvas pixels), for clicks on the dots. */
  private readonly dotSpots = new Map<string, Point>();

  /** `garageOrder`: every car that will end up in a pit box, in box order, so each keeps its box. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly replay: Replay,
    private readonly garageOrder: string[] = [],
  ) {
    this.teamOrder = replay.drivers.map((driver) => driver.team);
    this.driverIndexes = new Map(replay.drivers.map((driver, index) => [driver.number, index]));
    this.pitLaneStarters = replay.drivers
      .filter((driver) => driver.pitLaneStart)
      .sort((a, b) => (a.gridPosition ?? Infinity) - (b.gridPosition ?? Infinity))
      .map((driver) => driver.number);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot draw on a canvas.");
    this.context = context;
    this.trueOutline = replay.track.outline;
    this.outline = this.trueOutline;
    this.partners = sideBySidePartners(this.trueOutline);
    this.sectorStartIndexes = replay.track.sectorLines.map(([lx, ly]) =>
      this.outline.findIndex(([x, y]) => x === lx && y === ly),
    );
    const sum = this.outline.reduce(([sx, sy], [x, y]) => [sx + x, sy + y], [0, 0]);
    this.centre = [sum[0] / this.outline.length, sum[1] / this.outline.length];
    this.pitLane = this.findPitLane(replay.track.pitLane);
    this.setLaneTrace(this.pitLane ? replay.track.pitLane : []);
    this.corners = this.findCorners();
    this.crossings = findCrossings(this.outline, replay.track.heights);
    this.lightsOut = replay.lightsOut;
    // One start / finish line (Soham), drawn at the front of the grid where the cars really stand;
    // the timing line in the data can sit tens of metres away (Budapest 2026: 54 m).
    this.lineIndex = replay.track.startLine ? nearestOnPolyline(this.outline, replay.track.startLine, true).index : 0;
  }

  /**
   * Draw pit windows from the new solver (turned the same way as this map). The pit lane is drawn
   * from the solver's lane, which has the trace's repeats and steps back taken out.
   */
  useSolved(solved: SolvedDrawing): void {
    this.solved = solved;
    if (this.pitLane && solved.lane.length >= 2) this.setLaneTrace(solved.lane.map(([x, y]): Point => [x * 10, y * 10]));
    this.resize();
  }

  /**
   * Draw each car on track at the place the timing tower orders it by (with the new solver), so the map and
   * the tower never disagree; see-through where that isn't where its reading is.
   */
  useShared(shared: SharedPlaces): void {
    this.shared = shared;
  }

  /** Where the shared places have a car on track now, if they draw it. */
  private sharedAt(standing: Standing): ReturnType<SharedPlaces["trackSpot"]> {
    const index = this.driverIndexes.get(standing.driver.number);
    return this.shared && index !== undefined ? this.shared.trackSpot(index, this.cars.seconds) : null;
  }

  private setLaneTrace(trace: Point[]): void {
    this.laneTrace = trace;
    this.laneDistances = trace.map(() => 0);
    for (let i = 1; i < trace.length; i++) {
      const [[ax, ay], [bx, by]] = [trace[i - 1], trace[i]];
      this.laneDistances[i] = this.laneDistances[i - 1] + Math.hypot(bx - ax, by - ay);
    }
  }

  /** Where the new solver has a car now, if it covers this moment. */
  private solvedAt(standing: Standing): SolvedSpot | null {
    return this.solved?.at(standing.driver.number, this.cars.seconds) ?? null;
  }

  /**
   * A car's grid slot before lights out: in single file behind the start / finish line, by its grid
   * position (pit-lane starters queue in single file at the pit exit). Used instead of the position
   * feed on the grid, which can be missing or frozen there (Shanghai 2026).
   */
  private gridSlot(driver: DriverReplay): Point | null {
    // Real slots, 8 m apart: the dots overlap on the map, but spacing them out pushed the back of the
    // grid round the corner behind the straight (Soham, Budapest 2026).
    const slot = GRID_SLOT_METRES * 10;
    if (driver.pitLaneStart && this.pitLane) return this.pitLanePoint(this.queueIndex(driver));
    if (driver.gridPosition === null) return null;
    return this.toCanvas(this.outline[this.indexBehind(this.lineIndex, (driver.gridPosition - 1) * slot)]);
  }

  /** Where a pit-lane starter waits (an outline index beside the drawn pit lane), in grid order. */
  private queueIndex(driver: DriverReplay): number {
    const inQueue = Math.max(this.pitLaneStarters.indexOf(driver.number), 0);
    // Queue where the drawn lane is fully apart from the track, not where it merges at the exit.
    const queueFront = (this.pitLane!.exit - PIT_LANE_RAMP_POINTS + this.outline.length) % this.outline.length;
    return this.indexBehind(queueFront, inQueue * GRID_SLOT_METRES * 10);
  }

  /** The outline point about `distance` (1/10 m) back along the track from `index`. */
  private indexBehind(index: number, distance: number): number {
    const length = this.outline.length;
    let behind = distance;
    let at = Math.round(index) % length;
    while (behind > 0) {
      const previous = (at - 1 + length) % length;
      const [[ax, ay], [bx, by]] = [this.outline[previous], this.outline[at]];
      behind -= Math.hypot(bx - ax, by - ay);
      at = previous;
    }
    return at;
  }

  /** Corners are stretches where the track bends sharply; kerbs go on their outside. */
  private findCorners(): { indexes: number[]; outside: number }[] {
    const length = this.outline.length;
    const heading = (from: number, to: number) => {
      const [ax, ay] = this.outline[(from + length) % length];
      const [bx, by] = this.outline[(to + length) % length];
      return Math.atan2(by - ay, bx - ax);
    };
    const turn = this.outline.map((_, i) => {
      let change = heading(i, i + CORNER_SPAN) - heading(i - CORNER_SPAN, i);
      while (change > Math.PI) change -= 2 * Math.PI;
      while (change < -Math.PI) change += 2 * Math.PI;
      return change;
    });

    const corners: { indexes: number[]; outside: number }[] = [];
    let current: { indexes: number[]; outside: number } | null = null;
    turn.forEach((change, i) => {
      // A left turn (positive change) has its outside on the right, i.e. against the normal.
      const outside = change > 0 ? -1 : 1;
      if (Math.abs(change) > CORNER_ANGLE && (!current || current.outside === outside)) {
        if (!current) {
          current = { indexes: [], outside };
          corners.push(current);
        }
        current.indexes.push(i);
      } else {
        current = null;
      }
    });
    return corners.filter((corner) => corner.indexes.length >= 2);
  }

  /** Whether a click at canvas pixel (x, y) is on the start / finish line. */
  isOnFinishLine(x: number, y: number): boolean {
    const [lineX, lineY] = this.toCanvas(this.outline[this.lineIndex]);
    return Math.hypot(x - lineX, y - lineY) <= FINISH_LINE_HIT_PX;
  }

  /** The pit lane as a side road: which stretch of track it runs beside, and on which side. */
  private findPitLane(trace: Point[]): { entry: number; exit: number; side: number } | null {
    if (trace.length < 2) return null;
    const entry = nearestOnPolyline(this.outline, trace[0], true).index;
    const exit = nearestOnPolyline(this.outline, trace[trace.length - 1], true).index;
    const middle = trace[Math.floor(trace.length / 2)];
    const { index } = nearestOnPolyline(this.outline, middle, true);
    const [nx, ny] = this.trackNormal(index);
    const [tx, ty] = this.outline[index];
    const side = (middle[0] - tx) * nx + (middle[1] - ty) * ny >= 0 ? 1 : -1;
    return { entry, exit, side };
  }

  /** Fit the track to the canvas's current size. Call again when the window resizes. */
  resize(): void {
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);

    const xs = this.outline.map(([x]) => x);
    const ys = this.outline.map(([, y]) => y);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const usableWidth = width - 2 * PADDING - LABEL_SIDE_PADDING;
    // The map's buttons sit along the top, so the track is fitted below them.
    const usableHeight = height - 2 * PADDING - MAP_BUTTONS_PX;
    this.scale = Math.min(usableWidth / (maxX - minX), usableHeight / (maxY - minY));
    this.offset = [
      PADDING + (usableWidth - (maxX - minX) * this.scale) / 2 - minX * this.scale,
      PADDING + MAP_BUTTONS_PX + (usableHeight - (maxY - minY) * this.scale) / 2 + maxY * this.scale,
    ];
    this.pushApartSideBySide();
    this.drawnLane = this.buildDrawnLane();
    this.laneShift = this.buildLaneShift();
    this.laneBlendIn = this.blendSeconds(this.laneShift[0]);
    this.laneBlendOut = this.blendSeconds(this.laneShift[this.laneShift.length - 1]);
    this.drawnLaneDistances = this.drawnLane.map(() => 0);
    let awayLeft = 0;
    for (let i = 1; i < this.drawnLane.length; i++) {
      const [[ax, ay], [bx, by]] = [this.drawnLane[i - 1].point, this.drawnLane[i].point];
      this.drawnLaneDistances[i] = this.drawnLaneDistances[i - 1] + Math.hypot(bx - ax, by - ay);
      const [ox, oy] = this.drawnLane[i].outward;
      awayLeft += -(by - ay) * ox + (bx - ax) * oy;
    }
    this.laneGarageSide = awayLeft >= 0 ? 1 : -1;
    this.sectorLabels = null;
    this.pitLabel = null;
  }

  /**
   * Draw stretches that run side by side a few metres apart as two separate roads: each is pushed
   * away from the other until the drawn roads have a gap between them, easing in and out at the
   * ends. Cars on those stretches are pushed with their road (see `drawnSpot`).
   */
  private pushApartSideBySide(): void {
    const needed = (DRAWN_TRACK_WIDTH + SIDE_BY_SIDE_GAP_PX) / this.scale;
    let pushes: Point[] = this.trueOutline.map((point, i) => {
      const partner = this.partners[i];
      if (partner === null) return [0, 0];
      const [px, py] = this.trueOutline[partner];
      const distance = Math.hypot(point[0] - px, point[1] - py) || 1;
      const push = Math.max(needed - distance, 0) / 2;
      return [((point[0] - px) / distance) * push, ((point[1] - py) / distance) * push];
    });
    const length = pushes.length;
    for (let pass = 0; pass < PUSH_EASING_PASSES; pass++) {
      pushes = pushes.map((push, i) => {
        const [before, after] = [pushes[(i - 1 + length) % length], pushes[(i + 1) % length]];
        return [(before[0] + 2 * push[0] + after[0]) / 4, (before[1] + 2 * push[1] + after[1]) / 4];
      });
    }
    this.pushes = pushes;
    this.pushed = pushes.some(([x, y]) => x !== 0 || y !== 0);
    this.outline = this.trueOutline.map(([x, y], i) => [x + pushes[i][0], y + pushes[i][1]]);
  }

  /** Where a real position is drawn: moved with its stretch of road if that stretch is pushed apart. */
  private drawnSpot(position: Point): Point {
    if (!this.pushed) return this.toCanvas(position);
    const { index } = nearestOnPolyline(this.trueOutline, position, true);
    const [dx, dy] = this.pushes[index];
    return this.toCanvas([position[0] + dx, position[1] + dy]);
  }

  /** Track coordinates to canvas pixels (canvas y grows downward, track y upward). */
  private toCanvas([x, y]: Point): Point {
    return [this.offset[0] + x * this.scale, this.offset[1] - y * this.scale];
  }

  /** Unit vector across the track at outline point `index`, in track coordinates. */
  private trackNormal(index: number): Point {
    const [x, y] = this.outline[index];
    const [nextX, nextY] = this.outline[(index + 1) % this.outline.length];
    const length = Math.hypot(nextX - x, nextY - y) || 1;
    return [-(nextY - y) / length, (nextX - x) / length];
  }

  /** Unit vector across the track at outline point `index`, in canvas pixels, pointing away from the centre. */
  private outwardNormal(index: number): Point {
    const [x, y] = this.toCanvas(this.outline[index]);
    const [nextX, nextY] = this.toCanvas(this.outline[(index + 1) % this.outline.length]);
    const length = Math.hypot(nextX - x, nextY - y) || 1;
    const normal: Point = [-(nextY - y) / length, (nextX - x) / length];
    const [cx, cy] = this.toCanvas(this.centre);
    const pointsInward = (x - cx) * normal[0] + (y - cy) * normal[1] < 0;
    return pointsInward ? [-normal[0], -normal[1]] : normal;
  }

  /** Outline indexes from pit entry to pit exit, wrapping past the finish line. */
  private pitLaneIndexes(): number[] {
    if (!this.pitLane) return [];
    const { entry, exit } = this.pitLane;
    const count = (exit - entry + this.outline.length) % this.outline.length;
    return Array.from({ length: count + 1 }, (_, step) => (entry + step) % this.outline.length);
  }

  /**
   * The real pit lane, as drawn: it keeps its own shape and bends (Soham, Hamilton at Sao Paulo
   * 2026, where it runs 20-43 m from the track), pushed out only where it would sit on the track.
   */
  private buildDrawnLane(): { point: Point; outward: Point }[] {
    if (!this.pitLane || this.laneTrace.length < 2) return [];
    const total = this.laneDistances[this.laneDistances.length - 1] || 1;
    const fullGap = PIT_LANE_GAP_PX / this.scale;
    return this.laneTrace.map((point, i) => {
      const { index, t } = nearestOnPolyline(this.trueOutline, point, true);
      const next = (index + 1) % this.outline.length;
      const along = (line: Point[]): Point => [
        line[index][0] + (line[next][0] - line[index][0]) * t,
        line[index][1] + (line[next][1] - line[index][1]) * t,
      ];
      const [trueX, trueY] = along(this.trueOutline);
      const [baseX, baseY] = along(this.outline); // the track where it's drawn (pushed apart)
      const [dx, dy] = [point[0] - trueX, point[1] - trueY];
      const away = Math.hypot(dx, dy);
      const share = this.laneDistances[i] / total;
      const gap = fullGap * Math.min(share / PIT_LANE_EASE_SHARE, (1 - share) / PIT_LANE_EASE_SHARE, 1);
      const [nx, ny] = this.trackNormal(index);
      const side = this.pitLane!.side;
      const [ux, uy] = away > fullGap / 4 ? [dx / away, dy / away] : [nx * side, ny * side];
      // Each point keeps its own place (moved with the track where that's pushed apart), shifted
      // out only by what it lacks: rebuilding it from the nearest track point bunched the points
      // up round a corner, slowing cars there (Albon, Sao Paulo 2026).
      const shortfall = Math.max(gap - away, 0);
      const drawn = this.toCanvas([point[0] + baseX - trueX + ux * shortfall, point[1] + baseY - trueY + uy * shortfall]);
      return { point: drawn, outward: [ux, -uy] }; // canvas y grows downward
    });
  }

  /**
   * The move from the track's drawing to the lane's, at each lane point. Smoothed along the lane so a
   * car's reading flipping between two nearby lane points (a box, a fold in the trace) can't make
   * it jump: the drawn car moved 8-19 m while its reading stood still (Baku, Spa).
   */
  /**
   * How long the move between the track and the lane takes at an end where the lane sits `shift`
   * (pixels) from the track's drawing: a car that moves at its reading's pace can only be drawn
   * moving sideways so fast before the move holds it back (Baku, Las Vegas exits).
   */
  private blendSeconds(shift: Point | undefined): number {
    if (!shift) return LANE_BLEND_SECONDS;
    const metres = Math.hypot(shift[0], shift[1]) / this.scale / 10;
    return Math.min(Math.max(metres * LANE_BLEND_SECONDS_PER_METRE, LANE_BLEND_SECONDS), LANE_BLEND_MAX_SECONDS);
  }

  private buildLaneShift(): Point[] {
    if (this.drawnLane.length < 2) return [];
    const raw = this.laneTrace.map((point, i): Point => {
      const [x, y] = this.drawnSpot(point);
      return [this.drawnLane[i].point[0] - x, this.drawnLane[i].point[1] - y];
    });
    const shift = raw.map((_, i): Point => {
      const near = raw.slice(Math.max(i - LANE_SHIFT_SMOOTHING_POINTS, 0), i + LANE_SHIFT_SMOOTHING_POINTS + 1);
      return [near.reduce((sum, [x]) => sum + x, 0) / near.length, near.reduce((sum, [, y]) => sum + y, 0) / near.length];
    });
    // A car drawn on the lane moves as its reading does plus however the shift changes along the lane,
    // so wherever the shift changes by more than about half a lane step it can cancel the car's own
    // motion: drawn cars were held to under half their speed where the lane merges with the track
    // (Spa, Baku, Madrid, Las Vegas exits). Limiting how fast the shift may change spreads the merge
    // over more of the lane, forwards and then backwards so both ends keep their place.
    const steps = this.laneTrace.slice(1).map((point, i) => {
      const [[ax, ay], [bx, by]] = [this.drawnSpot(this.laneTrace[i]), this.drawnSpot(point)];
      return Math.hypot(bx - ax, by - ay) * MAX_SHIFT_CHANGE_SHARE;
    });
    const limit = (from: number, to: number) => {
      const [dx, dy] = [shift[to][0] - shift[from][0], shift[to][1] - shift[from][1]];
      const size = Math.hypot(dx, dy);
      if (size > steps[Math.min(from, to)]) {
        const scale = steps[Math.min(from, to)] / size;
        shift[to] = [shift[from][0] + dx * scale, shift[from][1] + dy * scale];
      }
    };
    for (let pass = 0; pass < SHIFT_LIMIT_PASSES; pass++) {
      for (let i = 1; i < shift.length; i++) limit(i - 1, i);
      for (let i = shift.length - 2; i >= 0; i--) limit(i + 1, i);
    }
    return shift;
  }

  /**
   * The drawn real pit lane `share` (0-1) of the way along it, `extraGapPx` further from the track:
   * by distance along the lane as drawn, or with `alongTrace` along the real lane, so each place is
   * drawn beside the same stretch of track as the real one (the new solver orders cars by it).
   */
  private drawnLanePoint(share: number, extraGapPx = 0, alongTrace = false, besidePx = 0): Point {
    // By distance along the lane as drawn, so a car keeps an even speed where the drawn lane is
    // shorter than the real one (the inside of a bend it's pushed round: Albon, Sao Paulo 2026).
    const lengths = alongTrace ? this.laneDistances : this.drawnLaneDistances;
    const wanted = Math.min(Math.max(share, 0), 1) * lengths[lengths.length - 1];
    let i = 1;
    while (i < lengths.length - 1 && lengths[i] < wanted) i++;
    const span = lengths[i] - lengths[i - 1] || 1;
    const t = Math.min(Math.max((wanted - lengths[i - 1]) / span, 0), 1);
    const [a, b] = [this.drawnLane[i - 1], this.drawnLane[i]];
    const [ox, oy] = [a.outward[0] + (b.outward[0] - a.outward[0]) * t, a.outward[1] + (b.outward[1] - a.outward[1]) * t];
    const outward = Math.hypot(ox, oy) || 1;
    // Beside the lane: square to the lane's general direction here (not to the track), always on the
    // lane's garage side, so a car drawn there stays level with where it is along the lane.
    const [from, to] = [this.drawnLane[Math.max(i - 1 - LANE_DIRECTION_POINTS, 0)].point, this.drawnLane[Math.min(i + LANE_DIRECTION_POINTS, this.drawnLane.length - 1)].point];
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const length = Math.hypot(dx, dy) || 1;
    const base: Point = [a.point[0] + (b.point[0] - a.point[0]) * t + (ox / outward) * extraGapPx, a.point[1] + (b.point[1] - a.point[1]) * t + (oy / outward) * extraGapPx];
    // At a tight bend in the lane, a car moved that far would sit beside another part of it: it moves
    // only as far as keeps it nearest its own stretch (Sao Paulo 2021's lane turns back on itself).
    let beside = besidePx;
    for (let tries = 0; beside > 0 && tries < LANE_BESIDE_TRIES; tries++) {
      const spot: Point = [base[0] + (-dy / length) * this.laneGarageSide * beside, base[1] + (dx / length) * this.laneGarageSide * beside];
      const nearest = this.drawnLane.reduce((best, { point }, k) => (Math.hypot(point[0] - spot[0], point[1] - spot[1]) < best.distance ? { k, distance: Math.hypot(point[0] - spot[0], point[1] - spot[1]) } : best), { k: i, distance: Infinity });
      if (Math.abs(nearest.k - i) <= LANE_OWN_STRETCH_POINTS) return spot;
      beside /= 2;
    }
    return base;
  }

  /**
   * Where a car is on the real pit lane, from its own reading: while pitting, or just before or after
   * a stop once it has left the track, so it never jumps between the track and the lane (Hamilton,
   * Sao Paulo 2026). Null when it has no trusted reading on the lane (frozen feeds: Shanghai).
   */
  private realLaneSpot({ driver, position, estimated }: Standing, seconds: number): Point | null {
    if (this.drawnLane.length < 2 || !position || estimated) return null;
    // How far into the move onto the lane the car is: from the pit entry line (timing) to the exit
    // line, building up and fading over the distance the car travels at each end, not over time. The
    // drawn lane sits further from the drawn track than the real one does from the real track, so the
    // move can't be made in one step (Imola 2021: 17 m in a quarter second); and a car can't move
    // sideways without moving forward, so one that waits in the queue stays where it is (Sainz and
    // others slid across lanes while stopped, Soham, 2026-11-10).
    const smooth = (share: number) => {
      const t = Math.min(Math.max(share, 0), 1);
      return t * t * (3 - 2 * t);
    };
    const travelled = (since: number): number => {
      const there = positionAt(this.replay, driver, since);
      return there ? Math.hypot(position[0] - there[0], position[1] - there[1]) / 10 : Math.abs(seconds - since) * LANE_BLEND_SPEED;
    };
    const moves = driver.pitStops.map((stop) => ({
      stop,
      move:
        seconds < stop.entry
          ? 0
          : smooth(travelled(stop.entry) / (this.laneBlendIn * LANE_BLEND_SPEED)) *
            (seconds <= stop.exit ? 1 : smooth(1 - travelled(stop.exit) / (this.laneBlendOut * LANE_BLEND_SPEED))),
    }));
    const { stop, move } = moves.reduce((best, next) => (next.move > best.move ? next : best), { stop: null, move: 0 } as { stop: PitStop | null; move: number });
    if (!stop || move === 0) return null;
    // A lane that doubles back (Yas Island's exit tunnel) passes within a car's length of itself, so
    // the nearest lane point can be one far along the lane instead: in the last moments of the stop the
    // car is at the exit end, wherever the nearest point says.
    const from = seconds >= stop.exit - LANE_EXIT_WINDOW_SECONDS ? Math.floor((this.laneTrace.length - 1) * (1 - LANE_EXIT_SHARE)) : 0;
    const nearest = nearestOnPolyline(this.laneTrace.slice(from), position, false);
    const onLane = { ...nearest, index: nearest.index + from };
    // The car is drawn at its own reading, moved out with the drawn lane where that's pushed away
    // from the track: snapping it onto the lane slowed it where the lane bends (Albon, Sao Paulo
    // 2026, stopping and starting after his stop). Timing says it's in the pit lane, so however far its
    // reading is from the trace (cars take different lines, boxes sit to the side) it's moved with
    // the nearest part of the lane; a distance limit here switched the move on in one step.
    const [shiftA, shiftB] = [this.laneShift[onLane.index], this.laneShift[onLane.index + 1]];
    const [x, y] = this.drawnSpot(position);
    return [x + (shiftA[0] + (shiftB[0] - shiftA[0]) * onLane.t) * move, y + (shiftA[1] + (shiftB[1] - shiftA[1]) * onLane.t) * move];
  }

  /** The drawn pit lane beside outline point `index` (fractional allowed), eased in at both ends. */
  private pitLanePoint(index: number, extraGapPx = 0): Point {
    const { entry, exit, side } = this.pitLane!;
    const length = this.outline.length;
    const fromEntry = (index - entry + length) % length;
    const toExit = (exit - index + length) % length;
    if (this.drawnLane.length >= 2) return this.drawnLanePoint(fromEntry / ((exit - entry + length) % length || 1), extraGapPx);
    const ramp = Math.min(fromEntry / PIT_LANE_RAMP_POINTS, toExit / PIT_LANE_RAMP_POINTS, 1);
    const whole = Math.floor(index) % length;
    const t = index - Math.floor(index);
    const [ax, ay] = this.outline[whole];
    const [bx, by] = this.outline[(whole + 1) % length];
    const [nx, ny] = this.trackNormal(whole);
    const gap = ((PIT_LANE_GAP_PX + extraGapPx) / this.scale) * ramp * side;
    return this.toCanvas([ax + (bx - ax) * t + nx * gap, ay + (by - ay) * t + ny * gap]);
  }

  /** Where to draw a car: on the drawn pit lane while pitting (at its real progress along it), else where it is. */
  private carPosition(standing: Standing): Point | null {
    const { driver } = standing;
    const garage = this.garageSlots.get(driver.number);
    if (garage) return garage;
    if (this.cars.didNotStart.has(driver.number)) return null;
    // Out of the race: it sits where it stopped until it's moved to its pit box, whatever the feed
    // does afterwards (a crashed car's feed can freeze, vanish or be filled in along the lap).
    const parked = this.cars.parked.get(driver.number);
    if (parked) return this.drawnSpot(parked);
    const shared = this.sharedAt(standing);
    if (!shared) return this.chainPosition(standing);
    const spot = this.drawnSpot(shared.spot);
    // Where the current chain takes over (or hands back), blend the two so the car doesn't jump.
    const chain = shared.chainShare > 0 ? this.chainPosition(standing) : null;
    if (!chain) return spot;
    // Further apart than that, the two disagree about where the car is (a blend would cut across the
    // infield): the nearer in time draws it.
    if (Math.hypot(chain[0] - spot[0], chain[1] - spot[1]) / this.scale / 10 > HANDOVER_BLEND_MAX_METRES) {
      return shared.chainShare < 0.5 ? spot : chain;
    }
    return [spot[0] + (chain[0] - spot[0]) * shared.chainShare, spot[1] + (chain[1] - spot[1]) * shared.chainShare];
  }

  /** Where the solved pit windows, or else the current chain, draw a car. */
  private chainPosition(standing: Standing): Point | null {
    const { driver } = standing;
    const seconds = this.cars.seconds;
    const solved = this.solvedAt(standing);
    if (solved) {
      // In the lane, its share of the way along the drawn lane (beside another car where two would
      // cover each other); on the track, its own place.
      if (solved.laneShare !== null && this.drawnLane.length >= 2) {
        return this.drawnLanePoint(solved.laneShare, 0, this.shared !== null, this.laneSides.get(driver.number) ?? 0);
      }
      const [x, y] = solved.spot;
      return this.drawnSpot([x * 10, y * 10]);
    }
    // On the grid, each car where its reading puts it (real grids are 4-9 m a place, so any drawn
    // spacing was off somewhere: Soham, Budapest 2026); a car without a real reading there (only
    // an estimate) gets a slot (Shanghai 2026).
    if (seconds < this.lightsOut && !driver.pitLaneStart) {
      return standing.position && !standing.estimated ? this.drawnSpot(standing.position) : this.gridSlot(driver);
    }
    return this.livePosition(standing);
  }

  /** Where the car really is after lights out: on the drawn pit lane while pitting, else its position. */
  private livePosition(standing: Standing): Point | null {
    const { driver, position, inPitLane } = standing;
    // A pit-lane starter waits in the queue at the pit exit until it's released.
    const startSpell = driver.pitLaneStart ? driver.pitStops.find((stop) => stop.entry < this.lightsOut) : undefined;
    if (startSpell && this.cars.seconds <= startSpell.exit) return this.gridSlot(driver);
    const onRealLane = startSpell ? null : this.realLaneSpot(standing, this.cars.seconds);
    if (onRealLane) return onRealLane;
    // Timing says it's in the pit lane a moment before its reading leaves the track (the pit entry
    // line comes first): a trusted reading is followed there too, so it doesn't jump ahead to the lane.
    const trusted = position !== null && !standing.estimated && this.drawnLane.length >= 2;
    if (inPitLane && this.pitLane && !trusted) {
      const along = this.pitLaneShare(driver, this.cars.seconds);
      if (along !== null) {
        const { entry, exit } = this.pitLane;
        const length = this.outline.length;
        return this.pitLanePoint((entry + along * ((exit - entry + length) % length)) % length);
      }
    }
    const spot = position === null ? null : this.drawnSpot(position);
    // Just released from the pit lane, its first lap is retimed to start at the pit exit
    // (retimeLaps.ts): blend from the queue spot to there instead of jumping.
    const sinceRelease = startSpell ? this.cars.seconds - startSpell.exit : Infinity;
    if (sinceRelease < PIT_LANE_RELEASE_SECONDS) {
      const queue = this.gridSlot(driver)!;
      if (!spot) return queue;
      const share = sinceRelease / PIT_LANE_RELEASE_SECONDS;
      const eased = share * share * (3 - 2 * share);
      return [queue[0] + (spot[0] - queue[0]) * eased, queue[1] + (spot[1] - queue[1]) * eased];
    }
    return spot; // null: no position fix right now
  }

  /**
   * How far along the drawn pit lane (0-1) a pitting car is, by time: it drives to its team's box,
   * stands there for its stop, then drives to the exit. Position feeds often freeze or drop out in
   * the pit lane (Shanghai, Budapest), so the stop's timing is used instead.
   */
  private pitLaneShare(driver: DriverReplay, seconds: number): number | null {
    const stop = driver.pitStops.find(({ entry, exit }) => entry <= seconds && seconds <= exit);
    if (!stop) return null;
    const teams = [...new Set(this.teamOrder)];
    const box = PIT_BOXES_FROM + (PIT_BOXES_TO - PIT_BOXES_FROM) * ((teams.indexOf(driver.team) + 0.5) / teams.length);
    const share = (from: number, to: number) => Math.min(Math.max((seconds - from) / Math.max(to - from, 0.1), 0), 1);
    if (stop.boxIn === null || stop.boxOut === null) return share(stop.entry, stop.exit);
    if (seconds < stop.boxIn) return box * share(stop.entry, stop.boxIn);
    if (seconds <= stop.boxOut) return box;
    return box + (1 - box) * share(stop.boxOut, stop.exit);
  }

  /** `flaggedSectors` are timing sectors (1-3) under `flag`, highlighted whole. */
  draw(
    standings: Standing[],
    showCars: boolean,
    flaggedSectors: number[],
    flag: SectorFlag | null,
    cars: CarStates = NO_CAR_STATES,
  ): void {
    this.cars = cars;
    // Clear the whole drawing surface, not just the size on screen now: if the map has shrunk
    // since the last resize, the strip past its edge would otherwise keep old frames.
    this.context.save();
    this.context.setTransform(1, 0, 0, 1, 0, 0);
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.context.restore();
    this.drawPitLane();
    this.drawTrack();
    this.drawKerbs();
    this.drawBridges();
    if (flag) this.drawSectorFlags(flaggedSectors);
    this.drawSectorMarks();
    this.drawFinishLine();
    if (!showCars) {
      this.dotSpots.clear();
      return;
    }
    this.prepareCars(standings);
    // Leader drawn last so it sits on top in a pack.
    const reversed = [...standings].reverse();
    for (const standing of standings) {
      if (cars.focused.includes(standing.driver.number)) this.drawFocusRing(standing);
    }
    this.drawGarageBoxes();
    this.dotSpots.clear();
    reversed.forEach((standing) => this.drawCarDot(standing));
    // A car on the lower road passes under the bridge: the deck is drawn back over it (its label
    // stays on top, so it can still be followed).
    if (standings.some((standing) => this.underBridge(standing))) this.drawBridges(BRIDGE_DECK_OVER_CARS_ALPHA);
    // Tags placed fastest first, so when two would cover each other the slower car's tag moves
    // aside: cars passing one stopped or in the pit lane keep theirs (Soham). Cars at the same
    // speed (a crash, a queue) go in race order, the car ahead keeping the usual spot.
    this.tagBoxes = [];
    const speeds = new Map(standings.map((standing) => [standing.driver.number, this.drawnSpeed(standing)]));
    [...standings]
      .map((standing, order) => ({ standing, order }))
      .sort((a, b) => {
        const gap = speeds.get(b.standing.driver.number)! - speeds.get(a.standing.driver.number)!;
        return Math.abs(gap) > SAME_SPEED_PX_PER_SECOND ? gap : a.order - b.order;
      })
      .forEach(({ standing }) => this.drawCarLabel(standing));
  }

  private tracePath(indexes: number[], pointAt: (index: number) => Point): void {
    const ctx = this.context;
    ctx.beginPath();
    indexes.forEach((index, i) => {
      const [x, y] = pointAt(index);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
  }

  private drawTrack(): void {
    const ctx = this.context;
    const all = this.outline.map((_, i) => i);
    const onTrack = (i: number) => this.toCanvas(this.outline[i]);
    ctx.lineJoin = "round";
    this.tracePath(all, onTrack);
    ctx.closePath();
    ctx.strokeStyle = COLOR_TOKENS.trackEdge; // kerb edge
    ctx.lineWidth = DRAWN_TRACK_WIDTH;
    ctx.stroke();
    this.tracePath(all, onTrack);
    ctx.closePath();
    ctx.strokeStyle = COLOR_TOKENS.border; // tarmac
    ctx.lineWidth = TRACK_WIDTH;
    ctx.stroke();
  }

  private drawPitLane(): void {
    const indexes = this.pitLaneIndexes();
    if (indexes.length < 2) return;
    const ctx = this.context;
    const onPitLane = (i: number) => this.pitLanePoint(i);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    this.tracePath(indexes, onPitLane);
    ctx.strokeStyle = COLOR_TOKENS.trackEdge;
    ctx.lineWidth = DRAWN_PIT_LANE_WIDTH;
    ctx.stroke();
    this.tracePath(indexes, onPitLane);
    ctx.strokeStyle = "#222222";
    ctx.lineWidth = PIT_LANE_WIDTH;
    ctx.stroke();

    const label = this.pitLabelBox();
    ctx.fillStyle = COLOR_TOKENS.textFaint;
    ctx.font = PIT_LABEL_FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("PIT", label.x, label.y);
  }

  /** Where the PIT label goes at the current size; worked out again after a resize. */
  pitLabelBox(): LabelBox {
    this.pitLabel ??= this.placePitLabel();
    return this.pitLabel;
  }

  /**
   * The PIT label beside the middle of the pit lane, as near it as it can be while clear of the
   * track, the pit lane, the sector labels and the pit boxes (Soham: labels never sit on a path).
   */
  private placePitLabel(): LabelBox {
    const { width, height } = this.canvas.getBoundingClientRect();
    this.context.font = PIT_LABEL_FONT;
    const labelWidth = this.context.measureText("PIT").width;
    const { track, pitLane } = this.drawnPaths();
    const obstacles: Obstacle[] = [
      { path: track, closed: true, clearance: DRAWN_TRACK_WIDTH / 2 + SECTOR_LABEL_GAP_PX },
      { path: pitLane, closed: false, clearance: DRAWN_PIT_LANE_WIDTH / 2 + SECTOR_LABEL_GAP_PX },
    ];
    const taken = [...this.sectorLabelBoxes(), ...this.pitBoxAreas()];
    const boxAt = (x: number, y: number): LabelBox => ({ x, y, width: labelWidth, height: PIT_LABEL_HEIGHT_PX });
    let fallback: LabelBox | null = null;
    // From the middle of the lane outwards, nearest the lane first.
    const shares = Array.from({ length: 13 }, (_, i) => 0.5 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.05);
    for (const distance of SECTOR_LABEL_DISTANCES_PX) {
      for (const share of shares) {
        const [ax, ay] = this.drawnPitLaneAt(share - 0.01);
        const [bx, by] = this.drawnPitLaneAt(share + 0.01);
        const [x, y] = this.drawnPitLaneAt(share);
        const along = Math.hypot(bx - ax, by - ay) || 1;
        const [nx, ny] = [-(by - ay) / along, (bx - ax) / along];
        for (const side of [1, -1]) {
          const box = boxAt(x + nx * distance * side, y + ny * distance * side);
          if (!boxInside(box, width, height, LABEL_MARGIN_PX)) continue;
          fallback ??= box;
          if (taken.some((other) => boxesTouch(box, other, SECTOR_LABEL_GAP_PX))) continue;
          if (boxIsClear(box, obstacles)) return box;
        }
      }
    }
    return fallback ?? boxAt(...this.drawnPitLaneAt(0.5));
  }

  /** The drawn pit lane `share` (0-1) of the way along it, whichever way it's drawn. */
  private drawnPitLaneAt(share: number): Point {
    if (this.drawnLane.length >= 2) return this.drawnLanePoint(share);
    const { entry, exit } = this.pitLane!;
    const length = this.outline.length;
    return this.pitLanePoint((entry + Math.min(Math.max(share, 0), 1) * ((exit - entry + length) % length)) % length);
  }

  /** A point `offset` pixels out from the track's centre line at outline point `index`, on side `side`. */
  private besideTrack(index: number, side: number, offset: number): Point {
    const [nx, ny] = this.trackNormal(index);
    const [x, y] = this.outline[index];
    const gap = (offset / this.scale) * side;
    return this.toCanvas([x + nx * gap, y + ny * gap]);
  }

  /**
   * Where the track crosses itself, redraw a short stretch of the upper road with a dark border
   * so it reads as a bridge passing over the lower one.
   */
  private drawBridges(alpha = 1): void {
    const ctx = this.context;
    ctx.globalAlpha = alpha;
    const length = this.outline.length;
    for (const { upper } of this.crossings) {
      const indexes = Array.from({ length: BRIDGE_POINTS * 2 + 2 }, (_, i) => (upper - BRIDGE_POINTS + i + length) % length);
      const onTrack = (i: number) => this.toCanvas(this.outline[i]);
      ctx.lineCap = "butt";
      this.tracePath(indexes, onTrack);
      ctx.strokeStyle = "#0a0a0a"; // the bridge's shadow / parapet
      ctx.lineWidth = TRACK_WIDTH + 10;
      ctx.stroke();
      this.tracePath(indexes, onTrack);
      ctx.strokeStyle = COLOR_TOKENS.trackEdge;
      ctx.lineWidth = TRACK_WIDTH + 4;
      ctx.stroke();
      this.tracePath(indexes, onTrack);
      ctx.strokeStyle = COLOR_TOKENS.border;
      ctx.lineWidth = TRACK_WIDTH;
      ctx.stroke();
      ctx.lineCap = "round";
    }
    ctx.globalAlpha = 1;
  }

  /** Red-and-white striped kerbs along the outside edge of each corner. */
  private drawKerbs(): void {
    const ctx = this.context;
    ctx.lineCap = "butt";
    for (const { indexes, outside } of this.corners) {
      const edge = (i: number) => this.besideTrack(i, outside, TRACK_WIDTH / 2 + 1);
      this.tracePath(indexes, edge);
      ctx.strokeStyle = KERB_WHITE;
      ctx.lineWidth = 3;
      ctx.setLineDash([]);
      ctx.stroke();
      this.tracePath(indexes, edge);
      ctx.strokeStyle = KERB_COLOR;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  /** Paint each flagged timing sector, end to end (single and double yellows look the same). */
  private drawSectorFlags(sectors: number[]): void {
    const ctx = this.context;
    for (const sector of sectors) {
      const first = this.sectorStartIndexes[sector - 1];
      const last = this.sectorStartIndexes[sector] ?? this.outline.length;
      const indexes = Array.from({ length: last - first + 1 }, (_, i) => (first + i) % this.outline.length);
      this.tracePath(indexes, (i) => this.toCanvas(this.outline[i]));
      ctx.lineJoin = "round";
      ctx.strokeStyle = FLAG_YELLOW;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = TRACK_WIDTH;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  /** Whether outline point `index` has the pit lane running beside it. */
  private besidePitLane(index: number): boolean {
    if (!this.pitLane) return false;
    const { entry, exit } = this.pitLane;
    const length = this.outline.length;
    return (index - entry + length) % length <= (exit - entry + length) % length;
  }

  /**
   * Where each sector's label goes: a few points past its start line, on whichever side and at
   * the nearest distance where it stays clear of every part of the track (including stretches that
   * fold back nearby), the pit lane, the map's edges and the other labels.
   */
  /** The centre lines of the drawn track and pit lane, in canvas pixels (pit lane empty if unknown). */
  drawnPaths(): { track: Point[]; pitLane: Point[] } {
    const pitIndexes = this.pitLaneIndexes();
    return {
      track: this.outline.map((point) => this.toCanvas(point)),
      pitLane: pitIndexes.length >= 2 ? pitIndexes.map((index) => this.pitLanePoint(index)) : [],
    };
  }

  sectorLabelBoxes(): LabelBox[] {
    this.sectorLabels ??= this.placeSectorLabels();
    return this.sectorLabels;
  }

  private placeSectorLabels(): LabelBox[] {
    const { width, height } = this.canvas.getBoundingClientRect();
    const length = this.outline.length;
    this.context.font = SECTOR_LABEL_FONT;
    const { track, pitLane } = this.drawnPaths();
    const obstacles: Obstacle[] = [
      { path: track, closed: true, clearance: DRAWN_TRACK_WIDTH / 2 + SECTOR_LABEL_GAP_PX },
      { path: pitLane, closed: false, clearance: DRAWN_PIT_LANE_WIDTH / 2 + SECTOR_LABEL_GAP_PX },
    ];
    // Every pit box that will ever be used counts as taken, so no label ends up under one.
    const placed: LabelBox[] = this.pitBoxAreas();
    return this.sectorStartIndexes.map((startIndex, sector) => {
      // Try just past the start line first, then anywhere along the sector, nearest first.
      const sectorLength = ((this.sectorStartIndexes[sector + 1] ?? length) - startIndex + length) % length || length;
      const offsets = Array.from({ length: sectorLength }, (_, offset) => offset).sort(
        (a, b) => Math.abs(a - SECTOR_LABEL_OFFSET_POINTS) - Math.abs(b - SECTOR_LABEL_OFFSET_POINTS),
      );
      const labelWidth = this.context.measureText(`SECTOR ${sector + 1}`).width;
      const boxAt = ([x, y]: Point): LabelBox => ({ x, y, width: labelWidth, height: SECTOR_LABEL_HEIGHT_PX });
      let fallback: Point | null = null;
      // Every candidate spot, nearest to the sector's start line first (in pixels, counting both
      // how far along the track and how far off it), so the label sits as close as it can.
      const [startX, startY] = this.toCanvas(this.outline[startIndex]);
      const candidates: { box: LabelBox; away: number }[] = [];
      for (const offset of offsets) {
        const index = (startIndex + offset) % length;
        if (this.besidePitLane(index)) continue; // that side is the pit lane; try further on
        const [x, y] = this.toCanvas(this.outline[index]);
        const [nx, ny] = this.outwardNormal(index);
        for (const distance of SECTOR_LABEL_DISTANCES_PX) {
          for (const side of [1, -1]) {
            const box = boxAt([x + nx * distance * side, y + ny * distance * side]);
            if (!boxInside(box, width, height, LABEL_MARGIN_PX)) continue;
            fallback ??= [box.x, box.y];
            candidates.push({ box, away: Math.hypot(box.x - startX, box.y - startY) });
          }
        }
      }
      candidates.sort((a, b) => a.away - b.away);
      for (const { box } of candidates) {
        if (placed.some((other) => boxesTouch(box, other, SECTOR_LABEL_GAP_PX))) continue;
        if (!boxIsClear(box, obstacles)) continue;
        placed.push(box);
        return box;
      }
      // Nowhere clear (a very cramped map): the nearest spot on the map, as before.
      const box = boxAt(fallback ?? this.toCanvas(this.outline[startIndex]));
      placed.push(box);
      return box;
    });
  }

  /** A tick where each sector begins, with its label just past the tick, clear of the track. */
  private drawSectorMarks(): void {
    const ctx = this.context;
    this.sectorStartIndexes.forEach((startIndex, sector) => {
      const color = SECTOR_COLORS[sector];
      const [x, y] = this.toCanvas(this.outline[startIndex]);
      const [nx, ny] = this.outwardNormal(startIndex);
      if (sector > 0) {
        ctx.beginPath();
        ctx.moveTo(x - nx * (TRACK_WIDTH / 2 + 2), y - ny * (TRACK_WIDTH / 2 + 2));
        ctx.lineTo(x + nx * (TRACK_WIDTH / 2 + 2), y + ny * (TRACK_WIDTH / 2 + 2));
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      const { x: labelX, y: labelY } = this.sectorLabelBoxes()[sector];
      ctx.fillStyle = color;
      ctx.font = SECTOR_LABEL_FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`SECTOR ${sector + 1}`, labelX, labelY);
    });
  }

  /** A checkered strip across the track at the start / finish line. */
  private drawFinishLine(): void {
    const ctx = this.context;
    const [x, y] = this.toCanvas(this.outline[this.lineIndex]);
    const [nx, ny] = this.outwardNormal(this.lineIndex);
    const [ax, ay] = [-ny, nx]; // along the track
    const square = 3;
    const across = Math.ceil((TRACK_WIDTH + 4) / square);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < across; col++) {
        const offsetAcross = (col - across / 2) * square;
        const offsetAlong = (row - 1) * square;
        ctx.fillStyle = (row + col) % 2 === 0 ? COLOR_TOKENS.text : COLOR_TOKENS.ink;
        ctx.beginPath();
        const cx = x + nx * offsetAcross + ax * offsetAlong;
        const cy = y + ny * offsetAcross + ay * offsetAlong;
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + nx * square, cy + ny * square);
        ctx.lineTo(cx + nx * square + ax * square, cy + ny * square + ay * square);
        ctx.lineTo(cx + ax * square, cy + ay * square);
        ctx.fill();
      }
    }
  }

  /** Whether a car is on the lower road where the track crosses itself, passing under the bridge. */
  private underBridge({ position, inPitLane }: Standing): boolean {
    if (this.crossings.length === 0 || position === null || inPitLane) return false;
    const [x, y] = this.toCanvas(position);
    const length = this.outline.length;
    const pointsApart = (a: number, b: number) => Math.min((a - b + length) % length, (b - a + length) % length);
    for (const { upper, lower } of this.crossings) {
      const [crossX, crossY] = this.toCanvas(this.outline[lower]);
      if (Math.hypot(x - crossX, y - crossY) > UNDER_BRIDGE_PX) continue;
      // Near the crossing, both roads are close by: the nearer stretch of the lap says which one.
      const { index } = nearestOnPolyline(this.outline, position, true);
      return pointsApart(index, lower) < pointsApart(index, upper);
    }
    return false;
  }

  /** A car's colour and opacity: faded when out, dim beside a clicked notice's cars. */
  private carLook(standing: Standing): { color: string; alpha: number; out: boolean } {
    const color = standing.driver.color;
    if (this.isOut(standing)) return { color: faded(color), alpha: OUT_ALPHA, out: true };
    // A clicked notice rings the cars it's about and dims the rest.
    const dimmed = this.cars.focused.length > 0 && !this.cars.focused.includes(standing.driver.number);
    return { color, alpha: dimmed ? UNFOCUSED_ALPHA : 1, out: false };
  }

  /** Whether a car is out of the race: stopped for good on track, or already in its pit box. */
  private isOut(standing: Standing): boolean {
    const number = standing.driver.number;
    return standing.condition === "RETIRED" || this.cars.inGarage.has(number) || this.cars.parked.has(number);
  }

  /** What this frame's cars need before any is drawn: garage boxes, and cars side by side in the pit lane. */
  private prepareCars(standings: Standing[]): void {
    this.assignGarageSlots(standings);
    this.laneSides = this.solved ? this.sideBySideInLane(standings) : new Map();
  }

  /**
   * With the new solver, cars in the pit lane that would cover each other are drawn side by side, in
   * the same order along it (HAM and RUS stacked at Shanghai 2026, Soham): a car in its box sits beside
   * the lane, and of two cars close together one is drawn beside the other.
   */
  private sideBySideInLane(standings: Standing[]): Map<string, number> {
    const laneLength = this.drawnLaneDistances[this.drawnLaneDistances.length - 1] || 1;
    const smooth = (share: number) => {
      const t = Math.min(Math.max(share, 0), 1);
      return t * t * (3 - 2 * t);
    };
    const seconds = this.cars.seconds;
    const cars = standings.flatMap(({ driver, ...standing }) => {
      if (this.garageSlots.has(driver.number) || this.cars.parked.has(driver.number) || this.cars.didNotStart.has(driver.number)) return [];
      const solved = this.solvedAt({ driver, ...standing });
      if (!solved || solved.laneShare === null) return [];
      const { boxShare, boxOut, entry } = solved.stop;
      const fromBox = boxShare === null ? Infinity : Math.abs(solved.laneShare - boxShare) * laneLength;
      return [
        {
          number: driver.number,
          share: solved.laneShare,
          // Where it is drawn on the lane's line, before any move beside it.
          base: this.drawnLanePoint(solved.laneShare, 0, this.shared !== null),
          inBox: smooth(1 - fromBox / BOX_EASE_PX),
          sinceBoxOut: boxOut !== null && seconds > boxOut ? seconds - boxOut : Infinity,
          entry,
          // Back on the lane's line where the lane meets the track.
          ends: Math.min(Math.min(solved.laneShare, 1 - solved.laneShare) / LANE_ABREAST_ENDS_SHARE, 1),
        },
      ];
    });
    // Each car and the next one along the lane, front to back: of two close together, the one in its box,
    // else the one that left its box last, else the later in, is drawn beside the other; a car behind
    // one already beside the lane stays on the line, so a queue alternates (three cars a dot apart at
    // Melbourne 2025 all moved out together when every pair was judged alone).
    cars.sort((a, b) => b.share - a.share);
    const sides = new Map(cars.map((car) => [car.number, LANE_ABREAST_PX * car.inBox]));
    for (let k = 1; k < cars.length; k++) {
      const [ahead, car] = [cars[k - 1], cars[k]];
      const apart = Math.hypot(ahead.base[0] - car.base[0], ahead.base[1] - car.base[1]);
      if (apart >= LANE_ABREAST_WITHIN_PX) continue;
      // Fully beside it within a dot's width, easing back to the line by a dot and a half.
      const push = LANE_ABREAST_PX * smooth((LANE_ABREAST_WITHIN_PX - apart) / (LANE_ABREAST_WITHIN_PX - LANE_ABREAST_PX));
      const aheadOutside =
        ahead.inBox !== car.inBox
          ? ahead.inBox > car.inBox
          : ahead.sinceBoxOut !== car.sinceBoxOut
            ? ahead.sinceBoxOut < car.sinceBoxOut
            : ahead.entry > car.entry;
      if (aheadOutside) sides.set(ahead.number, Math.max(sides.get(ahead.number)!, push));
      else sides.set(car.number, Math.max(sides.get(car.number)!, push * (1 - sides.get(ahead.number)! / LANE_ABREAST_PX)));
    }
    for (const car of cars) sides.set(car.number, sides.get(car.number)! * car.ends);
    return sides;
  }

  /**
   * Park cars that are out of the race and off the track in a row of pit boxes beside the pit
   * lane, greyed out. Each car has its own box (from `garageOrder`) for the whole race.
   */
  private assignGarageSlots(standings: Standing[]): void {
    this.garageSlots.clear();
    const indexes = this.pitLaneIndexes();
    if (indexes.length < 2) return;
    for (const { driver } of standings) {
      const box = this.garageOrder.indexOf(driver.number);
      if (box === -1 || !this.cars.inGarage.has(driver.number)) continue;
      this.garageSlots.set(driver.number, this.garageSlot(box, indexes));
    }
  }

  /** The area of every pit box a retired car will use in this race, at the current size. */
  pitBoxAreas(): LabelBox[] {
    if (this.pitLaneIndexes().length < 2) return [];
    return this.garageOrder.map((_, box) => {
      const [x, y] = this.garageSlot(box);
      return { x, y, width: GARAGE_BOX_PX, height: GARAGE_BOX_PX };
    });
  }

  /** Where pit box number `box` is drawn: spread evenly along the pit lane. */
  private garageSlot(box: number, indexes = this.pitLaneIndexes()): Point {
    const along = indexes[Math.floor(((box + 1) / (this.garageOrder.length + 1)) * indexes.length)];
    return this.pitLanePoint(along, GARAGE_EXTRA_PX);
  }

  /** An outlined pit box behind each parked car, open on the pit-lane side like a real garage. */
  private drawGarageBoxes(): void {
    const ctx = this.context;
    const half = GARAGE_BOX_PX / 2;
    for (const [x, y] of this.garageSlots.values()) {
      ctx.beginPath();
      ctx.roundRect(x - half, y - half, GARAGE_BOX_PX, GARAGE_BOX_PX, 3);
      ctx.fillStyle = "rgb(255 255 255 / 6%)";
      ctx.fill();
      ctx.strokeStyle = "#6a6a6a";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  /** The car number of a retired car still sitting on track at canvas pixel (x, y), if one was clicked. */
  parkedCarAt(x: number, y: number): string | null {
    for (const [number, spot] of this.cars.parked) {
      const [carX, carY] = this.drawnSpot(spot);
      if (Math.hypot(x - carX, y - carY) <= GARAGE_HIT_PX) return number;
    }
    return null;
  }

  /** Where each car's dot was drawn in the last frame (canvas pixels), by car number. */
  drawnDots(): ReadonlyMap<string, Point> {
    return this.dotSpots;
  }

  /** The car number of the parked car at canvas pixel (x, y), if a pit box was clicked. */
  garageCarAt(x: number, y: number): string | null {
    for (const [number, [slotX, slotY]] of this.garageSlots) {
      if (Math.hypot(x - slotX, y - slotY) <= GARAGE_HIT_PX) return number;
    }
    return null;
  }

  /** Canvas points along the outline from index `first` to `last` (wrapping past the line). */
  stretchPoints(first: number, last: number): Point[] {
    const length = this.outline.length;
    const count = ((last - first + length) % length) + 1;
    return Array.from({ length: count }, (_, i) => this.toCanvas(this.outline[(first + i) % length]));
  }

  /** A large white ring around the car a clicked notification is about. */
  private drawFocusRing(standing: Standing): void {
    const position = this.carPosition(standing);
    if (position === null) return;
    const ctx = this.context;
    ctx.beginPath();
    ctx.arc(position[0], position[1], 16, 0, Math.PI * 2);
    ctx.strokeStyle = COLOR_TOKENS.text;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawCarDot(standing: Standing): void {
    const position = this.carPosition(standing);
    if (position === null) return;
    const ctx = this.context;
    const { color, alpha, out } = this.carLook(standing);
    ctx.globalAlpha = alpha;
    const [x, y] = position;
    this.dotSpots.set(standing.driver.number, position);
    if (!out && standing.condition !== "OK" && standing.condition !== "RETIRED") {
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.strokeStyle = CONDITION_STYLE[standing.condition].color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = color;
    const projected = this.cars.seconds < (standing.driver.projectedUntil ?? -Infinity);
    const shared = this.sharedAt(standing);
    const estimated = !out && (projected || (shared ? shared.estimated : this.solvedAt(standing)?.estimated === true));
    ctx.globalAlpha = estimated ? alpha * ESTIMATED_FILL_ALPHA : alpha;
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = out ? "#bbbbbb" : estimated ? color : COLOR_TOKENS.text;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** How fast a car moves on the map (pixels a second), from where it was drawn last frame. */
  private drawnSpeed(standing: Standing): number {
    const spot = this.carPosition(standing);
    const seconds = this.cars.seconds;
    const last = this.lastSpots.get(standing.driver.number);
    if (spot) this.lastSpots.set(standing.driver.number, { spot, seconds });
    const elapsed = last ? seconds - last.seconds : 0;
    // Unknown after a jump in time (scrubbing, the first frame): treated as stopped.
    if (!spot || !last || elapsed <= 0 || elapsed > 1) return 0;
    return Math.hypot(spot[0] - last.spot[0], spot[1] - last.spot[1]) / elapsed;
  }

  /** The driver code in a small dark box beside the dot, plus a tag if the car is in trouble. */
  private drawCarLabel(standing: Standing): void {
    // A retired car in its pit box has no tag: the box is clickable and its card names the driver.
    if (this.garageSlots.has(standing.driver.number)) return;
    const position = this.carPosition(standing);
    if (position === null) return;
    const ctx = this.context;
    const [x, y] = position;
    const { driver, condition } = standing;
    const { color, alpha, out } = this.carLook(standing);
    const tag = out || condition === "OK" || condition === "RETIRED" ? null : CONDITION_STYLE[condition];
    ctx.globalAlpha = alpha;
    ctx.font = "600 10px system-ui, sans-serif";
    const codeWidth = ctx.measureText(driver.code).width;
    const tagWidth = tag ? ctx.measureText(` ${tag.tag}`).width : 0;
    const [boxWidth, boxHeight] = [codeWidth + tagWidth + 10, 16];
    // Right of the dot as usual; if that covers another car's tag, the left, then a row lower on
    // each side.
    const spots: Point[] = [
      [x + 12, y - 8],
      [x - 12 - boxWidth, y - 8],
      [x + 12, y + 9],
      [x - 12 - boxWidth, y + 9],
    ];
    const covers = ([left, top]: Point) =>
      this.tagBoxes.some(
        (other) =>
          left < other.left + other.width &&
          left + boxWidth > other.left &&
          top < other.top + other.height &&
          top + boxHeight > other.top,
      );
    // Sticky: a tag only moves when it would cover another, and only moves back once its usual
    // spot has stayed clear for a while, so tags don't flick from side to side as cars move.
    const memory = this.tagSpots.get(driver.number) ?? { spot: 0, clearFrames: 0 };
    if (covers(spots[memory.spot])) {
      memory.spot = Math.max(spots.findIndex((spot) => !covers(spot)), 0);
      memory.clearFrames = 0;
    } else if (memory.spot !== 0) {
      memory.clearFrames = covers(spots[0]) ? 0 : memory.clearFrames + 1;
      if (memory.clearFrames >= TAG_RETURN_FRAMES) memory.spot = 0;
    }
    this.tagSpots.set(driver.number, memory);
    const [boxX, boxY] = spots[memory.spot];
    this.tagBoxes.push({ left: boxX, top: boxY, width: boxWidth, height: boxHeight });
    const textY = boxY + boxHeight / 2;

    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 3);
    ctx.fillStyle = "rgb(21 21 30 / 85%)";
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillRect(boxX, boxY + 3, 2, boxHeight - 6);

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLOR_TOKENS.text;
    ctx.fillText(driver.code, boxX + 6, textY);
    if (tag) {
      ctx.fillStyle = tag.color;
      ctx.fillText(` ${tag.tag}`, boxX + 6 + codeWidth, textY);
    }
    ctx.globalAlpha = 1;
  }
}
