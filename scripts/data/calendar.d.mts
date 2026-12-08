export interface CalendarSession {
  kind: string;
  startUtc: string;
  endUtc: string;
  endEstimated: boolean;
}
export interface Calendar {
  year: number;
  rounds: { round: number; event: string; circuitId: string; sprint: boolean; sessions: CalendarSession[] }[];
}
export function buildCalendar(year: number, races: unknown[], openf1?: unknown[], fetchedAt?: string): Calendar;
export function calendarProblems(calendar: Calendar): string[];
export function calendarChanges(before: Calendar | null, after: Calendar): string[];
export function nextRound(calendar: Calendar, now?: number): Calendar["rounds"][number] | null;
