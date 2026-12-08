import type { Point } from "./replayData";

/** Drops started per second over the whole map while the weather says it's raining. */
const DROPS_WHEN_RAINING = 400;
const DROP_COLOR = "rgb(170 200 255 / 45%)";
const WET_TRACK_COLOR = "rgb(90 150 255 / 14%)";
/** With reduced motion, a still blue sheen over the map stands in for falling rain (RM-1, RM-3). */
const RAIN_SHEEN_COLOR = "rgb(120 170 255 / 8%)";

export type RainMode = "off" | "falling" | "still";

/**
 * What the rain layer draws: nothing when dry, a still picture when the viewer asks for less motion.
 * Only the weather's rain counts: a turn race control calls slippery gets no rain (Soham, 2026-11-24).
 */
export function rainMode(raining: boolean, reducedMotion: boolean): RainMode {
  if (!raining) return "off";
  return reducedMotion ? "still" : "falling";
}

/** True when the viewer's system asks for reduced motion; false where the browser can't tell. */
function prefersReducedMotion(query: MediaQueryList | null): boolean {
  return query?.matches ?? false;
}

interface Drop {
  x: number;
  y: number;
  length: number;
  speed: number;
  life: number;
}

/**
 * Animated, translucent rain on its own canvas over the map, with a faint wash along the whole track,
 * while the weather says it's raining. It keeps falling while the replay is paused. With reduced
 * motion set, the drops stay away and a still sheen marks the rain instead; the layer follows the
 * setting without a reload.
 */
export class RainOverlay {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  /** The whole track as canvas points while it's raining; null when dry. */
  private wetTrack: Point[] | null = null;
  private drops: Drop[] = [];
  private lastTick = 0;
  private running = false;
  /** The canvas holds a still picture that must be wiped once the track dries. */
  private drawnStill = false;
  private readonly motionQuery: MediaQueryList | null =
    typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;

  constructor(container: HTMLElement) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "rain-layer";
    this.canvas.setAttribute("aria-hidden", "true");
    container.append(this.canvas);
    const context = this.canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot draw on a canvas.");
    this.context = context;
    this.motionQuery?.addEventListener("change", () => this.update(this.wetTrack));
  }

  /** `wetTrack` is the whole track as canvas points while the weather says it's raining, else null. */
  update(wetTrack: Point[] | null): void {
    this.wetTrack = wetTrack;
    const mode = this.mode();
    // While the loop runs it draws every frame and hands over to the still picture itself.
    if (this.running) return;
    if (mode === "falling") {
      this.running = true;
      this.drawnStill = false;
      this.lastTick = performance.now();
      requestAnimationFrame((now) => this.tick(now));
    } else if (mode === "still" || this.drawnStill) {
      this.drawStill(mode === "still");
    }
  }

  private mode(): RainMode {
    return rainMode(this.wetTrack !== null, prefersReducedMotion(this.motionQuery));
  }

  private tick(now: number): void {
    const seconds = Math.min((now - this.lastTick) / 1000, 0.1);
    this.lastTick = now;
    const mode = this.mode();
    // Reduced motion switched on, or dry with the last drops gone: stop and draw the still picture.
    if (mode === "still" || (mode === "off" && this.drops.length === 0)) {
      this.running = false;
      this.drops = [];
      this.drawStill(mode === "still");
      return;
    }

    const { width, height } = this.clearCanvas();
    this.spawn(seconds, width, height);
    this.drawWetTrack();
    this.drawDrops(seconds);
    requestAnimationFrame((next) => this.tick(next));
  }

  /** Sizes the canvas to its box at the screen's pixel ratio and wipes it; returns the size in CSS pixels. */
  private clearCanvas(): { width: number; height: number } {
    const { width, height } = this.canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    if (this.canvas.width !== Math.round(width * ratio) || this.canvas.height !== Math.round(height * ratio)) {
      this.canvas.width = Math.round(width * ratio);
      this.canvas.height = Math.round(height * ratio);
    }
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.context.clearRect(0, 0, width, height);
    return { width, height };
  }

  /** The reduced-motion picture: a faint sheen and the wet track while raining; or nothing. */
  private drawStill(show: boolean): void {
    const { width, height } = this.clearCanvas();
    this.drawnStill = show;
    if (!show) return;
    this.context.fillStyle = RAIN_SHEEN_COLOR;
    this.context.fillRect(0, 0, width, height);
    this.drawWetTrack();
  }

  private spawn(seconds: number, width: number, height: number): void {
    if (this.wetTrack === null) return;
    for (let i = 0; i < DROPS_WHEN_RAINING * seconds; i++) {
      this.drops.push({
        x: Math.random() * width,
        y: Math.random() * height - 20,
        length: 6 + Math.random() * 6,
        speed: 260 + Math.random() * 120,
        life: 0.12 + Math.random() * 0.15,
      });
    }
  }

  /** A faint blue wash along the track, so it reads as wet even between drops. */
  private drawWetTrack(): void {
    if (this.wetTrack === null) return;
    const ctx = this.context;
    ctx.beginPath();
    this.wetTrack.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.strokeStyle = WET_TRACK_COLOR;
    ctx.lineWidth = 26;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
  }

  /** Short slanted streaks that fall and fade. */
  private drawDrops(seconds: number): void {
    const ctx = this.context;
    ctx.strokeStyle = DROP_COLOR;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const drop of this.drops) {
      drop.y += drop.speed * seconds;
      drop.x -= drop.speed * 0.25 * seconds;
      drop.life -= seconds;
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x + drop.length * 0.25, drop.y - drop.length);
    }
    ctx.stroke();
    this.drops = this.drops.filter((drop) => drop.life > 0);
  }
}
