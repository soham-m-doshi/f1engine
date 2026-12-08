/** What the track map shows at one moment, for its `aria-label` and its spoken summary (A11Y-10, A11Y-12). */
export interface MapMoment {
  event: string;
  year: number;
  lap: number;
  totalLaps: number;
  onGrid: boolean;
  finished: boolean;
  /** Driver codes in running order, leader first. */
  order: string[];
}

/** "Lap 12 of 56: NOR leads, PIA second", or the grid and finish equivalents. */
export function mapSummary(moment: MapMoment): string {
  const [leader, second] = moment.order;
  if (moment.onGrid) return leader ? `On the grid, ${leader} on pole` : "On the grid";
  if (!leader) return `Lap ${moment.lap} of ${moment.totalLaps}`;
  const behind = second ? `, ${second} second` : "";
  if (moment.finished) return `Finished: ${leader} first${behind}`;
  return `Lap ${moment.lap} of ${moment.totalLaps}: ${leader} leads${behind}`;
}

/** The canvas's label: the race, then the summary ("Sepang 2026 track map, lap 12 of 56: NOR leads, PIA second"). */
export function mapLabel(moment: MapMoment): string {
  const summary = mapSummary(moment);
  return `${moment.event} ${moment.year} track map, ${summary.charAt(0).toLowerCase()}${summary.slice(1)}`;
}

/** Changes once per lap (and at the start and finish), so the summary is announced at most once a lap. */
export function mapMomentKey(moment: MapMoment): string {
  return moment.onGrid ? "grid" : moment.finished ? "finished" : `lap ${moment.lap}`;
}
