import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildNotifications, carIncidents, driverCodes, withoutReportsAfterRetiring } from "./notifications";
import { findRetirements } from "./retirements";
import { buildCarConditions, trackStatusAt, type Replay } from "./replayData";

function loadRound(round: number): Replay {
  const file = new URL(`../public/data/2026-round-${String(round).padStart(2, "0")}.json`, import.meta.url);
  return JSON.parse(readFileSync(file, "utf-8")) as Replay;
}

function incidentsOf(round: number) {
  const replay = loadRound(round);
  return { replay, incidents: carIncidents(replay, buildCarConditions(replay)) };
}

describe("red flags", () => {
  it("says what brought out Zandvoort's red flag: Verstappen's lap 1 crash", () => {
    const replay = loadRound(12);
    const redFlag = buildNotifications(replay, buildCarConditions(replay)).find((n) => n.kind === "redFlag")!;
    expect(redFlag.text).toMatch(/^Red flag · after VER/);
    const numberOf = (code: string) => replay.drivers.find((d) => d.code === code)!.number;
    expect(redFlag.involved).toEqual(expect.arrayContaining([numberOf("BOR"), numberOf("BOT")]));
  });
});

describe("car incidents are real incidents, not noise", () => {
  it("doesn't call cars slow behind the safety car (Miami had 44 such reports)", () => {
    const { replay, incidents } = incidentsOf(4);
    const slow = incidents.filter((n) => n.text.startsWith("Slow under yellow"));
    for (const notification of slow) expect(trackStatusAt(replay, notification.time)).not.toBe("SC");
    expect(slow.length).toBeLessThanOrEqual(3);
  });

  it("ignores the position feed freezing at Budapest (a dozen brief 'stops' with no flag)", () => {
    const { incidents } = incidentsOf(11);
    expect(incidents.filter((n) => n.text.startsWith("Stopped"))).toEqual([]);
  });

  it("doesn't report the whole field slowing for one yellow as separate incidents (Zandvoort)", () => {
    const { incidents } = incidentsOf(12);
    expect(incidents.filter((n) => n.text.startsWith("Slow under yellow")).length).toBeLessThanOrEqual(4);
  });

  it("still reports real stops: Bottas at Sepang, and both cars in Baku's collision", () => {
    expect(incidentsOf(16).incidents.some((n) => n.code === "BOT" && n.text.startsWith("Stopped on track"))).toBe(true);
    const baku = incidentsOf(15).incidents.filter((n) => n.text.startsWith("Stopped on track")).map((n) => n.code);
    expect(baku).toEqual(expect.arrayContaining(["NOR", "GAS"]));
  });

  it("doesn't report Hadjar again when his parked car's data comes back 19 minutes after his crash", () => {
    const replay = loadRound(4);
    const conditions = buildCarConditions(replay);
    const retirements = findRetirements(replay, conditions);
    const hadjar = retirements.find((r) => r.code === "HAD")!;
    const about = withoutReportsAfterRetiring(buildNotifications(replay, conditions), retirements).filter(
      (n) => n.kind === "car" && n.code === "HAD",
    );
    expect(about.every((n) => n.time <= hadjar.incidentTime + 90)).toBe(true);
    expect(about.filter((n) => n.text === "Out of the race")).toHaveLength(1);
  });
});

describe("race control messages about several cars", () => {
  it("finds every car a message names, so clicking it rings all of them", () => {
    expect(driverCodes("CAR 43 (COL) INCIDENT INVOLVING CARS 43 (COL) AND 44 (HAM) NOTED")).toEqual(["COL", "HAM"]);
  });
});
