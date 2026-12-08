import { INTRO_TIMING, introStateAt, markIntroSeen } from "./introModel";

/** The mark: four cars each draw one straight line; together the lines make an F and a 1. An original design, not the Formula 1 logo. */
const WIDTH = 480;
const CROP_LEFT = 120;
const HEIGHT = 260;
const SHEAR = 0.3;
const SCALE = 2.15;
const ORIGIN = [205, 22];
const STREAK = "#e8002d";
const SPEED = 120;
const LEAD = 150;
const HALF = 10;
const SLANT = Math.hypot(18 + SHEAR * 100, 100) / 100;
const CAR_SCALE = (2 * HALF * SCALE) / 19;
const CUT = 0.18 * HALF;

type Point = [number, number];
interface Livery {
  body: string;
  accent: string;
  helmet: string;
}
interface Line {
  from: Point;
  to: Point;
  livery: Livery;
  start: number;
  bar: boolean;
}

const upright = (y: number): number => 26 - 0.18 * y;
const LINES: Line[] = [
  { from: [upright(HALF), HALF], to: [upright(HALF) + 56, HALF], livery: { body: "#ff8000", accent: "#1a1a1a", helmet: "#ffffff" }, start: 0.0, bar: true },
  { from: [upright(0), 0], to: [upright(100), 100], livery: { body: "#f2f2f2", accent: "#e8002d", helmet: "#ffd12e" }, start: 1.5, bar: false },
  { from: [upright(46), 46], to: [upright(46) + 40, 46], livery: { body: "#27f4d2", accent: "#111111", helmet: "#ffffff" }, start: 0.6, bar: true },
  { from: [106, 0], to: [88, 100], livery: { body: "#3671c6", accent: "#ffd12e", helmet: "#e8002d" }, start: 2.2, bar: false },
];

const lean = ([x, y]: Point): Point => [ORIGIN[0] + (x + SHEAR * (100 - y)) * SCALE, ORIGIN[1] + y * SCALE];

function polygon(a: Point, b: Point, bar: boolean): Point[] {
  if (bar) return [[a[0], a[1] - HALF], [b[0] + CUT, b[1] - HALF], [b[0] - CUT, b[1] + HALF], [a[0], a[1] + HALF]];
  const across = HALF * SLANT;
  return [[a[0] - across, a[1]], [b[0] - across, b[1]], [b[0] + across, b[1]], [a[0] + across, a[1]]];
}

function direction(line: Line): { length: number; dir: Point } {
  const length = Math.hypot(line.to[0] - line.from[0], line.to[1] - line.from[1]);
  return { length, dir: [(line.to[0] - line.from[0]) / length, (line.to[1] - line.from[1]) / length] };
}

/** The streaks so far as one shape filled once, so overlaps stay one flat colour. */
function drawStreaks(context: CanvasRenderingContext2D, t: number): void {
  context.beginPath();
  for (const line of LINES) {
    const { length, dir } = direction(line);
    const drawn = Math.min(Math.max((t - line.start) * SPEED - LEAD, 0), length);
    if (drawn <= 0) continue;
    let corners = polygon(line.from, [line.from[0] + dir[0] * drawn, line.from[1] + dir[1] * drawn], line.bar).map(lean);
    // Every piece is traced the same way round so the nonzero fill never cuts a hole where two cross.
    const area = corners.reduce((sum, [x, y], i) => {
      const [nx, ny] = corners[(i + 1) % corners.length];
      return sum + x * ny - nx * y;
    }, 0);
    if (area < 0) corners = corners.reverse();
    corners.forEach(([sx, sy], i) => (i ? context.lineTo(sx, sy) : context.moveTo(sx, sy)));
    context.closePath();
  }
  context.fillStyle = STREAK;
  context.fill("nonzero");
}

/** A closed shape from points, mirrored across the car's centre line when `mirror` is set. */
function shape(context: CanvasRenderingContext2D, points: Point[], fill: string, mirror = true): void {
  context.fillStyle = fill;
  context.beginPath();
  points.forEach(([px, py], i) => (i ? context.lineTo(px, py) : context.moveTo(px, py)));
  if (mirror) [...points].reverse().forEach(([px, py]) => context.lineTo(px, -py));
  context.closePath();
  context.fill();
}

/** A top-down car, nose at +x, 19 units wide at the wheels. */
function drawCar(context: CanvasRenderingContext2D, x: number, y: number, angle: number, livery: Livery): void {
  const { body, accent } = livery;
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.scale(CAR_SCALE, CAR_SCALE);
  shape(context, [[-12, 5.4], [6, 5.4], [9, 2.4]], "#1c1c1c");
  context.strokeStyle = "#9a9a9a";
  context.lineWidth = 0.45;
  context.beginPath();
  [[8, 1.8, 8, 7.2], [11, 1.4, 8, 7.2], [-6, 3.2, -9, 7.6], [-11, 2.4, -9, 7.6]].forEach(([ax, ay, bx, by]) => {
    for (const side of [-1, 1]) {
      context.moveTo(ax, side * ay);
      context.lineTo(bx, side * by);
    }
  });
  context.stroke();
  [[-12.5, -5.5, 5.8, 9.5], [5, 11, 5.6, 9]].forEach(([x0, x1, y0, y1]) => {
    for (const side of [-1, 1]) {
      const top = side > 0 ? y0 : -y1;
      context.fillStyle = "#141414";
      context.beginPath();
      context.roundRect(x0, top, x1 - x0, y1 - y0, 0.9);
      context.fill();
      context.fillStyle = "#2c2c2c";
      context.fillRect(x0 + 0.6, top + (y1 - y0) * 0.3, x1 - x0 - 1.2, 0.35);
      context.fillRect(x0 + 0.6, top + (y1 - y0) * 0.65, x1 - x0 - 1.2, 0.35);
    }
  });
  shape(context, [[14.4, 8.6], [17.6, 8.6], [17.6, 7.6], [16.2, 3.4], [14.4, 3]], body);
  shape(context, [[15.2, 8.4], [15.9, 8.4], [15.9, 3.6], [15.2, 3.4]], accent);
  context.fillStyle = "#111";
  for (const edge of [8.6, -9.2]) context.fillRect(14.2, edge, 3.6, 0.6);
  shape(context, [[-11, 1.6], [-8, 3.4], [-3, 5], [2.6, 5], [3.4, 3]], body);
  shape(context, [[-13.5, 1.1], [-6, 2.6], [2, 2.7], [8, 2.1], [15, 1.2], [18, 0.6]], body);
  shape(context, [[-12.5, 0.4], [14, 0.4]], accent);
  for (const side of [1, -1]) shape(context, [[1.2, side * 3.4], [2.4, side * 3.4], [2.4, side * 4.4], [1.2, side * 4.4]], accent, false);
  context.fillStyle = "#0c0c0c";
  context.beginPath();
  context.ellipse(-1.5, 0, 3.2, 1.7, 0, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#3a3a3a";
  context.lineWidth = 0.5;
  context.beginPath();
  context.ellipse(-1.2, 0, 3.6, 2.1, 0, -Math.PI * 0.55, Math.PI * 0.55);
  context.lineTo(2.4, 0);
  context.stroke();
  context.fillStyle = livery.helmet;
  context.beginPath();
  context.arc(-2.2, 0, 1.35, 0, Math.PI * 2);
  context.fill();
  shape(context, [[-16, 7], [-13, 7]], body);
  shape(context, [[-15.2, 6.8], [-14.4, 6.8]], accent);
  context.fillStyle = "#111";
  for (const edge of [7, -7.6]) context.fillRect(-16.2, edge, 3.4, 0.6);
  context.restore();
}

function drawMark(context: CanvasRenderingContext2D, t: number): void {
  context.clearRect(CROP_LEFT, 0, WIDTH, HEIGHT);
  drawStreaks(context, t);
  for (const line of LINES) {
    const { length, dir } = direction(line);
    const s = (t - line.start) * SPEED - LEAD;
    if (s < -LEAD || s > length + LEAD) continue;
    const here: Point = [line.from[0] + dir[0] * s, line.from[1] + dir[1] * s];
    const there: Point = [here[0] + dir[0], here[1] + dir[1]];
    const [a, b] = [lean(here), lean(there)];
    drawCar(context, a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0]), line.livery);
  }
}

const STYLE = `
.intro { position: fixed; inset: 0; z-index: 1000; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 1rem; padding: 1rem; background: var(--background); color: var(--text); text-align: center; transition: opacity ${INTRO_TIMING.exitSeconds}s ease; }
.intro.leaving { opacity: 0; }
.intro-mark { width: min(92vw, 92vh); height: auto; aspect-ratio: 480 / 260; }
.intro-name { margin: 0; font-size: max(14px, min(2.6vw, 2.6vh));  color: var(--text-faint); letter-spacing: 0.04em; opacity: 0; }
.intro-next { min-width: 8rem; min-height: 2.75rem; padding: 0.5rem 1.5rem; border: 1px solid var(--accent); border-radius: 6px;
  background: var(--accent); color: var(--on-accent); font: inherit; font-size: 1rem; font-weight: 600; cursor: pointer; }
.intro-next { opacity: 0; }
.intro-next:focus-visible { outline: 3px solid var(--ring); outline-offset: 3px; }
.intro-title { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .intro { transition: none; } }
`;

/** Shows the opening screen over the home panes and resolves when the visitor has gone on with Next. */
export function showIntro(storage: () => Storage): Promise<void> {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.append(style);

  const overlay = document.createElement("div");
  overlay.className = "intro";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-labelledby", "intro-title");
  const title = document.createElement("h1");
  title.id = "intro-title";
  title.className = "intro-title";
  title.textContent = "F1 Race Companion";
  const canvas = document.createElement("canvas");
  canvas.className = "intro-mark";
  canvas.width = WIDTH * 2;
  canvas.height = HEIGHT * 2;
  canvas.setAttribute("aria-hidden", "true");
  const name = document.createElement("p");
  name.className = "intro-name";
  name.textContent = "A project by Soham Doshi";
  const next = document.createElement("button");
  next.type = "button";
  next.className = "intro-next";
  next.textContent = "Next";
  next.disabled = true;
  next.style.visibility = "hidden";
  overlay.append(title, canvas, name, next);

  // Everything behind the intro is out of reach until it is dismissed.
  const behind = [...document.body.children].filter((child) => child instanceof HTMLElement) as HTMLElement[];
  for (const element of behind) element.inert = true;
  document.body.append(overlay);
  overlay.tabIndex = -1;
  overlay.focus();

  const context = canvas.getContext("2d");
  context?.scale(2, 2);
  context?.translate(-CROP_LEFT, 0);

  return new Promise<void>((resolve) => {
    const started = performance.now();
    let frame = 0;
    let done = false;
    const render = (now: number): void => {
      const state = introStateAt((now - started) / 1000, reduced);
      if (context) drawMark(context, state.drawTime);
      name.style.opacity = String(state.nameOpacity);
      next.style.opacity = String(state.nextOpacity);
      if (state.nextEnabled && next.disabled) {
        next.disabled = false;
        next.style.visibility = "visible";
        next.focus();
      }
      if (state.nextOpacity < 1) frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);

    const finish = (): void => {
      if (done || next.disabled) return;
      done = true;
      cancelAnimationFrame(frame);
      markIntroSeen(storage);
      document.removeEventListener("keydown", onKey);
      for (const element of behind) element.inert = false;
      overlay.classList.add("leaving");
      const remove = (): void => {
        overlay.remove();
        style.remove();
        resolve();
      };
      if (reduced) remove();
      else setTimeout(remove, INTRO_TIMING.exitSeconds * 1000);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        finish();
      }
    };
    document.addEventListener("keydown", onKey);
    next.addEventListener("click", finish);
  });
}
