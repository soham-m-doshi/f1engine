import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCarConditions, type Replay } from "./replayData";
import { findRetirements } from "./retirements";

function loadRound(round: number): Replay {
  const file = new URL(`../public/data/2026-round-${String(round).padStart(2, "0")}.json`, import.meta.url);
  return JSON.parse(readFileSync(file, "utf-8")) as Replay;
}

describe("findRetirements", () => {
  const sepang = loadRound(16);
  const retirements = findRetirements(sepang, buildCarConditions(sepang));

  it("lists every car that didn't finish at Sepang", () => {
    expect(retirements.map((r) => r.code).sort()).toEqual(["ALB", "BOT", "RUS"]);
  });

  it("says why Bottas stopped (from Cadillac's report), not race control's clean-up messages", () => {
    const bottas = retirements.find((r) => r.code === "BOT")!;
    expect(bottas.cause).toMatch(/^Crashed/);
    for (const retirement of retirements) expect(retirement.cause).not.toMatch(/MARSHALS ON TRACK|RECOVERY VEHICLE/);
  });

  it("leaves Bottas on track until race control clears his sector after the recovery", () => {
    const bottas = retirements.find((r) => r.code === "BOT")!;
    expect(bottas.label).toBe("DNF");
    expect(bottas.incidentTime).toBeGreaterThan(700);
    expect(bottas.incidentTime).toBeLessThan(800);
    expect(bottas.inGarageFrom).toBeCloseTo(938.56, 1);
  });

  it("has Zandvoort's opening-lap retirements in their garages before the red-flag restart", () => {
    // Bearman retired into the pits on lap 2; Verstappen stopped on track and was recovered
    // during the 26-minute stoppage.
    const zandvoort = loadRound(12);
    // The track status feed shows the red flag ending after 2.5 minutes, but lap timing says the
    // cars didn't run again until 26 minutes later: the first lap 3 to finish is after the restart.
    const restart = Math.min(
      ...zandvoort.drivers.flatMap((d) => d.laps.filter((l) => l.lap === 3 && l.end != null).map((l) => l.end!)),
    );
    const early = findRetirements(zandvoort, buildCarConditions(zandvoort)).filter((r) => r.lap <= 2);
    expect(early.map((r) => r.code).sort()).toEqual(["BEA", "VER"]);
    for (const retirement of early) expect(retirement.inGarageFrom).toBeLessThan(restart);
  });

  it("puts a car that didn't start in its garage from the beginning", () => {
    const melbourne = loadRound(1);
    const piastri = findRetirements(melbourne, buildCarConditions(melbourne)).find((r) => r.code === "PIA")!;
    expect(piastri.label).toBe("DNS");
    expect(piastri.inGarageFrom).toBe(0);
  });

  it("dates Hadjar's Miami retirement to his crash, not to when his position data came back", () => {
    const miami = loadRound(4);
    const hadjar = findRetirements(miami, buildCarConditions(miami)).find((r) => r.code === "HAD")!;
    expect(hadjar.incidentTime).toBeGreaterThan(450);
    expect(hadjar.incidentTime).toBeLessThan(500);
  });

  it("calls Baku's lap 40 crash a collision: Norris, Gasly and Colapinto stopped together", () => {
    const baku = loadRound(15);
    const retirements = findRetirements(baku, buildCarConditions(baku));
    const numberOf = (code: string) => baku.drivers.find((d) => d.code === code)!.number;
    const norris = retirements.find((r) => r.code === "NOR")!;
    expect(norris.involved).toContain(numberOf("GAS"));
    expect(norris.cause).toMatch(/collision/i);
  });

  it("doesn't call Hadjar's Miami crash a collision with Gasly, who stopped 1.3 km away", () => {
    const miami = loadRound(4);
    const hadjar = findRetirements(miami, buildCarConditions(miami)).find((r) => r.code === "HAD")!;
    expect(hadjar.involved).not.toContain(miami.drivers.find((d) => d.code === "GAS")!.number);
    expect(hadjar.parkedAt).not.toBeNull();
  });

  it("parks Hadjar where he crashed at Turn 14, not where the timing fill drove him afterwards", () => {
    const miami = loadRound(4);
    const hadjar = findRetirements(miami, buildCarConditions(miami)).find((r) => r.code === "HAD")!;
    const raceClock = hadjar.incidentTime - miami.lightsOut;
    expect(raceClock).toBeGreaterThan(7 * 60 + 40);
    expect(raceClock).toBeLessThan(7 * 60 + 46);
    // Marshal sector 15 (his crash) is cleared at 12:37; the made-up stop by the line was in sector 19.
    expect(hadjar.inGarageFrom - miami.lightsOut).toBeCloseTo(12 * 60 + 37, -1);
  });
});
