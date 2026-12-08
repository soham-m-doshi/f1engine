#!/usr/bin/env node
/**
 * Draws the four mode heroes and the small racing icons as flat-shaded isometric SVGs, in the same box style as
 * the cars in `previews/animations.html` (same projection, LIGHT and shade ladder), and writes them to
 * `src/assets/icons/` with an `index.ts` that exports each file's URL. The renderer and shared models are in
 * `scripts/isoRender.mjs` (also used by `scripts/make_panes.mjs`).
 *
 * Run: node scripts/make_icons.mjs    (plain Node, no dependencies)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import {
  PANEL, PANEL_DEEP, shade, contrast, liftToContrast, ladder, FACE_SHADE,
  WHITE, LIGHT_GREY, MID_GREY, GRAPHITE, TARMAC, TYRE, SMOKED, AMBER, RAIN, COMPOUND,
  paint, move, turn, maskBoxes, disc, car, screenMaskYZ, renderSvg, tyreStack, stopwatch, pitBoard, trophy,
} from "./isoRender.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "src", "assets", "icons");

/**
 * Mode accents from src/homeModel.ts, lifted towards white (if ever needed) until the front (+x) faces, the darker of the two faces
 * that carry most of the accent, still reach 3:1 on the panel. (The top faces are lighter; the left faces are not
 * guaranteed: they sit next to a lit face of the same colour, which carries the shape.)
 */
const MODE_BASE = { replay: "#9d95dc", predict: "#6db5ad", strategy: "#cf8a62", data: "#cf8bb4" }; // = --mode-* in style.css
const MODE = Object.fromEntries(Object.entries(MODE_BASE).map(([mode, hex]) => [mode, liftToContrast(hex, ladder([1, 0, 0]))]));

/* ---------- the pictures ---------- */

/** Quarter ring of track (stepped), centre (cx, cy), from angle 0 (+x) to 90 degrees (+y), with white edge lines. */
function trackArc(cx, cy, inner, outer, cell, [su, sv] = [1, 1]) {
  const inRing = (u, v, r0, r1) => { const r = Math.hypot(u, v); return u * su >= 0 && v * sv >= 0 && r >= r0 && r <= r1; };
  const range = [Math.min(0, su * outer), Math.max(0, su * outer), Math.min(0, sv * outer), Math.max(0, sv * outer)];
  return [
    ...maskBoxes("xy", [cx, cy, 0], cell, range, (u, v) => (inRing(u, v, inner, outer) ? TARMAC : null), [-3, 0]),
    ...maskBoxes("xy", [cx, cy, 0], cell, range, (u, v) => (inRing(u, v, inner, inner + cell) || inRing(u, v, outer - cell, outer) ? WHITE : null), [0, 0.4]),
  ];
}
/** A play triangle standing up, facing +x, pointing right on screen; `height` is its height on screen. */
function playBlock(x, y, z, height, depth, colour, cell) {
  const [half, width] = [height / 2, height * 0.87];
  return screenMaskYZ([x, y, z], cell, [0, width / 0.866, -width * 0.6, height], (sx, up) =>
    sx >= 0 && sx <= width && Math.abs(up - half) <= half * (1 - sx / width) ? colour : null, [0, depth]);
}
/** A looping arrow (a ring with a gap and an arrow head, clockwise) standing up, facing +x, round on screen. */
function loopBlock(x, y, z, radius, width, depth, colour, cell) {
  const [gapFrom, gapTo] = [Math.PI * 0.12, Math.PI * 0.62];
  const mid = radius - width / 2, head = width * 1.6;
  const reach = radius + head;
  return screenMaskYZ([x, y, z], cell, [-reach / 0.866, reach / 0.866, -reach * 1.6, reach * 1.6], (sx, up) => {
    const r = Math.hypot(sx, up), angle = Math.atan2(up, sx);
    if (r >= radius - width && r <= radius && !(angle > gapFrom && angle < gapTo)) return colour;
    // Arrow head at the ring end beside the gap, pointing clockwise (down into the gap's lower side).
    const [ex, ey] = [mid * Math.cos(gapTo), mid * Math.sin(gapTo)];
    const [tx, ty] = [Math.sin(gapTo), -Math.cos(gapTo)];
    const [nx, ny] = [Math.cos(gapTo), Math.sin(gapTo)];
    const s = (sx - ex) * tx + (up - ey) * ty, w = (sx - ex) * nx + (up - ey) * ny;
    return s >= 0 && s <= head && Math.abs(w) <= head * 0.9 * (1 - s / head) ? colour : null;
  }, [0, depth]);
}

function replayHero() {
  const accent = MODE.replay;
  return [
    [-30, 34, -18, 18, -3, 0, TARMAC], [-30, 34, -18, -16, 0, 0.4, WHITE], [-30, 34, 16, 18, 0, 0.4, WHITE],
    ...trackArc(34, 38, 20, 56, 2, [1, -1]),
    ...move(car(accent), 2, 0, 0),
    ...playBlock(-14, -26, -3, 44, 7, accent, 1.5),
    [-40, -24, 22, 58, -3, 0, GRAPHITE],
    ...loopBlock(-34, 40, 1.155 * 17 + 0.5, 17, 6, 6, WHITE, 1.5),
  ];
}

function predictHero() {
  const accent = MODE.predict;
  // A road from the front splits: straight on (up-right on screen) to a target pad, left (up-left) to a podium.
  const road = [
    [-15, 15, -15, 64, -3, 0, TARMAC], [-15, 15, -60, -15, -3, 0, TARMAC], [-62, -15, -15, 15, -3, 0, TARMAC],
    [-15, -13.5, 15, 64, 0, 0.4, WHITE], [13.5, 15, -60, 64, 0, 0.4, WHITE], [-62, -15, -15, -13.5, 0, 0.4, WHITE],
  ];
  const target = [
    ...disc(0, -74, 17, -3, 0.5, accent, 2),
    ...disc(0, -74, 12, 0.5, 1.2, WHITE, 2),
    ...disc(0, -74, 7, 1.2, 1.9, accent, 2),
    ...disc(0, -74, 3, 1.9, 2.6, WHITE, 2),
  ];
  // Podium 2-1-3 from left to right on screen, with 1, 2 and 3 accent pips on the front of each step.
  const pips = (count, y0, y1, top) => Array.from({ length: count }, (_, i) => {
    const y = (y0 + y1) / 2 + (i - (count - 1) / 2) * 4.4;
    return [-62, -61.4, y - 1.6, y + 1.6, top - 5.6, top - 2.4, accent];
  });
  const podium = [
    [-80, -62, 8, 24, -3, 14, LIGHT_GREY], [-80, -62, -8, 8, -3, 24, WHITE], [-80, -62, -24, -8, -3, 9, LIGHT_GREY],
    [-80, -62, -8, 8, 24, 26, accent],
    ...pips(2, 8, 24, 14), ...pips(1, -8, 8, 24), ...pips(3, -24, -8, 9),
  ];
  return [...road, ...target, ...podium, ...move(turn(car(accent), 3), 0, 34, 0)];
}

function strategyHero() {
  const accent = MODE.strategy;
  const boxLines = [
    [-26, 44, -18, -16, 0, 0.3, accent], [-26, 44, 16, 18, 0, 0.3, accent], [42, 44, -16, 16, 0, 0.3, accent],
  ];
  return [
    [-52, 48, -54, 34, -3, 0, TARMAC],
    ...boxLines,
    [-52, -42, -54, 34, 0, 12, GRAPHITE], [-52, -42, -54, 34, 12, 14, LIGHT_GREY],
    [-48, -46, -26, -24, 14, 22, MID_GREY],
    ...pitBoard(-48, -6, 22, 40, 30, accent),
    ...stopwatch(-48, 20, 14 + 12, 12, accent, 2),
    ...tyreStack(20, -38, ["soft", "medium", "hard"], 12, 2),
    ...move(car(accent), 2, 0, 0),
  ];
}

function dataHero() {
  const accent = MODE.data;
  // A stack of books / data cards to the right of the turntable, with a magnifier lying on top.
  const [bx, by] = [14, -68];
  // Each book: a cover box and the white page block showing on its front (+x) and right (-y) edges.
  const book = (x0, x1, y0, y1, z0, z1, cover) => [[x0, x1, y0, y1, z0, z1, cover], [x0 + 1, x1, y0 + 1, y1 - 1, z0 + 0.8, z1 - 0.8, WHITE]];
  const books = [
    ...book(bx, bx + 30, by - 20, by + 20, 0, 7, LIGHT_GREY),
    ...book(bx + 2, bx + 28, by - 18, by + 16, 7, 13, accent),
    ...book(bx - 1, bx + 26, by - 16, by + 19, 13, 19, GRAPHITE),
    ...book(bx + 3, bx + 27, by - 15, by + 15, 19, 24, WHITE),
  ];
  const lens = [
    ...disc(bx + 14, by, 11, 24, 26.5, accent, 1.5),
    ...disc(bx + 14, by, 8, 24, 27, "#d6e1e6", 1.5),
    [bx + 24, bx + 40, by - 1.5, by + 1.5, 24, 26.5, GRAPHITE],
  ];
  const radius = 46;
  return [
    ...disc(0, 0, radius, -6, 0, MID_GREY, 4),
    ...disc(0, 0, radius - 4, -2, 0.4, GRAPHITE, 4),
    ...move([...books, ...lens], 0, 0, -6),
    ...move(car(accent), -6, 0, 0.4),
  ];
}

/* Small icons (64 x 64), chunky enough to read at 32 px. */
function pitBoardIcon() {
  return [
    [-2, 2, -2, 2, 0, 4, GRAPHITE], [-1, 1, -1, 1, 4, 20, MID_GREY],
    ...pitBoard(-1, 13, 18, 26, 22, COMPOUND.medium),
  ];
}
const tyreStackIcon = () => tyreStack(0, 0, ["hard", "medium", "soft"], 12, 2);
function chequeredFlagIcon() {
  const flag = [];
  const [cols, rows, cell] = [5, 4, 5];
  for (let i = 0; i < cols; i++) {
    const wave = [0, 1.5, 2.5, 1.5, 0][i];
    for (let j = 0; j < rows; j++) {
      const colour = (i + j) % 2 ? TYRE : WHITE;
      flag.push([wave, wave + 1.6, -1.5 - (i + 1) * cell, -1.5 - i * cell, 32 - (j + 1) * cell - wave * 0.6, 32 - j * cell - wave * 0.6, colour]);
    }
  }
  return [[-1.5, 1.5, -1.5, 1.5, 0, 34, LIGHT_GREY], [-2.5, 2.5, -2.5, 2.5, 0, 2, GRAPHITE], ...flag];
}
const stopwatchIcon = () => [[-6, 10, -12, 12, 0, 2, GRAPHITE], ...stopwatch(-2, 0, 13, 11, "#00a0dd", 1.5)];
function safetyCarIcon() {
  return [
    [-14, 14, -12, 12, 0, 4, WHITE],
    [-6, 4, -12, 12, 4, 6.5, GRAPHITE],
    [-5.5, 3.5, -11.5, -3.5, 6.5, 13, AMBER], [-5.5, 3.5, -2.5, 2.5, 6.5, 9, LIGHT_GREY], [-5.5, 3.5, 3.5, 11.5, 6.5, 13, AMBER],
  ];
}
function rainCloudIcon() {
  // The classic cloud outline (puffs on a flat base) drawn round on screen and given depth.
  const puffs = [[-9, 6, 6], [0, 10, 9], [10, 6, 6.5]];
  const cloud = screenMaskYZ([0, 0, 22], 1.25, [-24, 24, -14, 30], (sx, up) =>
    up >= 0 && (puffs.some(([px, py, r]) => (sx - px) ** 2 + (up - py) ** 2 <= r * r) || (up <= 6 && Math.abs(sx) <= 13)) ? "#dfe4ea" : null, [-8, 0]);
  // Drops placed by where they should appear on screen under the cloud (sx right, up), on the plane x = -4.
  const drops = [[-8, -4], [0, -4], [8, -4], [-4, -13], [4, -13]].map(([sx, up]) => {
    const u = sx / 0.866, y = -u, z = 22 + up - 0.5 * u - 2;
    return [-5.3, -2.7, y - 1.3, y + 1.3, z - 6, z, RAIN];
  });
  return { boxes: [...cloud, ...drops], shadowUnder: [[-12, 4, -18, 18, 0, 1]] };
}
function helmetIcon() {
  const accent = "#e8002d";
  const [radius, cell] = [13, 1.5];
  let shell = [];
  for (let z = 0; z < 22; z += 2) {
    const r = z < 8 ? radius : radius * Math.sqrt(Math.max(0, 1 - ((z - 8) / 15) ** 2));
    if (r > 1) shell.push(...disc(0, 0, r, z, z + 2, WHITE, cell));
  }
  shell = paint(shell, [-20, 20, -1.6, 1.6, 0, 30], accent);
  shell = paint(shell, [2, 20, -20, 20, 7, 13], SMOKED);
  return [...shell, [-6, 10, -12, 12, -2, 0, GRAPHITE]];
}
const trophyIcon = trophy;

const HEROES = { "hero-replay": replayHero, "hero-predict": predictHero, "hero-strategy": strategyHero, "hero-data": dataHero };
const ICONS = {
  "pit-board": pitBoardIcon, "tyre-stack": tyreStackIcon, "chequered-flag": chequeredFlagIcon, stopwatch: stopwatchIcon,
  "safety-car-light": safetyCarIcon, "rain-cloud": rainCloudIcon, helmet: helmetIcon, trophy: trophyIcon,
};

/* ---------- write ---------- */

const camel = (name) => name.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
mkdirSync(OUT_DIR, { recursive: true });
const only = process.argv.slice(2); // optional names: redraw just those (index.ts is written only on a full run)
const rows = [];
for (const [group, table, size] of [["hero", HEROES, 256], ["icon", ICONS, 64]]) {
  for (const [name, build] of Object.entries(table)) {
    if (only.length && !only.includes(name)) continue;
    const svg = renderSvg(name, build(), size);
    writeFileSync(join(OUT_DIR, name + ".svg"), svg);
    rows.push({ group, name, bytes: svg.length, gzip: gzipSync(svg).length });
  }
}
const imports = rows.map((r) => `import ${camel(r.name)}Url from "./${r.name}.svg?url";`).join("\n");
const heroes = rows.filter((r) => r.group === "hero").map((r) => `  ${r.name.replace("hero-", "")}: ${camel(r.name)}Url,`).join("\n");
const icons = rows.filter((r) => r.group === "icon").map((r) => `  ${JSON.stringify(r.name)}: ${camel(r.name)}Url,`).join("\n").replace(/"([a-z]+)":/g, "$1:");
if (!only.length) writeFileSync(join(OUT_DIR, "index.ts"), `// Generated by scripts/make_icons.mjs; edit the generator, not this file.
// URLs (not inline strings) so the SVGs load as separate cached files and stay out of the first JS bundle.
${imports}

/** Isometric hero picture for each mode's home button (256 x 256 viewBox). */
export const MODE_HEROES = {
${heroes}
} as const;

/** Small isometric racing icons (64 x 64 viewBox, readable from 32 px). */
export const RACE_ICONS = {
${icons}
} as const;
`);

rows.forEach((r) => console.log(`${r.name.padEnd(18)} ${String(r.bytes).padStart(6)} B  ${String(r.gzip).padStart(5)} B gzip`));
console.log("\nMode accents (base -> used) and contrast on #0e0e0e / #0b0b0b; faces x0.91 top, x0.775 front, x0.55 side:");
for (const [mode, hex] of Object.entries(MODE)) {
  const faces = ["z", "x", "y"].map((d) => contrast(shade(hex, FACE_SHADE[d]), PANEL).toFixed(2)).join(" / ");
  console.log(`${mode.padEnd(9)} ${MODE_BASE[mode]} ${contrast(MODE_BASE[mode], PANEL).toFixed(2)} -> ${hex} ${contrast(hex, PANEL).toFixed(2)} / ${contrast(hex, PANEL_DEEP).toFixed(2)}  faces ${faces}`);
}
