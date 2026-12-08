// Round pickers: options lost the word "Round ", but the box keeps the width it had with it.
import { afterEach, describe, expect, it, vi } from "vitest";
import { keepWidthWithPrefix } from "./pickerWidth";

const CHARACTER_WIDTH = 10;

/** Stand-in for a picker (tests run without a browser): as wide as its longest option. */
class FakeSelect {
  id = "race-picker";
  tabIndex = 0;
  style = { width: "", cssText: "" };
  attributes: Record<string, string> = {};
  options: { text: string }[];
  measurable = true;
  copy: FakeSelect | null = null;
  constructor(texts: string[]) {
    this.options = texts.map((text) => ({ text }));
  }
  cloneNode() {
    const copy = new FakeSelect(this.options.map((option) => option.text));
    copy.id = this.id;
    copy.measurable = this.measurable;
    return (this.copy = copy);
  }
  removeAttribute(name: string) {
    if (name === "id") this.id = "";
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  remove = () => {};
  getBoundingClientRect() {
    const longest = Math.max(0, ...this.options.map((option) => option.text.length));
    return { width: this.measurable ? longest * CHARACTER_WIDTH : 0 };
  }
}

function page(fonts?: { load: (font: string) => Promise<unknown> }) {
  const shown: FakeSelect[] = [];
  const body = {
    append: (element: FakeSelect) => {
      shown.push(element);
      element.remove = () => void shown.splice(shown.indexOf(element), 1);
    },
  };
  vi.stubGlobal("document", { fonts, body });
  vi.stubGlobal("getComputedStyle", () => ({ fontWeight: "600", fontSize: "14px", fontFamily: "Titillium" }));
  return shown;
}

async function keepWidth(picker: FakeSelect, prefix?: string) {
  await keepWidthWithPrefix(picker as unknown as HTMLSelectElement, prefix);
}

const picker = () => new FakeSelect(["1: Bahrain", "2: Saudi Arabia"]);
const widthOf = (text: string) => `${text.length * CHARACTER_WIDTH}px`;

afterEach(() => vi.unstubAllGlobals());

describe("round picker width", () => {
  it("makes the box as wide as when each option began with Round", async () => {
    page();
    const select = picker();
    await keepWidth(select);
    expect(select.style.width).toBe(widthOf("Round 2: Saudi Arabia"));
  });

  it("can measure with another word", async () => {
    page();
    const select = picker();
    await keepWidth(select, "Race ");
    expect(select.style.width).toBe(widthOf("Race 2: Saudi Arabia"));
  });

  it("leaves the words in the picker as they were", async () => {
    page();
    const select = picker();
    await keepWidth(select);
    expect(select.options.map((option) => option.text)).toEqual(["1: Bahrain", "2: Saudi Arabia"]);
  });

  it("gives the same width when run again after the list is refilled", async () => {
    page();
    const select = picker();
    await keepWidth(select);
    await keepWidth(select);
    expect(select.style.width).toBe(widthOf("Round 2: Saudi Arabia"));
  });

  it("measures on a copy nobody can see or reach, and takes it away afterwards", async () => {
    const shown = page();
    const select = picker();
    await keepWidth(select);
    const copy = select.copy!;
    expect(copy.style.cssText).toContain("visibility: hidden");
    expect(copy.attributes["aria-hidden"]).toBe("true");
    expect(copy.tabIndex).toBe(-1);
    expect(copy.id).toBe("");
    expect(select.id).toBe("race-picker");
    expect(shown).toEqual([]);
  });

  it("keeps the stylesheet's width if the copy can't be measured", async () => {
    const shown = page();
    const select = picker();
    select.measurable = false;
    await keepWidth(select);
    expect(select.style.width).toBe("");
    expect(shown).toEqual([]);
  });

  it("waits for the picker's own font before measuring", async () => {
    let loaded = () => {};
    const load = vi.fn(() => new Promise<void>((resolve) => (loaded = resolve)));
    page({ load });
    const select = picker();
    const done = keepWidth(select);
    expect(load).toHaveBeenCalledWith("600 14px Titillium");
    expect(select.copy).toBeNull();
    loaded();
    await done;
    expect(select.style.width).toBe(widthOf("Round 2: Saudi Arabia"));
  });

  it("still sets the width if the font fails to load", async () => {
    page({ load: () => Promise.reject(new Error("offline")) });
    const select = picker();
    await keepWidth(select);
    expect(select.style.width).toBe(widthOf("Round 2: Saudi Arabia"));
  });
});
