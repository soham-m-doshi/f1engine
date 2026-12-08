import { describe, expect, it } from "vitest";
import { addUnrecordedPitStops } from "./garageStops";
import { loadRace } from "./testRaces";

describe("addUnrecordedPitStops", () => {
  it("finds the garage stops the exported pit stops miss (Alonso and Stroll, Melbourne 2026)", () => {
    const melbourne = loadRace("2026-round-01.json");
    addUnrecordedPitStops(melbourne);
    for (const [code, minutes] of [["ALO", 15], ["STR", 17]] as const) {
      const driver = melbourne.drivers.find((d) => d.code === code)!;
      const garage = driver.pitStops.find((stop) => stop.boxOut! - stop.boxIn! > 60);
      expect(garage, code).toBeDefined();
      expect(Math.round((garage!.boxOut! - garage!.boxIn!) / 60), code).toBe(minutes);
      expect(garage!.entry, code).toBeLessThan(garage!.boxIn!);
      expect(garage!.exit, code).toBeGreaterThan(garage!.boxOut!);
    }
  });

  it("doesn't take cars queuing in the pit lane at a red flag for garage stops (Monza 2026)", () => {
    const monza = loadRace("2026-round-13.json");
    const before = monza.drivers.map((d) => d.pitStops.length);
    addUnrecordedPitStops(monza);
    expect(monza.drivers.filter((d, i) => d.pitStops.length !== before[i]).map((d) => d.code)).toEqual([]);
  });
});
