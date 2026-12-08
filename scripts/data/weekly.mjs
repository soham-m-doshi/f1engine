// What npm run data:weekly decides and says.
import { nextRound } from "./calendar.mjs";

/** The weekly run fetches again the rounds raced this recently: penalties and late data change them. */
export const REFRESH_DAYS = 14;

/** The seasons to update: this one, and in January the last one too (its final results settle late). */
export function weeklyYears(now) {
  const date = new Date(now);
  const year = date.getUTCFullYear();
  return date.getUTCMonth() === 0 ? [year - 1, year] : [year];
}

/** The coming weekend's sessions, in UTC. */
export function weekendLines(calendar, now) {
  const round = nextRound(calendar, now);
  if (!round) return [`No further ${calendar.year} rounds.`];
  const sessions = round.sessions.map((session) => `  ${session.kind} ${session.startUtc.slice(0, 16).replace("T", " ")} UTC${Date.parse(session.endUtc) <= now ? " (over)" : ""}`);
  return [`Next: round ${round.round}, ${round.event}${round.sprint ? " (sprint weekend)" : ""}`, ...sessions];
}
