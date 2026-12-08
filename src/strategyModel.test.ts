import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PitLossHistory } from "./pitStrategy";
import type { Replay } from "./replayData";
import {
  callLabel,
  canSimulate,
  chooseRound,
  decisionFacts,
  driverChoices,
  finalRows,
  lapMessages,
  orderRows,
  pitWallReadout,
  resultHeadline,
  stepToward,
  strategyRounds,
  type RaceListing,
} from "./strategyModel";
import { applyCall, buildRaceModel, nextDecision, outcome, startState, type RaceState } from "./strategySim";

const races = JSON.parse(readFileSync("public/data/races.json", "utf8")) as RaceListing[];
const history = JSON.parse(readFileSync("public/data/pit-loss-history.json", "utf8")) as PitLossHistory;
const monza = buildRaceModel(JSON.parse(readFileSync("public/baked/2026-round-13.json", "utf8")) as Replay, history);

describe("race picker", () => {
  it("offers only 2026 races, in round order, each once", () => {
    const rounds = strategyRounds(races);
    expect(rounds.length).toBeGreaterThan(0);
    expect(rounds.map((round) => round.round)).toEqual([...new Set(rounds.map((round) => round.round))].sort((a, b) => a - b));
    expect(rounds.every((round) => round.file.startsWith("2026-"))).toBe(true);
  });

  it("keeps a listed round and falls back to the latest for an unknown one", () => {
    const rounds = strategyRounds(races);
    expect(chooseRound(rounds, 13)).toBe(13);
    expect(chooseRound(rounds, 99)).toBe(rounds[rounds.length - 1].round);
    expect(chooseRound([], 13)).toBeNull();
  });
});

describe("Monza setup", () => {
  it("can be simulated and offers classified drivers, the winner first", () => {
    expect(canSimulate(monza)).toBe(true);
    const drivers = driverChoices(monza);
    expect(drivers[0].code).toBe(monza.winner);
    expect(drivers.every((driver) => monza.classified.has(driver.code))).toBe(true);
  });
});

describe("playing Monza", () => {
  const player = driverChoices(monza)[0].code;

  it("plays back lap by lap and lands exactly on the decision state", () => {
    let current: RaceState = startState(monza, player, "beginner");
    const target = nextDecision(monza, current);
    const laps: number[] = [];
    while (current.lap < target.state.lap) {
      current = stepToward(monza, current, target.state);
      laps.push(current.lap);
    }
    expect(current).toBe(target.state);
    laps.forEach((lap, i) => i > 0 && expect(lap).toBe(laps[i - 1] + 1));
  });

  it("shows every starter once in the order, the player marked, gaps rising", () => {
    const { state } = nextDecision(monza, startState(monza, player, "beginner"));
    const rows = orderRows(monza, state);
    expect(new Set(rows.map((row) => row.code)).size).toBe(rows.length);
    expect(rows.filter((row) => row.isPlayer).map((row) => row.code)).toEqual([player]);
    expect(rows[0].gap).toBe("Leader");
    const seconds = rows.filter((row) => /^\+\d+\.\d$/.test(row.gap)).map((row) => Number(row.gap.slice(1)));
    seconds.forEach((gap, i) => i > 0 && expect(gap).toBeGreaterThanOrEqual(seconds[i - 1]));
  });

  it("labels the pit cost as time lost by pitting, never lane time", () => {
    const { decision } = nextDecision(monza, startState(monza, player, "beginner"));
    expect(decision).not.toBeNull();
    const labels = decisionFacts(decision!).map((fact) => fact.label.toLowerCase());
    expect(labels).toContain("time lost by pitting");
    expect(labels.some((label) => label.includes("lane"))).toBe(false);
    expect(callLabel(decision!.options[0])).toBe("Stay out");
  });

  it("never pitting at dry Monza breaks the tyre rule and drops the player to last of the finishers", () => {
    let state = startState(monza, player, "beginner");
    for (let step = nextDecision(monza, state); step.decision; step = nextDecision(monza, state)) {
      state = applyCall(monza, step.state, { kind: "stay" });
    }
    const result = outcome(monza, state);
    expect(result.ruleBroken).not.toBeNull();
    const rows = finalRows(monza, state, result);
    const mine = rows.find((row) => row.isPlayer)!;
    expect(mine.position).toBe(result.playerPlace);
    expect(mine.gap).toBe("Penalty");
    expect(resultHeadline(result)).toMatch(new RegExp(`^You finished P${result.playerPlace}: `));
  });
});

describe("pit wall readings", () => {
  const player = driverChoices(monza)[0].code;

  it("agrees with the decision on gaps, pit cost and rejoin place", () => {
    const { state, decision } = nextDecision(monza, startState(monza, player, "beginner"));
    const readout = pitWallReadout(monza, state);
    expect(readout.position).toBe(decision!.position);
    expect(readout.ahead?.gap ?? null).toBe(decision!.gapAhead);
    expect(readout.behind?.gap ?? null).toBe(decision!.gapBehind);
    expect(readout.pitLoss).toBe(decision!.pitLossSeconds);
    expect(readout.rejoinPosition).toBe(decision!.rejoinPosition);
    expect(readout.tyreAge).toBe(decision!.tyreAge);
  });

  it("logs the player's own stop with the tyre fitted", () => {
    const { state, decision } = nextDecision(monza, startState(monza, player, "beginner"));
    const pit = decision!.options.find((call) => call.kind === "pit");
    if (pit?.kind !== "pit") throw new Error("Monza's first call offers no stop");
    const after = applyCall(monza, state, pit);
    expect(lapMessages(monza, state, after)).toContain(`Lap ${after.lap}: You pit for ${pit.compound.toLowerCase()}s`);
    expect(pitWallReadout(monza, after).compound).toBe(pit.compound);
    expect(pitWallReadout(monza, after).tyreAge).toBe(0);
  });

  it("has nothing to say when no lap was run", () => {
    const state = startState(monza, player, "beginner");
    expect(lapMessages(monza, state, state)).toEqual([]);
  });
});

describe("result headline", () => {
  const base = { order: [], playerStops: [], realStops: [], ruleBroken: null };
  it("says better, worse or the same against the team", () => {
    expect(resultHeadline({ ...base, playerPlace: 2, realPlace: 4 })).toContain("2 places better than the team's P4");
    expect(resultHeadline({ ...base, playerPlace: 5, realPlace: 4 })).toContain("1 place worse");
    expect(resultHeadline({ ...base, playerPlace: 4, realPlace: 4 })).toContain("the same as the team managed");
  });
});
