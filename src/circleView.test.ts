import { describe, expect, it } from "vitest";
import { spreadAround } from "./circleView";

const apart = (a: number, b: number) => Math.min((((a - b) % 1) + 1) % 1, (((b - a) % 1) + 1) % 1);

describe("spreadAround (Circle of Doom labels)", () => {
  it("leaves labels that already have room where they are", () => {
    spreadAround([0.1, 0.4, 0.8], 0.05).forEach((value, i) => expect(value).toBeCloseTo([0.1, 0.4, 0.8][i], 9));
  });

  it("fans out a Safety Car queue so no two labels overlap, centred on the queue", () => {
    const queue = Array.from({ length: 18 }, (_, i) => 0.6 + i * 0.004);
    const spread = spreadAround(queue, 0.03);
    for (let i = 0; i + 1 < spread.length; i++) expect(apart(spread[i], spread[i + 1])).toBeGreaterThanOrEqual(0.03 - 1e-9);
    const middle = spread.reduce((a, b) => a + b, 0) / spread.length;
    expect(middle).toBeCloseTo(0.6 + 17 * 0.002, 6);
  });

  it("handles a queue across the finish line", () => {
    const spread = spreadAround([0.98, 0.99, 0.0, 0.01], 0.05);
    const sorted = [0.98, 0.99, 0.0, 0.01].map((_, i) => spread[i]);
    for (let i = 0; i + 1 < sorted.length; i++) expect(apart(sorted[i], sorted[i + 1])).toBeGreaterThanOrEqual(0.05 - 1e-9);
  });
});
