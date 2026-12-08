// Leaving a Strategy race for the setup screen lets go of the race's pictures (their ResizeObserver,
// map and replay copy). Tests run without a browser, so the page is a small stand-in and the race is
// stubbed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderStrategy } from "./strategyView";

const pictures = vi.hoisted(() => ({ made: 0, disposed: 0 }));

vi.mock("./strategyMap", () => ({
  PitWallPictures: class {
    constructor() {
      pictures.made += 1;
    }
    show() {}
    draw() {}
    dispose() {
      pictures.disposed += 1;
    }
  },
}));
vi.mock("./animationSlots", () => ({ mountSlot: () => () => {} }));
vi.mock("./pickerWidth", () => ({ keepWidthWithPrefix: async () => {} }));
vi.mock("./timingTower", () => ({ tyreIcon: () => "" }));
vi.mock("./strategySim", () => {
  const state = { lap: 1, cars: [{ code: "AAA", finished: true, compoundsUsed: ["SOFT"] }] };
  const replay = { drivers: [{ code: "AAA", team: "Team" }] };
  return {
    buildRaceModel: () => ({ firstLap: 1, totalLaps: 1, pitLoss: {}, lapStatus: {}, longestStint: new Map(), replay }),
    startState: () => state,
    // No more calls: the first tick of a race ends it.
    nextDecision: () => ({ state, decision: null }),
    outcome: () => ({ playerPlace: 1, realPlace: 1, playerStops: [], realStops: [], ruleBroken: null }),
    wearFit: () => null,
    pitOptions: () => [],
    rivalsAhead: () => [],
    lapsToWindow: () => 0,
    applyCall: () => state,
  };
});
vi.mock("./strategyModel", () => ({
  STRATEGY_YEAR: 2026,
  LAP_INTERVAL_MS: 10,
  DIFFICULTIES: [],
  STATUS_LABELS: { GREEN: "Green" },
  strategyRounds: () => [{ round: 1, event: "Test", file: "2026-round-01.json" }],
  chooseRound: () => 1,
  canSimulate: () => true,
  driverChoices: () => [{ code: "AAA", team: "Team", color: "#000000" }],
  pitWallReadout: () => ({
    lap: 1,
    currentLap: 1,
    totalLaps: 1,
    finished: true,
    status: "GREEN",
    compound: "SOFT",
    tyreAge: 1,
    wearPerLap: null,
    longestStint: null,
    compoundsUsed: ["SOFT"],
    stopLaps: [],
    twoCompoundRule: false,
    pitLoss: null,
    position: 1,
    weather: null,
    wet: false,
  }),
  orderRows: () => [],
  finalRows: () => [],
  lapMessages: () => [],
  resultHeadline: () => "Done",
  compoundName: () => "Soft",
}));

class FakeElement {
  children: FakeElement[] = [];
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  className = "";
  textContent = "";
  innerHTML = "";
  value = "AAA";
  classList = { add: () => {}, remove: () => {}, toggle: () => {} };
  private readonly listeners = new Map<string, (event: unknown) => void>();
  get lastElementChild() {
    return this.children.at(-1);
  }
  append(...made: FakeElement[]) {
    this.children.push(...made);
  }
  prepend(made: FakeElement) {
    this.children.unshift(made);
  }
  replaceChildren(...made: FakeElement[]) {
    this.children = made;
  }
  addEventListener(type: string, listener: (event: unknown) => void) {
    this.listeners.set(type, listener);
  }
  fire(type: string) {
    this.listeners.get(type)?.({ preventDefault: () => {} });
  }
  setAttribute() {}
  removeAttribute() {}
  remove() {}
  focus() {}
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
  find(test: (element: FakeElement) => boolean): FakeElement | undefined {
    if (test(this)) return this;
    for (const child of this.children) {
      const found = child.find(test);
      if (found) return found;
    }
    return undefined;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  pictures.made = pictures.disposed = 0;
  vi.stubGlobal("document", { createElement: () => new FakeElement() });
  vi.stubGlobal("Option", FakeElement);
  vi.stubGlobal("location", { search: "", pathname: "/" });
  vi.stubGlobal("history", { replaceState: () => {} });
  vi.stubGlobal("window", { setTimeout, clearTimeout });
  vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => ({ drivers: [], lightsOut: 0 }) }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Opens Strategy and starts a race from the setup screen. */
async function startRace() {
  const host = new FakeElement();
  renderStrategy(host as unknown as HTMLElement);
  await vi.advanceTimersByTimeAsync(0);
  const start = () => host.find((element) => element.className === "pw-console pw-setup")!.fire("submit");
  const press = (text: string) => host.find((element) => element.textContent === text)!.fire("click");
  start();
  return { start, press };
}

describe("leaving a Strategy race", () => {
  it("disposes the race's pictures on Back", async () => {
    const { start, press } = await startRace();
    press("Back");
    expect(pictures).toEqual({ made: 1, disposed: 1 });
    start();
    press("Back");
    expect(pictures).toEqual({ made: 2, disposed: 2 });
  });

  it("disposes them on Play again", async () => {
    const { press } = await startRace();
    await vi.advanceTimersByTimeAsync(10);
    expect(pictures.disposed).toBe(0);
    press("Play again");
    expect(pictures).toEqual({ made: 1, disposed: 1 });
  });
});
