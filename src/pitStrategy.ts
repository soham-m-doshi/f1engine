// Pit-stop maths for the Circle of Doom: how much time a stop costs at this race (green, under the
// Safety Car or under a VSC) and whether an undercut would work. Pit loss is measured from the
// race's own laps, using only laps finished before the moment in
// question, so a past race can be replayed as if the pit wall were deciding live.
import type { DriverReplay, LapInfo, PitStop, Replay } from "./replayData";
import { trackStatusAt } from "./replayData";

export type PitCondition = "GREEN" | "SC" | "VSC";

/** One measured stop: the time it cost compared with the field running the same laps. */
export interface StopLoss {
  driver: string;
  inLap: number;
  entry: number;
  /** When the out-lap ended, so the measurement is known from then on. */
  measuredAt: number;
  condition: PitCondition;
  seconds: number;
}

export interface PitLossEstimate {
  seconds: number;
  /** Stops it was measured from. */
  stops: number;
  /**
   * "race" when measured at this race, "earlier" when borrowed from the same track in an earlier
   * season, "share" when worked out from the green-flag loss (see SAFETY_CAR_SHARE), "typical"
   * when it's the typical green-flag loss of every track (a new track before three stops),
   * "published" when it's a figure from race previews (see PUBLISHED_PIT_LOSS).
   */
  source: "race" | "earlier" | "share" | "published" | "typical";
}

/**
 * Published green-flag pit losses, used when a track has no earlier season to borrow from and
 * the race doesn't yet have three stops of its own. Madrid ~24 s (2026 Spanish GP previews:
 * RacingNews365, Roundtable); the rest from formuladream.app's 2025 measurement (FastF1, in-lap +
 * out-lap minus the non-pitting field's laps: the same method as measureStopLosses). Sepang has
 * no published figure, so it uses the typical loss.
 */
const PUBLISHED_PIT_LOSS: Record<string, number> = {
  Madrid: 24,
  Imola: 27.52,
  Lusail: 25.44,
  Monza: 25.13,
  Suzuka: 23.48,
  Sakhir: 22.98,
  Barcelona: 22.44,
  Austin: 21.15,
  Budapest: 20.52,
  "Montréal": 19.44,
  Zandvoort: 18.36,
  Monaco: 17.85,
  "Monte Carlo": 17.85,
};

/** Fewer stops than this and the median is too easily pulled by one odd stop. */
const MIN_STOPS = 3;
/** Stops standing longer than this were repairs or served penalties, not normal stops. */
const MAX_NORMAL_STATIONARY_SECONDS = 4;
/**
 * A Safety Car / VSC stop costs this share of a green-flag stop at a typical race (the field is
 * slowed while the car is in the pit lane): the median at the races where the measured share is
 * believable (pitStrategy.test.ts recomputes it). F1 analysts put it at about 50-65% for a Safety
 * Car and about 80% for a VSC (formuladream.app, f1briefing.com).
 */
export const SAFETY_CAR_SHARE: Record<"SC" | "VSC", number> = { SC: 0.62, VSC: 0.85 };
/** Measured shares outside these ranges are a contaminated measurement (queues, half-green laps). */
export const BELIEVABLE_SHARE: Record<"SC" | "VSC", [number, number]> = { SC: [0.45, 0.75], VSC: [0.6, 0.95] };

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function conditionAt(replay: Replay, seconds: number): PitCondition | null {
  const status = trackStatusAt(replay, seconds);
  if (status === "SC") return "SC";
  if (status === "VSC" || status === "VSC_ENDING") return "VSC";
  if (status === "RED") return null;
  return "GREEN";
}

/** The lap a stop's pit entry falls in (the in-lap). */
function inLapIndex(driver: DriverReplay, stop: PitStop): number {
  return driver.laps.findIndex((lap) => lap.end != null && lap.start <= stop.entry && stop.entry < lap.end);
}

/** Laps (as start..end windows) during which each car was pitting, so they're left out of field pace. */
function pittingLaps(replay: Replay): Set<LapInfo> {
  const pitting = new Set<LapInfo>();
  for (const driver of replay.drivers) {
    for (const stop of driver.pitStops) {
      const index = inLapIndex(driver, stop);
      if (index < 0) continue;
      pitting.add(driver.laps[index]);
      if (driver.laps[index + 1]) pitting.add(driver.laps[index + 1]);
    }
  }
  return pitting;
}

/**
 * The field's typical lap time around a moment: the median of every non-pitting car's lap that
 * ended within half a lap of it. Taken at the same moment, so a Safety Car slows the reference
 * just as it slows the car that stopped.
 */
function fieldLapAround(replay: Replay, end: number, halfWindow: number, pitting: Set<LapInfo>): number | null {
  const times: number[] = [];
  for (const driver of replay.drivers) {
    for (const lap of driver.laps) {
      if (lap.end == null || pitting.has(lap) || lap.start < replay.lightsOut) continue;
      if (Math.abs(lap.end - end) <= halfWindow) times.push(lap.end - lap.start);
    }
  }
  return times.length >= 3 ? median(times) : null;
}

/** Laps of a car's own recent pace to compare a stop with. */
const PACE_LAPS = 5;

/**
 * How a car's recent green-flag laps compare with the field's at the same moments (1.01 = 1% slower),
 * from up to PACE_LAPS laps before its in-lap.
 */
function ownPaceShare(replay: Replay, driver: DriverReplay, inLapIndex: number, pitting: Set<LapInfo>): number {
  const shares: number[] = [];
  for (let i = inLapIndex - 1; i >= 0 && shares.length < PACE_LAPS; i--) {
    const lap = driver.laps[i];
    if (lap.end == null || pitting.has(lap) || lap.start < replay.lightsOut || trackStatusAt(replay, lap.start) !== "GREEN") continue;
    const field = fieldLapAround(replay, lap.end, (lap.end - lap.start) / 2, pitting);
    if (field !== null) shares.push((lap.end - lap.start) / field);
  }
  return shares.length ? median(shares) : 1;
}

/** Whether a car had to wait in the pit lane while its teammate was still in their shared box (double-stacking). */
function queuedBehindTeammate(replay: Replay, driver: DriverReplay, stop: PitStop): boolean {
  return replay.drivers.some(
    (teammate) =>
      teammate !== driver &&
      teammate.team === driver.team &&
      teammate.pitStops.some(
        (other) => other.boxIn != null && other.boxOut != null && other.boxIn < stop.boxIn! && other.boxOut > stop.entry,
      ),
  );
}

/** Every normal stop in the race and what it cost (in-lap + out-lap minus the field's two laps). */
export function measureStopLosses(replay: Replay): StopLoss[] {
  const pitting = pittingLaps(replay);
  const losses: StopLoss[] = [];
  for (const driver of replay.drivers) {
    for (const stop of driver.pitStops) {
      if (stop.entry < replay.lightsOut || stop.boxIn == null || stop.boxOut == null) continue;
      if (stop.boxOut - stop.boxIn > MAX_NORMAL_STATIONARY_SECONDS) continue;
      if (queuedBehindTeammate(replay, driver, stop)) continue;
      const index = inLapIndex(driver, stop);
      const inLap = driver.laps[index];
      const outLap = driver.laps[index + 1];
      if (!inLap || !outLap || outLap.end == null || inLap.end == null) continue;
      const condition = conditionAt(replay, stop.entry);
      if (condition === null || conditionAt(replay, stop.exit) !== condition) continue;
      const inSeconds = inLap.end - inLap.start;
      const outSeconds = outLap.end - outLap.start;
      const halfWindow = Math.min(inSeconds, outSeconds) / 2;
      const inReference = fieldLapAround(replay, inLap.end, halfWindow, pitting);
      const outReference = fieldLapAround(replay, outLap.end, halfWindow, pitting);
      if (inReference === null || outReference === null) continue;
      // Under green flags a slower car loses time to the field every lap anyway, so compare with
      // its own pace; under a Safety Car or VSC everyone runs the same pace.
      const pace = condition === "GREEN" ? ownPaceShare(replay, driver, index, pitting) : 1;
      losses.push({
        driver: driver.code,
        inLap: inLap.lap,
        entry: stop.entry,
        measuredAt: outLap.end,
        condition,
        seconds: inSeconds + outSeconds - pace * (inReference + outReference),
      });
    }
  }
  return losses;
}

/** Each track's pit loss in each exported season with enough stops: track -> year -> condition. */
export type PitLossHistory = Record<string, Record<string, Partial<Record<PitCondition, PitLossEstimate>>>>;

/** Builds a PitLossHistory from whole races (scripts/build_pit_loss_history.ts writes it to public/data). */
export function pitLossHistory(replays: Replay[]): PitLossHistory {
  const history: PitLossHistory = {};
  for (const replay of replays) {
    const season = ((history[replay.location] ??= {})[replay.year] ??= {});
    const losses = measureStopLosses(replay);
    for (const condition of ["GREEN", "SC", "VSC"] as const) {
      const seconds = losses.filter((loss) => loss.condition === condition).map((loss) => loss.seconds);
      if (seconds.length >= MIN_STOPS) season[condition] = { seconds: median(seconds), stops: seconds.length, source: "earlier" };
    }
  }
  return history;
}

/**
 * What a stop costs right now under this condition: the median of this race's stops measured so
 * far; if there are too few, the track's model (its earlier seasons and published figure averaged);
 * for a new track with neither, the typical loss, never an unmarked
 * default (MultiViewer's ghost was 6 s out at Singapore 2026 after silently falling back to one;
 * a new track's typical-loss fallback here is always marked estimated). A Safety
 * Car / VSC value that isn't a believable share of the green loss is replaced by the typical share.
 */
export function expectedPitLoss(
  replay: Replay,
  condition: PitCondition,
  at: number,
  history: PitLossHistory,
  measured: StopLoss[] = measureStopLosses(replay),
): PitLossEstimate | null {
  const direct = measuredPitLoss(replay, condition, at, history, measured);
  if (condition === "GREEN") return direct;
  // A Safety Car / VSC stop is checked against the green-flag one: a share outside what's
  // believable is a contaminated measurement, so the typical share of the green loss is used.
  const green = measuredPitLoss(replay, "GREEN", at, history, measured);
  if (!green) return direct;
  const [low, high] = BELIEVABLE_SHARE[condition];
  if (direct && direct.seconds >= green.seconds * low && direct.seconds <= green.seconds * high) return direct;
  return { seconds: green.seconds * SAFETY_CAR_SHARE[condition], stops: green.stops, source: "share" };
}

/** This race's median for the condition, or the same track's newest earlier season, or nothing. */
function measuredPitLoss(
  replay: Replay,
  condition: PitCondition,
  at: number,
  history: PitLossHistory,
  measured: StopLoss[],
): PitLossEstimate | null {
  const sofar = measured.filter((loss) => loss.condition === condition && loss.measuredAt <= at);
  if (sofar.length >= MIN_STOPS) return { seconds: median(sofar.map((l) => l.seconds)), stops: sofar.length, source: "race" };
  // The track's own model: the average of its earlier seasons (2024, 2025...) and, for green
  // flags, its published figure, each counted once.
  const seasons = Object.entries(history[replay.location] ?? {})
    .filter(([year, season]) => Number(year) < replay.year && season[condition])
    .map(([, season]) => season[condition]!);
  const published = condition === "GREEN" ? PUBLISHED_PIT_LOSS[replay.location] : undefined;
  const values = [...seasons.map((season) => season.seconds), ...(published ? [published] : [])];
  if (values.length) {
    return {
      seconds: values.reduce((sum, value) => sum + value, 0) / values.length,
      stops: seasons.reduce((sum, season) => sum + season.stops, 0),
      source: seasons.length ? "earlier" : "published",
    };
  }
  // A new track (Madrid, Sepang) before three stops: the typical green-flag loss of every track,
  // marked estimated, so the ghosts still show. Safety Car / VSC then follow from it.
  if (condition !== "GREEN") return null;
  const typical = Object.values(history).flatMap((track) => Object.values(track).flatMap((season) => season.GREEN?.seconds ?? []));
  return typical.length ? { seconds: median(typical), stops: typical.length, source: "typical" } : null;
}

/**
 * Seconds the car behind gained in real undercuts, by how many laps later the car ahead pitted
 * (1, 2, 3): the average over 137 clean green-flag attempts in 2024-2026 where a car within 3 s
 * pitted first (pitStrategy.test.ts recomputes these). A lap-time and tyre-wear model was tried
 * and called individual undercuts no better than chance; these averages do better.
 */
export const UNDERCUT_GAIN_BY_LAPS_LATER = [1.7, 1.8, 3.3];

/**
 * How far real undercuts land from those averages (standard deviation, seconds). It comes from
 * what lap times can't see: each stop's own duration and traffic on the out-lap.
 */
const UNDERCUT_SPREAD_SECONDS = 3;

/** Standard normal cumulative distribution (Abramowitz-Stegun 7.1.26 via erf), accurate to ~1e-7. */
function normalChance(z: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const erf = 1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/**
 * Chance (0-1) that a car `gapSeconds` behind comes out ahead if it pits now and the car ahead
 * pits `lapsLater` laps later (1-3; later than 3 counts as 3). Close calls are close to a
 * coin-flip decided by the stops themselves, so the answer is a chance, not a yes or no.
 */
export function undercutChance(gapSeconds: number, lapsLater: number): number {
  const gain = UNDERCUT_GAIN_BY_LAPS_LATER[Math.min(Math.max(lapsLater, 1), UNDERCUT_GAIN_BY_LAPS_LATER.length) - 1];
  return normalChance((gain - gapSeconds) / UNDERCUT_SPREAD_SECONDS);
}
