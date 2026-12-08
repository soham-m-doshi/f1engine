import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  circleRingBox, fieldSpread, isBigHighlight, pickSpreadMoment, endsSection, placeCard, markTourOffered, nextSectionAfter, nextStep, sectionsForMode, stepsFor, previousStep, shouldOfferTour, skipMissing, startTour, stopTour, TOUR_OFF, TOUR_SEEN_KEY, TOUR_STEPS,
} from "./tourModel";

const sources = ["index.html", "src/main.ts", "src/predictView.ts", "src/fantasyView.ts", "src/strategyView.ts", "src/startingGrid.ts", "src/circleView.ts", "src/timingTower.ts"]
  .map((file) => readFileSync(file, "utf8"))
  .join("\n");

/** The names a selector relies on: ids, classes, data attributes. */
function names(selector: string): string[] {
  return [...selector.matchAll(/[#.]([a-z][\w-]*)|\[(data-[\w-]+)(?:=([\w-]+))?\]/gi)].map((m) => m[3] ?? m[2] ?? m[1]);
}

function memory(initial: Record<string, string> = {}) {
  const store = { ...initial };
  return { store, api: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) } };
}

describe("tour steps", () => {
  it("have unique ids and cards of at most two sentences", () => {
    expect(new Set(TOUR_STEPS.map((s) => s.id)).size).toBe(TOUR_STEPS.length);
    for (const step of TOUR_STEPS) expect(step.text.split(/[.!?](?:\s|$)/).filter(Boolean).length).toBeLessThanOrEqual(2);
  });

  it("point at elements the views really create", () => {
    for (const step of TOUR_STEPS) {
      for (const name of names(step.selector)) {
        if (name === "aria-selected") continue;
        const needle = name === "grid-button" || name === "circle-button" ? `"${name}"` : name.replace(/^data-/, "");
        const screen = /^pw-(driver|calls|difficulty)$/.exec(name);
        expect(sources, `${step.id}: ${name}`).toContain(screen ? `pitScreen("${screen[1]}"` : needle);
      }
    }
  });

  it("cover Replay, Predict and Strategy in order", () => {
    const modes = TOUR_STEPS.map((s) => s.mode);
    expect(modes[0]).toBe("replay");
    expect(modes.at(-1)).toBe("strategy");
    expect(modes.indexOf("predict")).toBeGreaterThan(modes.lastIndexOf("replay") - 1);
  });

  it("labels the fantasy team as optional", () => {
    expect(TOUR_STEPS.find((s) => s.id === "predict-team")!.text).toMatch(/Only for people who want to plan their actual F1 Fantasy team/);
  });
});

describe("tour state", () => {
  const count = 3;
  it("walks forward and back, and ends after the last step", () => {
    let s = startTour();
    s = nextStep(s, count);
    expect(s.index).toBe(1);
    expect(previousStep(s).index).toBe(0);
    expect(previousStep(startTour()).index).toBe(0);
    s = nextStep(nextStep(s, count), count);
    expect(s.active).toBe(false);
  });

  it("stops on request and ignores moves when off", () => {
    expect(stopTour()).toEqual(TOUR_OFF);
    expect(nextStep(TOUR_OFF, count)).toEqual(TOUR_OFF);
  });

  it("never loops when elements are missing: every step missing ends the tour", () => {
    let s = startTour();
    let moves = 0;
    while (s.active && moves < 100) {
      s = skipMissing(s, TOUR_STEPS[Math.min(s.index, count - 1)].id, count, 1);
      moves++;
    }
    expect(s.active).toBe(false);
    expect(moves).toBeLessThanOrEqual(count);
  });

  it("going back past a missing first step moves forward, never repeating it", () => {
    const s = skipMissing(startTour(), "a", count, -1);
    expect(s.index).toBe(1);
    expect(s.skipped).toEqual(["a"]);
  });
});

describe("first visit", () => {
  it("offers once, then never again", () => {
    const { api, store } = memory();
    expect(shouldOfferTour(() => api)).toBe(true);
    markTourOffered(() => api);
    expect(store[TOUR_SEEN_KEY]).toBe("1");
    expect(shouldOfferTour(() => api)).toBe(false);
  });

  it("never nags when storage throws", () => {
    const broken = () => {
      throw new Error("blocked");
    };
    expect(shouldOfferTour(broken)).toBe(false);
    expect(() => markTourOffered(broken)).not.toThrow();
  });
});

describe("sections", () => {
  it("Replay runs replay and grid; Predict and Strategy only themselves; elsewhere all", () => {
    expect(new Set(stepsFor(sectionsForMode("replay")).map((s) => s.section))).toEqual(new Set(["replay", "grid"]));
    expect(new Set(stepsFor(sectionsForMode("predict")).map((s) => s.section))).toEqual(new Set(["predict"]));
    expect(new Set(stepsFor(sectionsForMode("strategy")).map((s) => s.section))).toEqual(new Set(["strategy"]));
    expect(stepsFor(sectionsForMode("home"))).toHaveLength(TOUR_STEPS.length);
  });

  it("offers the next section at the end of each section, and Finish at the very end", () => {
    const all = stepsFor(sectionsForMode("home"));
    const lastReplay = all.map((s) => s.section).lastIndexOf("replay");
    expect(endsSection(all, lastReplay)).toBe(true);
    expect(nextSectionAfter(all, lastReplay)?.id).toBe("grid");
    expect(nextSectionAfter(all, lastReplay - 1)).toBeNull();
    expect(nextSectionAfter(all, all.length - 1)).toBeNull();
  });

  it("Back restores the starting panel of the step it leaves: grid, then driver card, then circle", () => {
    const panel = (id: string) => TOUR_STEPS.find((s) => s.id === id)!.panel ?? "none";
    expect(panel("grid-button")).toBe("none");
    expect(panel("grid-slot")).toBe("grid");
    expect(TOUR_STEPS.find((s) => s.id === "circle-button")!.panel).toBeUndefined();
    expect(panel("circle-ring")).toBe("circle");
  });
});

describe("card placement", () => {
  const view = { width: 1917, height: 835 };
  const card = { width: 360, height: 220 };
  it("lands in free space, touching neither, when the highlight and the opened card are on the right", () => {
    const highlight = { left: 1100, top: 120, right: 1700, bottom: 200 };
    const opened = { left: 1300, top: 400, right: 1700, bottom: 800 };
    const spot = placeCard([highlight, opened], card, view);
    expect(spot.kind).toBe("free");
    if (spot.kind === "free") {
      for (const box of [highlight, opened]) {
        expect(spot.x + card.width <= box.left || spot.x >= box.right || spot.y + card.height <= box.top || spot.y >= box.bottom).toBe(true);
      }
    }
  });
  it("uses a bottom sheet on a phone when the highlight is at the top, and a top sheet when it is at the bottom", () => {
    expect(placeCard([{ left: 0, top: 80, right: 300, bottom: 140 }], card, { width: 375, height: 800 })).toEqual({ kind: "sheet", edge: "bottom" });
    expect(placeCard([{ left: 0, top: 600, right: 300, bottom: 700 }], card, { width: 375, height: 800 })).toEqual({ kind: "sheet", edge: "top" });
  });
});

describe("Circle of Doom highlight", () => {
  it("covers only the ring, so the card lands beside it, never over it", () => {
    const view = { width: 1911, height: 827 };
    const canvas = { left: 300, top: 80, width: 1000, height: 640 };
    const ring = circleRingBox(canvas);
    expect(ring.right - ring.left).toBeLessThan(canvas.height);
    const spot = placeCard([ring], { width: 360, height: 240 }, view);
    expect(spot.kind).toBe("free");
    if (spot.kind === "free") {
      const outside = spot.x + 360 <= ring.left - 6 || spot.x >= ring.right + 6 || spot.y + 240 <= ring.top - 6 || spot.y >= ring.bottom + 6;
      expect(outside).toBe(true);
    }
    expect(isBigHighlight({ left: 0, top: 0, right: 1700, bottom: 700 }, view)).toBe(true);
    expect(isBigHighlight(ring, view)).toBe(false);
  });
});

describe("real clicks", () => {
  it("a step whose demo does something real is live, so the person clicks it", () => {
    for (const step of TOUR_STEPS) if (step.demo?.then) expect(step.demo.live, step.id).toBe(true);
  });
});

describe("advance on click", () => {
  it("only the open-once controls advance on a real click; Play and the like stay until Next", () => {
    const ids = TOUR_STEPS.filter((s) => s.advanceOnClick).map((s) => s.id);
    expect(ids).toEqual(["grid-button", "grid-slot", "circle-button"]);
    for (const step of TOUR_STEPS) if (step.advanceOnClick) expect(step.demo?.then, step.id).toBeDefined();
  });
});

describe("moment picker", () => {
  const bunched = [10.01, 10.02, 10.03, 10.04, 10.05];
  const spread = [10.0, 10.2, 10.45, 10.7, 10.9];
  const source = (overrides: Partial<Parameters<typeof pickSpreadMoment>[0]> = {}) => ({
    from: 0, to: 100, step: 10, greenAt: () => true, anyoneInPitLaneAt: () => false,
    progressAt: (t: number) => (t < 50 ? bunched : spread), ...overrides,
  });
  it("skips a bunched field and chooses a spread one", () => {
    expect(fieldSpread(bunched)).toBeLessThan(0.2);
    expect(fieldSpread(spread)).toBeGreaterThan(0.6);
    expect(pickSpreadMoment(source())).toBe(50);
  });
  it("skips Safety Car and pit-lane moments", () => {
    expect(pickSpreadMoment(source({ greenAt: (t) => t >= 70 }))).toBe(70);
    expect(pickSpreadMoment(source({ anyoneInPitLaneAt: (t) => t < 80 }))).toBe(80);
  });
  it("gives the best spread when none reaches the target, and null when nothing is green", () => {
    expect(pickSpreadMoment(source({ progressAt: (t) => (t === 30 ? [10, 10.3, 10.5] : bunched) }))).toBe(30);
    expect(pickSpreadMoment(source({ greenAt: () => false }))).toBeNull();
  });
});
