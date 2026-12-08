import type { TeamPitStop } from "./points";
import type { Replay } from "./replayData";

/** public/data/pitstops-YEAR.json: DHL's ten fastest stops of each race, by round. */
export interface OfficialPitStops {
  source: string;
  rounds: Record<string, { event: string; stops: { code: string; seconds: number; lap: number; irregular: boolean }[] }>;
}

/**
 * Each team's fastest pit stop at this race, and which team made the fastest stop of all.
 *
 * DHL publishes the official stationary times of the ten fastest stops of each race. A team in
 * that list gets its official time. A team that isn't was slower than the tenth stop, so the
 * app's own measurement from the car's speed trace is used, but never faster than that tenth
 * time (speed traces tick about four times a second, so they can be a few tenths out).
 */
export function teamFastestStops(
  replay: Replay,
  official: OfficialPitStops | null,
): { stops: Map<string, TeamPitStop>; fastestTeam: string | null } {
  const teamOf = new Map(replay.drivers.map((driver) => [driver.code, driver.team]));
  const listed = (official?.rounds[String(replay.round)]?.stops ?? []).filter((stop) => !stop.irregular);
  const slowestListed = listed.length ? Math.max(...listed.map((stop) => stop.seconds)) : 0;

  const stops = new Map<string, TeamPitStop>();
  for (const stop of listed) {
    const team = teamOf.get(stop.code);
    const current = team ? stops.get(team) : undefined;
    if (team && (!current || stop.seconds < current.seconds)) stops.set(team, { seconds: stop.seconds, official: true });
  }
  for (const driver of replay.drivers) {
    if (stops.get(driver.team)?.official) continue;
    for (const stop of driver.pitStops) {
      if (stop.entry < replay.lightsOut || stop.boxIn === null || stop.boxOut === null) continue;
      const seconds = Math.max(stop.boxOut - stop.boxIn, slowestListed);
      const current = stops.get(driver.team);
      if (!current || seconds < current.seconds) stops.set(driver.team, { seconds, official: false });
    }
  }

  const fastestTeam = listed.length
    ? (teamOf.get(listed.reduce((best, stop) => (stop.seconds < best.seconds ? stop : best)).code) ?? null)
    : ([...stops].sort((a, b) => a[1].seconds - b[1].seconds)[0]?.[0] ?? null);
  return { stops, fastestTeam };
}
