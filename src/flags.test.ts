// Every driver in every exported race gets a flag (Soham, 2026-11-14: older races had none for 9 of 21
// drivers in 2021). Checked on all seasons, not just the one that was reported.
import { describe, expect, it } from "vitest";
import { driverCountry } from "./flags";
import { loadRace, raceFiles } from "./testRaces";

describe("driver flags", () => {
  it("knows the country of every driver in every exported race", () => {
    const missing = new Set<string>();
    for (const file of raceFiles) {
      for (const driver of loadRace(file).drivers) if (!driverCountry(driver.code)) missing.add(`${file.slice(0, 4)} ${driver.code}`);
    }
    expect([...missing].sort()).toEqual([]);
  });
});
