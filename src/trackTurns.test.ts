// Checks the turn numbers in public/data/turns/ (written by scripts/build_turns.mjs) against the official
// counts and each race's traced outline.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Turn {
  number: number;
  x: number;
  y: number;
  outlineIndex: number;
  outlineFraction: number;
  distance: number;
  offset: number;
}

interface Track {
  outline: [number, number][];
  startLine: [number, number];
}

const MAX_OFFSET_METRES = 20;

/** Official turn counts (sources in docs/track-turns.md); `until` marks a layout replaced after that season. */
const OFFICIAL_TURNS: Record<string, number | { until: number; before: number; after: number }> = {
  Austin: 20,
  Baku: 20,
  Barcelona: { until: 2022, before: 16, after: 14 },
  Budapest: 14,
  Imola: 19,
  Istanbul: 14,
  Jeddah: 27,
  "Las Vegas": 17,
  "Le Castellet": 15,
  Lusail: 16,
  "Marina Bay": { until: 2022, before: 23, after: 19 },
  Melbourne: 14,
  "Mexico City": 17,
  Miami: 19,
  "Miami Gardens": 19,
  Monaco: 19,
  "Monte Carlo": 19,
  Montréal: 14,
  Monza: 11,
  Portimão: 15,
  Sakhir: 15,
  Shanghai: 16,
  Silverstone: 18,
  Sochi: 18,
  "Spa-Francorchamps": 19,
  Spielberg: 10,
  "São Paulo": 15,
  Suzuka: 18,
  "Yas Island": 16,
  Zandvoort: 14,
};

/** The circuit API has nothing for these (Madrid; Sepang, listed as Kuala Lumpur). */
const NO_TURN_DATA = ["2026-round-14.json", "2026-round-16.json"];

/** Race files whose startLine is in the wrong place, so turns are only checked from the finish line. */
const BAD_START_LINE = ["2021-round-05.json", "2022-round-07.json"];

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const raceFiles = readdirSync("public/data").filter((name) => /^\d{4}-round-\d+\.json$/.test(name));
const turnFiles = readdirSync("public/data/turns");

/** Metres from the finish line to the outline point nearest (x, y), and metres between the two. */
function nearestOnOutline(outline: Track["outline"], x: number, y: number) {
  let travelled = 0;
  let nearest = { distance: 0, offset: Infinity };
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length];
    const length = Math.hypot(bx - ax, by - ay);
    const dot = (x - ax) * (bx - ax) + (y - ay) * (by - ay);
    const along = length === 0 ? 0 : Math.max(0, Math.min(1, dot / length ** 2));
    const offset = Math.hypot(x - ax - along * (bx - ax), y - ay - along * (by - ay)) / 10;
    if (offset < nearest.offset) nearest = { distance: (travelled + along * length) / 10, offset };
    travelled += length;
  });
  return { ...nearest, lap: travelled / 10 };
}

const increasing = (values: number[]) => values.every((value, i) => i === 0 || value > values[i - 1]);

describe("track turn data", () => {
  it("covers every race except the circuits with no source", () => {
    expect(turnFiles.sort()).toEqual(raceFiles.filter((file) => !NO_TURN_DATA.includes(file)).sort());
    expect(NO_TURN_DATA.filter((file) => existsSync(`public/data/turns/${file}`))).toEqual([]);
  });

  it.each(turnFiles)("%s numbers its turns officially, in driving order, beside the track", (file) => {
    const { track, location, year } = read(`public/data/${file}`) as { track: Track; location: string; year: number };
    const data = read(`public/data/turns/${file}`) as { location: string; year: number; turns: Turn[] };
    expect([data.location, data.year]).toEqual([location, year]);

    const official = OFFICIAL_TURNS[location];
    const count = typeof official === "number" ? official : year <= official.until ? official.before : official.after;
    expect(data.turns.map((turn) => turn.number)).toEqual(Array.from({ length: count }, (_, i) => i + 1));

    for (const turn of data.turns) {
      const on = nearestOnOutline(track.outline, turn.x, turn.y);
      // x and y are stored rounded, so allow a little difference from the stored measurements.
      expect(on.offset).toBeLessThanOrEqual(MAX_OFFSET_METRES);
      expect(Math.abs(on.offset - turn.offset)).toBeLessThan(0.5);
      expect(Math.abs(on.distance - turn.distance)).toBeLessThan(1);
      expect(Math.abs(on.distance / on.lap - turn.outlineFraction)).toBeLessThan(0.001);
      expect(turn.outlineIndex).toBeLessThan(track.outline.length);
    }

    const fractions = data.turns.map((turn) => turn.outlineFraction);
    expect(increasing(fractions)).toBe(true);
    if (!BAD_START_LINE.includes(file)) {
      const start = nearestOnOutline(track.outline, ...track.startLine);
      expect(increasing(fractions.map((fraction) => (fraction - start.distance / start.lap + 1) % 1))).toBe(true);
    }
  });
});
