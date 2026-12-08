import type { Replay } from "./replayData";

// The 2021 and 2022 results give a lapped finisher's status as "+1 Lap", "+2 Laps" and so on (291 results),
// where the later seasons say "Lapped". The app only knew "Finished" and "Lapped", so these cars counted as
// retirements: no reason, listed with the retired cars (Giovinazzi, 12th in Bahrain 2021).
const LAPS_DOWN = /^\+\d+ Laps?$/i;

/** Gives every lapped finisher the status "Lapped", whichever way the season's results wrote it. */
export function normaliseResultStatuses(replay: Replay): void {
  for (const result of replay.results) if (LAPS_DOWN.test(result.status)) result.status = "Lapped";
}
