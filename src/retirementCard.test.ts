// The card about a retired car: what it says, where it opens over the map, and its two buttons.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RetirementCard } from "./retirementCard";
import type { Retirement } from "./retirements";
import { faded } from "./trackView";

/** Stand-in for a page node (tests run without a browser). */
class FakeNode {}

/** A part of the card found by its class: takes text and clicks. */
class FakePart extends FakeNode {
  textContent = "";
  private onClick = () => {};
  addEventListener(_type: string, listener: () => void) {
    this.onClick = listener;
  }
  click() {
    this.onClick();
  }
}

/** The card itself: finds a part only if its markup has that class. */
class FakeCard extends FakeNode {
  className = "";
  hidden = false;
  style = { left: "", top: "" };
  attributes: Record<string, string> = {};
  parentElement: unknown = null;
  parts = new Map<string, FakePart>();
  size = { width: 240, height: 150 };
  private markup = "";
  get innerHTML() {
    return this.markup;
  }
  set innerHTML(markup: string) {
    this.markup = markup;
    this.parts.clear();
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  querySelector(selector: string): FakePart | null {
    const name = selector.slice(1);
    if (!this.markup.includes(`class="${name}"`)) return null;
    const part = this.parts.get(name) ?? new FakePart();
    this.parts.set(name, part);
    return part;
  }
  getBoundingClientRect() {
    return this.size;
  }
  contains(target: unknown) {
    return target === this || [...this.parts.values()].includes(target as FakePart);
  }
}

const AREA = { width: 800, height: 600 };

const retirement: Retirement = {
  driverNumber: "77",
  code: "BOT",
  label: "DNF",
  lap: 23,
  incidentTime: 2000,
  inGarageFrom: 2100,
  cause: "Engine <failure> at turn 4",
  parkedAt: null,
  involved: [],
};

function setUp() {
  const element = new FakeCard();
  vi.stubGlobal("document", { createElement: () => element });
  const container = {
    append: (child: FakeCard) => (child.parentElement = container),
    getBoundingClientRect: () => AREA,
  };
  const onJump = vi.fn();
  const card = new RetirementCard(container as unknown as HTMLElement, onJump);
  const show = (changes: Partial<Retirement> = {}, at: [number, number] = [100, 200]) =>
    card.show({ ...retirement, ...changes }, "#00ff00", at, (seconds) => `t=${seconds}`);
  const part = (name: string) => element.querySelector(`.retirement-card-${name}`);
  const text = () => element.innerHTML.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  return { card, element, onJump, show, part, text };
}

beforeEach(() => vi.stubGlobal("Node", FakeNode));
afterEach(() => vi.unstubAllGlobals());

describe("retirement card", () => {
  it("stays closed until a car is picked, and is announced as a dialog", () => {
    const { element } = setUp();
    expect(element.hidden).toBe(true);
    expect(element.attributes.role).toBe("dialog");
  });

  it("says who is out, on which lap, when, and why", () => {
    const { element, show, part, text } = setUp();
    show();
    expect(element.hidden).toBe(false);
    expect(text()).toContain("BOT");
    expect(text()).toContain("DNF");
    expect(text()).toContain("Out after 23 laps · t=2000");
    expect(part("cause")!.textContent).toBe(retirement.cause);
  });

  it("never reads race control's words as markup", () => {
    const { element, show } = setUp();
    show();
    expect(element.innerHTML).not.toContain("<failure>");
  });

  it("marks the car with a faded version of its team colour", () => {
    const { element, show } = setUp();
    show();
    expect(element.innerHTML).toContain(`background:${faded("#00ff00")}`);
  });

  it("says a car that did not start has no laps, with nothing to jump to", () => {
    const { show, part, text } = setUp();
    show({ label: "DNS", lap: 0 });
    expect(text()).toContain("No laps");
    expect(text()).not.toContain("Out after");
    expect(part("jump")).toBeNull();
  });

  it("closes from its close button without moving the replay", () => {
    const { element, onJump, show, part } = setUp();
    show();
    part("close")!.click();
    expect(element.hidden).toBe(true);
    expect(onJump).not.toHaveBeenCalled();
  });

  it("closes and jumps to the incident of the car it is showing", () => {
    const { element, onJump, show, part } = setUp();
    show();
    show({ driverNumber: "11", code: "PER" });
    part("jump")!.click();
    expect(element.hidden).toBe(true);
    expect(onJump).toHaveBeenCalledTimes(1);
    expect(onJump.mock.calls[0][0]).toMatchObject({ driverNumber: "11", incidentTime: 2000 });
  });

  it("opens just right of the car", () => {
    const { element, show } = setUp();
    show({}, [100, 200]);
    expect(element.style).toEqual({ left: "116px", top: "188px" });
  });

  it("flips to the car's left, and moves up, rather than running off the map", () => {
    const { element, show } = setUp();
    show({}, [700, 580]);
    expect(element.style).toEqual({ left: "444px", top: "442px" });
  });

  it("stays inside the top and left edges, even on a map smaller than the card", () => {
    const { element, show } = setUp();
    element.size = { width: 900, height: 700 };
    show({}, [5, 5]);
    expect(element.style).toEqual({ left: "8px", top: "8px" });
  });

  it("knows a click on itself from a click on the map", () => {
    const { card, show, part } = setUp();
    show();
    expect(card.contains(part("close") as unknown as EventTarget)).toBe(true);
    expect(card.contains(new FakeNode() as unknown as EventTarget)).toBe(false);
    expect(card.contains(null)).toBe(false);
  });
});
