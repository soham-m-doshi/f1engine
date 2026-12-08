import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMPOUND_STYLE } from "./colors";
import { contrastRatio } from "./contrast";
import { FAN_PROJECT_NOTICE, FOOTER_NOTICE, HOME_ENTRIES } from "./homeModel";

const styles = readFileSync("src/style.css", "utf8");
const token = (name: string) => styles.match(new RegExp(`--${name}: (#[0-9a-f]{6})`))?.[1] ?? "";

/** The card's background at rest, hovered and pressed (`.home-quarter` in `src/style.css`). */
const CARD_STATES = { rest: token("panel"), hover: token("panel-raised"), pressed: token("background") };

/** Hue angle (0 to 360) and HSL saturation (0 to 1) of a `#rrggbb` colour. */
function hueAndSaturation(hex: string): { hue: number; saturation: number } {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
  const max = Math.max(red, green, blue);
  const spread = max - Math.min(red, green, blue);
  if (spread === 0) return { hue: 0, saturation: 0 };
  const sector = max === red ? ((green - blue) / spread + 6) % 6 : max === green ? (blue - red) / spread + 2 : (red - green) / spread + 4;
  const lightness = (max + max - spread) / 2;
  return { hue: sector * 60, saturation: spread / (1 - Math.abs(2 * lightness - 1)) };
}

function hueGap(first: string, second: string): number {
  const gap = Math.abs(hueAndSaturation(first).hue - hueAndSaturation(second).hue);
  return Math.min(gap, 360 - gap);
}

/** Tyre colours that have a hue (hard is near-white, unknown is grey). */
const TYRE_HUES = Object.values(COMPOUND_STYLE)
  .map((style) => style.color)
  .filter((colour) => hueAndSaturation(colour).saturation > 0.3);

describe("home screen", () => {
  it("lists the four modes in reading order, each with its own name and accent", () => {
    expect(HOME_ENTRIES.map((entry) => entry.mode)).toEqual(["replay", "predict", "strategy", "data"]);
    expect(new Set(HOME_ENTRIES.map((entry) => entry.name)).size).toBe(4);
    expect(new Set(HOME_ENTRIES.map((entry) => entry.accent)).size).toBe(4);
  });

  it("draws every card as a dark panel, not a coloured block", () => {
    const card = styles.match(/\.home-quarter \{[^}]*\}/)?.[0] ?? "";
    expect(card).toContain("background: var(--card);");
    expect(styles).toContain("--card: var(--panel);");
  });

  it.each(Object.entries(CARD_STATES))("keeps the name and description readable on a %s card (4.5:1)", (_, surface) => {
    for (const text of [token("text"), token("text-faint")]) {
      expect(contrastRatio(text, surface), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(HOME_ENTRIES)("keeps the $name glyph and rule visible on every card state (3:1)", (entry) => {
    for (const surface of Object.values(CARD_STATES)) {
      expect(contrastRatio(entry.accent, surface), surface).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(HOME_ENTRIES)("keeps the $name accent muted and away from the tyre hues", (entry) => {
    expect(hueAndSaturation(entry.accent).saturation).toBeLessThanOrEqual(0.6);
    for (const tyre of TYRE_HUES) expect(hueGap(entry.accent, tyre), tyre).toBeGreaterThanOrEqual(20);
  });

  it("keeps the four accents clearly different hues", () => {
    for (const [index, first] of HOME_ENTRIES.entries()) {
      for (const second of HOME_ENTRIES.slice(index + 1)) {
        expect(hueGap(first.accent, second.accent), `${first.name} and ${second.name}`).toBeGreaterThanOrEqual(40);
      }
    }
  });

  it.each(HOME_ENTRIES)("gives $name the accent the stylesheet uses", (entry) => {
    expect(styles).toContain(`--mode-${entry.mode}: ${entry.accent};`);
  });
});

// REF-11 (was BRD-6): one wording for the unofficial line, on the home strip and in the footer of every other screen.
describe("unofficial line", () => {
  const credits = readFileSync("CREDITS.md", "utf8");
  const homeStripText = credits.match(/\| Home strip [^|]*\| "([^"]+)" \|/)?.[1];

  it("gives the shared footer the home strip's text", () => {
    expect(FAN_PROJECT_NOTICE).toBe(homeStripText);
  });

  it("has the home strip and the footer read the one constant", () => {
    expect(readFileSync("src/homeView.ts", "utf8")).toContain("disclaimer.textContent = FAN_PROJECT_NOTICE;");
    expect(readFileSync("src/router.ts", "utf8")).toContain("footer.textContent = FOOTER_NOTICE;");
    expect(FOOTER_NOTICE.startsWith(FAN_PROJECT_NOTICE)).toBe(true);
    expect(readFileSync("src/homeView.ts", "utf8")).not.toContain(`"${FAN_PROJECT_NOTICE}"`);
  });
});
