import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = readFileSync("src/style.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/**
 * Rules allowed under 14 px (design standards 13.2, 2026-11-20 and 2026-11-24): the slim header controls
 * (I-037) and the playback bar that shares their size (2026-11-24), and the timing tower and its team
 * badge, kept as committed at Soham's request. The right-hand panel's 13 px goes through the `--text-panel`
 * token (I-055), checked by its own test below; the toolbar's 13.6 px goes through `--toolbar-text`.
 */
const EXCEPTIONS = [/^\.home-button,\s*\.race-picker,\s*\.map-button,\s*\.play,\s*\.controls select$|^\.clock$/, /\.tower-|\.timing-tower/, /^\.team-badge$/];

/** Every `selector { ... font-size: value ... }` in the stylesheet, media blocks included. */
function fontSizeRules(): { selector: string; value: string }[] {
  const rules: { selector: string; value: string }[] = [];
  for (const [, selector, body] of styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const [, value] of body.matchAll(/font-size:\s*([^;]+);/g)) rules.push({ selector: selector.trim(), value: value.trim() });
  }
  return rules;
}

/** The smallest size a value can reach, in px; em counts against a 16 px parent. */
function smallestPx(value: string): number {
  const sizes = [...value.matchAll(/([\d.]+)(rem|px|em)\b/g)].map(([, size, unit]) => Number(size) * (unit === "px" ? 1 : 16));
  if (value.startsWith("clamp(")) return sizes[0];
  return Math.min(...sizes);
}

describe("type scale", () => {
  it("finds the font sizes it checks", () => {
    expect(fontSizeRules().length).toBeGreaterThan(40);
  });

  // TXT-2 (was TYP-3): no text under 14 px (0.875rem) outside the documented exceptions.
  it("keeps every text at 14 px or more outside the documented exceptions", () => {
    const tooSmall = fontSizeRules()
      .filter(({ selector }) => !EXCEPTIONS.some((pattern) => pattern.test(selector)))
      .filter(({ value }) => /\d/.test(value) && smallestPx(value) < 14)
      .map(({ selector, value }) => `${selector}: ${value}`);
    expect(tooSmall).toEqual([]);
  });

  // I-055: Soham's 13 px for the Replay right-hand panel, one token, used only in that panel's rules.
  it("keeps the panel's 13 px token to the right-hand panel", () => {
    expect(styles).toMatch(/--text-panel:\s*0\.8125rem;/);
    const users = fontSizeRules().filter(({ value }) => value.includes("--text-panel"));
    expect(users.length).toBeGreaterThan(5);
    const elsewhere = users.filter(({ selector }) => !/^\.(race-status|race-feed|race-section|pit-)/.test(selector));
    expect(elsewhere.map(({ selector }) => selector)).toEqual([]);
  });

  it("keeps the slim toolbar controls at their agreed 0.85rem", () => {
    expect(styles).toMatch(/--toolbar-text:\s*0\.85rem;/);
    const slim = fontSizeRules().filter(({ selector }) => EXCEPTIONS[0].test(selector));
    expect(slim.length).toBe(2);
    for (const { value } of slim) expect(value).toBe("var(--toolbar-text)");
  });
});
