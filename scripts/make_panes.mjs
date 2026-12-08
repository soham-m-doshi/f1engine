#!/usr/bin/env node
/**
 * Draws one isometric graphic per home pane (Replay, Strategy, Predict, Data) in the box style and scale of
 * `previews/animations.html`, with the renderer in `scripts/isoRender.mjs`, and writes them to `src/assets/panes/`
 * with an `index.ts` that exports each file's URL. Each mode's accent is read from `src/homeModel.ts`.
 *
 * Run: node scripts/make_panes.mjs    (plain Node, no dependencies)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import {
  PANEL, shade, mix, contrast, liftToContrast, ladder, FACE_SHADE,
  WHITE, LIGHT_GREY, MID_GREY, GRAPHITE, TARMAC, TYRE, SMOKED, COMPOUND,
  move, scaleBoxes, turn, maskBoxes, disc, renderSvg, stopwatch, pitBoard, trophy,
} from "./isoRender.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "src", "assets", "panes");
const SIZE = 256;

/* ---------- accents ---------- */

/** Each mode's accent from src/homeModel.ts, lifted (only if needed) so its front (+x) faces reach 3:1 on the card. */
const homeModel = readFileSync(join(ROOT, "src", "homeModel.ts"), "utf8");
const MODE_BASE = Object.fromEntries(
  [...homeModel.matchAll(/mode:\s*"(\w+)"[^}]*?accent:\s*"(#[0-9a-fA-F]{6})"/g)].map(([, mode, hex]) => [mode, hex.toLowerCase()]),
);
for (const mode of ["replay", "strategy", "predict", "data"]) {
  if (!MODE_BASE[mode]) throw new Error(`No accent for ${mode} in src/homeModel.ts`);
}
const MODE = Object.fromEntries(Object.entries(MODE_BASE).map(([mode, hex]) => [mode, liftToContrast(hex, ladder([1, 0, 0]))]));

const SKIN = "#d8c3a5"; // teamMember() in the animations page
const TROUSERS = "#1c1f2b";
const SCREEN = "#16191d";

/* ---------- classic car shapes, copied from previews/animations.html (same units as carBoxes) ---------- */

/** A box drawn on the left (y > 0) and its mirror on the right. */
const sides = (...boxes) => boxes.flatMap((box) => [box, [box[0], box[1], -box[3], -box[2], box[4], box[5], box[6]]]);
/** One axle: a tyre from inner to outer on each side and a hub disc on each outer face. */
function axle(x0, x1, inner, outer, height, hub, discSize = 0.42) {
  const [mx, mz, r] = [(x0 + x1) / 2, height / 2, (Math.min(x1 - x0, height) * discSize) / 2];
  return sides([x0, x1, inner, outer, 0, height, TYRE], [mx - r, mx + r, outer, outer + 0.35, mz - r, mz + r, hub]);
}
/** A helmet with an optional stripe on top. */
function helmetBoxes(x0, x1, z0, z1, l) {
  const boxes = [[x0, x1, -1.6, 1.6, z0, z1, l.helmet]];
  if (l.helmetStripe) boxes.push([x0 + 0.4, x1 - 0.4, -0.5, 0.5, z1, z1 + 0.3, l.helmetStripe]);
  return boxes;
}
/** A box split at height `split`, the part below in the `lower` colour. */
function twoTone(box, split, lower) {
  if (!lower || split <= box[4]) return [box];
  if (split >= box[5]) return [[...box.slice(0, 6), lower]];
  return [[...box.slice(0, 5), split, lower], [...box.slice(0, 4), split, box[5], box[6]]];
}
/** 1950s, front-engined: a long round body, oval intake, driver mid-car, tall thin wire wheels, no wings (cigarBoxes). */
function cigarBoxes(l) {
  const b = l.body, hub = l.hub || "#d0d0d0", roundel = l.roundel || "#f2f2f2";
  return [
    ...axle(-19, -10, 5.4, 7.8, 9.6, hub, 0.8), ...axle(14, 23, 5.2, 7.6, 9.6, hub, 0.8),
    ...sides([-15.1, -13.9, 8.15, 8.7, 4.2, 5.4, "#777777"], [17.9, 19.1, 7.95, 8.5, 4.2, 5.4, "#777777"]),
    ...sides([-15, -14, 3.6, 5.4, 4.4, 5, "#2a2a2a"], [18, 19, 3.6, 5.2, 4.4, 5, "#2a2a2a"]),
    [-25, -18, -2.6, 2.6, 3, 7.2, b], [-18, -8, -3.8, 3.8, 2, 8.2, b], [-18, -8, -2.8, 2.8, 8.2, 8.8, b],
    [-8, 12, -4.2, 4.2, 2, 8.4, b], [-8, 12, -4.6, 4.6, 3.2, 7.2, b],
    [12, 22, -3.8, 3.8, 2.4, 8, b], [12, 22, -2.6, 2.6, 8, 8.6, b], [22, 27, -3, 3, 3, 7.2, b], [27, 29, -2.2, 2.2, 3.6, 6.4, b],
    [29, 29.3, -1.5, 1.5, 4.2, 5.8, "#111111"], [29, 29.3, -1, 1, 3.8, 6.2, "#111111"],
    ...sides([15, 20, 3.8, 3.95, 3.4, 7.2, roundel]), [15, 20, -2.2, 2.2, 8.6, 8.75, roundel],
    [-6, 1, -2.6, 2.6, 8.4, 8.5, "#151515"], [1, 1.6, -2.8, 2.8, 8.4, 10.2, SMOKED],
    ...helmetBoxes(-4.5, -1, 8.5, 11.6, l), [-12, -5, -1.3, 1.3, 8.2, 10.2, b],
    [-14, 8, 3.8, 5.2, 3.4, 4.2, "#8a8a8a"],
  ];
}
/** 1985-1988 turbo cars: a narrow low tub, wide low front wing, tall rear wing, wide rear tyres; two-tone (turbo80sBoxes). */
function turbo80sBoxes(l) {
  const b = l.body, hub = l.hub || "#3a3a3a", wing = l.wing || b, end = l.endplate || b, split = 3.8;
  const body = [
    [10, 20, -3.2, 3.2, 2, 5.2, b], [20, 28, -2.6, 2.6, 2, 4.2, b], [28, 34, -2, 2, 2, 3.2, b],
    [-4, 10, -3.6, 3.6, 2, 5.8, b], ...sides([-10, 8, 3.6, 8.6, 2, 4.8, b]),
    [-10, -4, -2.8, 2.8, 2, 7, b], [-18, -10, -2.6, 2.6, 2, 5.4, b],
  ].flatMap((box) => twoTone(box, split, l.lower));
  return [
    ...axle(-15, -5, 6.5, 12.5, 8.5, hub), ...axle(15, 22, 5.8, 9.4, 7, hub),
    ...sides([-11, -9, 2.6, 6.5, 3.6, 4.2, "#2a2a2a"], [17.8, 19.2, 2.6, 5.8, 3, 3.6, "#2a2a2a"]),
    ...body, ...sides([8, 8.3, 4.2, 8, 2.4, 4.4, "#111111"]),
    [28, 34, -11.4, 11.4, 0.8, 1.8, wing], ...sides([28, 34, 11.4, 11.9, 0.4, 3.2, end]),
    [7, 8, -2.3, 2.3, 5.8, 6.8, SMOKED], ...helmetBoxes(2, 5.5, 5.8, 8.6, l),
    [-22, -18, -2, 2, 2, 4.4, "#2e2e2e"], [-24, -20, -8.8, 8.8, 4.4, 5.2, wing],
    ...sides([-26, -19, 8.8, 9.4, 4.4, 14.4, end]),
    [-26, -19, -8.8, 8.8, 11, 12.4, wing], [-25, -21, -8.8, 8.8, 12.8, 13.8, l.flap || wing],
  ];
}

/* ---------- helpers ---------- */

/**
 * A ribbon of air: thin flat boxes `width` wide (along y, from y0) following a height profile [[x, z], ...] from the
 * front backwards, in steps of `step`, fading from `colour` towards the card and broken into dashes over its last part.
 */
function ribbon(y0, width, profile, colour, step = 2) {
  const heightAt = (x) => {
    for (let i = 0; i + 1 < profile.length; i++) {
      const [[xa, za], [xb, zb]] = [profile[i], profile[i + 1]];
      if (x <= xa && x >= xb) return za + ((zb - za) * (xa - x)) / (xa - xb);
    }
    return profile[profile.length - 1][1];
  };
  const [front, back] = [profile[0][0], profile[profile.length - 1][0]];
  const level = (x) => Math.round(heightAt(x) / 0.8) * 0.8;
  const boxes = [];
  for (let x = front, k = 0; x > back + 1e-6; x -= step, k++) {
    const along = (front - x) / (front - back); // 0 at the front, 1 at the tail
    if (along > 0.7 && k % 3 === 2) continue; // broken into dashes near the end
    const fade = Math.min(1, Math.max(0, (along - 0.4) / 0.6));
    // Each piece reaches down (or up) to the next one's height, so the ribbon climbs in closed steps.
    const [z, next] = [level(x - step / 2), level(x - step * 1.5)];
    boxes.push([x - step, x, y0, y0 + width, Math.min(z, next), Math.max(z, next) + 0.35, mix(colour, PANEL, Math.round(fade * 2) * 0.22)]);
  }
  return boxes;
}

/** A digit built from boxes on an upright face looking +x (a 3 x 5 grid, `cell` square), reading left to right on screen. */
const DIGITS = {
  1: [".#.", "##.", ".#.", ".#.", "###"],
  2: ["###", "..#", "###", "#..", "###"],
  3: ["###", "..#", ".##", "..#", "###"],
};
function digitBlock(digit, x, yLeft, zBottom, cell, depth, colour) {
  const rows = DIGITS[digit];
  return maskBoxes("yz", [x, yLeft, zBottom], cell, [0, cell * 3, 0, cell * 5], (u, v) => {
    const [col, row] = [Math.floor(u / cell), 4 - Math.floor(v / cell)];
    return rows[row][col] === "#" ? colour : null;
  }, [0, depth]);
}

/** A round thing at small sizes with few edges: two crossed boxes round (cx, cy), a square with its corners stepped in. */
const roundBlock = (cx, cy, r, z0, z1, colour) => [[cx - r, cx + r, cy - r * 0.6, cy + r * 0.6, z0, z1, colour], [cx - r * 0.6, cx + r * 0.6, cy - r, cy + r, z0, z1, colour]];
/** A stack of `count` tyres lying flat: one black column, a compound band round each tyre and a compound ring on top. */
function tyreColumn(cx, cy, z, r, h, count, band) {
  const top = z + h * count;
  return [
    ...roundBlock(cx, cy, r, z, top, TYRE),
    ...Array.from({ length: count }, (_, i) => roundBlock(cx, cy, r + 0.05, z + h * (i + 0.4), z + h * (i + 0.6), band)).flat(),
    ...roundBlock(cx, cy, r * 0.75, top, top + 0.05, band), ...roundBlock(cx, cy, r * 0.45, top, top + 0.08, MID_GREY),
  ];
}

/* ---------- the panes ---------- */

/** Replay: the 1957 cigar car rolling on a kerbed straight, accent ribbons of air streaming over and behind it. */
function replayPane() {
  const accent = MODE.replay;
  const [front, back] = [34, -40];
  const kerbs = [];
  for (let x = back, i = 0; x < front; x += 8, i++) {
    const colour = i % 2 ? WHITE : MID_GREY;
    kerbs.push([x, x + 8, 15, 18, -2, 0.6, colour], [x, x + 8, -18, -15, -2, 0.6, colour]);
  }
  const speedLines = [[-40, -28, 11], [-38, -28, -10], [-40, -32, 4.5], [-24, -16, 12.5]].map(([x0, x1, y]) => [x0, x1, y - 0.5, y + 0.5, 0, 0.15, LIGHT_GREY]);
  const body = cigarBoxes({ body: LIGHT_GREY, hub: "#d0d0d0", roundel: accent, helmet: "#d9cfb0", helmetStripe: "#5a3a22" });
  // Air over the nose, up over the cockpit and down past the tail, then trailing behind the car.
  const top = [[31, 7.6], [24, 9.6], [8, 10], [2, 13.2], [-6, 13.2], [-14, 10.8], [-24, 9.6], [-40, 9.6]];
  const side = [[32, 5.6], [20, 6.4], [6, 7.2], [-8, 7.2], [-22, 6.4], [-40, 5.6]];
  return {
    boxes: [
      [back, front, -15, 15, -2, 0, TARMAC],
      ...kerbs, ...speedLines,
      ...body,
      ...ribbon(-0.7, 1.4, top, accent, 4),
      ...ribbon(10, 1.2, side, accent, 4), ...ribbon(-11.2, 1.2, side, accent, 4),
    ],
    shadowUnder: [[back, front, -18, 18, -2, 0]],
  };
}

/** A strategist seated at the desk, facing the track (-x), seen from behind; in person units (about 7.5 tall standing). */
function seatedStrategist(accent) {
  return [
    [-0.6, 0.6, -0.6, 0.6, 0, 1.6, GRAPHITE], [-1.6, 1.6, -1.6, 1.6, 0, 0.3, GRAPHITE], // chair column and foot
    [-1.6, 1.4, -1.7, 1.7, 1.6, 2.1, GRAPHITE], [1.4, 1.9, -1.7, 1.7, 1.6, 5.4, GRAPHITE], // seat and back
    [-3.2, -0.2, -1.2, 1.2, 2.1, 3.1, TROUSERS], [-3.6, -2.6, -1.2, 1.2, 0, 2.1, TROUSERS], // thighs and shins
    [-0.9, 1.2, -1.3, 1.3, 2.1, 5.4, WHITE], // shirt
    [-3.4, -0.9, -1.7, -1.2, 4, 4.6, WHITE], [-3.4, -0.9, 1.2, 1.7, 4, 4.6, WHITE], // arms on the desk
    [-0.6, 0.7, -0.65, 0.65, 5.4, 6.8, SKIN], // head
    [-0.2, 0.3, -0.85, 0.85, 6.8, 7.1, GRAPHITE], // headset band
    [-0.4, 0.5, -1.1, -0.65, 5.8, 6.6, accent], [-0.4, 0.5, 0.65, 1.1, 5.8, 6.6, accent], // ear cups
  ];
}

/** Strategy: a pit-wall gantry of three screens with gap bars, a seated strategist, tyre rack, stopwatch pillar, pit board. */
function strategyPane() {
  const accent = MODE.strategy;
  const floor = [[-15, 6, -25.5, 22, -1, 0, TARMAC]];
  // The pit wall on the track side, with an accent stripe like the box wall in demo 12.
  const wall = [[-15, -12, -25.5, 22, 0, 3.4, MID_GREY], [-15.2, -11.8, -25.5, 22, 3.4, 3.9, LIGHT_GREY], [-12, -11.85, -25.5, 22, 2.2, 2.8, accent]];
  // The gantry: two posts, a roof beam and three screens hung under it, each with rows of gap bars.
  const gantry = [
    [-10, -9, -13.2, -12.2, 0, 15, GRAPHITE], [-10, -9, 12.2, 13.2, 0, 15, GRAPHITE],
    [-10.6, -7.4, -13.2, 13.2, 15, 15.8, GRAPHITE], [-10.6, -7.4, -13.2, 13.2, 15.8, 16.1, LIGHT_GREY],
  ];
  const bars = [
    [[0.9, accent], [0.6, WHITE], [0.35, WHITE], [0.75, WHITE]],
    [[0.5, WHITE], [1, accent], [0.7, WHITE], [0.3, accent]],
    [[0.8, WHITE], [0.45, accent], [0.95, WHITE], [0.6, WHITE]],
  ];
  const screens = [8.3, 0, -8.3].flatMap((yc, s) => {
    const [half, z0, z1] = [3.8, 9, 14.4];
    const boxes = [[-9.8, -8.8, yc - half, yc + half, z0, z1, GRAPHITE], [-8.8, -8.6, yc - half + 0.4, yc + half - 0.4, z0 + 0.4, z1 - 0.4, SCREEN]];
    const left = yc + half - 0.9, span = 2 * half - 1.8;
    bars[s].forEach(([length, colour], row) => {
      const top = z1 - 1.1 - row * 1.1;
      boxes.push([-8.6, -8.4, left - span * length, left, top - 0.6, top, colour]);
    });
    return boxes;
  });
  const desk = [[-10.4, -7, -13, 13, 0, 5, GRAPHITE], [-10.4, -4.8, -13, 13, 5, 5.5, LIGHT_GREY]];
  // The tyre rack behind, on the far side: a base and back with stacks of soft, medium and hard.
  const rackStacks = [[-16.6, "soft"], [-20.2, "medium"], [-23.8, "hard"]].flatMap(([y, compound]) =>
    tyreColumn(-4, y, 0.4, 1.7, 1.2, 3, COMPOUND[compound]));
  const rack = [
    [-6.2, -1.8, -25.8, -14.6, 0, 0.4, GRAPHITE],
    [-6.6, -6, -25.8, -14.6, 0, 5, GRAPHITE], // the rack back
    ...rackStacks,
  ];
  // The stopwatch on a pillar at the near side.
  const watch = [[2, 4, 15.5, 17.5, 0, 6.5, LIGHT_GREY], [1.6, 4.4, 15.1, 17.9, 0, 0.6, GRAPHITE],
    ...move(scaleBoxes(stopwatch(0, 0, 0, 12, accent, 3), 0.2), 2.2, 16.5, 6.5 + 2.4)];
  // The pit board standing on the wall at the far end.
  const board = [[-13.8, -13.2, 18.5, 19.1, 3.9, 6, GRAPHITE], ...move(scaleBoxes(pitBoard(0, 0, 0, 30, 24, accent), 0.2), -13.8, 21.4, 6)];
  return {
    boxes: [...floor, ...wall, ...board, ...rack, ...gantry, ...screens, ...desk, ...move(scaleBoxes(seatedStrategist(accent), 1.35), -1.2, 3.6, 0), ...watch],
    shadowUnder: floor,
  };
}

/** Predict: an empty 2-1-3 podium with plain number blocks, a faint spotlight pool on the top step, three trophies in front. */
function predictPane() {
  const accent = MODE.predict;
  const steps = [[2, 13, 39, 30], [1, -13, 13, 40], [3, -39, -13, 22]]; // digit, y range, height (2 on the left of the screen)
  const podium = steps.flatMap(([digit, y0, y1, h]) => {
    const [cell, yMid] = [2.6, (y0 + y1) / 2];
    return [
      [-13, 13, y0, y1, 0, h - 1, LIGHT_GREY], [-13, 13, y0, y1, h - 1, h, WHITE],
      [13, 13.4, y0 + 3, y1 - 3, h - 17, h - 3, GRAPHITE], // a plain plaque on the front
      ...digitBlock(digit, 13.4, yMid + cell * 1.5, h - 16.5, cell, 0.6, accent),
    ];
  });
  // The spotlight pool on the top step: a faint lit disc and a softer ring round it.
  const pool = [...disc(0, 0, 10, 40, 40.15, mix(WHITE, accent, 0.22), 2), ...disc(0, 0, 6, 40.15, 40.3, "#ffffff", 2)];
  // Trophies on a plinth in front, each one straight below its step on screen (moved along x and y alike).
  const d = 20, plinthX = 13 + d;
  const plinth = [[plinthX - 8, plinthX + 8, -26 + d - 14, 26 + d + 14, 0, 3, GRAPHITE], [plinthX - 8, plinthX + 8, -26 + d - 14, 26 + d + 14, 3, 3.5, LIGHT_GREY]];
  const cups = [[2, 26, 0.5], [1, 0, 0.58], [3, -26, 0.46]].flatMap(([, y, size]) => move(scaleBoxes(turn(trophy(accent), 1), size), plinthX, y + d, 3.5));
  return { boxes: [...podium, ...pool, ...plinth, ...cups], shadowUnder: [[-13, 13, -39, 39, 0, 1], plinth[0]] };
}

/** Data: a 1988-style car on a showroom turntable with a floor ring, a back wall of spec cards with short bars. */
function dataPane() {
  const accent = MODE.data;
  const radius = 34;
  const ring = (r0, r1, z0, z1, colour, cell) => maskBoxes("xy", [0, 0, 0], cell, [-r1, r1, -r1, r1], (u, v) => {
    const r = Math.hypot(u, v);
    return r >= r0 && r <= r1 ? colour : null;
  }, [z0, z1]);
  const table = [
    ...ring(radius + 4, radius + 6, -0.5, 0, accent, 2), // floor ring
    ...disc(0, 0, radius, -0.5, 2.6, MID_GREY, 2), ...disc(0, 0, radius - 3, 2.6, 3.4, GRAPHITE, 2),
  ];
  const car = move(turbo80sBoxes({ body: WHITE, lower: accent, wing: accent, endplate: accent, flap: WHITE, helmet: WHITE, helmetStripe: accent, hub: MID_GREY }), -4, 0, 3.4);
  // The back wall facing +x, with two rows of three spec cards, each with short bars of different lengths.
  const wallX = -radius - 10;
  const wall = [[wallX - 3, wallX, -50, 50, -1, 46, GRAPHITE], [wallX - 3, wallX + 0.6, -50, 50, 46, 47, LIGHT_GREY]];
  const lengths = [[1, 0.6, 0.8], [0.5, 0.9, 0.7], [0.8, 0.4, 1], [0.7, 1, 0.5], [0.9, 0.6, 0.4], [0.4, 0.8, 0.9]];
  const cards = [];
  [[30, 43], [15, 28]].forEach(([z0, z1], row) => {
    [44, 14, -16].forEach((y1, col) => {
      const y0 = y1 - 28;
      cards.push([wallX, wallX + 1, y0, y1, z0, z1, MID_GREY], [wallX + 1, wallX + 1.2, y0 + 1, y1 - 1, z0 + 1, z1 - 1, "#23272c"]);
      cards.push([wallX + 1.2, wallX + 1.6, y1 - 3, y1 - 2, z1 - 4.2, z1 - 2, accent]); // a small marker at the top left
      lengths[row * 3 + col].forEach((length, i) => {
        const top = z1 - 2 - i * 3.3;
        cards.push([wallX + 1.2, wallX + 1.5, y1 - 4.5 - 19.5 * length, y1 - 4.5, top - 1.6, top, i === 0 ? accent : LIGHT_GREY]);
      });
    });
  });
  return { boxes: [...wall, ...cards, ...table, ...car], shadowUnder: [[-radius - 6, radius + 6, -radius - 6, radius + 6, 0, 1]] };
}

const PANES = { replay: replayPane, strategy: strategyPane, predict: predictPane, data: dataPane };

/* ---------- write ---------- */

mkdirSync(OUT_DIR, { recursive: true });
const only = process.argv.slice(2); // optional modes: redraw just those (index.ts is written only on a full run)
const rows = Object.entries(PANES).filter(([mode]) => !only.length || only.includes(mode)).map(([mode, build]) => {
  const svg = renderSvg("pane-" + mode, build(), SIZE, { grid: 2 });
  writeFileSync(join(OUT_DIR, `pane-${mode}.svg`), svg);
  return { mode, bytes: svg.length, gzip: gzipSync(svg).length };
});
if (!only.length) writeFileSync(join(OUT_DIR, "index.ts"), `// Generated by scripts/make_panes.mjs; edit the generator, not this file.
// URLs (not inline strings) so the SVGs load as separate cached files and stay out of the first JS bundle.
${rows.map((r) => `import ${r.mode}PaneUrl from "./pane-${r.mode}.svg?url";`).join("\n")}

/** Isometric graphic for each mode's pane on the home screen (256 x 256 viewBox, transparent background). */
export const PANE_GRAPHICS = {
${rows.map((r) => `  ${r.mode}: ${r.mode}PaneUrl,`).join("\n")}
} as const;
`);

rows.forEach((r) => console.log(`pane-${r.mode.padEnd(9)} ${String(r.bytes).padStart(6)} B  ${String(r.gzip).padStart(5)} B gzip`));
console.log("\nAccents (base -> used) and contrast on #0e0e0e: base, then faces top / front (+x) / side:");
for (const [mode, hex] of Object.entries(MODE)) {
  const faces = ["z", "x", "y"].map((d) => contrast(shade(hex, FACE_SHADE[d]), PANEL).toFixed(2)).join(" / ");
  console.log(`${mode.padEnd(9)} ${MODE_BASE[mode]} -> ${hex}  ${contrast(hex, PANEL).toFixed(2)}  faces ${faces}`);
}
