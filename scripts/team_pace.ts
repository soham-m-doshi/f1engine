// Scores every 2026 team on straights and on slow, medium and fast corners, by conditions, works out
// a downforce demand score per track, and checks the claim that Mercedes-engined teams are much
// faster on the straights. Writes docs/team-pace-report.md.
//
// Usage: npm run data:pace (once, downloads to .data-cache/pace), then npm run team-pace.
// Reads only the local, git-ignored .data-cache/pace files; nothing here is published.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { airDensity, ENGINE_GROUPS, GROUP_ORDER, R_DRY, R_VAPOUR } from "./paceShared";
import { keepRound, reportPath, roundsNote } from "./reportRounds";

const DATA_DIR = ".data-cache/pace";
const REPORT = reportPath("team-pace-report.md");

/** Full throttle, in percent, for a stretch to count as part of a straight. */
const STRAIGHT_THROTTLE = 95;
/** Shortest full-throttle stretch, in metres, that counts as a straight. */
const STRAIGHT_MIN_METRES = 200;
/** Corner types by the minimum speed through the corner, km/h. */
const SLOW_BELOW_KMH = 120;
const FAST_ABOVE_KMH = 200;
/** Race laps slower than this share of the driver's median on that compound are dropped (as src/strategySim.ts). */
const OUTLIER_SHARE = 1.07;
/** Qualifying push laps for speed traps: within this share of the team's best lap. */
const PUSH_LAP_SHARE = 1.03;
/** A session is wet when at least this share of its timed laps is on intermediates or wets. */
const WET_LAP_SHARE = 0.1;
/** Track temperature bands, °C (lower bounds of the warm and hot bands). */
const TRACK_WARM_C = 30;
const TRACK_HOT_C = 45;
/** Air density bands, kg/m³ (lower bounds of the normal and dense bands). */
const DENSITY_NORMAL = 1.05;
const DENSITY_DENSE = 1.15;
/** Sea-level standard air density, kg/m³ (ISA, 15 °C, 1013.25 hPa). */
const RHO_REFERENCE = 1.225;
/** Low-drag / high-downforce label when the corner rank and speed-trap rank differ by this many places. */
const SETUP_RANK_GAP = 4;
/** Points each circuit outline is resampled to when fitting the X/Y frame onto latitude and longitude. */
const OUTLINE_POINTS = 300;

/** bacinger/f1-circuits ids for the calendar's circuit ids. */
const GEO_IDS: Record<string, string> = {
  albert_park: "au-1953", shanghai: "cn-2004", suzuka: "jp-1962", miami: "us-2022", villeneuve: "ca-1978",
  monaco: "mc-1929", catalunya: "es-1991", red_bull_ring: "at-1969", silverstone: "gb-1948", spa: "be-1925",
  hungaroring: "hu-1986", zandvoort: "nl-1948", monza: "it-1922", madring: "es-2026", baku: "az-2016",
  sepang: "my-1999", marina_bay: "sg-2008", americas: "us-2012", rodriguez: "mx-1962", interlagos: "br-1940",
  vegas: "us-2023", losail: "qa-2004", yas_marina: "ae-2009",
};

type SegmentType = "straight" | "slow" | "medium" | "fast";
const TYPES: SegmentType[] = ["straight", "slow", "medium", "fast"];
const CORNER_TYPES: SegmentType[] = ["slow", "medium", "fast"];
const TYPE_LABEL: Record<SegmentType, string> = { straight: "Straights", slow: "Slow corners", medium: "Medium corners", fast: "Fast corners" };

interface DriverLaps {
  team: string;
  lap: number[];
  time: (number | null)[];
  speedST: (number | null)[];
  compound: (string | null)[];
  tyreLife: (number | null)[];
  trackStatus: (string | null)[];
  pitIn: boolean[];
  pitOut: boolean[];
  deleted: (boolean | null)[];
}
interface Telemetry {
  lap: number;
  step: number;
  lapDistance: number;
  t: number[];
  speed: number[];
  throttle: number[];
  x: number[] | null;
  y: number[] | null;
}
interface Weather {
  airTemp: (number | null)[];
  trackTemp: (number | null)[];
  pressure: (number | null)[];
  humidity: (number | null)[];
  windSpeed: (number | null)[];
  windDirection: (number | null)[];
  rainfall: (boolean | null)[];
}
interface SessionFile {
  round: number;
  event: string;
  circuitId: string;
  session: "Qualifying" | "Race";
  rotation: number | null;
  corners: { number: number; letter: string; distance: number }[];
  weather: Weather | null;
  drivers: Record<string, DriverLaps>;
  fastest: Record<string, Telemetry>;
}
interface Segment {
  type: SegmentType;
  name: string;
  from: number; // lap fraction
  to: number;
  minSpeed: number;
  /** Straights only: length-weighted direction in the X/Y frame. */
  dx: number;
  dy: number;
  metres: number;
}
interface Conditions {
  wet: boolean;
  rainReported: boolean;
  trackTemp: number | null;
  airTemp: number | null;
  pressure: number | null;
  humidity: number | null;
  density: number | null;
  altitude: number | null;
}
interface TeamResult {
  team: string;
  car: string;
  /** Seconds per segment type for the team's best car. */
  times: Record<SegmentType, number>;
  trap: number | null;
  /** Lap time minus the sum of its segment times, seconds (a check on the segment cut). */
  sumError: number;
}
interface SessionResult {
  file: SessionFile;
  label: string;
  segments: Segment[];
  conditions: Conditions;
  teams: TeamResult[];
  /** Score per team per type: percent vs the field median (negative = faster). */
  score: Map<string, Record<SegmentType, number>>;
  trapGap: Map<string, number>;
  medianTimes: Record<SegmentType, number>;
  racePace: Map<string, number> | null;
  fuelPerLap: number | null;
  wearFitted: string[];
  missingTelemetry: string[];
  /** Cars dropped because their segment times did not add up to their lap. */
  rejectedCars: string[];
  headwind: { main: number | null; weighted: number | null; mainBearing: number | null; straightSpeed: number | null } | null;
  geoFit: GeoFit | null;
}

// ---------- small helpers ----------

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
function sd(values: number[]): number {
  if (values.length < 2) return NaN;
  const m = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - m) ** 2, 0) / (values.length - 1));
}
function present<T>(values: (T | null | undefined)[]): T[] {
  return values.filter((value): value is T => value != null);
}
function fmt(value: number | null | undefined, digits = 2, signed = false): string {
  if (value == null || !Number.isFinite(value)) return "n/a";
  const text = value.toFixed(digits);
  return signed && value > 0 ? `+${text}` : text;
}
/** Least squares by normal equations with Gaussian elimination; null when singular. */
function leastSquares(rows: number[][], ys: number[]): number[] | null {
  const size = rows[0]?.length ?? 0;
  if (rows.length <= size || size === 0) return null;
  const m = Array.from({ length: size }, () => Array<number>(size + 1).fill(0));
  rows.forEach((row, k) => {
    for (let i = 0; i < size; i++) {
      for (let j = 0; j < size; j++) m[i][j] += row[i] * row[j];
      m[i][size] += row[i] * ys[k];
    }
  });
  for (let i = 0; i < size; i++) m[i][i] += 1e-9;
  for (let col = 0; col < size; col++) {
    let pivot = col;
    for (let r = col + 1; r < size; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < size; r++) {
      if (r === col) continue;
      const factor = m[r][col] / m[col][col];
      for (let c = col; c <= size; c++) m[r][c] -= factor * m[col][c];
    }
  }
  return m.map((row, i) => row[size] / row[i]);
}
/** Slope and R² of y on x through the origin. */
function slopeThroughOrigin(xs: number[], ys: number[]): { slope: number; r2: number; n: number } {
  const sxx = xs.reduce((s, x) => s + x * x, 0);
  const sxy = xs.reduce((s, x, i) => s + x * ys[i], 0);
  const slope = sxy / sxx;
  const sse = ys.reduce((s, y, i) => s + (y - slope * xs[i]) ** 2, 0);
  const syy = ys.reduce((s, y) => s + y * y, 0);
  return { slope, r2: 1 - sse / syy, n: xs.length };
}

// ---------- weather physics ----------

/** Altitude implied by a station pressure (ISA barometric formula), metres. */
function altitudeFromPressure(pressureHpa: number): number {
  return 44330.8 * (1 - (pressureHpa / 1013.25) ** 0.190263);
}

function sessionConditions(file: SessionFile): Conditions {
  const laps = Object.values(file.drivers).flatMap((d) => d.compound.filter((_, i) => d.time[i] != null));
  const wetLaps = laps.filter((c) => c === "INTERMEDIATE" || c === "WET").length;
  const w = file.weather;
  const avg = (values: (number | null)[] | undefined) => {
    const xs = present(values ?? []);
    return xs.length ? mean(xs) : null;
  };
  let density: number | null = null;
  if (w) {
    const samples = w.pressure
      .map((p, i) => (p != null && w.airTemp[i] != null && w.humidity[i] != null ? airDensity(p, w.airTemp[i]!, w.humidity[i]!) : null));
    density = avg(samples);
  }
  const pressure = avg(w?.pressure);
  return {
    wet: laps.length > 0 && wetLaps / laps.length >= WET_LAP_SHARE,
    rainReported: Boolean(w?.rainfall.some(Boolean)),
    trackTemp: avg(w?.trackTemp),
    airTemp: avg(w?.airTemp),
    pressure,
    humidity: avg(w?.humidity),
    density,
    altitude: pressure == null ? null : altitudeFromPressure(pressure),
  };
}

// ---------- circuit orientation ----------

interface GeoFit {
  /** Multiply an X/Y direction (as a complex number, conjugated when mirrored) by this to get (East, North). */
  re: number;
  im: number;
  mirrored: boolean;
  rmsMetres: number;
  /** Compass bearing of the X/Y frame's +Y axis. */
  yAxisBearing: number;
}

function resampleClosed(points: [number, number][], count: number): [number, number][] {
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const total = cumulative[cumulative.length - 1];
  const out: [number, number][] = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const target = (total * k) / count;
    while (j < cumulative.length - 2 && cumulative[j + 1] < target) j++;
    const span = cumulative[j + 1] - cumulative[j] || 1;
    const f = (target - cumulative[j]) / span;
    out.push([points[j][0] + f * (points[j + 1][0] - points[j][0]), points[j][1] + f * (points[j + 1][1] - points[j][1])]);
  }
  return out;
}

/** Best similarity transform (rotation, scale, optional mirror, any start point and direction) from the
 * telemetry X/Y outline onto the circuit's latitude/longitude outline in local metres. */
function fitOutline(xy: [number, number][], lonLat: [number, number][]): GeoFit {
  const lat0 = mean(lonLat.map((p) => p[1]));
  const lon0 = mean(lonLat.map((p) => p[0]));
  const metres = lonLat.map(([lon, lat]) => [(lon - lon0) * 111320 * Math.cos((lat0 * Math.PI) / 180), (lat - lat0) * 110540] as [number, number]);
  const centre = (pts: [number, number][]) => {
    const cx = mean(pts.map((p) => p[0]));
    const cy = mean(pts.map((p) => p[1]));
    return pts.map(([x, y]) => [x - cx, y - cy] as [number, number]);
  };
  const geo = centre(resampleClosed([...metres, metres[0]], OUTLINE_POINTS));
  const tel = centre(resampleClosed([...xy, xy[0]], OUTLINE_POINTS));
  let best: GeoFit | null = null;
  let bestError = Infinity;
  for (const mirrored of [false, true]) {
    const a = tel.map(([x, y]) => (mirrored ? [x, -y] : [x, y]) as [number, number]);
    const aa = a.reduce((s, [x, y]) => s + x * x + y * y, 0);
    for (const reversed of [false, true]) {
      const b = reversed ? [...geo].reverse() : geo;
      for (let shift = 0; shift < OUTLINE_POINTS; shift++) {
        // z = Σ conj(a)·b / Σ|a|²
        let re = 0;
        let im = 0;
        for (let i = 0; i < OUTLINE_POINTS; i++) {
          const [ax, ay] = a[i];
          const [bx, by] = b[(i + shift) % OUTLINE_POINTS];
          re += ax * bx + ay * by;
          im += ax * by - ay * bx;
        }
        re /= aa;
        im /= aa;
        let error = 0;
        for (let i = 0; i < OUTLINE_POINTS; i++) {
          const [ax, ay] = a[i];
          const [bx, by] = b[(i + shift) % OUTLINE_POINTS];
          error += (bx - (re * ax - im * ay)) ** 2 + (by - (re * ay + im * ax)) ** 2;
        }
        if (error < bestError) {
          bestError = error;
          const yAxis = mirrored ? [0, -1] : [0, 1];
          const east = re * yAxis[0] - im * yAxis[1];
          const north = re * yAxis[1] + im * yAxis[0];
          best = { re, im, mirrored, rmsMetres: Math.sqrt(error / OUTLINE_POINTS), yAxisBearing: (((Math.atan2(east, north) * 180) / Math.PI) + 360) % 360 };
        }
      }
    }
  }
  return best!;
}

function bearingOf(fit: GeoFit, dx: number, dy: number): number {
  const y = fit.mirrored ? -dy : dy;
  const east = fit.re * dx - fit.im * y;
  const north = fit.re * y + fit.im * dx;
  return (((Math.atan2(east, north) * 180) / Math.PI) + 360) % 360;
}

/** Mean headwind (m/s, positive = into the car's face) for a travel bearing; wind direction is where the wind comes FROM. */
function headwind(weather: Weather, bearing: number): number | null {
  const values = weather.windSpeed
    .map((speed, i) => (speed != null && weather.windDirection[i] != null ? speed * Math.cos(((weather.windDirection[i]! - bearing) * Math.PI) / 180) : null));
  const xs = present(values);
  return xs.length ? mean(xs) : null;
}

// ---------- segments ----------

function timeAtFraction(tel: Telemetry, fraction: number): number {
  const index = (fraction * tel.lapDistance) / tel.step;
  const i = Math.min(Math.max(Math.floor(index), 0), tel.t.length - 2);
  const f = Math.min(Math.max(index - i, 0), 1);
  return tel.t[i] + f * (tel.t[i + 1] - tel.t[i]);
}
function minSpeedBetween(tel: Telemetry, from: number, to: number): number {
  const a = Math.max(0, Math.floor((from * tel.lapDistance) / tel.step));
  const b = Math.min(tel.speed.length - 1, Math.ceil((to * tel.lapDistance) / tel.step));
  let low = Infinity;
  for (let i = a; i <= b; i++) low = Math.min(low, tel.speed[i]);
  return low;
}

function cornerType(minSpeed: number): SegmentType {
  if (minSpeed < SLOW_BELOW_KMH) return "slow";
  if (minSpeed > FAST_ABOVE_KMH) return "fast";
  return "medium";
}

/** Straights and corners of a session, from its reference (fastest) lap. */
function buildSegments(file: SessionFile, ref: Telemetry): Segment[] {
  const n = ref.t.length;
  const full = ref.throttle.map((v) => v >= STRAIGHT_THROTTLE);
  const runs: { start: number; end: number; straight: boolean }[] = [];
  let start = 0;
  for (let i = 1; i <= n; i++) {
    if (i === n || full[i] !== full[start]) {
      runs.push({ start, end: i - 1, straight: full[start] && (i - start) * ref.step >= STRAIGHT_MIN_METRES });
      start = i;
    }
  }
  // Merge short full-throttle runs into the corner stretches around them.
  const merged: { start: number; end: number; straight: boolean }[] = [];
  for (const run of runs) {
    const last = merged[merged.length - 1];
    if (last && !last.straight && !run.straight) last.end = run.end;
    else merged.push({ ...run });
  }
  const refLength = ref.lapDistance;
  const cornerFraction = file.corners.map((c) => ({ name: `T${c.number}${c.letter}`, f: c.distance / refLength }));
  const segments: Segment[] = [];
  const at = (i: number) => i / (n - 1);
  for (const run of merged) {
    const from = at(run.start);
    const to = at(run.end + 1 >= n ? n - 1 : run.end + 1);
    if (run.straight) {
      let dx = 0;
      let dy = 0;
      if (ref.x && ref.y) {
        for (let i = run.start; i < run.end; i++) {
          dx += ref.x[i + 1] - ref.x[i];
          dy += ref.y[i + 1] - ref.y[i];
        }
      }
      segments.push({ type: "straight", name: "straight", from, to, minSpeed: minSpeedBetween(ref, from, to), dx, dy, metres: (run.end - run.start + 1) * ref.step });
      continue;
    }
    const inside = cornerFraction.filter((c) => c.f >= from && c.f < to);
    const cuts = [from];
    for (let k = 1; k < inside.length; k++) cuts.push((inside[k - 1].f + inside[k].f) / 2);
    cuts.push(to);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const minSpeed = minSpeedBetween(ref, cuts[k], cuts[k + 1]);
      segments.push({ type: cornerType(minSpeed), name: inside[k]?.name ?? "unnamed", from: cuts[k], to: cuts[k + 1], minSpeed, dx: 0, dy: 0, metres: (cuts[k + 1] - cuts[k]) * refLength });
    }
  }
  return segments;
}

/** Metres a car may sit from the reference line at a segment boundary before falling back to lap fraction. */
const ALIGN_MAX_METRES = 30;
/** A car whose segment times miss its lap time by more than this is dropped (its trace or clock is off). */
const MAX_SUM_ERROR_SECONDS = 0.5;
/** A segment type with less field-median time than this in a session is not scored (a few tenths make huge %). */
const MIN_TYPE_SECONDS = 1.5;
/** A car's time through a segment must be within these multiples of the reference car's (else its cut is off). */
const SEGMENT_RATIO_LOW = 0.75;
const SEGMENT_RATIO_HIGH = 1.35;
/** Segments shorter than this on the reference lap are not checked. */
const SEGMENT_CHECK_MIN_SECONDS = 0.3;
/** Search window around the expected place, as a share of the lap. */
const ALIGN_WINDOW = 0.06;

/** X/Y units per metre of a lap's trace (FastF1 positions are in tenths of a metre). */
function unitsPerMetre(tel: Telemetry): number {
  const steps: number[] = [];
  for (let i = 1; i < tel.x!.length; i++) steps.push(Math.hypot(tel.x![i] - tel.x![i - 1], tel.y![i] - tel.y![i - 1]));
  return median(steps) / tel.step;
}

/**
 * Lap clock of a car where it passes a boundary of the reference lap. Matched by position (nearest
 * point of its own trace to the reference point, projected onto the trace) because cars' lap
 * distances differ by tens of metres, which would be several tenths in a short fast corner.
 */
function timeAtBoundary(tel: Telemetry, ref: Telemetry, fraction: number): number {
  if (fraction <= 0.001) return tel.t[0];
  if (fraction >= 0.999) return tel.t[tel.t.length - 1];
  if (!tel.x || !tel.y || !ref.x || !ref.y) return timeAtFraction(tel, fraction);
  const k = fraction * (ref.x.length - 1);
  const k0 = Math.min(Math.floor(k), ref.x.length - 2);
  const px = ref.x[k0] + (k - k0) * (ref.x[k0 + 1] - ref.x[k0]);
  const py = ref.y[k0] + (k - k0) * (ref.y[k0 + 1] - ref.y[k0]);
  const n = tel.x.length;
  const centre = Math.round(fraction * (n - 1));
  const window = Math.round(ALIGN_WINDOW * n);
  let best = -1;
  let bestDistance = Infinity;
  for (let i = Math.max(0, centre - window); i <= Math.min(n - 1, centre + window); i++) {
    const d = Math.hypot(tel.x[i] - px, tel.y[i] - py);
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  }
  if (best < 0 || bestDistance > ALIGN_MAX_METRES * unitsPerMetre(tel)) return timeAtFraction(tel, fraction);
  // Project onto the neighbouring stretch of trace for a fractional index.
  let index = best;
  for (const j of [best - 1, best]) {
    if (j < 0 || j + 1 >= n) continue;
    const vx = tel.x[j + 1] - tel.x[j];
    const vy = tel.y[j + 1] - tel.y[j];
    const length2 = vx * vx + vy * vy;
    if (length2 === 0) continue;
    const u = ((px - tel.x[j]) * vx + (py - tel.y[j]) * vy) / length2;
    if (u >= 0 && u <= 1) {
      index = j + u;
      break;
    }
  }
  const i0 = Math.min(Math.floor(index), n - 2);
  return tel.t[i0] + (index - i0) * (tel.t[i0 + 1] - tel.t[i0]);
}

/** Seconds through each segment; by position match, or by lap fraction when byPosition is false. */
function segmentTimes(tel: Telemetry, ref: Telemetry, segments: Segment[], byPosition: boolean): number[] {
  const at = (f: number) => (byPosition ? timeAtBoundary(tel, ref, f) : timeAtFraction(tel, f));
  return segments.map((s) => at(s.to) - at(s.from));
}

/** Whether every segment of a car is within a plausible band of the reference car's time there. */
function plausible(times: number[], refTimes: number[]): boolean {
  return times.every((t, i) => Number.isFinite(t) && t >= 0 && (refTimes[i] < SEGMENT_CHECK_MIN_SECONDS || (t / refTimes[i] >= SEGMENT_RATIO_LOW && t / refTimes[i] <= SEGMENT_RATIO_HIGH)));
}

/** Segment times summed by type and scaled, or null when neither cut gives plausible times. */
function typeTimes(tel: Telemetry, ref: Telemetry, segments: Segment[], scale: number): Record<SegmentType, number> | null {
  const refTimes = segmentTimes(ref, ref, segments, false);
  let times = segmentTimes(tel, ref, segments, true);
  if (!plausible(times, refTimes)) times = segmentTimes(tel, ref, segments, false);
  if (!plausible(times, refTimes)) return null;
  const sums: Record<SegmentType, number> = { straight: 0, slow: 0, medium: 0, fast: 0 };
  segments.forEach((s, i) => (sums[s.type] += times[i] * scale));
  return sums;
}

// ---------- race model (fuel per lap + compound offset and wear, as fitWear) ----------

interface RaceModel {
  fuel: number;
  lines: Map<string, { intercept: number; slope: number }>;
}

function cleanRaceLaps(d: DriverLaps): number[] {
  const idx: number[] = [];
  for (let i = 0; i < d.lap.length; i++) {
    if (d.lap[i] < 2 || d.time[i] == null || d.trackStatus[i] !== "1" || d.pitIn[i] || d.pitOut[i] || d.deleted[i]) continue;
    if (d.tyreLife[i] == null || !d.compound[i] || d.compound[i] === "UNKNOWN") continue;
    idx.push(i);
  }
  const byCompound = new Map<string, number[]>();
  for (const i of idx) byCompound.set(d.compound[i]!, [...(byCompound.get(d.compound[i]!) ?? []), d.time[i]!]);
  const typical = new Map([...byCompound].map(([c, ts]) => [c, median(ts)]));
  return idx.filter((i) => d.time[i]! <= typical.get(d.compound[i]!)! * OUTLIER_SHARE);
}

function fitRace(file: SessionFile): RaceModel | null {
  const samples: { lap: number; compound: string; age: number; y: number }[] = [];
  for (const d of Object.values(file.drivers)) {
    const kept = cleanRaceLaps(d);
    if (!kept.length) continue;
    const centre = median(kept.map((i) => d.time[i]!));
    for (const i of kept) samples.push({ lap: d.lap[i], compound: d.compound[i]!, age: d.tyreLife[i]!, y: d.time[i]! - centre });
  }
  const compounds = [...new Set(samples.map((s) => s.compound))].filter((c) => samples.filter((s) => s.compound === c).length >= 30);
  const used = samples.filter((s) => compounds.includes(s.compound));
  if (!compounds.length) return null;
  const rows = used.map((s) => {
    const row = Array<number>(1 + 2 * compounds.length).fill(0);
    row[0] = s.lap;
    const k = compounds.indexOf(s.compound);
    row[1 + 2 * k] = 1;
    row[2 + 2 * k] = s.age;
    return row;
  });
  const solution = leastSquares(rows, used.map((s) => s.y));
  if (!solution) return null;
  const lines = new Map<string, { intercept: number; slope: number }>();
  compounds.forEach((c, k) => lines.set(c, { intercept: solution[1 + 2 * k], slope: solution[2 + 2 * k] }));
  return { fuel: solution[0], lines };
}

/** A race lap time brought to the race's reference: no fuel term, new tyre, compound offset removed. */
function correctedLapTime(model: RaceModel, d: DriverLaps, i: number): number | null {
  const line = d.compound[i] ? model.lines.get(d.compound[i]!) : undefined;
  if (!line || d.time[i] == null || d.tyreLife[i] == null) return null;
  return d.time[i]! - model.fuel * d.lap[i] - line.intercept - line.slope * d.tyreLife[i]!;
}

// ---------- one session ----------

function analyseSession(file: SessionFile, geo: Map<string, [number, number][]>): SessionResult | null {
  const isRace = file.session === "Race";
  const lapTimeOf = (code: string, lap: number) => {
    const d = file.drivers[code];
    const i = d?.lap.indexOf(lap) ?? -1;
    return i >= 0 ? d.time[i] : null;
  };
  const withTel = Object.keys(file.fastest).filter((code) => lapTimeOf(code, file.fastest[code].lap) != null);
  if (!withTel.length) return null;
  const ref = withTel
    .filter((code) => file.fastest[code].x)
    .sort((a, b) => lapTimeOf(a, file.fastest[a].lap)! - lapTimeOf(b, file.fastest[b].lap)!)[0]
    ?? withTel[0];
  const refTel = file.fastest[ref];
  const segments = buildSegments(file, refTel);
  const conditions = sessionConditions(file);
  const model = isRace ? fitRace(file) : null;

  // Each car's lap, corrected in the race; then per team the fastest car whose segment cut checks out.
  const candidates: { team: string; code: string; time: number; scale: number }[] = [];
  for (const code of withTel) {
    const d = file.drivers[code];
    const tel = file.fastest[code];
    const i = d.lap.indexOf(tel.lap);
    let time = d.time[i]!;
    let scale = 1;
    if (isRace) {
      if (d.trackStatus[i] !== "1" || !model) continue;
      const corrected = correctedLapTime(model, d, i);
      if (corrected == null) continue;
      // Corrected to a common reference; the lap time's shift is spread over the lap in proportion.
      scale = corrected / time;
      time = corrected;
    }
    candidates.push({ team: d.team, code, time, scale });
  }
  candidates.sort((a, b) => a.time - b.time);
  const teams: TeamResult[] = [];
  const rejectedCars: string[] = [];
  for (const car of candidates) {
    if (teams.some((t) => t.team === car.team)) continue;
    const times = typeTimes(file.fastest[car.code], refTel, segments, car.scale);
    const sumError = times ? car.time - TYPES.reduce((sum, t) => sum + times[t], 0) : NaN;
    if (!times || !(Math.abs(sumError) <= MAX_SUM_ERROR_SECONDS)) {
      rejectedCars.push(car.code);
      continue;
    }
    teams.push({ team: car.team, car: car.code, times, trap: speedTrap(file, car.team, isRace), sumError });
  }
  const medianTimes = Object.fromEntries(TYPES.map((t) => [t, median(teams.map((r) => r.times[t]))])) as Record<SegmentType, number>;
  const score = new Map(teams.map((r) => [r.team, Object.fromEntries(TYPES.map((t) => [t, medianTimes[t] >= MIN_TYPE_SECONDS ? 100 * (r.times[t] / medianTimes[t] - 1) : NaN])) as Record<SegmentType, number>]));
  const traps = present(teams.map((r) => r.trap));
  const trapMedian = traps.length ? median(traps) : null;
  const trapGap = new Map(teams.filter((r) => r.trap != null && trapMedian != null).map((r) => [r.team, r.trap! - trapMedian!]));

  let racePace: Map<string, number> | null = null;
  if (isRace && model) {
    const perTeam = new Map<string, number[]>();
    for (const d of Object.values(file.drivers)) {
      for (const i of cleanRaceLaps(d)) {
        const c = correctedLapTime(model, d, i);
        if (c != null) perTeam.set(d.team, [...(perTeam.get(d.team) ?? []), c]);
      }
    }
    const teamMedian = new Map([...perTeam].filter(([, xs]) => xs.length >= 10).map(([team, xs]) => [team, median(xs)]));
    const field = median([...teamMedian.values()]);
    racePace = new Map([...teamMedian].map(([team, value]) => [team, value - field]));
  }

  // Orientation and wind on the straights.
  let geoFit: GeoFit | null = null;
  let wind: SessionResult["headwind"] = null;
  const outline = geo.get(GEO_IDS[file.circuitId]);
  if (outline && refTel.x && refTel.y) {
    const xy = refTel.x.map((x, i) => [x, refTel.y![i]] as [number, number]);
    geoFit = fitOutline(xy, outline);
    const straights = segments.filter((s) => s.type === "straight");
    if (file.weather && straights.length) {
      const main = straights.reduce((a, b) => (b.metres > a.metres ? b : a));
      const mainBearing = bearingOf(geoFit, main.dx, main.dy);
      const comps = straights.map((s) => ({ w: headwind(file.weather!, bearingOf(geoFit!, s.dx, s.dy)), m: s.metres }));
      const valid = comps.filter((c) => c.w != null);
      const totalMetres = valid.reduce((s, c) => s + c.m, 0);
      const straightSpeed = mean(straights.map((s) => {
        const time = timeAtFraction(refTel, s.to) - timeAtFraction(refTel, s.from);
        return s.metres / time;
      }));
      wind = {
        main: headwind(file.weather, mainBearing),
        mainBearing,
        weighted: valid.length ? valid.reduce((s, c) => s + c.w! * c.m, 0) / totalMetres : null,
        straightSpeed,
      };
    }
  }
  return {
    file,
    label: `R${String(file.round).padStart(2, "0")} ${file.event.replace(" Grand Prix", "").replace(" in Malaysia", " (Sepang)")}`,
    segments,
    conditions,
    teams,
    score,
    trapGap,
    medianTimes,
    racePace,
    fuelPerLap: model?.fuel ?? null,
    wearFitted: model ? [...model.lines.keys()] : [],
    missingTelemetry: Object.keys(file.drivers).filter((code) => !file.fastest[code]),
    rejectedCars,
    headwind: wind,
    geoFit,
  };
}

/** Median speed-trap reading: qualifying push laps, or clean green race laps. */
function speedTrap(file: SessionFile, team: string, isRace: boolean): number | null {
  const readings: number[] = [];
  const cars = Object.values(file.drivers).filter((d) => d.team === team);
  const best = Math.min(...cars.flatMap((d) => present(d.time.map((t, i) => (d.deleted[i] ? null : t)))));
  for (const d of cars) {
    const laps = isRace ? cleanRaceLaps(d) : d.lap.map((_, i) => i).filter((i) => d.time[i] != null && !d.deleted[i] && d.time[i]! <= best * PUSH_LAP_SHARE);
    for (const i of laps) if (d.speedST[i] != null) readings.push(d.speedST[i]!);
  }
  return readings.length ? median(readings) : null;
}

// ---------- report ----------

function readSessions(): SessionFile[] {
  return readdirSync(DATA_DIR)
    .filter((f) => /^2026-round-\d\d-[QR]\.json$/.test(f))
    .sort()
    .map((f) => JSON.parse(readFileSync(`${DATA_DIR}/${f}`, "utf8")) as SessionFile)
    .filter((session) => keepRound(2026, session.round));
}

function readGeo(): Map<string, [number, number][]> {
  const json = JSON.parse(readFileSync(`${DATA_DIR}/circuits.geojson`, "utf8")) as { features: { properties: { id: string }; geometry: { coordinates: [number, number][] } }[] };
  return new Map(json.features.map((f) => [f.properties.id, f.geometry.coordinates]));
}

function trackBand(c: Conditions): string {
  if (c.trackTemp == null) return "n/a";
  if (c.trackTemp < TRACK_WARM_C) return `cool (< ${TRACK_WARM_C} °C)`;
  if (c.trackTemp < TRACK_HOT_C) return `warm (${TRACK_WARM_C}-${TRACK_HOT_C} °C)`;
  return `hot (≥ ${TRACK_HOT_C} °C)`;
}
function densityBand(c: Conditions): string {
  if (c.density == null) return "n/a";
  if (c.density < DENSITY_NORMAL) return `thin (< ${DENSITY_NORMAL})`;
  if (c.density < DENSITY_DENSE) return `normal (${DENSITY_NORMAL}-${DENSITY_DENSE})`;
  return `dense (≥ ${DENSITY_DENSE})`;
}

function teamTable(results: SessionResult[], teams: string[], extra?: (team: string) => string[], extraHeads: string[] = []): string[] {
  const lines = [`| Team | Engine | ${TYPES.map((t) => TYPE_LABEL[t] + " %").join(" | ")} | Speed trap vs median, km/h | Sessions |${extraHeads.map((h) => ` ${h} |`).join("")}`];
  lines.push(`|---|---|${TYPES.map(() => "---:").join("|")}|---:|---:|${extraHeads.map(() => "---:|").join("")}`);
  for (const team of teams) {
    const mine = results.filter((r) => r.score.has(team));
    const cells = TYPES.map((t) => {
      const xs = mine.map((r) => r.score.get(team)![t]).filter(Number.isFinite);
      return xs.length ? fmt(mean(xs), 2, true) : "n/a";
    });
    const traps = present(mine.map((r) => r.trapGap.get(team)));
    lines.push(`| ${team} | ${ENGINE_GROUPS[team] ?? "n/a"} | ${cells.join(" | ")} | ${traps.length ? fmt(mean(traps), 1, true) : "n/a"} | ${mine.length} |${(extra?.(team) ?? []).map((c) => ` ${c} |`).join("")}`);
  }
  return lines;
}

/** Exact permutation p-value (two-sided) for a difference in means between a group and the rest. */
function permutationP(values: number[], inGroup: boolean[]): number {
  if (values.some((v) => !Number.isFinite(v))) return NaN;
  const k = inGroup.filter(Boolean).length;
  const observed = Math.abs(mean(values.filter((_, i) => inGroup[i])) - mean(values.filter((_, i) => !inGroup[i])));
  let total = 0;
  let extreme = 0;
  const n = values.length;
  const pick = (start: number, chosen: number[]) => {
    if (chosen.length === k) {
      const set = new Set(chosen);
      const diff = Math.abs(mean(chosen.map((i) => values[i])) - mean(values.filter((_, i) => !set.has(i))));
      total++;
      if (diff >= observed - 1e-12) extreme++;
      return;
    }
    for (let i = start; i < n; i++) pick(i + 1, [...chosen, i]);
  };
  pick(0, []);
  return extreme / total;
}

function main(): void {
  const started = Date.now();
  const geo = readGeo();
  const results = present(readSessions().map((file) => analyseSession(file, geo)));
  const quali = results.filter((r) => r.file.session === "Qualifying");
  const races = results.filter((r) => r.file.session === "Race");
  const dryQuali = quali.filter((r) => !r.conditions.wet);
  const teams = [...new Set(results.flatMap((r) => r.teams.map((t) => t.team)))].sort((a, b) => GROUP_ORDER.indexOf(ENGINE_GROUPS[a]) - GROUP_ORDER.indexOf(ENGINE_GROUPS[b]) || a.localeCompare(b));
  const unmapped = teams.filter((t) => !ENGINE_GROUPS[t]);
  const out: string[] = [];
  const push = (...lines: string[]) => out.push(...lines);

  // ---- Engine comparison (dry qualifying) ----
  // Pooled regression of straight gap on corner gap (all corner types, time-weighted) across team-sessions.
  const cornerGap = (r: SessionResult, team: string) => {
    const t = r.teams.find((x) => x.team === team)!;
    const own = CORNER_TYPES.reduce((s, k) => s + t.times[k], 0);
    const field = CORNER_TYPES.reduce((s, k) => s + r.medianTimes[k], 0);
    return 100 * (own / field - 1);
  };
  const rowsQ = dryQuali.flatMap((r) => r.teams.map((t) => ({ r, team: t.team, straight: r.score.get(t.team)!.straight, corner: cornerGap(r, t.team), trap: r.trapGap.get(t.team) ?? null })));
  const fitStraight = leastSquares(rowsQ.map((x) => [1, x.corner]), rowsQ.map((x) => x.straight))!;
  const trapRows = rowsQ.filter((x) => x.trap != null);
  const fitTrap = leastSquares(trapRows.map((x) => [1, x.corner]), trapRows.map((x) => x.trap!))!;
  const teamStats = teams.map((team) => {
    const mine = rowsQ.filter((x) => x.team === team);
    const traps = mine.filter((x) => x.trap != null);
    return {
      team,
      group: ENGINE_GROUPS[team],
      n: mine.length,
      straight: mean(mine.map((x) => x.straight)),
      corner: mean(mine.map((x) => x.corner)),
      trap: traps.length ? mean(traps.map((x) => x.trap!)) : NaN,
      adjStraight: mean(mine.map((x) => x.straight - fitStraight[1] * x.corner)),
      adjTrap: traps.length ? mean(traps.map((x) => x.trap! - fitTrap[1] * x.corner)) : NaN,
    };
  });
  const isMerc = teamStats.map((t) => t.group === "Mercedes");
  const compare = (key: "straight" | "adjStraight" | "trap" | "adjTrap") => {
    const values = teamStats.map((t) => t[key]);
    const merc = values.filter((_, i) => isMerc[i]);
    const rest = values.filter((_, i) => !isMerc[i]);
    const pooled = Math.sqrt(((merc.length - 1) * sd(merc) ** 2 + (rest.length - 1) * sd(rest) ** 2) / (merc.length + rest.length - 2));
    return { merc: mean(merc), rest: mean(rest), diff: mean(merc) - mean(rest), d: (mean(merc) - mean(rest)) / pooled, p: permutationP(values, isMerc), mercRange: [Math.min(...merc), Math.max(...merc)], restRange: [Math.min(...rest), Math.max(...rest)] };
  };
  const withoutAston = (key: "adjStraight" | "adjTrap") => {
    const keep = teamStats.map((t) => t.team !== "Aston Martin");
    const values = teamStats.map((t) => t[key]).filter((_, i) => keep[i]);
    const merc = isMerc.filter((_, i) => keep[i]);
    return { diff: mean(values.filter((_, i) => merc[i])) - mean(values.filter((_, i) => !merc[i])), p: permutationP(values, merc) };
  };
  const noAstonStraight = withoutAston("adjStraight");
  const noAstonTrap = withoutAston("adjTrap");
  const cStraight = compare("straight");
  const cAdj = compare("adjStraight");
  const cTrap = compare("trap");
  const cAdjTrap = compare("adjTrap");
  const medianStraightTime = median(dryQuali.map((r) => r.medianTimes.straight));
  // Race check: race fastest laps (fuel and tyre corrected), dry races.
  const dryRaces = races.filter((r) => !r.conditions.wet);
  const raceRows = dryRaces.flatMap((r) => r.teams.map((t) => ({ team: t.team, straight: r.score.get(t.team)!.straight, trap: r.trapGap.get(t.team) ?? null })));
  const raceTeam = teams.map((team) => ({
    team,
    straight: mean(raceRows.filter((x) => x.team === team).map((x) => x.straight).filter(Number.isFinite)),
    trap: mean(present(raceRows.filter((x) => x.team === team).map((x) => x.trap))),
  }));
  const raceMerc = { straight: permutationP(raceTeam.map((t) => t.straight), isMerc), trap: permutationP(raceTeam.map((t) => t.trap), isMerc) };
  const raceDiff = (key: "straight" | "trap") => mean(raceTeam.filter((_, i) => isMerc[i]).map((t) => t[key])) - mean(raceTeam.filter((_, i) => !isMerc[i]).map((t) => t[key]));

  const mercFaster = cAdj.diff < 0 && cAdj.p < 0.05;
  const verdict = mercFaster
    ? `Supported: after allowing for downforce choice, Mercedes-engined teams were ${fmt(-cAdj.diff, 2)} % quicker on the straights in dry qualifying (about ${fmt((-cAdj.diff / 100) * medianStraightTime, 3)} s a lap; Cohen's d ${fmt(cAdj.d, 2)}, permutation p ${fmt(cAdj.p, 3)}).`
    : `${cAdj.diff < 0 ? "Leans Mercedes' way but not \"much faster\", and not distinguishable from team-to-team spread" : "Not supported"}: after allowing for downforce choice, Mercedes-engined teams were ${cAdj.diff < 0 ? fmt(-cAdj.diff, 2) + " % quicker" : fmt(cAdj.diff, 2) + " % slower"} on the straights in dry qualifying (about ${fmt((Math.abs(cAdj.diff) / 100) * medianStraightTime, 3)} s a lap; Cohen's d ${fmt(cAdj.d, 2)}, permutation p ${fmt(cAdj.p, 3)}, 4 v 7 teams), and their speed traps were ${fmt(cAdjTrap.diff, 1, true)} km/h vs the rest (p ${fmt(cAdjTrap.p, 3)}).`;

  // ---- Downforce trade-off slopes (within team, dry qualifying) ----
  // The speed trap is the straight-line measure: it is read by a separate timing loop, so an error in
  // where a segment is cut can't move time between straights and corners and fake a trade-off.
  const withinTeamSlope = (type: SegmentType) => {
    const pairs = dryQuali.flatMap((r) => [...r.score].map(([team, s]) => ({ team, x: r.trapGap.get(team), y: s[type] })))
      .filter((p): p is { team: string; x: number; y: number } => p.x != null && Number.isFinite(p.y));
    const centre = new Map(teams.map((team) => {
      const mine = pairs.filter((p) => p.team === team);
      return [team, { x: mean(mine.map((p) => p.x)), y: mean(mine.map((p) => p.y)) }];
    }));
    return slopeThroughOrigin(pairs.map((p) => p.x - centre.get(p.team)!.x), pairs.map((p) => p.y - centre.get(p.team)!.y));
  };
  const beta = Object.fromEntries(TYPES.map((t) => [t, withinTeamSlope(t)])) as Record<SegmentType, { slope: number; r2: number; n: number }>;
  // % of corner time lost per km/h of speed trap gained (a negative slope would mean no trade-off), and
  // % of straight time won per km/h.
  const gain = Object.fromEntries(CORNER_TYPES.map((t) => [t, Math.max(0, beta[t].slope)])) as Record<string, number>;
  const straightCost = Math.max(0, -beta.straight.slope);

  // ---- Per-track downforce demand ----
  // Per track: dry qualifying, else the dry race; a track with neither gets n/a (wet speeds shift every corner type).
  const demandSessions = quali.map((q) => (!q.conditions.wet ? q : races.find((r) => r.file.round === q.file.round && !r.conditions.wet) ?? null));
  const wetTracks = quali.filter((_, i) => demandSessions[i] === null).map((q) => q.label);
  const tracks = present(demandSessions).map((r) => {
    const total = TYPES.reduce((s, t) => s + r.medianTimes[t], 0);
    const share = Object.fromEntries(TYPES.map((t) => [t, r.medianTimes[t] / total])) as Record<SegmentType, number>;
    const head = r.headwind?.weighted ?? 0;
    const v = r.headwind?.straightSpeed ?? null;
    const dragFactor = v ? ((v + head) / v) ** 2 : 1;
    const densityFactor = r.conditions.density ? RHO_REFERENCE / r.conditions.density : 1;
    const cornerBenefit = CORNER_TYPES.reduce((s, t) => s + share[t] * gain[t], 0);
    const raw = (densityFactor * cornerBenefit) / (share.straight * straightCost * dragFactor);
    const rawEqual = (densityFactor * (1 - share.straight)) / (share.straight * dragFactor);
    return { r, share, raw, rawEqual, dragFactor, densityFactor, cornerBenefit };
  });
  const rawValues = tracks.map((t) => t.raw).filter(Number.isFinite);
  const lo = Math.min(...rawValues);
  const hi = Math.max(...rawValues);
  const loEqual = Math.min(...tracks.map((t) => t.rawEqual));
  const hiEqual = Math.max(...tracks.map((t) => t.rawEqual));
  const scored = tracks.map((t) => ({ ...t, score: hi > lo ? (100 * (t.raw - lo)) / (hi - lo) : NaN, equal: (100 * (t.rawEqual - loEqual)) / (hiEqual - loEqual) }));
  const rank = (xs: number[]) => xs.map((x) => xs.filter((y) => y > x).length + 1);
  const rankFitted = rank(scored.map((t) => t.score));
  const rankEqual = rank(scored.map((t) => t.equal));
  const nTracks = scored.length;
  const spearman = 1 - (6 * rankFitted.reduce((sum, r, i) => sum + (r - rankEqual[i]) ** 2, 0)) / (nTracks * (nTracks ** 2 - 1));
  const ranked = [...scored].sort((a, b) => b.score - a.score);
  // Check: does the score line up with the setups teams actually ran? Field median speed-trap speed vs score.

  // ---- Write ----
  push(
    "# 2026 team pace report: straights, corners, conditions and downforce",
    "",
    `Generated by \`npm run team-pace\` (scripts/team_pace.ts) from \`npm run data:pace\` (scripts/export_pace.py) on ${new Date().toISOString().slice(0, 10)}. Every number below comes from that run; n/a means the data was missing. Session data stays local (.data-cache/pace, git-ignored). ${roundsNote()}`,
    "",
    "## Verdict on the Mercedes claim",
    "",
    `- **${verdict}**`,
    `- Raw (no downforce allowance): straights ${fmt(cStraight.diff, 2, true)} % (p ${fmt(cStraight.p, 3)}), speed trap ${fmt(cTrap.diff, 1, true)} km/h (p ${fmt(cTrap.p, 3)}). Negative % = quicker.`,
    `- Without Aston Martin (the slowest car on the straights, Honda's only team): adjusted straights ${fmt(noAstonStraight.diff, 2, true)} % (p ${fmt(noAstonStraight.p, 3)}), adjusted speed trap ${fmt(noAstonTrap.diff, 1, true)} km/h (p ${fmt(noAstonTrap.p, 3)}), 4 v 6 teams.`,
    `- Race check (dry races, fastest laps fuel- and tyre-corrected): straights ${fmt(raceDiff("straight"), 2, true)} % (p ${fmt(raceMerc.straight, 3)}), clean-lap speed trap ${fmt(raceDiff("trap"), 1, true)} km/h (p ${fmt(raceMerc.trap, 3)}).`,
    "",
    "## Method",
    "",
    `- **Data:** 2026 rounds ${[...new Set(results.map((r) => r.file.round))].sort((a, b) => a - b).join(", ")}, Qualifying and Race, from TracingInsights/2026 (FastF1's own output per session: laps, speed traps, sectors, tyres, track status, weather, circuit_info corners and rotation, and each driver's fastest-lap car telemetry resampled every 10 m). FastF1 itself could not be used: its local qualifying cache has no car telemetry and F1's live timing feed now asks for an F1 TV login, which is not used.`,
    `- **Segments** (per session, from the fastest lap): straights = full throttle ≥ ${STRAIGHT_THROTTLE} % for ≥ ${STRAIGHT_MIN_METRES} m; everything else is corners, split at the midpoints between circuit_info corner apexes and typed by minimum speed: slow < ${SLOW_BELOW_KMH} km/h, medium ${SLOW_BELOW_KMH}-${FAST_ABOVE_KMH}, fast > ${FAST_ABOVE_KMH}. Every car is cut at the same places: each boundary is matched by position (nearest point of the car's own X/Y trace), because lap distances differ by tens of metres between cars; if a car's segment times fall outside ${SEGMENT_RATIO_LOW}-${SEGMENT_RATIO_HIGH}× the reference car's, lap fraction is used instead, and a car whose segments still don't check out or don't add up to its lap within ${MAX_SUM_ERROR_SECONDS} s is dropped (the team's other car is used). Segment types with under ${MIN_TYPE_SECONDS} s of field-median time in a session are not scored.`,
    "- **Team score:** time through each segment type for the team's best car, as % vs the field median of the teams (negative = faster).",
    "  - Qualifying: the team's fastest car (its best lap of the whole session, any part of Q1-Q3).",
    `  - Race: each car's fastest lap if run under green, corrected to a common reference with a model fitted on clean green laps (lap ≥ 2, track status 1, no pit in/out, not deleted, within ${OUTLIER_SHARE}× the driver's median on that compound): lap time = one fuel term per lap + per-compound offset + per-compound tyre-age slope (as \`fitWear\` in src/strategySim.ts). The correction is spread over the lap in proportion to time. Team race pace (s/lap) = median of the team's corrected clean laps vs the median team.`,
    `  - Speed trap: median SpeedST over qualifying push laps (within ${PUSH_LAP_SHARE}× the team's best) or clean green race laps, minus the field median.`,
    `- **Conditions:** wet = ≥ ${WET_LAP_SHARE * 100} % of timed laps on intermediates or wets; track temperature band from the session mean; air density ρ = p_d/(R_d·T) + p_v/(R_v·T) with p_v = RH × e_s(T) and e_s from Tetens/Magnus (6.1078·10^(7.5T/(T+237.3)) hPa), R_d = ${R_DRY}, R_v = ${R_VAPOUR} J/(kg·K), averaged over the session's weather samples.`,
    "- **Altitude:** derived from the mean station pressure with the ISA barometric formula h = 44330.8·(1 − (p/1013.25)^0.190263); not looked up, so weather systems move it by roughly ±100 m.",
    "- **Orientation:** the fastest lap's X/Y outline is fitted (rotation, scale, mirror, start point) onto the circuit's latitude/longitude outline (bacinger/f1-circuits, MIT), so each straight's heading becomes a compass bearing. The circuit_info rotation is a map-display angle, not a compass bearing, so it is shown for comparison only. Wind direction is where the wind comes FROM (TracingInsights data reference, FastF1's convention); headwind = WindSpeed·cos(WindDirection − heading), averaged over the session's samples.",
    `- **Engine groups (assumption to check):** Mercedes = Mercedes, McLaren, Williams, Alpine; Ferrari = Ferrari, Haas, Cadillac; Red Bull Ford = Red Bull Racing, Racing Bulls; Honda = Aston Martin; Audi = Audi.${unmapped.length ? ` Unmapped team names: ${unmapped.join(", ")}.` : ""}`,
    "- **Engine test:** dry qualifying only. Straight time and speed trap are regressed on the team's corner time gap across all team-sessions; the corner slope is removed (so a low-drag setup that loses corner time is not counted as engine power). Then Mercedes-engined teams (4) v the rest (7): mean difference, Cohen's d on team means, exact permutation p over all 330 ways to pick 4 of 11 teams.",
    "- **Caveats:** in 2026, speed traps and straight times also reflect energy deployment (ERS harvesting and clipping) and active aero (straight mode), not only engine power; straight time also carries the exit speed of the corner before it. Qualifying best laps may come from different parts of Q1-Q3 (track evolution).",
    "",
  );

  push("## Team × segment type", "", `### Dry qualifying (${dryQuali.length} sessions)`, "", ...teamTable(dryQuali, teams), "");
  push(
    `### Races, fastest green lap corrected (${races.length} sessions)`,
    "",
    ...teamTable(races, teams, (team) => {
      const xs = present(races.map((r) => r.racePace?.get(team)));
      return [xs.length ? fmt(mean(xs), 3, true) : "n/a"];
    }, ["Race pace vs median team, s/lap"]),
    "",
  );

  push("## By conditions", "", "Qualifying and race sessions pooled; percent vs field median per segment type (negative = faster).", "");
  const groupings: [string, (r: SessionResult) => string][] = [
    ["Dry or wet", (r) => (r.conditions.wet ? "wet" : "dry")],
    ["Track temperature", (r) => trackBand(r.conditions)],
    ["Air density, kg/m³", (r) => densityBand(r.conditions)],
  ];
  for (const [title, key] of groupings) {
    const bands = [...new Set(results.map(key))].sort();
    push(`### ${title}`, "");
    for (const band of bands) {
      const subset = results.filter((r) => key(r) === band);
      push(`**${band}** (${subset.length} sessions: ${subset.map((r) => `${r.label} ${r.file.session[0]}`).join(", ")})`, "", ...teamTable(subset, teams), "");
    }
  }

  push(
    "## Engine group verdict",
    "",
    `Dry qualifying, ${dryQuali.length} sessions. Straights % and speed trap vs field median; "adjusted" removes the corner-time slope (straights: ${fmt(fitStraight[1], 3)} % per 1 % corner gap; speed trap: ${fmt(fitTrap[1], 2)} km/h per 1 % corner gap).`,
    "",
    "| Team | Engine | Sessions | Corners % | Straights % | Adjusted straights % | Speed trap km/h | Adjusted speed trap km/h |",
    "|---|---|---:|---:|---:|---:|---:|---:|",
    ...teamStats.map((t) => `| ${t.team} | ${t.group} | ${t.n} | ${fmt(t.corner, 2, true)} | ${fmt(t.straight, 2, true)} | ${fmt(t.adjStraight, 2, true)} | ${fmt(t.trap, 1, true)} | ${fmt(t.adjTrap, 1, true)} |`),
    "",
    "| Engine group | Teams | Straights % (team range) | Adjusted straights % (team range) | Speed trap km/h (team range) | Adjusted speed trap km/h |",
    "|---|---:|---:|---:|---:|---:|",
    ...GROUP_ORDER.map((g) => {
      const ts = teamStats.filter((t) => t.group === g);
      const cell = (key: "straight" | "adjStraight" | "trap" | "adjTrap", d: number) => {
        const xs = ts.map((t) => t[key]).filter(Number.isFinite);
        return xs.length ? `${fmt(mean(xs), d, true)} (${fmt(Math.min(...xs), d, true)} to ${fmt(Math.max(...xs), d, true)})` : "n/a";
      };
      return `| ${g} | ${ts.length} | ${cell("straight", 2)} | ${cell("adjStraight", 2)} | ${cell("trap", 1)} | ${fmt(mean(ts.map((t) => t.adjTrap).filter(Number.isFinite)), 1, true)} |`;
    }),
    "",
    "| Mercedes engines v the rest | Difference | Cohen's d | Permutation p |",
    "|---|---:|---:|---:|",
    `| Straights % (raw) | ${fmt(cStraight.diff, 2, true)} | ${fmt(cStraight.d, 2)} | ${fmt(cStraight.p, 3)} |`,
    `| Straights % (adjusted for corners) | ${fmt(cAdj.diff, 2, true)} | ${fmt(cAdj.d, 2)} | ${fmt(cAdj.p, 3)} |`,
    `| Speed trap km/h (raw) | ${fmt(cTrap.diff, 1, true)} | ${fmt(cTrap.d, 2)} | ${fmt(cTrap.p, 3)} |`,
    `| Speed trap km/h (adjusted for corners) | ${fmt(cAdjTrap.diff, 1, true)} | ${fmt(cAdjTrap.d, 2)} | ${fmt(cAdjTrap.p, 3)} |`,
    "",
    `Median straight time per lap in dry qualifying: ${fmt(medianStraightTime, 2)} s, so 0.1 % on the straights is about ${fmt(medianStraightTime / 1000, 3)} s a lap.`,
    "",
  );

  push(
    "## Downforce demand per track",
    "",
    "Weights come from the data: within each team (team means removed), how a session's segment-type gap moves with its speed-trap gap, across dry qualifying. The speed trap is the straight-line measure because a separate timing loop reads it, so a misplaced segment boundary can't move time between straights and corners and fake a trade-off. A positive corner slope is the setup trade-off: a team that trims wing for more trap speed loses time in that corner type.",
    "",
    "| Segment type | Slope (% per km/h of speed trap) | R² | Team-sessions | Weight used |",
    "|---|---:|---:|---:|---:|",
    ...CORNER_TYPES.map((t) => `| ${TYPE_LABEL[t]} | ${fmt(beta[t].slope, 3, true)} | ${fmt(beta[t].r2, 3)} | ${beta[t].n} | ${fmt(gain[t], 3)} (= max(0, slope)) |`),
    `| Straights | ${fmt(beta.straight.slope, 3, true)} | ${fmt(beta.straight.r2, 3)} | ${beta.straight.n} | ${fmt(straightCost, 3)} (= max(0, −slope)) |`,
    "",
    "Formula (per track):",
    "",
    "- raw = (ρ_ref / ρ) × Σ_corner types (share_type × weight_type) / (share_straights × weight_straights × ((v + w) / v)²)",
    "- share = the field-median time in each segment type over the lap; ρ_ref = 1.225 kg/m³; v = mean speed on the straights (m/s, fastest lap); w = length-weighted headwind on the straights (m/s).",
    "- Why these terms: the numerator is the lap time a km/h of trap speed costs in the corners (fitted trade-off × how much of the lap is each corner type); the denominator is the lap time that km/h wins on the straights, scaled by drag ∝ airspeed² for the wind; ρ_ref/ρ because downforce ∝ ρ, so thin air needs more wing for the same grip (physics assumption, not fitted).",
    "- score = 100 × (raw − min) / (max − min) across the season's tracks; higher = more downforce pays.",
    "",
    `Session used: dry qualifying, or the dry race where qualifying was wet. No dry session (score n/a): ${wetTracks.join(", ") || "none"}.`,
    "",
    `Robustness: the fitted slopes explain almost none of the variation (R² ≤ ${fmt(Math.max(...TYPES.map((t) => beta[t].r2)), 3)}), so the weights are weak evidence. "Equal-weight score" gives every corner type weight 1 (raw = (ρ_ref/ρ) × corner share / (straight share × wind factor)); Spearman rank correlation with the fitted score: ${fmt(spearman, 2)}.`,
    "",
    "| Track | Session | Score | Equal-weight score | Straights share | Slow share | Medium share | Fast share | ρ kg/m³ | Mean pressure hPa | Implied altitude m (derived) | Main straight bearing ° | Main straight headwind m/s | Straights headwind m/s | Outline fit RMS m (mirrored?) | circuit_info rotation ° |",
    "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...ranked.map((t) => `| ${t.r.label} | ${t.r.file.session} | ${fmt(t.score, 0)} | ${fmt(t.equal, 0)} | ${fmt(t.share.straight * 100, 1)} % | ${fmt(t.share.slow * 100, 1)} % | ${fmt(t.share.medium * 100, 1)} % | ${fmt(t.share.fast * 100, 1)} % | ${fmt(t.r.conditions.density, 3)} | ${fmt(t.r.conditions.pressure, 1)} | ${fmt(t.r.conditions.altitude, 0)} | ${fmt(t.r.headwind?.mainBearing, 0)} | ${fmt(t.r.headwind?.main, 2, true)} | ${fmt(t.r.headwind?.weighted, 2, true)} | ${fmt(t.r.geoFit?.rmsMetres, 0)}${t.r.geoFit?.mirrored ? " (mirrored)" : ""} | ${t.r.file.rotation ?? "n/a"} |`),
    ...wetTracks.map((label) => `| ${label} | none dry | n/a |${" n/a |".repeat(13)}`),
    "",
  );

  // What teams ran: speed-trap rank v corner-time rank per track (qualifying).
  push(
    "## What each team ran: low drag v high downforce",
    "",
    `Per qualifying session: speed-trap rank minus corner-time rank (1 = best). Strongly negative = better trap than corners = low drag; strongly positive = high downforce. Labels at ±${SETUP_RANK_GAP} places: L = low drag, H = high downforce.`,
    "",
    `| Track | ${teams.join(" | ")} |`,
    `|---|${teams.map(() => "---:").join("|")}|`,
  );
  for (const r of quali) {
    const trapRank = new Map([...r.trapGap].sort((a, b) => b[1] - a[1]).map(([team], i) => [team, i + 1]));
    const cornerRank = new Map(r.teams.map((t) => [t.team, cornerGap(r, t.team)] as [string, number]).sort((a, b) => a[1] - b[1]).map(([team], i) => [team, i + 1]));
    const cells = teams.map((team) => {
      const a = trapRank.get(team);
      const b = cornerRank.get(team);
      if (a == null || b == null) return "n/a";
      const d = a - b;
      return `${d > 0 ? "+" : ""}${d}${d <= -SETUP_RANK_GAP ? " L" : d >= SETUP_RANK_GAP ? " H" : ""}`;
    });
    push(`| ${r.label} | ${cells.join(" | ")} |`);
  }
  push("");

  push(
    "## Sessions, conditions and data gaps",
    "",
    "| Session | Wet | Rain reported | Track °C | Air °C | Humidity % | ρ kg/m³ | Straights | Slow / medium / fast corners | Fuel s/lap | Wear fitted | Max lap − Σ segments, s | Cars dropped (segments ≠ lap) | No telemetry |",
    "|---|---|---|---:|---:|---:|---:|---:|---|---:|---|---:|---|---|",
    ...results.map((r) => {
      const count = (t: SegmentType) => r.segments.filter((s) => s.type === t).length;
      return `| ${r.label} ${r.file.session} | ${r.conditions.wet ? "yes" : "no"} | ${r.conditions.rainReported ? "yes" : "no"} | ${fmt(r.conditions.trackTemp, 1)} | ${fmt(r.conditions.airTemp, 1)} | ${fmt(r.conditions.humidity, 0)} | ${fmt(r.conditions.density, 3)} | ${count("straight")} | ${count("slow")} / ${count("medium")} / ${count("fast")} | ${r.file.session === "Race" ? fmt(r.fuelPerLap, 3, true) : "-"} | ${r.file.session === "Race" ? r.wearFitted.join(", ") || "n/a" : "-"} | ${fmt(Math.max(...r.teams.map((t) => Math.abs(t.sumError))), 3)} | ${r.rejectedCars.join(", ") || "none"} | ${r.missingTelemetry.join(", ") || "none"} |`;
    }),
    "",
    "### Corner types by track (qualifying reference lap)",
    "",
    "| Track | Slow | Medium | Fast |",
    "|---|---|---|---|",
    ...quali.map((r) => {
      const names = (t: SegmentType) => r.segments.filter((s) => s.type === t).map((s) => s.name).join(", ") || "none";
      return `| ${r.label} | ${names("slow")} | ${names("medium")} | ${names("fast")} |`;
    }),
    "",
  );
  writeFileSync(REPORT, out.join("\n"));
  console.log(`${results.length} sessions (${quali.length} qualifying, ${races.length} races) in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  console.log(`Mercedes claim: ${verdict}`);
  console.log(`Top demand: ${ranked.slice(0, 3).map((t) => `${t.r.label} ${fmt(t.score, 0)}`).join(", ")}; lowest: ${ranked.slice(-3).map((t) => `${t.r.label} ${fmt(t.score, 0)}`).join(", ")}`);
  console.log(`Wrote ${REPORT}`);
}

main();
