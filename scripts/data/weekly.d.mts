import type { Calendar } from "./calendar.mjs";
export const REFRESH_DAYS: number;
export function weeklyYears(now: number): number[];
export function weekendLines(calendar: Calendar, now: number): string[];
