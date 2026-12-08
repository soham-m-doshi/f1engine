// Gaps as official timing measures them: where cars cross the line at the end of each lap. This is
// what modelling and prediction use (and are checked against). The tower shows live gaps on track
// instead, worked out from where the cars are; during pit cycles the two differ by design.
import type { DriverReplay, Replay } from "./replayData";

export interface TimingLineGap {
  driver: DriverReplay;
  /** Place in the order the cars crossed the line on this lap. */
  place: number;
  /** Seconds behind the car that crossed just before (0 for the leader). */
  interval: number;
  /** Seconds behind the leader on this lap. */
  gapToLeader: number;
  /** Crossed in the pit lane, which has its own timing line in a different place. */
  inPitLane: boolean;
}

/** Every car that finished lap `lap`, in the order it crossed the line, with its gaps there. */
export function timingLineGaps(replay: Replay, lap: number): TimingLineGap[] {
  // A retired car's last lap ends where it stopped, not at the line (Tsunoda, Mexico City 2024).
  const stoppedOn = (driver: DriverReplay) => {
    const result = replay.results.find((r) => r.number === driver.number);
    return result && !result.classified ? driver.laps[driver.laps.length - 1]?.lap : undefined;
  };
  const crossings = replay.drivers
    .filter((driver) => stoppedOn(driver) !== lap)
    .map((driver) => {
      const timed = driver.laps.find((l) => l.lap === lap);
      return { driver, end: timed?.end, position: timed?.position ?? Infinity };
    })
    .filter((crossing): crossing is { driver: DriverReplay; end: number; position: number } => crossing.end != null)
    // Dead heats to the hundredth (Ocon and Ricciardo, Jeddah 2024 lap 1): official timing breaks
    // them with finer timing than the export keeps, so the official position decides.
    .sort((a, b) => a.end - b.end || a.position - b.position);
  return crossings.map(({ driver, end }, i) => ({
    driver,
    place: i + 1,
    interval: i === 0 ? 0 : end - crossings[i - 1].end,
    gapToLeader: end - crossings[0].end,
    inPitLane: driver.pitStops.some((stop) => stop.entry <= end && end <= stop.exit),
  }));
}

/** A car crossing the Detection Line less than this far (seconds) behind another gets Overtake Mode (B7.2.3). */
export const DETECTION_GAP_SECONDS = 1.0;

const gapsByLap = new WeakMap<Replay, Map<number, Map<DriverReplay, TimingLineGap>>>();

/** A lap's timing-line gaps by car, worked out once per race. */
function lapGaps(replay: Replay, lap: number): Map<DriverReplay, TimingLineGap> {
  let laps = gapsByLap.get(replay);
  if (!laps) gapsByLap.set(replay, (laps = new Map()));
  let gaps = laps.get(lap);
  if (!gaps) laps.set(lap, (gaps = new Map(timingLineGaps(replay, lap).map((gap) => [gap.driver, gap]))));
  return gaps;
}

/**
 * The cars with Overtake Mode at `seconds` (while race control has it enabled): each car that last
 * crossed the line less than DETECTION_GAP_SECONDS behind the car ahead, until its next crossing.
 * The FIA's Detection Line positions aren't in the data, so the timing line stands in for them,
 * where official timing gives exact gaps.
 */
export function overtakeModeCars(replay: Replay, seconds: number): Set<string> {
  const cars = new Set<string>();
  for (const driver of replay.drivers) {
    const last = driver.laps.filter((lap) => lap.end != null && lap.end <= seconds).pop();
    const gap = last && lapGaps(replay, last.lap).get(driver);
    if (gap && gap.place > 1 && !gap.inPitLane && gap.interval < DETECTION_GAP_SECONDS) cars.add(driver.number);
  }
  return cars;
}
