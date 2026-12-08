// Separates engine/energy power from drag and downforce for every 2026 team and track, from each car's
// fastest qualifying lap telemetry (.data-cache/pace, made by npm run data:pace). Writes two reports
// through reportRounds.ts: the full local one and, with --public, docs/engine-aero-report.md.
//
// Usage: npm run engine-aero. Physics, per car on full-throttle straights:
//   m·dv/dt = P/v − ½ρ·CdA·v² − m·g·Crr   (P and CdA fitted by least squares)
// and in medium and fast corners, at the apex:
//   m·v²/r = μ·(m·g + ½ρ·ClA·v²)          (ClA solved per corner, μ assumed)
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { airDensity, ENGINE_GROUPS, GROUP_ORDER } from "./paceShared";
import { keepRound, reportPath, roundsNote } from "./reportRounds";

const DATA_DIR = ".data-cache/pace";
const REPORT = reportPath("engine-aero-report.md");

/** Car mass, kg: the 2026 minimum mass with driver (assumption; qualifying fuel is not added). */
const MASS = 768;
const GRAVITY = 9.81;
/** Rolling resistance coefficient (assumption). */
const CRR = 0.015;
/** Tyre friction coefficient at the apex (assumption; only relative ClA values are meaningful). */
const MU = 1.8;
/** Air density used to compare top speeds on equal terms, kg/m³. */
const RHO_COMMON = 1.2;

/** Throttle, %, for a point to count as full throttle (and no brake). */
const FULL_THROTTLE = 95;
/** Shortest full-throttle stretch, metres, used for the power fit. */
const MIN_STRAIGHT_METRES = 300;
/** Power is fitted on this first part of each straight, metres, before 2026 deployment cuts power. */
const EARLY_METRES = 300;
/** Points past this distance into a straight measure the late (cut) power, metres. */
const LATE_FROM_METRES = 400;
/** Below this speed the car can be traction-limited, so points are not used, km/h. */
const MIN_FIT_KMH = 150;
/** Speeds are smoothed with a centred moving average over this many samples either side (10 m each). */
const SMOOTH_HALF = 2;
/** Acceleration is a central difference over this many samples either side. */
const DIFF_HALF = 2;
/** Fewest straights a team-session fit needs. */
const MIN_STRAIGHTS = 3;
/** Fits below this R² are flagged as poor. */
const POOR_R2 = 0.5;

/** Corner types by apex speed, km/h (as team_pace.ts): medium 120-200, fast above 200. */
const MEDIUM_FROM_KMH = 120;
const FAST_FROM_KMH = 200;
/** The apex is searched this far either side of the circuit_info corner, metres. */
const APEX_WINDOW_METRES = 50;
/** The radius is the circle through the apex and the points this many samples either side. */
const RADIUS_HALF = 3;
/** Fewest corners a team-session ClA needs. */
const MIN_CORNERS = 2;

/** Bootstrap resamples and the 95 % range. */
const BOOTSTRAP = 400;
const SEED = 124;
const WET_LAP_SHARE = 0.1;

interface Telemetry {
  lap: number;
  step: number;
  lapDistance: number;
  t: number[];
  speed: number[];
  throttle: number[];
  brake: (number | boolean)[];
  x: number[] | null;
  y: number[] | null;
}
interface SessionFile {
  round: number;
  event: string;
  circuitId: string;
  session: "Qualifying" | "Race";
  corners: { number: number; letter: string; distance: number }[];
  weather: { airTemp: (number | null)[]; pressure: (number | null)[]; humidity: (number | null)[] } | null;
  drivers: Record<string, { team: string; time: (number | null)[]; compound: (string | null)[]; lap: number[] }>;
  fastest: Record<string, Telemetry>;
}
/** One point on a straight: speed m/s, acceleration m/s². */
interface Point {
  v: number;
  a: number;
}
interface Straight {
  early: Point[];
  late: Point[];
}
interface PowerFit {
  p: number; // W
  cda: number; // m²
  r2: number;
  pLate: number | null; // W
}
interface Range {
  value: number;
  lo: number;
  hi: number;
}
interface TeamSession {
  team: string;
  label: string;
  circuitId: string;
  rho: number;
  cars: number;
  straights: number;
  corners: number;
  p: Range | null;
  pLate: Range | null;
  cda: Range | null;
  cla: Range | null;
  r2: number | null;
  /** Correlation of P and CdA over the bootstrap (near 1 = the two are hard to tell apart). */
  pCdaCorr: number | null;
}
interface SessionOut {
  label: string;
  circuitId: string;
  rho: number;
  teams: TeamSession[];
  skipped: string | null;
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
function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const low = Math.floor(pos);
  return sorted[low] + (sorted[Math.min(low + 1, sorted.length - 1)] - sorted[low]) * (pos - low);
}
function correlation(xs: number[], ys: number[]): number {
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  xs.forEach((x, i) => {
    sxy += (x - mx) * (ys[i] - my);
    sxx += (x - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  });
  return sxy / Math.sqrt(sxx * syy);
}
function fmt(value: number | null | undefined, digits = 2, signed = false): string {
  if (value == null || !Number.isFinite(value)) return "n/a";
  const text = value.toFixed(digits);
  return signed && value > 0 ? `+${text}` : text;
}
function fmtRange(r: Range | null, scale = 1, digits = 2): string {
  return r ? `${fmt(r.value * scale, digits)} (${fmt(r.lo * scale, digits)}-${fmt(r.hi * scale, digits)})` : "n/a";
}
/** Seeded random numbers (mulberry32), so every run gives the same bootstrap. */
function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const random = makeRandom(SEED);
function resample<T>(items: T[]): T[] {
  return items.map(() => items[Math.floor(random() * items.length)]);
}
/** Value plus 95 % bootstrap range of a statistic over resampled units; null when too few units. */
function bootstrap<T>(units: T[], stat: (sample: T[]) => number | null, minUnits: number): Range | null {
  if (units.length < minUnits) return null;
  const value = stat(units);
  if (value == null || !Number.isFinite(value)) return null;
  const draws: number[] = [];
  for (let b = 0; b < BOOTSTRAP; b++) {
    const draw = stat(resample(units));
    if (draw != null && Number.isFinite(draw)) draws.push(draw);
  }
  if (draws.length < BOOTSTRAP / 2) return null;
  return { value, lo: quantile(draws, 0.025), hi: quantile(draws, 0.975) };
}

// ---------- physics ----------

function isBraking(value: number | boolean): boolean {
  return Boolean(value);
}

/** Smoothed speed (m/s) and its time derivative at every sample. */
function speedAndAcceleration(tel: Telemetry): { v: number[]; a: (number | null)[] } {
  const raw = tel.speed.map((s) => s / 3.6);
  const v = raw.map((_, i) => {
    let sum = 0;
    let count = 0;
    for (let k = -SMOOTH_HALF; k <= SMOOTH_HALF; k++) {
      if (raw[i + k] != null) {
        sum += raw[i + k];
        count++;
      }
    }
    return sum / count;
  });
  const a = v.map((_, i) => {
    const lo = i - DIFF_HALF;
    const hi = i + DIFF_HALF;
    if (lo < 0 || hi >= v.length || tel.t[hi] <= tel.t[lo]) return null;
    return (v[hi] - v[lo]) / (tel.t[hi] - tel.t[lo]);
  });
  return { v, a };
}

/** Full-throttle, no-brake stretches of at least MIN_STRAIGHT_METRES, split into early and late points. */
function straightsOf(tel: Telemetry): Straight[] {
  const { v, a } = speedAndAcceleration(tel);
  const full = tel.throttle.map((th, i) => th >= FULL_THROTTLE && !isBraking(tel.brake[i]));
  const out: Straight[] = [];
  let start = -1;
  for (let i = 0; i <= full.length; i++) {
    if (i < full.length && full[i]) {
      if (start < 0) start = i;
      continue;
    }
    if (start < 0) continue;
    const end = i - 1;
    // A stretch that starts the lap is the end of the last straight: its start is not a straight's start.
    if (start > 0 && (end - start) * tel.step >= MIN_STRAIGHT_METRES) {
      const straight: Straight = { early: [], late: [] };
      for (let k = start + DIFF_HALF; k <= end - DIFF_HALF; k++) {
        const acc = a[k];
        if (acc == null || v[k] * 3.6 < MIN_FIT_KMH) continue;
        const into = (k - start) * tel.step;
        if (into <= EARLY_METRES) straight.early.push({ v: v[k], a: acc });
        else if (into >= LATE_FROM_METRES) straight.late.push({ v: v[k], a: acc });
      }
      if (straight.early.length >= 5) out.push(straight);
    }
    start = -1;
  }
  return out;
}

/** Least squares of m·(a + g·Crr) = P·(1/v) − CdA·(½ρv²) over the early points of the straights. */
function fitPower(straights: Straight[], rho: number): PowerFit | null {
  const points = straights.flatMap((s) => s.early);
  if (points.length < 10) return null;
  let s11 = 0;
  let s12 = 0;
  let s22 = 0;
  let b1 = 0;
  let b2 = 0;
  const ys: number[] = [];
  for (const { v, a } of points) {
    const x1 = 1 / v;
    const x2 = -0.5 * rho * v * v;
    const y = MASS * (a + GRAVITY * CRR);
    ys.push(y);
    s11 += x1 * x1;
    s12 += x1 * x2;
    s22 += x2 * x2;
    b1 += x1 * y;
    b2 += x2 * y;
  }
  const det = s11 * s22 - s12 * s12;
  if (Math.abs(det) < 1e-12) return null;
  const p = (b1 * s22 - b2 * s12) / det;
  const cda = (s11 * b2 - s12 * b1) / det;
  const yMean = mean(ys);
  let sse = 0;
  let sst = 0;
  points.forEach(({ v, a }, i) => {
    sse += (ys[i] - (p / v - cda * 0.5 * rho * v * v)) ** 2;
    sst += (ys[i] - yMean) ** 2;
  });
  const late = straights.flatMap((s) => s.late).map(({ v, a }) => v * (MASS * (a + GRAVITY * CRR) + 0.5 * rho * cda * v * v));
  return { p, cda, r2: 1 - sse / sst, pLate: late.length >= 5 ? median(late) : null };
}

/** Top speed, km/h, where power P (W) balances drag and rolling resistance. */
function topSpeed(p: number, cda: number, rho: number): number {
  let lo = 1;
  let hi = 200;
  for (let k = 0; k < 60; k++) {
    const v = (lo + hi) / 2;
    if (v * (0.5 * rho * cda * v * v + MASS * GRAVITY * CRR) > p) hi = v;
    else lo = v;
  }
  return lo * 3.6;
}

/** X/Y units per metre (FastF1 positions are in tenths of a metre; measured per lap). */
function unitsPerMetre(tel: Telemetry): number {
  const steps: number[] = [];
  for (let i = 1; i < tel.x!.length; i++) steps.push(Math.hypot(tel.x![i] - tel.x![i - 1], tel.y![i] - tel.y![i - 1]));
  return median(steps) / tel.step;
}

/** Radius, metres, of the circle through the points RADIUS_HALF samples either side of i and i itself. */
function radiusAt(tel: Telemetry, i: number): number | null {
  if (!tel.x || !tel.y || i - RADIUS_HALF < 0 || i + RADIUS_HALF >= tel.x.length) return null;
  const scale = unitsPerMetre(tel);
  const p = [i - RADIUS_HALF, i, i + RADIUS_HALF].map((k) => [tel.x![k] / scale, tel.y![k] / scale]);
  const ab = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]);
  const bc = Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]);
  const ca = Math.hypot(p[0][0] - p[2][0], p[0][1] - p[2][1]);
  const area2 = Math.abs((p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]));
  return area2 < 1e-6 ? null : (ab * bc * ca) / (2 * area2);
}

/** Apex sample (lowest speed) of a car near a circuit_info corner, by lap fraction. */
function apexIndex(tel: Telemetry, fraction: number): number {
  const centre = Math.round(fraction * (tel.speed.length - 1));
  const half = Math.round(APEX_WINDOW_METRES / tel.step);
  let best = -1;
  for (let i = Math.max(0, centre - half); i <= Math.min(tel.speed.length - 1, centre + half); i++) {
    if (best < 0 || tel.speed[i] < tel.speed[best]) best = i;
  }
  return best;
}

/** ClA, m², from apex speed v (m/s) and radius r (m): m·v²/r = μ·(m·g + ½ρ·ClA·v²). */
function claAt(v: number, r: number, rho: number): number {
  return (MASS * (v * v / r - MU * GRAVITY)) / (MU * 0.5 * rho * v * v);
}

// ---------- per session ----------

function sessionDensity(file: SessionFile): number | null {
  const w = file.weather;
  if (!w) return null;
  const samples = w.pressure
    .map((p, i) => (p != null && w.airTemp[i] != null && w.humidity[i] != null ? airDensity(p, w.airTemp[i]!, w.humidity[i]!) : null))
    .filter((d): d is number => d != null);
  return samples.length ? mean(samples) : null;
}

function isWet(file: SessionFile): boolean {
  const laps = Object.values(file.drivers).flatMap((d) => d.compound.filter((_, i) => d.time[i] != null));
  const wet = laps.filter((c) => c === "INTERMEDIATE" || c === "WET").length;
  return laps.length > 0 && wet / laps.length >= WET_LAP_SHARE;
}

/** Per corner: each car's ClA at its apex, using one radius per corner (median of the cars' traces). */
function cornerUnits(file: SessionFile, codes: string[], rho: number): Map<string, number>[] {
  const lapTime = (code: string) => {
    const d = file.drivers[code];
    const i = d.lap.indexOf(file.fastest[code].lap);
    return i >= 0 ? d.time[i] ?? Infinity : Infinity;
  };
  const ref = [...codes].sort((a, b) => lapTime(a) - lapTime(b))[0];
  const refLength = file.fastest[ref].lapDistance;
  const units: Map<string, number>[] = [];
  for (const corner of file.corners) {
    const fraction = corner.distance / refLength;
    const apexes = codes.map((code) => ({ code, tel: file.fastest[code], i: apexIndex(file.fastest[code], fraction) }));
    const radii = apexes.map(({ tel, i }) => radiusAt(tel, i)).filter((r): r is number => r != null);
    const speeds = apexes.map(({ tel, i }) => tel.speed[i]);
    if (radii.length < codes.length / 2 || median(speeds) < MEDIUM_FROM_KMH) continue;
    const radius = median(radii);
    const perCar = new Map<string, number>();
    for (const { code, tel, i } of apexes) {
      // A corner taken flat (no lift, no brake near the apex) is not grip-limited: it says nothing about downforce.
      const near = Array.from({ length: 2 * RADIUS_HALF + 1 }, (_, k) => i - RADIUS_HALF + k).filter((k) => k >= 0 && k < tel.speed.length);
      const flat = near.every((k) => tel.throttle[k] >= FULL_THROTTLE && !isBraking(tel.brake[k]));
      const cla = claAt(tel.speed[i] / 3.6, radius, rho);
      if (!flat && cla > 0) perCar.set(code, cla);
    }
    if (perCar.size) units.push(perCar);
  }
  return units;
}

function analyse(file: SessionFile, label: string): SessionOut {
  const rho = sessionDensity(file);
  const out: SessionOut = { label, circuitId: file.circuitId, rho: rho ?? NaN, teams: [], skipped: null };
  if (rho == null) return { ...out, skipped: "no weather data for air density" };
  if (isWet(file)) return { ...out, skipped: "wet" };
  const codes = Object.keys(file.fastest).filter((code) => file.drivers[code] && file.fastest[code].x && file.fastest[code].brake);
  if (!codes.length) return { ...out, skipped: "no telemetry" };
  const corners = cornerUnits(file, codes, rho);
  const teams = [...new Set(codes.map((code) => file.drivers[code].team))].sort();
  for (const team of teams) {
    const mine = codes.filter((code) => file.drivers[code].team === team);
    const straights = mine.flatMap((code) => straightsOf(file.fastest[code]));
    const fit = straights.length >= MIN_STRAIGHTS ? fitPower(straights, rho) : null;
    const draws: PowerFit[] = [];
    if (fit) {
      for (let b = 0; b < BOOTSTRAP; b++) {
        const draw = fitPower(resample(straights), rho);
        if (draw) draws.push(draw);
      }
    }
    const range = (pick: (f: PowerFit) => number | null): Range | null => {
      const base = fit ? pick(fit) : null;
      const values = draws.map(pick).filter((v): v is number => v != null && Number.isFinite(v));
      if (base == null || values.length < BOOTSTRAP / 2) return null;
      return { value: base, lo: quantile(values, 0.025), hi: quantile(values, 0.975) };
    };
    const teamCorners = corners
      .map((unit) => mine.map((code) => unit.get(code)).filter((v): v is number => v != null))
      .filter((values) => values.length > 0);
    const cla = bootstrap(teamCorners, (sample) => median(sample.flat()), MIN_CORNERS);
    out.teams.push({
      team,
      label,
      circuitId: file.circuitId,
      rho,
      cars: mine.length,
      straights: straights.length,
      corners: teamCorners.length,
      p: range((f) => f.p),
      pLate: range((f) => f.pLate),
      cda: range((f) => f.cda),
      cla,
      r2: fit?.r2 ?? null,
      pCdaCorr: draws.length > 10 ? correlation(draws.map((d) => d.p), draws.map((d) => d.cda)) : null,
    });
  }
  return out;
}

// ---------- report ----------

function readSessions(): SessionFile[] {
  return readdirSync(DATA_DIR)
    .filter((f) => /^2026-round-\d\d-Q\.json$/.test(f))
    .sort()
    .map((f) => JSON.parse(readFileSync(`${DATA_DIR}/${f}`, "utf8")) as SessionFile)
    .filter((session) => keepRound(2026, session.round));
}

/** Team value at a session relative to the field median there (ratio), so tracks can be pooled. */
function relative(sessions: SessionOut[], pick: (t: TeamSession) => number | null): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const s of sessions) {
    const values = s.teams.map((t) => [t.team, pick(t)] as const).filter((e): e is readonly [string, number] => e[1] != null && e[1] > 0);
    if (values.length < 5) continue;
    const mid = median(values.map((e) => e[1]));
    for (const [team, value] of values) out.set(team, [...(out.get(team) ?? []), value / mid]);
  }
  return out;
}

/** Exact permutation p (two-sided) of the difference in group means over every way to pick the group. */
function permutationP(values: number[], inGroup: boolean[]): number {
  const k = inGroup.filter(Boolean).length;
  const diff = (mask: boolean[]) => mean(values.filter((_, i) => mask[i])) - mean(values.filter((_, i) => !mask[i]));
  const observed = Math.abs(diff(inGroup));
  let total = 0;
  let extreme = 0;
  const pick = (start: number, chosen: number[]) => {
    if (chosen.length === k) {
      const mask = values.map((_, i) => chosen.includes(i));
      total++;
      if (Math.abs(diff(mask)) >= observed - 1e-12) extreme++;
      return;
    }
    for (let i = start; i < values.length; i++) pick(i + 1, [...chosen, i]);
  };
  pick(0, []);
  return extreme / total;
}

/** A check sentence when Monza (lowest wing) scores more field ClA than Monaco (highest wing). */
function monzaNote(sessions: SessionOut[]): string {
  const fieldCla = (circuitId: string) => {
    const values = sessions.find((s) => s.circuitId === circuitId)?.teams.map((t) => t.cla?.value).filter((v): v is number => v != null) ?? [];
    return values.length >= 5 ? median(values) : null;
  };
  const monza = fieldCla("monza");
  const monaco = fieldCla("monaco");
  return monza != null && monaco != null && monza > monaco
    ? ` In this run Monza (${fmt(monza, 2)}) scores more ClA than Monaco (${fmt(monaco, 2)}), the opposite of the wings teams run there.`
    : "";
}

function level(rank: number, count: number): string {
  if (rank <= count / 3) return "high";
  if (rank > (2 * count) / 3) return "low";
  return "medium";
}

function main(): void {
  const started = Date.now();
  const files = readSessions();
  const sessions = files.map((file) => analyse(file, `R${String(file.round).padStart(2, "0")} ${file.event.replace(" Grand Prix", "").replace(" in Malaysia", " (Sepang)")}`));
  const used = sessions.filter((s) => !s.skipped && s.teams.length);
  const all = used.flatMap((s) => s.teams);
  const teams = [...new Set(all.map((t) => t.team))].sort((a, b) => GROUP_ORDER.indexOf(ENGINE_GROUPS[a]) - GROUP_ORDER.indexOf(ENGINE_GROUPS[b]) || a.localeCompare(b));
  const unmapped = teams.filter((t) => !ENGINE_GROUPS[t]);
  if (unmapped.length) throw new Error(`No engine group for ${unmapped.join(", ")}`);

  const good = (t: TeamSession) => t.r2 != null && t.r2 >= POOR_R2;
  const fitted = all.filter((t) => t.p);
  const poor = fitted.filter((t) => !good(t));
  const cdaCommon = median(all.filter((t) => good(t) && t.cda).map((t) => t.cda!.value));

  // Per team: values relative to each session's field (so track, air density and gradient drop out).
  const relP = relative(used, (t) => (good(t) ? t.p?.value ?? null : null));
  const relLate = relative(used, (t) => (good(t) ? t.pLate?.value ?? null : null));
  const relCda = relative(used, (t) => (good(t) ? t.cda?.value ?? null : null));
  const relCla = relative(used, (t) => t.cla?.value ?? null);
  const pct = (values: number[] | undefined) => (values?.length ? (median(values) - 1) * 100 : null);
  const pctRange = (values: number[] | undefined): Range | null =>
    values && values.length >= 3 ? bootstrap(values, (s) => (median(s) - 1) * 100, 3) : null;

  // Absolute season values per team (good fits only).
  const teamAbs = (team: string, pick: (t: TeamSession) => number | null) =>
    all.filter((t) => t.team === team && good(t)).map(pick).filter((v): v is number => v != null);

  // Engine-vs-aero test on team means of the relative values.
  const testOf = (rel: Map<string, number[]>) => {
    const rows = teams.filter((team) => rel.get(team)?.length).map((team) => ({ team, value: (mean(rel.get(team)!) - 1) * 100 }));
    const inGroup = rows.map((r) => ENGINE_GROUPS[r.team] === "Mercedes");
    if (inGroup.filter(Boolean).length < 2 || inGroup.filter((g) => !g).length < 2) return null;
    const merc = mean(rows.filter((_, i) => inGroup[i]).map((r) => r.value));
    const rest = mean(rows.filter((_, i) => !inGroup[i]).map((r) => r.value));
    return { diff: merc - rest, p: permutationP(rows.map((r) => r.value), inGroup), n: inGroup.filter(Boolean).length, m: inGroup.filter((g) => !g).length };
  };
  const testP = testOf(relP);
  const testLate = testOf(relLate);
  const testCda = testOf(relCda);
  const testCla = testOf(relCla);
  const vTop = topSpeed(median(all.filter((t) => good(t) && t.pLate).map((t) => t.pLate!.value)), cdaCommon, RHO_COMMON);
  // At top speed v ∝ (P/CdA)^(1/3): split the group's top-speed edge into power and drag parts.
  const powerKmh = testLate ? (vTop * testLate.diff) / 100 / 3 : null;
  const dragKmh = testCda ? (-vTop * testCda.diff) / 100 / 3 : null;
  let verdict = "n/a: too few good fits";
  if (powerKmh != null && dragKmh != null) {
    const which = Math.abs(powerKmh) > Math.abs(dragKmh) ? "power" : "lower drag";
    const sure = Math.min(testLate!.p, testCda!.p) < 0.05 ? "At least one difference is clear (p < 0.05)." : "Neither difference is clear (permutation p ≥ 0.05 for both), so this is a lean, not a finding.";
    verdict = `Point estimates put Mercedes-engined teams' straight-line edge more on ${which}: late (sustained) power ${fmt(testLate!.diff, 1, true)} % (p ${fmt(testLate!.p, 3)}), early power ${fmt(testP?.diff, 1, true)} % (p ${fmt(testP?.p, 3)}), CdA ${fmt(testCda!.diff, 1, true)} % (p ${fmt(testCda!.p, 3)}) vs the other ${testCda!.m} teams; at a ${fmt(vTop, 0)} km/h top speed that is ${fmt(powerKmh, 1, true)} km/h from power and ${fmt(dragKmh, 1, true)} km/h from drag. ${sure}`;
  }

  const lines: string[] = [];
  const push = (...more: string[]) => lines.push(...more);
  const header = (cols: string[]) => [`| ${cols.join(" | ")} |`, `|${cols.map((_, i) => (i === 0 ? "---" : "---:")).join("|")}|`];

  push(
    "# 2026 engine power v drag and downforce, per team and track",
    "",
    `Generated by \`npm run engine-aero\` (scripts/engine_aero.ts) from \`npm run data:pace\` on ${new Date().toISOString().slice(0, 10)}. Every number comes from that run; n/a means missing data or a fit that could not be made. ${roundsNote()} Companion to team-pace-report.md.`,
    "",
    "## Verdict: engine or aero?",
    "",
    `- ${verdict}`,
    `- Downforce (ClA from medium and fast corner apexes): Mercedes-engined teams ${fmt(testCla?.diff, 1, true)} % vs the rest (p ${fmt(testCla?.p, 3)}).`,
    `- Fits: ${fitted.length} team-sessions with a power fit, ${poor.length} flagged poor (R² < ${POOR_R2}, left out of every season number); median bootstrap correlation of P and CdA ${fmt(median(fitted.map((t) => t.pCdaCorr).filter((c): c is number => c != null)), 2)} (near 1 means more power and more drag explain the same straights, so P and CdA are less sure than their ranges alone suggest).`,
    "",
    "## Method and assumptions",
    "",
    `- **Data:** dry qualifying only (wet = ≥ ${WET_LAP_SHARE * 100} % of laps on intermediates or wets), each car's fastest-lap telemetry every 10 m (time, speed, throttle, brake, X/Y). Both cars of a team are pooled.`,
    `- **Power and drag:** m·dv/dt = P/v − ½ρ·CdA·v² − m·g·Crr. Speed is smoothed (centred mean over ±${SMOOTH_HALF * 10} m), dv/dt is the central difference over ±${DIFF_HALF * 10} m using the lap clock. Points: throttle ≥ ${FULL_THROTTLE} %, no brake, speed ≥ ${MIN_FIT_KMH} km/h (below that the car can be traction-limited), on stretches ≥ ${MIN_STRAIGHT_METRES} m (the stretch that starts the lap is left out: its start is not a straight's start). P and CdA are fitted by least squares on the first ${EARLY_METRES} m of each straight (**early P**), before 2026 energy deployment cuts power; **late P** is the median of v·(m·(a + g·Crr) + ½ρ·CdA·v²) beyond ${LATE_FROM_METRES} m with the fitted CdA. Drop = 1 − late P / early P.`,
    `- **Assumptions:** m = ${MASS} kg (2026 minimum mass with driver; qualifying fuel not added, so P is a few % low for every car alike); Crr = ${CRR}; g = ${GRAVITY}; track gradient and wind are not modelled (they shift every team at a track alike, so values are also given relative to the field at each session). CdA here is the straight-line value with 2026 active aero in its low-drag mode, so it is not the cornering wing level. Tow (slipstream) on a qualifying lap lowers apparent CdA.`,
    `- **Air density ρ:** the session mean of moist-air density from the weather samples (as team-pace-report.md).`,
    `- **Downforce:** at each circuit_info corner the apex is the lowest speed within ±${APEX_WINDOW_METRES} m; the radius r is the circle through the apex and the points ${RADIUS_HALF * 10} m either side on the X/Y trace, one radius per corner (median over the cars, as they take about the same line). Medium (apex ${MEDIUM_FROM_KMH}-${FAST_FROM_KMH} km/h) and fast (> ${FAST_FROM_KMH} km/h) corners only; a car's corner is dropped if taken flat (throttle ≥ ${FULL_THROTTLE} % and no brake within ±${RADIUS_HALF * 10} m) or if v²/r < μ·g. ClA from μ·(m·g + ½ρ·ClA·v²) = m·v²/r with μ = ${MU} assumed: compare teams relatively, not as absolute values; track grip also moves μ, so compare tracks with care.`,
    `- **Uncertainty:** ${BOOTSTRAP} bootstrap resamples (seeded) over the straights (P, CdA) or corners (ClA) in each session; ranges are 95 %. Season values are medians over sessions with a 95 % bootstrap range over sessions. Fits with R² < ${POOR_R2} are flagged * and left out of season numbers.`,
    `- **Top speed on equal terms:** the speed where late P balances drag and rolling resistance with the field-median CdA (${fmt(cdaCommon, 3)} m²) and ρ = ${RHO_COMMON}: power alone, drag removed.`,
    `- **Engine test:** per session each team's value / field median; team mean over sessions; Mercedes-engined (Mercedes, McLaren, Williams, Alpine) v the rest; exact permutation p over every split of the teams. Engine groups (assumption to check): Mercedes = Mercedes, McLaren, Williams, Alpine; Ferrari = Ferrari, Haas, Cadillac; Red Bull Ford = Red Bull Racing, Racing Bulls; Honda = Aston Martin; Audi = Audi.`,
    "- **Physics cross-check:** not run. The TU Munich lap time simulation (LGPL-3.0, cloned locally) needs the trajectory_planning_helpers package, which is not installed, so no lap-time sensitivities (dLapTime/dP, dCdA, dClA) are given here.",
    "",
    "## Engine makers",
    "",
    "Season medians over the makers' team-sessions (good fits), with 95 % bootstrap ranges over team-sessions. Vs field = median of value / session field median, in %.",
    "",
    ...header(["Engine", "Teams", "Early P, kW", "Late P, kW", "Drop %", "Early P vs field %", "Late P vs field %", "CdA, m²", "CdA vs field %", "Top speed at common CdA, km/h", "ClA vs field %", "Team-sessions"]),
  );
  const makerRow = (name: string, mine: string[]) => {
    const rows = all.filter((t) => mine.includes(t.team) && good(t));
    const vals = (pick: (t: TeamSession) => number | null) => rows.map(pick).filter((v): v is number => v != null);
    const rel = (map: Map<string, number[]>) => mine.flatMap((team) => map.get(team) ?? []);
    const late = vals((t) => t.pLate?.value ?? null);
    const early = vals((t) => t.p?.value ?? null);
    const drops = rows.filter((t) => t.p && t.pLate).map((t) => (1 - t.pLate!.value / t.p!.value) * 100);
    const tops = late.map((p) => topSpeed(p, cdaCommon, RHO_COMMON));
    const med = (values: number[], scale = 1, digits = 0) => fmtRange(bootstrap(values, (s) => median(s), 3), scale, digits);
    return `| ${name} | ${mine.length} | ${med(early, 1e-3)} | ${med(late, 1e-3)} | ${fmt(drops.length ? median(drops) : null, 1)} | ${fmtRange(pctRange(rel(relP)), 1, 1)} | ${fmtRange(pctRange(rel(relLate)), 1, 1)} | ${med(vals((t) => t.cda?.value ?? null), 1, 3)} | ${fmtRange(pctRange(rel(relCda)), 1, 1)} | ${med(tops, 1, 1)} | ${fmtRange(pctRange(rel(relCla)), 1, 1)} | ${rows.length} |`;
  };
  for (const group of GROUP_ORDER) push(makerRow(group, teams.filter((t) => ENGINE_GROUPS[t] === group)));
  push("");

  push(
    "## Teams over the season",
    "",
    ...header(["Team", "Engine", "Early P, kW", "Late P, kW", "CdA, m²", "ClA, m² (μ assumed)", "Early P vs field %", "CdA vs field %", "ClA vs field %", "Top speed at common CdA, km/h", "Good / all fits"]),
  );
  for (const team of teams) {
    const med = (values: number[], scale = 1, digits = 0) => fmtRange(bootstrap(values, (s) => median(s), 3), scale, digits);
    const late = teamAbs(team, (t) => t.pLate?.value ?? null);
    const claAll = all.filter((t) => t.team === team && t.cla).map((t) => t.cla!.value);
    push(`| ${team} | ${ENGINE_GROUPS[team]} | ${med(teamAbs(team, (t) => t.p?.value ?? null), 1e-3)} | ${med(late, 1e-3)} | ${med(teamAbs(team, (t) => t.cda?.value ?? null), 1, 3)} | ${med(claAll, 1, 2)} | ${fmt(pct(relP.get(team)), 1, true)} | ${fmt(pct(relCda.get(team)), 1, true)} | ${fmt(pct(relCla.get(team)), 1, true)} | ${med(late.map((p) => topSpeed(p, cdaCommon, RHO_COMMON)), 1, 1)} | ${all.filter((t) => t.team === team && good(t)).length} / ${all.filter((t) => t.team === team && t.p).length} |`);
  }
  push("");

  // Per track: field medians and how many fits held up. Not ranked across tracks (see the note).
  push(
    "## Field values per track",
    "",
    "Field median over teams. These are not a downforce level of the track: across tracks ClA moves with the corner mix (an apex is not always where lateral grip peaks), track grip (μ is assumed the same everywhere) and radius error in fast corners, and CdA with gradient (Spa), curved straights (Monaco) and wind. Compare teams within a track, not tracks." + monzaNote(used),
    "",
    ...header(["Track", "ρ, kg/m³", "Field ClA, m²", "Field CdA, m²", "Corners used", "Power fits good / made, of teams"]),
    ...used.map((s) => {
      const clas = s.teams.map((t) => t.cla?.value).filter((v): v is number => v != null);
      const cdas = s.teams.filter(good).map((t) => t.cda?.value).filter((v): v is number => v != null);
      const fittedHere = s.teams.filter((x) => x.p);
      return `| ${s.label} | ${fmt(s.rho, 3)} | ${clas.length >= 5 ? fmt(median(clas), 2) : "n/a"} | ${cdas.length >= 5 ? fmt(median(cdas), 3) : "n/a"} | ${Math.max(0, ...s.teams.map((t) => t.corners))} | ${fittedHere.filter(good).length} / ${fittedHere.length}, of ${s.teams.length} |`;
    }),
    ...sessions.filter((s) => s.skipped).map((s) => `| ${s.label} | n/a | n/a (${s.skipped}) | n/a | 0 | 0 / 0, of 0 |`),
    "",
  );

  // Package per team per track: ClA rank in the field there → low/medium/high.
  const packageCell = (t: TeamSession | undefined, s: SessionOut) => {
    if (!t?.cla) return "n/a";
    const order = s.teams.filter((x) => x.cla).sort((a, b) => b.cla!.value - a.cla!.value);
    const rank = order.indexOf(t) + 1;
    const field = median(order.map((x) => x.cla!.value));
    const name = level(rank, order.length);
    // Sure when the 95 % range sits on the side of the field median that the label says.
    const sure = name === "high" ? t.cla.lo > field : name === "low" ? t.cla.hi < field : t.cla.lo <= field && t.cla.hi >= field;
    return `${name[0].toUpperCase()}${sure ? "" : "?"} ${fmt(t.cla.value, 2)}`;
  };
  push(
    "## Downforce package per track: engine makers",
    "",
    "Per track, each maker's teams' median ClA / CdA (m²). Downforce level of each team at each track is in the team tables below.",
    "",
    ...header(["Track", ...GROUP_ORDER.map((g) => `${g} ClA / CdA`)]),
    ...used.map((s) => {
      const cells = GROUP_ORDER.map((g) => {
        const mine = s.teams.filter((t) => ENGINE_GROUPS[t.team] === g);
        const clas = mine.map((t) => t.cla?.value).filter((v): v is number => v != null);
        const cdas = mine.filter(good).map((t) => t.cda?.value).filter((v): v is number => v != null);
        return `${clas.length ? fmt(median(clas), 2) : "n/a"} / ${cdas.length ? fmt(median(cdas), 3) : "n/a"}`;
      });
      return `| ${s.label} | ${cells.join(" | ")} |`;
    }),
    "",
    "## Downforce package per track: teams",
    "",
    "Cell: level in the field at that track (H = top third of ClA, M = middle, L = bottom third) and ClA, m²; ? = not sure: the 95 % range crosses the field median against the label. Strong cars score high everywhere; a team's own pattern across tracks shows its package choices.",
    "",
    ...header(["Track", ...teams]),
    ...used.map((s) => `| ${s.label} | ${teams.map((team) => packageCell(s.teams.find((t) => t.team === team), s)).join(" | ")} |`),
    "",
    "## Each team, track by track",
    "",
    "Values with 95 % bootstrap ranges. * = power fit R² < " + POOR_R2 + " (not used in season numbers). Level = ClA rank in the field at that track (high / medium / low thirds); ? = not sure (95 % range crosses the field median against the label).",
    "",
  );
  for (const team of teams) {
    push(`### ${team} (${ENGINE_GROUPS[team]})`, "", ...header(["Track", "Early P, kW", "Late P, kW", "CdA, m²", "R²", "Straights", "ClA, m²", "Corners", "Downforce level"]));
    for (const s of used) {
      const t = s.teams.find((x) => x.team === team);
      if (!t) {
        push(`| ${s.label} | n/a | n/a | n/a | n/a | 0 | n/a | 0 | n/a |`);
        continue;
      }
      const flag = t.p && !good(t) ? "*" : "";
      const lvl = packageCell(t, s);
      push(`| ${s.label} | ${fmtRange(t.p, 1e-3, 0)}${flag} | ${fmtRange(t.pLate, 1e-3, 0)} | ${fmtRange(t.cda, 1, 3)} | ${fmt(t.r2, 2)} | ${t.straights} | ${fmtRange(t.cla, 1, 2)} | ${t.corners} | ${lvl === "n/a" ? "n/a" : { H: "high", M: "medium", L: "low" }[lvl[0]]}${lvl[1] === "?" ? " ?" : ""} |`);
    }
    push("");
  }

  writeFileSync(REPORT, lines.join("\n"));
  console.log(`${used.length} dry qualifying sessions used, ${sessions.length - used.length} skipped; ${fitted.length} power fits, ${poor.length} poor; in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  console.log(`Verdict: ${verdict}`);
  console.log(`Wrote ${REPORT}`);
}

main();
