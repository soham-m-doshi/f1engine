// Writes the official turn numbers of each exported race to public/data/turns/<same file name>:
// node scripts/build_turns.mjs [2026-round-01.json ...]   (no names means every race in public/data)
// Turn positions come from the public MultiViewer circuit API (the source of FastF1's circuit info),
// which needs no login. The race files are only read.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const DATA_DIR = "public/data";
const TURNS_DIR = join(DATA_DIR, "turns");
const API = "https://api.multiviewer.app/api/v1/circuits";
const HEADERS = { "User-Agent": "f1-track-data-script" };
const REQUEST_TIMEOUT_MS = 30_000;
/** A turn marker further than this from the traced outline means the wrong layout or coordinates. */
const MAX_OFFSET_METRES = 20;

/** The API's circuit key for each `location` in the race files. It has none for Madrid or Sepang. */
const CIRCUIT_KEYS = {
  Austin: 9,
  Baku: 144,
  Barcelona: 15,
  Budapest: 4,
  Imola: 6,
  Istanbul: 59,
  Jeddah: 149,
  "Las Vegas": 152,
  "Le Castellet": 28,
  Lusail: 150,
  "Marina Bay": 61,
  Melbourne: 10,
  "Mexico City": 65,
  Miami: 151,
  "Miami Gardens": 151,
  Monaco: 22,
  "Monte Carlo": 22,
  Montréal: 23,
  Monza: 39,
  Portimão: 147,
  Sakhir: 63,
  Shanghai: 49,
  Silverstone: 2,
  Sochi: 79,
  "Spa-Francorchamps": 7,
  Spielberg: 19,
  "São Paulo": 14,
  Suzuka: 46,
  "Yas Island": 70,
  Zandvoort: 55,
};

/**
 * Seasons whose layout the API only has under another year, where the fit check can't tell: for 2022
 * Singapore it answers with the shorter 2023 layout, which lies on the old track but has 19 turns, not 23.
 */
const LAYOUT_YEARS = { "Marina Bay 2022": 2019 };

const requests = new Map();

/** A JSON answer from the API, or null if it has nothing there. Other failures throw. */
function fetchJson(url) {
  if (!requests.has(url)) {
    requests.set(
      url,
      fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }).then((response) => {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`${url} answered ${response.status}`);
        return response.json();
      }),
    );
  }
  return requests.get(url);
}

/** Where a point falls on the closed outline: segment, metres from the finish line and metres off it. */
function projectOntoOutline(outline, x, y) {
  let travelled = 0;
  let best = { offset: Infinity };
  outline.forEach(([ax, ay], index) => {
    const [bx, by] = outline[(index + 1) % outline.length];
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy);
    const along = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length ** 2));
    const offset = Math.hypot(x - ax - along * dx, y - ay - along * dy);
    if (offset < best.offset) best = { offset, index, distance: travelled + along * length };
    travelled += length;
  });
  // Outline units are 1/10 m.
  return { index: best.index, fraction: best.distance / travelled, distance: best.distance / 10, offset: best.offset / 10 };
}

const round = (value, places) => Number(value.toFixed(places));

/** The API's corners placed on a race's outline, in the API's driving order. */
function placeCorners(corners, outline) {
  return [...corners]
    .sort((a, b) => a.number - b.number || (a.letter ?? "").localeCompare(b.letter ?? ""))
    .map((corner) => {
      const { x, y } = corner.trackPosition;
      const on = projectOntoOutline(outline, x, y);
      return {
        number: corner.number,
        ...(corner.letter ? { letter: corner.letter } : {}),
        x: Math.round(x),
        y: Math.round(y),
        angle: round(corner.angle, 1),
        outlineIndex: on.index,
        outlineFraction: round(on.fraction, 5),
        distance: round(on.distance, 1),
        offset: round(on.offset, 1),
      };
    });
}

/**
 * Whether placed corners all sit by the outline and come in driving order from the finish line, where the
 * outline begins. (The race file's startLine is not used: Monaco 2021 and 2022 have it in the wrong place.)
 */
function fits(placed) {
  return (
    placed.length > 0 &&
    placed.every((corner, i) => corner.offset <= MAX_OFFSET_METRES && (i === 0 || corner.outlineFraction > placed[i - 1].outlineFraction))
  );
}

/**
 * The corners of a race's layout: the season's own answer if it fits the outline, otherwise the
 * nearest other season's that does (the API's coordinates moved at some circuits between seasons).
 */
async function findCorners(race, circuitKey) {
  const circuits = await fetchJson(API);
  const wanted = LAYOUT_YEARS[`${race.location} ${race.year}`];
  const others = [...(circuits[circuitKey]?.years ?? [])].sort((a, b) => Math.abs(a - race.year) - Math.abs(b - race.year));
  for (const year of wanted ? [wanted] : [race.year, ...others]) {
    const circuit = await fetchJson(`${API}/${circuitKey}/${year}`);
    if (!circuit?.corners) continue;
    const placed = placeCorners(circuit.corners, race.track.outline);
    if (fits(placed)) return { layoutYear: circuit.year, placed };
  }
  return null;
}

/** Writes one race's turn file and returns null, or returns why there is none. */
async function buildTurns(file) {
  const race = JSON.parse(readFileSync(join(DATA_DIR, file), "utf8"));
  const circuitKey = CIRCUIT_KEYS[race.location];
  if (circuitKey === undefined) return `no circuit data for ${race.location}`;
  const found = await findCorners(race, circuitKey);
  if (found === null) return `no layout of circuit ${circuitKey} fits the ${race.location} outline`;
  const turns = {
    year: race.year,
    round: race.round,
    location: race.location,
    source: { api: "MultiViewer circuit API", circuitKey, layoutYear: found.layoutYear },
    // The officially numbered turns. Lettered markers (Budapest's 1A and 12A) are not counted turns.
    turns: found.placed.filter((corner) => !corner.letter),
    letteredMarkers: found.placed.filter((corner) => corner.letter),
  };
  writeFileSync(join(TURNS_DIR, file), `${JSON.stringify(turns)}\n`);
  return null;
}

const named = process.argv.slice(2).map((path) => basename(path));
const files = named.length > 0 ? named : readdirSync(DATA_DIR).filter((name) => /^\d{4}-round-\d+\.json$/.test(name));
mkdirSync(TURNS_DIR, { recursive: true });
let written = 0;
for (const file of files) {
  const problem = await buildTurns(file);
  if (problem === null) written += 1;
  else console.warn(`${file}: ${problem}`);
}
console.log(`Wrote turn numbers for ${written} of ${files.length} race(s) to ${TURNS_DIR}`);
