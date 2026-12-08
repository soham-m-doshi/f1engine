import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Replay } from "./replayData";
import { markPitLaneStarters } from "./startReadings";

const load = (file: string) => JSON.parse(readFileSync(`public/data/${file}`, "utf8")) as Replay;

describe("markPitLaneStarters", () => {
  it("finds pit-lane starters the timing data doesn't flag (Lawson and Alonso, Monza 2026)", () => {
    const monza = load("2026-round-13.json");
    markPitLaneStarters(monza);
    const starters = monza.drivers.filter((driver) => driver.pitLaneStart);
    expect(starters.map((driver) => driver.code).sort()).toEqual(["ALO", "LAW"]);
    for (const driver of starters) expect(driver.pitStops[0].exit).toBeGreaterThan(monza.lightsOut);
  });

  it("doesn't take a misread wet start for pit-lane starts (Spa 2025)", () => {
    const spa = load("2025-round-13.json");
    markPitLaneStarters(spa);
    expect(spa.drivers.filter((driver) => driver.pitLaneStart && (driver.gridPosition ?? 99) < 15)).toEqual([]);
  });
});
