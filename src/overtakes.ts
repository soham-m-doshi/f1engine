import { inPitLane, trackStatusAt, type CarCondition, type ProgressTimeline, type Replay } from "./replayData";

/** Imaginary timing lines per lap that the running order is checked at. */
const CHECKPOINTS_PER_LAP = 20;
/**
 * A pass counts once the new order has held for this many more checkpoints (about 9 s) and still
 * stands at the next finish line. Tested against the official F1 Fantasy totals for Melbourne,
 * Suzuka and Monza 2026 (16 drivers, 6 teams): one checkpoint let position wobble through as
 * passes, three dropped real ones, denser checkpoints added wobble, and leaving out lap 1 lost
 * real passes. Midfield teams still come out high (see PLAN.md).
 */
const HOLD_CHECKPOINTS = 2;

/**
 * When a car first reached each checkpoint (lap and line), from its progress timeline, or
 * NaN if it never did. Index c means progress c / CHECKPOINTS_PER_LAP laps. Times are worked out
 * between frames: rounded to the 0.5 s frame, two cars side by side often "reach" a checkpoint at
 * the same moment, and a tie can't say who's ahead.
 */
function checkpointTimes(timeline: Float64Array, frameSeconds: number, lastCheckpoint: number): Float64Array {
  const times = new Float64Array(lastCheckpoint + 1).fill(NaN);
  let next = Math.max(Math.ceil(timeline[0] * CHECKPOINTS_PER_LAP), 0);
  for (let frame = 0; frame < timeline.length && next <= lastCheckpoint; frame++) {
    while (next <= lastCheckpoint && timeline[frame] * CHECKPOINTS_PER_LAP >= next) {
      const before = frame > 0 ? timeline[frame - 1] * CHECKPOINTS_PER_LAP : next;
      const here = timeline[frame] * CHECKPOINTS_PER_LAP;
      const share = here > before ? (next - before) / (here - before) : 1;
      times[next] = (frame - 1 + Math.min(Math.max(share, 0), 1)) * frameSeconds;
      next++;
    }
  }
  return times;
}

/**
 * Estimated on-track overtakes per driver number, from the replay's position data.
 *
 * Like timing loops, the order of every pair of cars is compared at checkpoints spaced
 * round the lap. A pass counts when the order at one checkpoint is reversed at the next
 * and isn't reversed back for HOLD_CHECKPOINTS more (so wobbles in the position data don't count), and
 * only while both cars are racing: not pitting, stopped, crawling or retired, and not
 * under a safety car or red flag, matching F1 Fantasy's definition of a valid overtake.
 * Lapping a backmarker isn't a pass for position, so it isn't counted.
 */
export function countOvertakes(
  replay: Replay,
  timeline: ProgressTimeline,
  conditions: CarCondition[][],
): Map<string, number> {
  const counts = new Map(replay.drivers.map((driver) => [driver.number, 0]));
  const lastCheckpoint = (replay.totalLaps + 1) * CHECKPOINTS_PER_LAP;
  const times = timeline.map((progress) => checkpointTimes(progress, replay.frameSeconds, lastCheckpoint));

  const racingAt = (index: number, seconds: number): boolean => {
    if (Number.isNaN(seconds) || seconds < replay.lightsOut || seconds >= replay.raceFinish) return false;
    const status = trackStatusAt(replay, seconds);
    if (status === "SC" || status === "RED") return false;
    const frame = Math.min(Math.round(seconds / replay.frameSeconds), replay.frameCount - 1);
    return conditions[index][frame] === "OK" && !inPitLane(replay.drivers[index], seconds);
  };

  for (let a = 0; a < replay.drivers.length; a++) {
    for (let b = a + 1; b < replay.drivers.length; b++) {
      // +1 when a reached the checkpoint first, -1 when b did, 0 for a dead heat, and null
      // when it doesn't count (one of them isn't racing).
      const orderAt = (checkpoint: number): number | null => {
        const [timeA, timeB] = [times[a][checkpoint], times[b][checkpoint]];
        if (!racingAt(a, timeA) || !racingAt(b, timeA) || !racingAt(a, timeB) || !racingAt(b, timeB)) return null;
        return timeA < timeB ? 1 : timeA > timeB ? -1 : 0;
      };
      // The order at the last checkpoint where one was ahead; a dead heat keeps it.
      let previous = 0;
      for (let checkpoint = 0; checkpoint + 1 <= lastCheckpoint; checkpoint++) {
        const now = orderAt(checkpoint);
        if (now === null) {
          previous = 0;
          continue;
        }
        if (now === 0) continue;
        // A pass: the order flipped, the next checkpoints don't flip it straight back, and it
        // still stands when they next cross the finish line, where official timing confirms the
        // order. (Two close cars on different lines can seem to swap at the same corners every lap.)
        const holds = Array.from({ length: HOLD_CHECKPOINTS }, (_, i) => orderAt(checkpoint + 1 + i) !== previous).every(Boolean);
        const atLine = orderAt(Math.min((Math.floor(checkpoint / CHECKPOINTS_PER_LAP) + 1) * CHECKPOINTS_PER_LAP, lastCheckpoint));
        const confirmed = atLine === null || atLine === now;
        if (previous !== 0 && now === -previous && holds && confirmed) {
          const passer = now === 1 ? replay.drivers[a].number : replay.drivers[b].number;
          counts.set(passer, (counts.get(passer) ?? 0) + 1);
        }
        previous = now;
      }
    }
  }
  return counts;
}
