// Which full-map panel is open: the starting grid, the results, or the Circle of Doom. They cover
// the same area, so at most one is open and opening one replaces whichever was open. Kept apart
// from the page so it can be tested without a browser (the grid, results and circle each failed
// to open while another was up: Soham, 2026-11-10).
export type Panel = "grid" | "results" | "circle";
export type Panels = Record<Panel, boolean>;

export const noPanelOpen: Panels = { grid: false, results: false, circle: false };

/** `panel` open and every other closed. */
export function opened(panel: Panel): Panels {
  return { ...noPanelOpen, [panel]: true };
}

/** `panel` closed, the others as they were. */
export function closed(panels: Panels, panel: Panel): Panels {
  return { ...panels, [panel]: false };
}

/** What a click on `panel`'s button does: open it (closing any other), or close it if it was open. */
export function toggled(panels: Panels, panel: Panel): Panels {
  return panels[panel] ? closed(panels, panel) : opened(panel);
}
