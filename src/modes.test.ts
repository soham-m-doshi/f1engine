import { describe, expect, it } from "vitest";
import { MODES, modeFromUrl, urlForMode } from "./modes";

describe("modes in the address", () => {
  it.each(MODES)("opens %s again from the address it writes", (mode) => {
    const race = new URLSearchParams("year=2026&round=3");
    expect(modeFromUrl(urlForMode(mode, race))).toBe(mode);
  });

  it("opens the home for a missing or unknown mode", () => {
    expect(modeFromUrl("")).toBe("home");
    expect(modeFromUrl("?mode=live")).toBe("home");
    expect(modeFromUrl("?mode=live&year=2026&round=3")).toBe("home");
  });

  it("keeps old Replay links working: a race with no mode opens Replay", () => {
    expect(modeFromUrl("?year=2026&round=3")).toBe("replay");
    expect(modeFromUrl("?year=2025")).toBe("replay");
    expect(modeFromUrl("?year=2026&round=3&t=15:40")).toBe("replay");
  });

  it("keeps the race only for Replay", () => {
    const race = new URLSearchParams("year=2026&round=3&t=15:40");
    expect(urlForMode("replay", race)).toBe("?mode=replay&year=2026&round=3");
    expect(urlForMode("predict", race)).toBe("?mode=predict");
    expect(urlForMode("home", race)).toBe("");
  });
});
