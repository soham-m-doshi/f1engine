import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { KERB_COLOR, SECTOR_COLORS } from "./trackView";

const styles = readFileSync("src/style.css", "utf8");
const token = (name: string) => styles.match(new RegExp(`--${name}: (#[0-9a-f]{6})`))?.[1] ?? "";

/** How far a colour is from grey: 0 for black, white and every grey between. */
function colourfulness(hex: string): number {
  const channels = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return Math.max(...channels) - Math.min(...channels);
}

describe("theme", () => {
  it("keeps the background and panels dark and neutral", () => {
    expect(token("background")).toBe("#000000");
    expect(colourfulness(token("panel"))).toBe(0);
  });

  it("gives buttons, sectors and kerbs a real colour", () => {
    for (const colour of [token("accent"), ...SECTOR_COLORS, KERB_COLOR]) {
      expect(colourfulness(colour), colour).toBeGreaterThan(100);
    }
  });

  it.each(["previews/walkthrough.html", "previews/animations.html"])("gives %s the replay page's own colours", (file) => {
    const preview = readFileSync(file, "utf8");
    const previewToken = (name: string) => preview.match(new RegExp(`--${name}:(#[0-9a-f]{6})`))?.[1] ?? "";
    for (const name of ["background", "panel", "border", "text", "text-faint", "accent", "on-accent"]) {
      expect(previewToken(name), name).toBe(token(name));
    }
  });

  it("keeps the three sectors different colours", () => {
    expect(new Set(SECTOR_COLORS).size).toBe(3);
  });

  // REF-1 (was A11Y-1): normal text needs 4.5:1, no rounding. #2b2b31 is the starting grid's tarmac.
  it.each([
    ["text-on-tarmac", "#2b2b31"],
    ["status-bad", token("background")],
    ["status-bad", token("panel")],
    ["status-bad", token("panel-raised")],
  ])("gives --%s text 4.5:1 on %s", (name, surface) => {
    expect(contrastRatio(token(name), surface)).toBeGreaterThanOrEqual(4.5);
  });

  // The race control header's flag symbols and the Overtake Mode battery (Soham, 2026-11-24): 3:1 on the panel.
  it.each(["flag-green", "flag-yellow", "flag-double-yellow", "flag-red", "flag-sc", "flag-vsc", "flag-chequered", "flag-neutral", "status-good"])(
    "gives --%s 3:1 on the panel",
    (name) => {
      expect(token(name), name).toMatch(/^#[0-9a-f]{6}$/);
      expect(contrastRatio(token(name), token("panel"))).toBeGreaterThanOrEqual(3);
    },
  );

  // REF-1 (was A11Y-2): the empty animation slot's dashed edge is 3:1 on its fill and on the page.
  it("gives the animation slot placeholder a 3:1 edge", () => {
    const edge = styles.match(/\.animation-slot \{[^}]*border: 1px dashed var\(--([\w-]+)\)/)?.[1] ?? "";
    for (const surface of ["panel", "background"]) {
      expect(contrastRatio(token(edge), token(surface)), surface).toBeGreaterThanOrEqual(3);
    }
  });

  // REF-3 (was A11Y-6): an overlay faded out with opacity must also leave the tab order.
  it("hides every faded-out overlay from the keyboard", () => {
    const hiddenRules = [...styles.matchAll(/\n(\.[\w-]+)\.hidden \{([^}]*)\}/g)];
    expect(hiddenRules.length).toBeGreaterThanOrEqual(3);
    for (const [, selector, body] of hiddenRules) {
      if (body.includes("opacity: 0")) expect(body, selector).toContain("visibility: hidden");
    }
  });

  // REF-5 (was RM-1): every CSS transition or animation has a reduced-motion rule that turns it off.
  it("turns off every transition and animation under reduced motion", () => {
    const css = styles.replace(/\/\*[\s\S]*?\*\//g, "");
    const reducedBlocks = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\r?\n\}/g)].map((m) => m[1]);
    const selectors = (list: string) => list.split(",").map((selector) => selector.trim());
    const calmed = new Set(
      reducedBlocks.flatMap((block) =>
        [...block.matchAll(/([^{}]+)\{[^}]*(?:transition|animation): none[^}]*\}/g)].flatMap((m) => selectors(m[1])),
      ),
    );
    let rest = css;
    for (const block of reducedBlocks) rest = rest.replace(block, "");
    const moving = [...rest.matchAll(/([^{}]+)\{[^}]*(?:transition|animation):[^}]*\}/g)].flatMap((m) => selectors(m[1]));
    expect(moving.length).toBeGreaterThanOrEqual(8);
    for (const selector of moving) expect(calmed, selector).toContain(selector);
  });
});
