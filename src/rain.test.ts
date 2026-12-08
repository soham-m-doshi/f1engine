import { describe, expect, it } from "vitest";
import { rainMode } from "./rain";

describe("rainMode", () => {
  it("draws nothing on a dry track, whatever the motion setting", () => {
    expect(rainMode(false, false)).toBe("off");
    expect(rainMode(false, true)).toBe("off");
  });

  it("lets the drops fall while the weather says it's raining", () => {
    expect(rainMode(true, false)).toBe("falling");
  });

  it("draws a still picture instead of falling drops under reduced motion (RM-1)", () => {
    expect(rainMode(true, true)).toBe("still");
  });
});
