// The position-reading clean-up every replay goes through after loading, in one place so the app
// and the tests see exactly the same race.
import { buildTrackPositions, type Replay, type TrackPositions } from "./replayData";
import { addUnrecordedPitStops } from "./garageStops";
import { smoothPitLaneReadings } from "./pitLaneReadings";
import { normaliseResultStatuses } from "./resultStatuses";
import { projectStartBlackouts, retimeDistortedLaps, silentAtLightsOut } from "./retimeLaps";
import { dropImpossibleStartReadings, dropSharedPlaceholders, markPitLaneStarters } from "./startReadings";

/** Returns every car's track positions from the cleaned readings, so they needn't be worked out again. */
export function cleanReadings(replay: Replay): TrackPositions[] {
  const silent = silentAtLightsOut(replay);
  normaliseResultStatuses(replay);
  endLapsWhereTheNextStarts(replay);
  addUnrecordedPitStops(replay);
  dropSharedPlaceholders(replay);
  markPitLaneStarters(replay); // before dropImpossibleStartReadings clears the pit-lane readings
  dropImpossibleStartReadings(replay);
  smoothPitLaneReadings(replay);
  const positions = retimeDistortedLaps(replay);
  return buildTrackPositions(replay, positions, new Set(projectStartBlackouts(replay, silent)));
}

/**
 * A lap can't end after the next one starts (34 laps in 2024-2026, all at starts and restarts).
 * Either the lap's end is a copy of the next lap's end (Tsunoda at Suzuka 2024, read a lap behind
 * for the first minute of the restart), or the next lap's start is a placeholder at lights out
 * while the line crossing that really starts it is the lap's end (the whole field at Sepang 2026).
 */
function endLapsWhereTheNextStarts(replay: Replay): void {
  for (const driver of replay.drivers) {
    driver.laps.forEach((lap, i) => {
      const next = driver.laps[i + 1];
      if (!next || lap.end == null || lap.end <= next.start) return;
      const copiesNextEnd = next.end != null && Math.abs(lap.end - next.end) < 1;
      if (copiesNextEnd) lap.end = next.start;
      else next.start = lap.end;
    });
  }
}
