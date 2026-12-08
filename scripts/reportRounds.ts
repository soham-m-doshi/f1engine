// Which races a study report may use. Soham, 2026-12-08: 2026 rounds 17-22 stay on this machine, so a
// report committed to docs/ is worked out without them; the full report goes to the git-ignored cache.
import { mkdirSync } from "node:fs";

/** 2026 rounds whose data stays local (F1 TV and local-only rounds). */
export const LOCAL_ROUNDS_2026 = [17, 18, 19, 20, 21, 22];

/** Run with `--public` to write the committed report; without it, the full local one. */
export const PUBLIC_REPORT = process.argv.includes("--public");

/** Whether this race may feed the report being written. */
export function keepRound(year: number, round: number): boolean {
  return !PUBLIC_REPORT || year !== 2026 || !LOCAL_ROUNDS_2026.includes(round);
}

/** docs/<name> for the committed report, .data-cache/reports/<name> for the full local one. */
export function reportPath(name: string): string {
  if (PUBLIC_REPORT) return `docs/${name}`;
  mkdirSync(".data-cache/reports", { recursive: true });
  return `.data-cache/reports/${name}`;
}

/** One line for the report's header saying which rounds it covers. */
export function roundsNote(): string {
  return PUBLIC_REPORT
    ? `2026 rounds ${LOCAL_ROUNDS_2026[0]}-${LOCAL_ROUNDS_2026[LOCAL_ROUNDS_2026.length - 1]} are left out: their data stays local (full report: .data-cache/reports/, git-ignored).`
    : "Full local report, including the 2026 rounds whose data stays local: never commit or publish it.";
}
