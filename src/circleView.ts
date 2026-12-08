// The Circle of Doom: the lap drawn as a ring with every car on it, so you can see at a glance
// where a car would rejoin if it pitted now and who it would lose places to or could undercut.
// Click a car for its pit ghosts; click a second car to compare an undercut between the two.
import { expectedPitLoss, measureStopLosses, undercutChance, UNDERCUT_GAIN_BY_LAPS_LATER } from "./pitStrategy";
import type { PitCondition, PitLossEstimate, PitLossHistory, StopLoss } from "./pitStrategy";
import {
  lapFraction,
  secondsBehind,
  sectorStartIndexes,
  type ProgressTimeline,
  type Replay,
  type Standing,
  type TrackStatus,
} from "./replayData";
import { formatGap } from "./timingTower";

const FLAG_YELLOW = "#ffd12e";
const SAFETY_CAR_AMBER = "#ff9f1a";
const RED_FLAG = "#e8002d";
const RING_GREY = "#2a2a32";
const ARC_PURPLE = "#8b3dff";
const TEXT = "#f0f0f5";
const TEXT_FAINT = "#8a8aa0";
const BACKGROUND = "#000000";
const RING_WIDTH = 12;
const DOT_RADIUS = 6;
const LABEL_WIDTH = 40;
const LABEL_HEIGHT = 24;
/** Labels sit just outside the ring, this far from its middle line. */
const LABEL_OFFSET = 34;
/** The ring's centre text is scaled up with the ring, by at most this much. */
const CENTRE_TEXT_MAX_SCALE = 1.45;
/** Space kept between neighbouring labels' middles along their ring, in pixels. */
const LABEL_SPACING = 34;
/** Share of the way a label moves towards its new offset each frame, so labels glide instead of jumping. */
const LABEL_EASING = 0.12;
/** How often the fan-out of bunched labels is worked out again. */
const FAN_OUT_EVERY_MS = 1000;
/** A label further than this (lap fraction) from its spot jumps straight there (after scrubbing). */
const LABEL_SNAP = 0.15;
const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
/** Cars further apart than this can't swap places through the stops alone. */
const MAX_UNDERCUT_GAP_SECONDS = 10;

const CONDITION_NAMES: Record<PitCondition, string> = { GREEN: "Green", SC: "Safety Car", VSC: "VSC" };

export interface CircleState {
  seconds: number;
  standings: Standing[];
  status: TrackStatus;
  flaggedSectors: number[];
  lap: number;
  totalLaps: number;
}

interface CarSpot {
  driverNumber: string;
  x: number;
  y: number;
  label: { x: number; y: number };
}

export class CircleView {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly stopLosses: StopLoss[];
  private readonly sectorStarts: number[];
  private readonly pitEntry: number;
  private readonly pitExit: number;
  /** Driver numbers picked by clicking: the first gets the ghosts, a second is compared with it. */
  private selected: string[] = [];
  private spots: CarSpot[] = [];
  private last: CircleState | null = null;
  /** How far each driver's label is drawn from its car now (lap fraction), easing towards its target. */
  private readonly labelOffsets = new Map<string, number>();
  /** Where each label should sit (lap fraction from its car), from the latest fan-out. */
  private readonly targetOffsets = new Map<string, number>();
  private lastFanOut = 0;
  private settling = false;

  /**
   * `shareOfLap` turns a share of the lap in outline points into the unit `timeline` counts in (the
   * new solver's progress counts it by distance); unchanged by default.
   */
  constructor(
    container: HTMLElement,
    private readonly replay: Replay,
    private readonly timeline: ProgressTimeline,
    private readonly history: PitLossHistory,
    shareOfLap: (pointsShare: number) => number = (share) => share,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "circle-of-doom";
    this.canvas.setAttribute("aria-label", "Circle of Doom: every car around one lap, with pit-stop ghosts");
    this.canvas.hidden = true;
    container.append(this.canvas);
    this.context = this.canvas.getContext("2d")!;
    this.stopLosses = measureStopLosses(replay);
    const length = replay.track.outline.length;
    this.sectorStarts = sectorStartIndexes(replay).map((index) => shareOfLap(index / length));
    const pitLane = replay.track.pitLane;
    this.pitEntry = pitLane.length ? shareOfLap(lapFraction(replay.track.outline, pitLane[0])) : 0;
    this.pitExit = pitLane.length ? shareOfLap(lapFraction(replay.track.outline, pitLane[pitLane.length - 1])) : 0;
    this.canvas.addEventListener("click", (event) => this.click(event));
    this.canvas.addEventListener("mousemove", (event) => {
      this.canvas.style.cursor = this.carAt(event) ? "pointer" : "";
    });
  }

  get visible(): boolean {
    return !this.canvas.hidden;
  }

  setVisible(visible: boolean): void {
    this.canvas.hidden = !visible;
    if (visible) this.resize();
  }

  resize(): void {
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (this.last) this.draw(this.last);
  }

  private carAt(event: MouseEvent): string | null {
    const bounds = this.canvas.getBoundingClientRect();
    const [x, y] = [event.clientX - bounds.left, event.clientY - bounds.top];
    for (const spot of this.spots) {
      const onDot = Math.hypot(spot.x - x, spot.y - y) <= DOT_RADIUS + 4;
      const onLabel = Math.abs(spot.label.x - x) <= LABEL_WIDTH / 2 && Math.abs(spot.label.y - y) <= LABEL_HEIGHT / 2;
      if (onDot || onLabel) return spot.driverNumber;
    }
    return null;
  }

  /** First click picks a car, a second car is compared with it, clicking a picked car or empty space lets go. */
  private click(event: MouseEvent): void {
    const driverNumber = this.carAt(event);
    if (!driverNumber) this.selected = [];
    else if (this.selected.includes(driverNumber)) this.selected = this.selected.filter((n) => n !== driverNumber);
    else this.selected = [...this.selected.slice(0, 1), driverNumber];
    if (this.last) this.draw(this.last);
  }

  // --- Geometry: fraction of the lap (0 at the finish line) to a point on the ring, clockwise from the top.
  private geometry() {
    const { width, height } = this.canvas.getBoundingClientRect();
    // Room outside the ring for the outermost label step, and at the top for the map buttons.
    const labelRoom = LABEL_OFFSET + LABEL_HEIGHT + 8;
    const top = 40;
    const radius = Math.max(Math.min(width / 2, (height - top) / 2) - labelRoom, 60);
    return { width, height, cx: width / 2, cy: top + (height - top) / 2, radius };
  }

  private angle(fraction: number): number {
    return -Math.PI / 2 + fraction * 2 * Math.PI;
  }

  private point(fraction: number, radius: number): [number, number] {
    const { cx, cy } = this.geometry();
    const angle = this.angle(fraction);
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  }

  private driverIndex(driverNumber: string): number {
    return this.replay.drivers.findIndex((driver) => driver.number === driverNumber);
  }

  /** A car's race progress (laps) `secondsAgo` before `seconds`, from its timeline. */
  private progressAgo(index: number, seconds: number, secondsAgo: number): number {
    const frame = Math.max((seconds - secondsAgo) / this.replay.frameSeconds, 0);
    const before = Math.floor(frame);
    const after = Math.min(before + 1, this.replay.frameCount - 1);
    const line = this.timeline[index];
    return line[before] + (line[after] - line[before]) * (frame - before);
  }

  /** Seconds since car `ahead` was at the spot on track where car `behind` is now (ignoring laps). */
  private timeBehindOnTrack(ahead: Standing, behind: Standing, seconds: number): number {
    const aheadIndex = this.driverIndex(ahead.driver.number);
    const back = (((ahead.progress - behind.progress) % 1) + 1) % 1;
    return secondsBehind(this.timeline[aheadIndex], ahead.progress - back, seconds / this.replay.frameSeconds, this.replay.frameSeconds);
  }

  private pitLoss(condition: PitCondition, seconds: number): PitLossEstimate | null {
    return expectedPitLoss(this.replay, condition, seconds, this.history, this.stopLosses);
  }

  draw(state: CircleState): void {
    this.last = state;
    if (!this.visible) return;
    const ctx = this.context;
    const { width, height, radius } = this.geometry();
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, width, height);

    const racing = state.standings.filter((s) => s.condition !== "RETIRED" && s.progress > 0);
    this.drawRing(state, radius);
    const focus = racing.find((s) => s.driver.number === this.selected[0]);
    const other = racing.find((s) => s.driver.number === this.selected[1]);
    if (!focus) this.selected = [];
    const marks = focus ? this.drawGhosts(state, focus, racing, radius) : new Map<string, string>();
    const moving = this.drawCars(racing, radius, marks);
    this.drawCentre(state, focus, other);
    // Keep drawing while labels glide into place, even when the replay is paused.
    if (moving && !this.settling) {
      this.settling = true;
      requestAnimationFrame(() => {
        this.settling = false;
        if (this.last) this.draw(this.last);
      });
    }
  }

  private drawRing(state: CircleState, radius: number): void {
    const ctx = this.context;
    const { cx, cy } = this.geometry();
    const neutralised = state.status === "SC" || state.status === "VSC" || state.status === "VSC_ENDING";
    ctx.lineWidth = RING_WIDTH;
    ctx.strokeStyle = state.status === "RED" ? RED_FLAG : neutralised ? SAFETY_CAR_AMBER : RING_GREY;
    ctx.setLineDash(state.status === "VSC" || state.status === "VSC_ENDING" ? [14, 8] : []);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.setLineDash([]);

    // Yellow-flagged timing sectors.
    for (const sector of state.flaggedSectors) {
      const start = this.sectorStarts[sector - 1] ?? 0;
      const end = this.sectorStarts[sector] ?? 1;
      ctx.strokeStyle = FLAG_YELLOW;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, this.angle(start), this.angle(end < start ? end + 1 : end));
      ctx.stroke();
    }

    // Sector ticks and the finish line.
    ctx.font = `600 12px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    this.sectorStarts.forEach((fraction, index) => {
      const [x1, y1] = this.point(fraction, radius - 10);
      const [x2, y2] = this.point(fraction, radius + 10);
      ctx.strokeStyle = index === 0 ? TEXT : TEXT_FAINT;
      ctx.lineWidth = index === 0 ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (index > 0) {
        const [lx, ly] = this.point(fraction, radius - 24);
        ctx.fillStyle = TEXT_FAINT;
        ctx.fillText(`S${index + 1}`, lx, ly);
      }
    });
    const [fx, fy] = this.point(0, radius + 22);
    ctx.fillStyle = TEXT;
    ctx.fillText("🏁", fx, fy);

    // The pit lane as an inner arc from its entry to its exit (across the finish line).
    if (this.replay.track.pitLane.length) {
      const exit = this.pitExit < this.pitEntry ? this.pitExit + 1 : this.pitExit;
      ctx.strokeStyle = RING_GREY;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 40, this.angle(this.pitEntry), this.angle(exit));
      ctx.stroke();
      const [px, py] = this.point((this.pitEntry + exit) / 2, radius - 52);
      ctx.fillStyle = TEXT_FAINT;
      ctx.font = `11px ${FONT}`;
      ctx.fillText("pit", px, py);
    }
  }

  /**
   * The picked car's pit ghosts (where it would rejoin under each condition) and the purple arc
   * for the condition right now: back to the ghost under the cars that would get ahead, and
   * forward under the cars it could undercut. Returns a note per marked car.
   */
  private drawGhosts(state: CircleState, focus: Standing, racing: Standing[], radius: number): Map<string, string> {
    const ctx = this.context;
    const { cx, cy } = this.geometry();
    const index = this.driverIndex(focus.driver.number);
    const marks = new Map<string, string>();
    if (focus.inPitLane) return marks;
    const now = this.conditionNow(state);
    const ghosts = (["GREEN", "VSC", "SC"] as const).flatMap((condition) => {
      const loss = this.pitLoss(condition, state.seconds);
      return loss ? [{ condition, loss, fraction: this.progressAgo(index, state.seconds, loss.seconds) % 1 }] : [];
    });
    const carFraction = ((focus.progress % 1) + 1) % 1;
    const current = ghosts.find((ghost) => ghost.condition === now);

    if (current) {
      // Back to the ghost: every car that passes the spot in less time than the stop costs gets ahead.
      for (const car of racing) {
        if (car === focus || car.inPitLane || state.standings.indexOf(car) < state.standings.indexOf(focus)) continue;
        if (this.timeBehindOnTrack(focus, car, state.seconds) < current.loss.seconds) marks.set(car.driver.number, "gets ahead");
      }
      // Forward: cars ahead within the average one-lap undercut gain could be undercut.
      const reach = UNDERCUT_GAIN_BY_LAPS_LATER[0];
      const lapAgo = secondsBehind(this.timeline[index], focus.progress - 1, state.seconds / this.replay.frameSeconds, this.replay.frameSeconds);
      const reachFraction = lapAgo > 0 ? this.progressAgo(index, state.seconds, lapAgo - reach) % 1 : carFraction;
      for (const car of racing) {
        if (car === focus || car.inPitLane || state.standings.indexOf(car) > state.standings.indexOf(focus)) continue;
        const gap = this.timeBehindOnTrack(car, focus, state.seconds);
        if (gap <= reach) marks.set(car.driver.number, `${Math.round(100 * undercutChance(gap, 1))}%`);
      }
      ctx.lineWidth = RING_WIDTH;
      ctx.strokeStyle = ARC_PURPLE;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      const from = this.angle(current.fraction > carFraction ? current.fraction - 1 : current.fraction);
      ctx.arc(cx, cy, radius, from, this.angle(carFraction));
      ctx.stroke();
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, this.angle(carFraction), this.angle(reachFraction < carFraction ? reachFraction + 1 : reachFraction));
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Ghosts on top of the arc: solid for green, dashed for VSC, solid but see-through for SC.
    for (const ghost of ghosts) {
      const [gx, gy] = this.point(ghost.fraction, radius);
      ctx.strokeStyle = TEXT;
      ctx.fillStyle = focus.driver.color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = ghost.condition === "SC" ? 0.5 : 1;
      ctx.setLineDash(ghost.condition === "VSC" ? [4, 3] : []);
      ctx.beginPath();
      ctx.arc(gx, gy, DOT_RADIUS + 3, 0, 2 * Math.PI);
      if (ghost.condition !== "VSC") ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    if (current) {
      const place = state.standings.indexOf(focus) + 1 + [...marks.values()].filter((m) => m === "gets ahead").length;
      const [tx, ty] = this.point(current.fraction, radius - 26);
      ctx.fillStyle = TEXT;
      ctx.font = `600 13px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`P${place}${current.loss.source !== "race" ? " est." : ""}`, tx, ty);
    }
    return marks;
  }

  private conditionNow(state: CircleState): PitCondition {
    if (state.status === "SC") return "SC";
    return state.status === "VSC" || state.status === "VSC_ENDING" ? "VSC" : "GREEN";
  }

  /** Draws the cars and their labels; true while any label is still gliding to its spot. */
  private drawCars(racing: Standing[], radius: number, marks: Map<string, string>): boolean {
    const ctx = this.context;
    this.spots = [];
    const placed = racing
      .map((standing) => ({ standing, fraction: ((standing.progress % 1) + 1) % 1 }))
      .sort((a, b) => a.fraction - b.fraction);
    // The fan-out is worked out about once a second, as each label's offset from its car; in
    // between, labels move rigidly with their cars and ease towards the newest offsets.
    const now = performance.now();
    if (now - this.lastFanOut > FAN_OUT_EVERY_MS || placed.some(({ standing }) => !this.targetOffsets.has(standing.driver.number))) {
      const targets = spreadAround(
        placed.map((p) => p.fraction),
        LABEL_SPACING / (2 * Math.PI * (radius + LABEL_OFFSET)),
      );
      placed.forEach(({ standing, fraction }, order) =>
        this.targetOffsets.set(standing.driver.number, ((((targets[order] - fraction) % 1) + 1.5) % 1) - 0.5),
      );
      this.lastFanOut = now;
    }
    let moving = false;
    placed.forEach(({ standing, fraction }) => {
      const dotRadius = standing.inPitLane ? radius - 40 : radius;
      const [x, y] = this.point(fraction, dotRadius);
      const picked = this.selected.includes(standing.driver.number);
      const mark = marks.get(standing.driver.number);

      const target = this.targetOffsets.get(standing.driver.number)!;
      const current = this.labelOffsets.get(standing.driver.number) ?? target;
      const offset = Math.abs(target - current) > LABEL_SNAP ? target : current + (target - current) * LABEL_EASING;
      if (Math.abs(target - offset) > 1e-4) moving = true;
      this.labelOffsets.set(standing.driver.number, offset);
      const labelFraction = fraction + offset;
      const [lx, ly] = this.point(labelFraction, radius + LABEL_OFFSET);
      const [ex, ey] = this.point(labelFraction, radius + LABEL_OFFSET - LABEL_HEIGHT / 2);

      ctx.strokeStyle = TEXT_FAINT;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      if (mark) {
        ctx.strokeStyle = ARC_PURPLE;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, DOT_RADIUS + 4, 0, 2 * Math.PI);
        ctx.stroke();
      }
      ctx.fillStyle = standing.driver.color;
      ctx.beginPath();
      ctx.arc(x, y, picked ? DOT_RADIUS + 2 : DOT_RADIUS, 0, 2 * Math.PI);
      ctx.fill();
      if (picked) {
        ctx.strokeStyle = TEXT;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.fillStyle = standing.driver.color;
      ctx.beginPath();
      ctx.roundRect(lx - LABEL_WIDTH / 2, ly - LABEL_HEIGHT / 2, LABEL_WIDTH, LABEL_HEIGHT, 3);
      ctx.fill();
      if (picked) {
        ctx.strokeStyle = TEXT;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.fillStyle = readableOn(standing.driver.color);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 11px ${FONT}`;
      ctx.fillText(standing.driver.code, lx, ly - 5);
      ctx.font = `500 9px ${FONT}`;
      const sub = standing.inPitLane ? "PIT" : standing.interval ? formatGap(standing.interval) : "Leader";
      ctx.fillText(sub, lx, ly + 6);
      this.spots.push({ driverNumber: standing.driver.number, x, y, label: { x: lx, y: ly } });
    });
    return moving;
  }

  private drawCentre(state: CircleState, focus: Standing | undefined, other: Standing | undefined): void {
    const ctx = this.context;
    const { cx, cy, radius } = this.geometry();
    // The text in the middle grows with the ring (up to 1.45 times) so it stays easy to read on a big screen.
    const scale = Math.min(Math.max(radius / 190, 1), CENTRE_TEXT_MAX_SCALE);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = TEXT;
    ctx.font = `700 ${Math.round(Math.min(44 * scale, radius * 0.3))}px ${FONT}`;
    ctx.fillText(`${state.lap}/${state.totalLaps}`, cx, cy - 46 * scale);

    // Status pill: green, yellow, Safety Car, VSC or red.
    const statusText: Record<TrackStatus, string> = {
      GREEN: "Green",
      YELLOW: "Yellow",
      SC: "Safety Car",
      VSC: "VSC",
      VSC_ENDING: "VSC ending",
      RED: "Red flag",
    };
    const pill = state.status === "GREEN" ? "#1f9d3a" : state.status === "RED" ? RED_FLAG : FLAG_YELLOW;
    ctx.font = `600 ${Math.round(12 * scale)}px ${FONT}`;
    const pillWidth = ctx.measureText(statusText[state.status]).width + 16 * scale;
    const pillHeight = 20 * scale;
    ctx.fillStyle = pill;
    ctx.beginPath();
    ctx.roundRect(cx - pillWidth / 2, cy - 22 * scale, pillWidth, pillHeight, 4);
    ctx.fill();
    ctx.fillStyle = state.status === "GREEN" || state.status === "RED" ? "#ffffff" : "#111111";
    ctx.fillText(statusText[state.status], cx, cy - 22 * scale + pillHeight / 2);

    const losses = (["GREEN", "VSC", "SC"] as const)
      .map((condition) => [condition, this.pitLoss(condition, state.seconds)] as const)
      .filter(([, loss]) => loss);
    // One short line per condition: three conditions on one line were wider than the ring.
    const lines: { text: string; strong: boolean }[] = losses.length
      ? [
          { text: "Pit loss", strong: false },
          ...losses.map(([condition, loss]) => ({
            text: `${CONDITION_NAMES[condition]}  ${loss!.seconds.toFixed(1)} s${loss!.source !== "race" ? " est." : ""}`,
            strong: false,
          })),
        ]
      : [{ text: "Pit loss not measured yet", strong: false }];
    const now = this.conditionNow(state);
    if (!focus) lines.push({ text: "Click a car to see where it would rejoin", strong: false });
    else if (!losses.some(([condition]) => condition === now))
      lines.push({ text: `No ${CONDITION_NAMES[now]} pit loss measured yet`, strong: true });
    else if (!other) lines.push({ text: `${focus.driver.code} · click another car to compare`, strong: true });
    else lines.push(...this.comparison(state, focus, other).map((text) => ({ text, strong: true })));
    lines.forEach((line, i) => {
      ctx.font = `${line.strong ? 600 : 400} ${Math.round(13 * scale)}px ${FONT}`;
      ctx.fillStyle = line.strong ? TEXT : TEXT_FAINT;
      ctx.fillText(line.text, cx, cy + (16 + i * 19) * scale);
    });
  }

  /** Undercut / overcut between two picked cars: the one behind pits now, the one ahead 1-3 laps later. */
  private comparison(state: CircleState, a: Standing, b: Standing): string[] {
    const [ahead, behind] = state.standings.indexOf(a) < state.standings.indexOf(b) ? [a, b] : [b, a];
    const sameLap = Math.floor(ahead.progress) - Math.floor(behind.progress) <= 1 && ahead.progress - behind.progress < 1;
    const gap = this.timeBehindOnTrack(ahead, behind, state.seconds);
    if (!sameLap || gap > MAX_UNDERCUT_GAP_SECONDS) {
      return [`${behind.driver.code} is ${sameLap ? `${gap.toFixed(1)} s` : "a lap or more"} behind ${ahead.driver.code}: too far to swap places through the stops`];
    }
    const chances = [1, 2, 3].map((laps) => `${Math.round(100 * undercutChance(gap, laps))}%`);
    return [
      `${behind.driver.code} ${gap.toFixed(1)} s behind ${ahead.driver.code}`,
      `Undercut if ${ahead.driver.code} stops 1 / 2 / 3 laps later:`,
      chances.join(" · "),
      `Overcut: ${ahead.driver.code} stays ahead ${Math.round(100 * (1 - undercutChance(gap, 1)))}%`,
    ];
  }
}

/**
 * Spreads sorted lap fractions (0-1, around a circle) so neighbours are at least `spacing` apart,
 * moving each as little as possible: bunched labels fan out, centred on their cars. Labels too
 * close together form a group laid out evenly around the group's middle; groups that then
 * overlap merge, until none do. The circle is cut at its widest empty stretch.
 */
export function spreadAround(fractions: number[], spacing: number): number[] {
  const count = fractions.length;
  if (count < 2) return [...fractions];
  const gap = Math.min(spacing, 1 / count);
  let cut = 0;
  let widest = -1;
  for (let i = 0; i < count; i++) {
    const empty = (((fractions[(i + 1) % count] - fractions[i]) % 1) + 1) % 1;
    if (empty > widest) [widest, cut] = [empty, (i + 1) % count];
  }
  // Unrolled from the cut so the fractions only increase.
  const order = Array.from({ length: count }, (_, i) => (cut + i) % count);
  const unrolled = order.map((index) => fractions[index] + (index < cut ? 1 : 0));
  let groups = unrolled.map((value, i) => ({ first: i, size: 1, middle: value }));
  const start = (g: { size: number; middle: number }) => g.middle - ((g.size - 1) * gap) / 2;
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i + 1 < groups.length; i++) {
      const [left, right] = [groups[i], groups[i + 1]];
      if (start(left) + left.size * gap <= start(right) + 1e-12) continue;
      const size = left.size + right.size;
      const middle = (left.middle * left.size + right.middle * right.size) / size;
      groups = [...groups.slice(0, i), { first: left.first, size, middle }, ...groups.slice(i + 2)];
      merged = true;
      break;
    }
  }
  const spread = new Array<number>(count);
  for (const group of groups) {
    for (let k = 0; k < group.size; k++) spread[order[group.first + k]] = (((start(group) + k * gap) % 1) + 1) % 1;
  }
  return spread;
}

/** Black or white text, whichever reads better on a team colour. */
function readableOn(color: string): string {
  const value = Number.parseInt(color.replace("#", ""), 16);
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? "#111111" : "#ffffff";
}
