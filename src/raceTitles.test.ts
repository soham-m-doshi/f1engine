import { describe, expect, it } from "vitest";
import { underConstructionTitle } from "./raceTitles";

describe("race that can't be shown", () => {
  it("is titled with the race name and 'Under construction'", () => {
    expect(underConstructionTitle("Brazilian Grand Prix")).toBe("Brazilian Grand Prix - Under construction");
  });
});
