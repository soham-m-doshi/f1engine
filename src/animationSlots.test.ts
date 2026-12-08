// Animation slots: a labelled placeholder box that appears where it is put, and goes away again.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountSlot, type Slot } from "./animationSlots";

/** Typed as a record so a new slot can't be left out of these tests. */
const SLOTS = Object.keys({
  intro: true,
  raceLoading: true,
  modeSwitch: true,
  predictLoading: true,
  strategyDecision: true,
  emptyState: true,
  underConstruction: true,
} satisfies Record<Slot, true>) as Slot[];

/** Stand-in for a page element (tests run without a browser). */
class FakeElement {
  className = "";
  dataset: Record<string, string> = {};
  attributes: Record<string, string> = {};
  children: FakeElement[] = [];
  private parent: FakeElement | null = null;
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  append(child: FakeElement) {
    child.parent = this;
    this.children.push(child);
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this);
    this.parent = null;
  }
}

function mount(slot: Slot, host = new FakeElement()) {
  const unmount = mountSlot(slot, host as unknown as HTMLElement);
  return { host, unmount };
}

beforeEach(() => vi.stubGlobal("document", { createElement: () => new FakeElement() }));
afterEach(() => vi.unstubAllGlobals());

describe("animation slots", () => {
  it.each(SLOTS)("shows the %s placeholder where it is put", (slot) => {
    const { host } = mount(slot);
    expect(host.children).toMatchObject([{ className: "animation-slot", dataset: { slot }, attributes: { role: "img" } }]);
  });

  it("tells a screen reader which animation is coming, differently for every slot", () => {
    const labels = SLOTS.map((slot) => mount(slot).host.children[0].attributes["aria-label"]);
    for (const label of labels) expect(label).toMatch(/animation \(coming later\)$/);
    expect(new Set(labels).size).toBe(SLOTS.length);
  });

  it("adds to what the host already shows, and takes out only its own box", () => {
    const host = new FakeElement();
    const heading = new FakeElement();
    host.append(heading);
    const { unmount } = mount("emptyState", host);
    expect(host.children).toHaveLength(2);
    unmount();
    expect(host.children).toEqual([heading]);
  });

  it("removes one slot and leaves another showing", () => {
    const host = new FakeElement();
    const first = mount("raceLoading", host);
    mount("strategyDecision", host);
    first.unmount();
    expect(host.children.map((child) => child.dataset.slot)).toEqual(["strategyDecision"]);
  });

  it("does no harm when removed twice", () => {
    const { host, unmount } = mount("intro");
    unmount();
    unmount();
    expect(host.children).toEqual([]);
  });
});
