// The starting grid screen: cars in grid order, pit-lane starters set apart, and how it closes.
import { afterEach, describe, expect, it, vi } from "vitest";
import { COMPOUND_STYLE } from "./colors";
import type { DriverReplay, Point, Replay } from "./replayData";
import { startFacing, startingCompound, StartingGrid, topDownCar } from "./startingGrid";
import { listedRaceFiles, loadRace } from "./testRaces";

interface FakeElement {
  className: string;
  innerHTML: string;
  style: Record<string, string>;
  attributes: Record<string, string>;
  children: FakeElement[];
  classes: Set<string>;
  classList: { toggle: (name: string, on: boolean) => void };
  setAttribute: (name: string, value: string) => void;
  append: (...added: FakeElement[]) => void;
  insertAdjacentHTML: (where: string, html: string) => void;
  addEventListener: (type: string, listener: () => void) => void;
  click: () => void;
  querySelectorAll: (selector: string) => FakeElement[];
}

/** A stand-in for a page element (tests run without a browser) that keeps what was put in it. */
function fakeElement(): FakeElement {
  const classes = new Set<string>();
  const listeners: (() => void)[] = [];
  const element: FakeElement = {
    className: "",
    innerHTML: "",
    style: {} as Record<string, string>,
    attributes: {} as Record<string, string>,
    children: [],
    setAttribute: (name, value) => {
      element.attributes[name] = value;
    },
    append: (...added) => {
      element.children.push(...added);
    },
    insertAdjacentHTML: (_where, html) => {
      element.innerHTML += html;
    },
    addEventListener: (_type, listener) => {
      listeners.push(listener);
    },
    click: () => listeners.forEach((listener) => listener()),
    querySelectorAll: () => [],
    classes,
    classList: {
      toggle: (name, on) => {
        if (on) classes.add(name);
        else classes.delete(name);
      },
    },
  };
  return element;
}

/** All the markup under an element. */
const markup = (element: FakeElement): string => element.innerHTML + element.children.map(markup).join("");

function showGrid(replay: Replay) {
  vi.stubGlobal("document", { createElement: fakeElement });
  vi.stubGlobal("window", { addEventListener: () => {} });
  const container = fakeElement();
  const onClose = vi.fn();
  const grid = new StartingGrid(container as unknown as HTMLElement, replay, onClose);
  const dialog = container.children[0];
  const find = (element: FakeElement): FakeElement | undefined =>
    element.className === "grid-slots" ? element : element.children.map(find).find(Boolean);
  return { grid, dialog, onClose, slots: find(dialog)!.children };
}

const codeIn = (slot: FakeElement) => slot.innerHTML.match(/<\/span> (\w{3})<\/span>/)?.[1];

function driver(code: string, gridPosition: number | null, pitLaneStart = false): DriverReplay {
  return { code, gridPosition, pitLaneStart, team: "Ferrari", color: "#e8002d", laps: [] } as unknown as DriverReplay;
}

const smallRace = {
  location: "Testville",
  year: 2026,
  firstLap: 1,
  track: {
    outline: [
      [0, 0],
      [10, 0],
      [20, 0],
      [30, 0],
      [30, 20],
    ],
  },
  drivers: [driver("CCC", null, true), driver("BBB", 2), driver("AAA", 1)],
} as unknown as Replay;

afterEach(() => vi.unstubAllGlobals());

describe("starting grid", () => {
  it("lines cars up from pole, with a car that has no grid position last", () => {
    const { slots } = showGrid(smallRace);
    expect(slots.map(codeIn)).toEqual(["AAA", "BBB", "CCC"]);
  });

  it("staggers the two rows", () => {
    const { slots } = showGrid(smallRace);
    expect(slots.map((slot) => slot.className.includes("grid-row-pole-side"))).toEqual([true, false, true]);
  });

  it("leaves a pit-lane starter's box empty and draws the car in the pit lane", () => {
    const { slots, dialog } = showGrid(smallRace);
    expect(slots[2].innerHTML).toContain("Pit lane");
    expect(slots[2].innerHTML).not.toContain("<svg");
    expect(dialog.innerHTML).toContain("CCC starts from the pit lane");
  });

  it("shows no pit lane when everyone starts on the grid", () => {
    const { dialog } = showGrid({ ...smallRace, drivers: [driver("AAA", 1)] });
    expect(markup(dialog)).not.toContain("grid-pit-lane");
  });

  it("is a labelled dialog that names the race and says how to close it", () => {
    const { dialog } = showGrid(smallRace);
    expect(dialog.attributes).toMatchObject({ role: "dialog", "aria-label": "Starting grid" });
    expect(dialog.innerHTML).toContain("Starting grid · Testville 2026");
    expect(dialog.innerHTML).toContain("press Esc to close");
  });

  it("starts hidden, shows and hides on request, and asks to close when clicked", () => {
    const { grid, dialog, onClose } = showGrid(smallRace);
    expect(dialog.className).toContain("hidden");
    dialog.classes.add("hidden");
    grid.setVisible(true);
    expect(dialog.classes.has("hidden")).toBe(false);
    grid.setVisible(false);
    expect(dialog.classes.has("hidden")).toBe(true);
    dialog.click();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("gives every driver of every listed race exactly one slot, pole first", () => {
    for (const file of listedRaceFiles) {
      const replay = loadRace(file);
      const { slots } = showGrid(replay);
      expect(slots.map(codeIn).sort(), file).toEqual(replay.drivers.map(({ code }) => code).sort());
      const pole = replay.drivers.find((entry) => entry.gridPosition === 1);
      if (pole) expect(codeIn(slots[0]), file).toBe(pole.code);
    }
  });
});

describe("starting tyre", () => {
  const laps = (...entries: [number, string][]) =>
    ({ laps: entries.map(([lap, compound]) => ({ lap, compound })) }) as unknown as DriverReplay;

  it("is the one on the first racing lap, even if that is not lap 1", () => {
    expect(startingCompound(laps([1, "SOFT"], [2, "HARD"]), 2)).toBe("HARD");
  });

  it("falls back to the first lap the driver has, or unknown with none", () => {
    expect(startingCompound(laps([5, "MEDIUM"]), 1)).toBe("MEDIUM");
    expect(startingCompound(laps(), 1)).toBe("UNKNOWN");
  });
});

describe("cars on the grid", () => {
  const along = (x: number): Point[] => [
    [0, 0],
    [x / 3, 0],
    [(2 * x) / 3, 0],
    [x, 0],
  ];

  it("face the way the track runs off the start line", () => {
    expect(startFacing(along(30))).toBe("right");
    expect(startFacing(along(-30))).toBe("left");
    expect(startFacing([[0, 0]])).toBe("right");
  });

  it("wear the team colour, the tyre colour and the logo", () => {
    const car = topDownCar("#e8002d", "SOFT", "right", "teams/ferrari.webp");
    expect(car).toContain('fill="#e8002d"');
    expect(car).toContain(`stroke="${COMPOUND_STYLE.SOFT.color}"`);
    expect(car).toContain('href="teams/ferrari.webp"');
    expect(car).not.toContain("NaN");
  });

  it("are drawn without a logo when there is none, and turn to face left", () => {
    const left = topDownCar("#e8002d", "SOFT", "left");
    expect(left).not.toContain("<image");
    expect(left).not.toBe(topDownCar("#e8002d", "SOFT", "right"));
  });
});
