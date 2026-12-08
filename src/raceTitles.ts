// What the race title says when a race can't be shown: the race's name, then that it is being
// worked on, instead of a raw error (Soham, 2026-11-12). A broken race isn't the viewer's mistake,
// and the other races stay in the pickers.
export function underConstructionTitle(raceName: string): string {
  return `${raceName} - Under construction`;
}
