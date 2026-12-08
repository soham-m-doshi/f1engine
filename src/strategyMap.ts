// The pit wall's pictures of the simulated race: the track map and the Circle of Doom, drawn by
// Replay's own views (src/trackView.ts, src/circleView.ts). The simulation only knows each car's race
// time at the end of every lap, so each car's progress between laps is drawn as a straight line in
// time, and the cars are shown at the moment the leader crosses the line.
import { CircleView } from "./circleView";
import { bestRotation, rotateReplay } from "./mapRotation";
import type { PitLossHistory } from "./pitStrategy";
import type { DriverReplay, Point, ProgressTimeline, Replay, Standing, TrackStatus } from "./replayData";
import type { RaceModel, RaceState } from "./strategySim";
import { faded, MAP_BUTTONS_PX, TrackView } from "./trackView";

/** Room kept beside the track when turning it to fit, as Replay does. */
const MAP_SIDE_ROOM_PX = 60;
/** The pretend car that marks where the player would rejoin after a stop this lap. */
const REJOIN_NUMBER = "rejoin";

export type PitWallView = "map" | "circle";

/** Each car's progress (laps) at every replay frame, filled in lap by lap as the simulation runs. */
class SimulatedTimeline {
  readonly progress: ProgressTimeline;
  private readonly last = new Map<string, { time: number; laps: number }>();
  private readonly indexOf: Map<string, number>;

  constructor(
    private readonly model: RaceModel,
    start: RaceState,
  ) {
    const replay = model.replay;
    this.indexOf = new Map(replay.drivers.map((driver, index) => [driver.code, index]));
    this.progress = replay.drivers.map(() => new Float64Array(replay.frameCount));
    for (const car of start.cars) {
      const data = model.cars.get(car.code)!;
      if (data.startTime === null) continue;
      this.mark(car.code, { time: replay.lightsOut + car.raceTime, laps: model.firstLap - 1 });
    }
  }

  /** Adds the lap ends in `state` (cars whose race time moved on). */
  add(state: RaceState): void {
    for (const car of state.cars) {
      const before = this.last.get(car.code);
      const time = this.model.replay.lightsOut + car.raceTime;
      if (!before || time <= before.time) continue;
      this.mark(car.code, { time, laps: Math.max(before.laps + 1, state.lap) });
    }
  }

  private mark(code: string, point: { time: number; laps: number }): void {
    const line = this.progress[this.indexOf.get(code)!];
    const seconds = this.model.replay.frameSeconds;
    const before = this.last.get(code);
    const firstFrame = Math.max(0, before ? Math.ceil(before.time / seconds) : 0);
    const lastFrame = Math.min(line.length - 1, Math.floor(point.time / seconds));
    for (let frame = firstFrame; frame <= lastFrame; frame++) {
      const share = before ? (frame * seconds - before.time) / (point.time - before.time) : 1;
      line[frame] = before ? before.laps + (point.laps - before.laps) * share : point.laps;
    }
    line.fill(point.laps, Math.max(firstFrame, lastFrame + 1));
    this.last.set(code, point);
  }

  /** A car's progress at `seconds`, between frames. */
  at(code: string, seconds: number): number {
    const line = this.progress[this.indexOf.get(code)!];
    const frame = Math.min(Math.max(seconds / this.model.replay.frameSeconds, 0), line.length - 1);
    const before = Math.floor(frame);
    const after = Math.min(before + 1, line.length - 1);
    return line[before] + (line[after] - line[before]) * (frame - before);
  }
}

/** A copy of the replay with only what the map needs, turned to fit `area` (the original is left alone). */
function mapReplay(replay: Replay, area: DOMRect): Replay {
  const copy: Replay = {
    ...replay,
    track: structuredClone(replay.track),
    marshalSectors: replay.marshalSectors ? [...replay.marshalSectors] : replay.marshalSectors,
    // No position feed or real pit stops: every car is drawn where the simulation puts it.
    drivers: replay.drivers.map((driver) => ({ ...driver, x: [], y: [], drawnOnTrack: undefined, pitStops: [], pitLaneStart: false })),
  };
  rotateReplay(copy, bestRotation(copy.track.outline, area.width - MAP_SIDE_ROOM_PX, area.height - MAP_BUTTONS_PX));
  return copy;
}

/** Where on the outline a share of the lap is (0 at the timing line, the outline's first point). */
function pointAt(outline: Point[], share: number): Point {
  const along = (((share % 1) + 1) % 1) * outline.length;
  const index = Math.floor(along);
  const [ax, ay] = outline[index % outline.length];
  const [bx, by] = outline[(index + 1) % outline.length];
  const t = along - index;
  return [ax + (bx - ax) * t, ay + (by - ay) * t];
}

/** Draws the simulated race on Replay's track map and Circle of Doom, in one framed area. */
export class PitWallPictures {
  private readonly canvas: HTMLCanvasElement;
  private readonly map: TrackView;
  private readonly circle: CircleView;
  private readonly timeline: SimulatedTimeline;
  private readonly replay: Replay;
  private readonly drivers: Map<string, DriverReplay>;
  private readonly observer: ResizeObserver;
  private view: PitWallView = "map";
  private last: { state: RaceState; pitLoss: number | null } | null = null;

  constructor(
    area: HTMLElement,
    private readonly model: RaceModel,
    history: PitLossHistory,
    start: RaceState,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "pw-map-canvas";
    this.canvas.setAttribute("role", "img");
    area.append(this.canvas);
    this.replay = mapReplay(model.replay, area.getBoundingClientRect());
    this.drivers = new Map(this.replay.drivers.map((driver) => [driver.code, driver]));
    this.map = new TrackView(this.canvas, this.replay);
    this.timeline = new SimulatedTimeline(model, start);
    this.circle = new CircleView(area, this.replay, this.timeline.progress, history);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(area);
  }

  /** Stops following the area's size (the race has been left). */
  dispose(): void {
    this.observer.disconnect();
  }

  show(view: PitWallView): void {
    this.view = view;
    this.canvas.hidden = view !== "map";
    this.circle.setVisible(view === "circle");
    this.resize();
  }

  private resize(): void {
    if (this.view === "map") this.map.resize();
    else this.circle.resize();
    if (this.last) this.draw(this.last.state, this.last.pitLoss);
  }

  /** Draws `state`; `pitLoss` places the rejoin marker (null: no marker). */
  draw(state: RaceState, pitLoss: number | null): void {
    this.last = { state, pitLoss };
    this.timeline.add(state);
    const running = state.cars.filter((car) => !car.finished);
    const leader = running.reduce<RaceState["cars"][number] | null>((best, car) => (best && best.raceTime <= car.raceTime ? best : car), null);
    const ending = leader ?? state.cars.reduce((best, car) => (car.raceTime > best.raceTime ? car : best));
    const seconds = this.model.replay.lightsOut + ending.raceTime;
    const lap = Math.min(Math.max(state.lap + 1, this.model.firstLap), this.model.totalLaps);
    const status = (this.model.lapStatus[lap] ?? "GREEN") as TrackStatus;
    const player = state.cars.find((car) => car.code === state.player)!;
    const standings = this.standings(state, seconds);
    const playerNumber = this.drivers.get(state.player)!.number;
    if (pitLoss !== null && !player.finished) {
      const you = standings.find((standing) => standing.driver.code === state.player);
      if (you) {
        const progress = this.timeline.at(state.player, seconds - pitLoss);
        standings.push({
          ...you,
          driver: { ...you.driver, number: REJOIN_NUMBER, code: "Rejoin", color: faded(you.driver.color) },
          progress,
          position: pointAt(this.replay.track.outline, progress),
          interval: undefined,
        });
      }
    }
    this.canvas.setAttribute(
      "aria-label",
      `Track map, lap ${lap}: every car where the simulation has it, yours ringed${pitLoss === null ? "" : ", and where you would rejoin after a stop"}.`,
    );
    if (this.view === "map") {
      this.map.draw(standings, true, [], null, {
        focused: [playerNumber, REJOIN_NUMBER],
        inGarage: new Set(),
        parked: new Map(),
        seconds,
        didNotStart: new Set(),
      });
    } else {
      this.circle.draw({
        seconds,
        standings: standings.filter((standing) => standing.driver.number !== REJOIN_NUMBER),
        status,
        flaggedSectors: [],
        lap,
        totalLaps: this.model.totalLaps,
      });
    }
  }

  /** Every car that started, nearest the front first, as Replay's views expect them. */
  private standings(state: RaceState, seconds: number): Standing[] {
    const rows = state.cars
      .filter((car) => this.model.cars.get(car.code)!.startTime !== null)
      .map((car) => ({ car, progress: this.timeline.at(car.code, seconds) }))
      .sort((a, b) => b.progress - a.progress);
    const leader = rows[0];
    return rows.map(({ car, progress }, index) => {
      const retired = car.finished && !this.model.classified.has(car.code);
      const ahead = rows[index - 1];
      return {
        driver: this.drivers.get(car.code)!,
        lap: { lap: Math.floor(progress) + 1, start: 0, compound: car.compound, tyreLaps: car.tyreAge + 1 },
        position: pointAt(this.replay.track.outline, progress),
        inPitLane: false,
        estimated: false,
        pitPhase: null,
        condition: retired ? "RETIRED" : "OK",
        progress,
        gapToLeader: index === 0 ? undefined : { seconds: car.raceTime - leader.car.raceTime },
        interval: index === 0 ? undefined : { seconds: Math.max(0, car.raceTime - ahead.car.raceTime) },
      };
    });
  }
}
