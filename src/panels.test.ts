// Regression tests for the panel bugs Soham reported on 2026-11-10: with the Circle of Doom open the
// Starting grid button only toggled and showed nothing, and Results stayed on top of the grid and the circle.
import { describe, expect, it } from "vitest";
import { closed, noPanelOpen, opened, toggled, type Panel, type Panels } from "./panels";

const panelNames: Panel[] = ["grid", "results", "circle"];
const openPanels = (panels: Panels) => panelNames.filter((name) => panels[name]);

describe("full-map panels", () => {
  it("opens the starting grid while the Circle of Doom is open (the reported bug)", () => {
    expect(openPanels(toggled(opened("circle"), "grid"))).toEqual(["grid"]);
  });

  it("opens the circle and the grid while Results is open, which used to stay on top", () => {
    expect(openPanels(toggled(opened("results"), "grid"))).toEqual(["grid"]);
    expect(openPanels(toggled(opened("results"), "circle"))).toEqual(["circle"]);
  });

  it("closes a panel when its own button is pressed again", () => {
    for (const panel of panelNames) expect(openPanels(toggled(opened(panel), panel))).toEqual([]);
  });

  it("never has two panels open, whatever the order of clicks", () => {
    // Every sequence of up to five button presses.
    const walk = (panels: Panels, depth: number) => {
      expect(openPanels(panels).length).toBeLessThanOrEqual(1);
      if (depth === 0) return;
      for (const name of panelNames) walk(toggled(panels, name), depth - 1);
    };
    walk(noPanelOpen, 5);
  });

  it("opens Results by itself at the chequered flag over any other panel", () => {
    expect(openPanels(opened("results"))).toEqual(["results"]);
  });

  it("closing one panel leaves the others as they were", () => {
    expect(closed(opened("grid"), "results")).toEqual(opened("grid"));
  });
});
