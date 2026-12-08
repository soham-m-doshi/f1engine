import type { Net } from "./data/net.mjs";
export function weekendFile(dataDir: string, year: number, round: number): string;
export function importWeekend(
  event: { year: number; round: number; event: string; date: string; sprint?: boolean },
  codes: string[],
  options: { net: Net; cacheDir: string; dataDir: string; force?: boolean },
): Promise<{ status: string; added: string[]; checked: string[]; missing: string[]; failed: string[]; conflicts: { code: string; check: string }[] }>;
