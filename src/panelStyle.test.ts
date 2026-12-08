import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = readFileSync("src/style.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Every top-level and media rule as its selector list and declarations. */
function rules(): { selectors: string[]; declarations: Map<string, string> }[] {
  return [...styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selectors: selector.split(",").map((part) => part.trim()),
    declarations: new Map([...body.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()])),
  }));
}

/** The value a selector gets for a property from rules naming it exactly (the last rule wins). */
function valueFor(selector: string, property: string): string | undefined {
  let value: string | undefined;
  for (const rule of rules()) if (rule.selectors.includes(selector) && rule.declarations.has(property)) value = rule.declarations.get(property);
  return value;
}

// PAN-1 (was PNL-1): the timing tower and the race control column share one card style (Soham, 2026-11-24).
describe("Replay side panels", () => {
  it("give the tower and the race control column the same background, radius and spacing variables", () => {
    for (const property of ["background", "border-radius", "--tower-pad", "--tower-gap"]) {
      expect(valueFor(".race-side", property), property).toBeDefined();
      expect(valueFor(".race-side", property), property).toBe(valueFor(".tower-panel", property));
    }
    expect(valueFor(".tower-panel", "background")).toBe("var(--panel)");
    expect(valueFor(".tower-panel", "border-radius")).toBe("var(--radius-lg)");
    expect(valueFor(".race-side", "padding")).toBe("var(--tower-pad)");
  });

  it("set the section titles and the header line like the tower's Lap line", () => {
    for (const selector of [".race-section-title", ".race-status-flag"]) {
      expect(valueFor(selector, "font-size"), selector).toBe(valueFor(".tower-lap", "font-size"));
      expect(valueFor(selector, "font-weight"), selector).toBe(valueFor(".tower-lap", "font-weight"));
      expect(valueFor(selector, "color"), selector).toBe("var(--text)");
    }
  });

  it("use no uppercase or letter-spaced headings in the race control column", () => {
    const sideRules = rules().filter(({ selectors }) => selectors.some((selector) => /\.race-(side|status|section)/.test(selector) && !/board/.test(selector)));
    expect(sideRules.length).toBeGreaterThan(5);
    const shouting = sideRules
      .filter(({ declarations }) => declarations.get("text-transform") === "uppercase" || declarations.has("letter-spacing"))
      .map(({ selectors }) => selectors.join(", "));
    expect(shouting).toEqual([]);
  });
});

// The playback bar matches the top toolbar (Soham, 2026-11-24): one rule, one set of tokens.
describe("toolbar controls", () => {
  const controls = [".home-button", ".race-picker", ".map-button", ".play", ".controls select"];

  it("share one height, text size, padding, border and radius", () => {
    for (const [property, expected] of [
      ["height", "var(--toolbar-height)"],
      ["font-size", "var(--toolbar-text)"],
      ["padding", "var(--toolbar-pad)"],
      ["border-radius", "var(--radius-md)"],
    ]) {
      for (const selector of controls) expect(valueFor(selector, property), `${selector} ${property}`).toBe(expected);
    }
    expect(styles).toMatch(/--toolbar-height:\s*32px;/);
  });

  it("space the playback bar like the header pickers and set the clock at the toolbar size", () => {
    expect(valueFor(".controls", "gap")).toBe("var(--toolbar-gap)");
    expect(valueFor(".replay-heading", "gap")).toBe("var(--toolbar-gap)");
    expect(valueFor(".clock", "font-size")).toBe("var(--toolbar-text)");
    expect(valueFor(".play", "background")).toBe("var(--accent)");
  });
});
