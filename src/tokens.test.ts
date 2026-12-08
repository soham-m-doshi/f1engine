import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COLOR_TOKENS } from "./tokens";

const styles = readFileSync("src/style.css", "utf8");
const rootBlock = styles.match(/:root \{([\s\S]*?)\n\}/)?.[1] ?? "";
const cssName = (key: string) => `--${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

// COL-2 (was TOK-12): the canvas uses the same colours as the CSS.
describe("canvas colour tokens", () => {
  it.each(Object.entries(COLOR_TOKENS))("gives %s the value :root has", (key, value) => {
    const declared = rootBlock.match(new RegExp(`\\n\\s*${cssName(key)}: (#[0-9a-f]{6});`))?.[1];
    expect(declared, cssName(key)).toBe(value);
  });

  it("leaves no token's value typed out as a literal in the track map", () => {
    const literals = readFileSync("src/trackView.ts", "utf8").match(/["'`]#[0-9a-fA-F]{6}["'`]/g) ?? [];
    const tokenValues = new Set<string>(Object.values(COLOR_TOKENS));
    expect(literals.map((literal) => literal.slice(1, -1).toLowerCase()).filter((hex) => tokenValues.has(hex))).toEqual([]);
  });
});
