import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PitLossHistory } from "./pitStrategy";
import type { Compound } from "./replayData";
import {
  applyCall,
  buildRaceModel,
  nextDecision,
  outcome,
  playableDrivers,
  startState,
  wearFit,
  type Call,
  type Decision,
  type Difficulty,
  type RaceModel,
  type RaceState,
} from "./strategySim";
import { loadRace } from "./testRaces";

const history = JSON.parse(readFileSync("public/data/pit-loss-history.json", "utf8")) as PitLossHistory;

const modelCache = new Map<string, RaceModel>();
function modelFor(file: string): RaceModel {
  let model = modelCache.get(file);
  if (!model) {
    model = buildRaceModel(loadRace(file), history);
    modelCache.set(file, model);
  }
  return model;
}

const SEPANG = "2026-round-16.json";
const DRY_2026 = "2026-round-13.json";
const RACE_2024 = "2024-round-01.json";
const RACES = [SEPANG, DRY_2026, RACE_2024];

/** Runs the race lap by lap, asking `choose` for the call on every lap; returns every state visited. */
function runWith(model: RaceModel, player: string, difficulty: Difficulty, choose: (lap: number, state: RaceState) => Call): RaceState[] {
  let state = startState(model, player, difficulty);
  const states = [state];
  while (!state.cars.find((car) => car.code === player)!.finished) {
    state = applyCall(model, state, choose(state.lap + 1, state));
    states.push(state);
  }
  return states;
}

const stay: Call = { kind: "stay" };

/** The calls the team really made for this driver: pit on each real in-lap for the real compound. */
function realCalls(model: RaceModel, player: string): (lap: number) => Call {
  const data = model.cars.get(player)!;
  return (lap) => {
    const index = data.stopLaps.indexOf(lap);
    return index >= 0 ? { kind: "pit", compound: data.stopCompounds[index] } : stay;
  };
}

/** Walks the decisions of a stay-out race, returning every decision the player is offered. */
function stayOutDecisions(model: RaceModel, player: string, difficulty: Difficulty = "beginner"): Decision[] {
  const decisions: Decision[] = [];
  let state = startState(model, player, difficulty);
  for (;;) {
    const next = nextDecision(model, state);
    if (!next.decision) break;
    decisions.push(next.decision);
    state = applyCall(model, next.state, stay);
  }
  return decisions;
}

function midfieldDriver(model: RaceModel): string {
  const drivers = playableDrivers(model);
  return drivers[Math.floor(drivers.length / 2)];
}

function carIn(state: RaceState, code: string) {
  return state.cars.find((car) => car.code === code)!;
}

describe.each(RACES)("invariants on %s", (file) => {
  const model = modelFor(file);
  const player = midfieldDriver(model);

  it("keeps every car exactly once, never lets time or laps go backwards, and ages tyres by 1 or resets them", () => {
    const states = runWith(model, player, "beginner", realCalls(model, player));
    for (let i = 1; i < states.length; i++) {
      const before = states[i - 1];
      const after = states[i];
      expect(after.cars.length).toBe(model.cars.size);
      expect(new Set(after.cars.map((car) => car.code)).size).toBe(model.cars.size);
      expect(after.lap).toBeGreaterThanOrEqual(before.lap);
      for (const car of after.cars) {
        const previous = carIn(before, car.code);
        expect(car.raceTime).toBeGreaterThanOrEqual(previous.raceTime);
      }
      const playerBefore = carIn(before, player);
      const playerAfter = carIn(after, player);
      if (!playerBefore.finished) {
        const rose = playerAfter.tyreAge === playerBefore.tyreAge + 1;
        const reset = playerAfter.tyreAge === 0 && playerAfter.stops.length === playerBefore.stops.length + 1;
        expect(rose || reset).toBe(true);
      }
    }
  });

  it("returns new states and never changes the one it was given", () => {
    const initial = startState(model, player, "beginner");
    const snapshot = JSON.stringify(initial);
    const next = nextDecision(model, initial);
    applyCall(model, next.state, stay);
    expect(JSON.stringify(initial)).toBe(snapshot);
  });

  it("offers decisions with consistent fields, only on later laps, and never in the last 3 laps", () => {
    const decisions = stayOutDecisions(model, player);
    let previousLap = 0;
    for (const decision of decisions) {
      expect(decision.lap).toBeGreaterThan(previousLap);
      previousLap = decision.lap;
      expect(decision.lap).toBeLessThanOrEqual(model.totalLaps - 3);
      expect(decision.options[0]).toEqual(stay);
      expect(decision.options.length).toBeGreaterThan(1);
      expect(decision.position).toBeGreaterThanOrEqual(1);
      expect(decision.position).toBeLessThanOrEqual(model.cars.size);
      expect(decision.rejoinPosition).toBeGreaterThanOrEqual(1);
      expect(decision.pitLossSeconds).toBeGreaterThanOrEqual(0);
    }
  });

  it("charges a pit call within 0.5 s of the pit loss shown, under a neutralisation", () => {
    if (file !== SEPANG) return;
    const decisions = stayOutDecisions(model, player);
    const neutral = decisions.find((decision) => decision.reason === "safety car" || decision.reason === "virtual safety car");
    expect(neutral, "no neutralisation decision at Sepang").toBeDefined();
    if (!neutral) return;
    let state = startState(model, player, "beginner");
    state = nextDecisionAt(model, state, neutral.lap);
    const pit = neutral.options.find((option) => option.kind === "pit")!;
    const stayed = carIn(applyCall(model, state, stay), player).raceTime;
    const pitted = carIn(applyCall(model, state, pit), player).raceTime;
    expect(Math.abs(pitted - stayed - neutral.pitLossSeconds)).toBeLessThanOrEqual(0.5);
  });
});

/** The state just before `lap`, with the player staying out. */
function nextDecisionAt(model: RaceModel, start: RaceState, lap: number): RaceState {
  let state = start;
  while (state.lap + 1 < lap) state = applyCall(model, state, stay);
  return state;
}

describe("known case: the team's real calls", () => {
  for (const file of RACES) {
    for (const difficulty of ["beginner", "reaction"] as const) {
      it(`finishes within 2 places of the real result on ${file} (${difficulty})`, () => {
        const model = modelFor(file);
        const drivers = playableDrivers(model);
        const sample = [drivers[0], drivers[Math.floor(drivers.length / 2)], drivers[drivers.length - 1]];
        for (const player of sample) {
          const states = runWith(model, player, difficulty, realCalls(model, player));
          const result = outcome(model, states[states.length - 1]);
          expect(Math.abs(result.playerPlace - result.realPlace), `${player} placed ${result.playerPlace}, really ${result.realPlace}`).toBeLessThanOrEqual(2);
        }
      });
    }
  }
});

describe("sense", () => {
  it("makes a stop under the Safety Car cheaper than under green at Sepang", () => {
    const model = modelFor(SEPANG);
    const decisions = stayOutDecisions(model, midfieldDriver(model));
    const neutral = decisions.find((decision) => decision.reason === "safety car");
    const green = decisions.find((decision) => decision.reason === "pit window");
    expect(neutral, "no Safety Car decision").toBeDefined();
    expect(green, "no pit window decision").toBeDefined();
    expect(neutral!.pitLossSeconds).toBeLessThan(green!.pitLossSeconds);
  });

  it("does not reward staying out 15 laps past the pit window", () => {
    const model = modelFor(DRY_2026);
    const player = playableDrivers(model)[0];
    const window = stayOutDecisions(model, player).find((decision) => decision.reason === "pit window");
    expect(window, "no pit window decision").toBeDefined();
    const compound = (window!.options.find((option) => option.kind === "pit") as { compound: Compound }).compound;
    const pitInWindow = runWith(model, player, "beginner", (lap) => (lap === window!.lap ? { kind: "pit", compound } : stay));
    const pitLate = runWith(model, player, "beginner", (lap) => (lap === window!.lap + 15 ? { kind: "pit", compound } : stay));
    const inWindow = outcome(model, pitInWindow[pitInWindow.length - 1]);
    const late = outcome(model, pitLate[pitLate.length - 1]);
    expect(late.playerPlace).toBeGreaterThanOrEqual(inWindow.playerPlace);
  });

  it("flags the two-compound rule when a dry race is run without a stop", () => {
    const model = modelFor(DRY_2026);
    expect(model.dryRace).toBe(true);
    const player = playableDrivers(model)[0];
    const states = runWith(model, player, "beginner", () => stay);
    const result = outcome(model, states[states.length - 1]);
    expect(result.ruleBroken).not.toBeNull();
    expect(result.playerStops).toEqual([]);
  });

  it("does not flag the rule when the real calls are replayed", () => {
    const model = modelFor(DRY_2026);
    const player = playableDrivers(model)[0];
    const states = runWith(model, player, "beginner", realCalls(model, player));
    expect(outcome(model, states[states.length - 1]).ruleBroken).toBeNull();
  });
});

describe("edges", () => {
  it("offers only compounds that have a wear fit at Sepang", () => {
    const model = modelFor(SEPANG);
    for (const decision of stayOutDecisions(model, midfieldDriver(model))) {
      for (const option of decision.options) {
        if (option.kind === "pit") expect(wearFit(model, option.compound), `${option.compound} offered without a fit`).not.toBeNull();
      }
    }
  });

  it("offers wet-weather tyres only where their wear is fitted, in every race", () => {
    for (const file of RACES) {
      const model = modelFor(file);
      for (const decision of stayOutDecisions(model, midfieldDriver(model))) {
        for (const option of decision.options) {
          if (option.kind === "pit") expect(wearFit(model, option.compound)).not.toBeNull();
        }
      }
    }
  });

  it("does not throw on a race with a red flag", () => {
    const redFlagged = RACES.filter((file) => modelFor(file).lapStatus.includes("RED"));
    for (const file of redFlagged) {
      const model = modelFor(file);
      const player = midfieldDriver(model);
      expect(() => outcome(model, startState(model, player, "beginner"))).not.toThrow();
    }
  });

  it("never lists a retired driver as playable, and only lists classified finishers", () => {
    for (const file of RACES) {
      const model = modelFor(file);
      const playable = playableDrivers(model);
      expect(playable.length).toBeGreaterThan(0);
      for (const code of playable) expect(model.classified.has(code)).toBe(true);
      const retired = [...model.cars.keys()].filter((code) => !model.classified.has(code));
      for (const code of retired) expect(playable).not.toContain(code);
    }
  });

  it("is deterministic: the same calls give the same outcome", () => {
    const model = modelFor(DRY_2026);
    const player = midfieldDriver(model);
    const run = () => {
      const states = runWith(model, player, "reaction", realCalls(model, player));
      return outcome(model, states[states.length - 1]);
    };
    expect(run()).toEqual(run());
  });

  it("answers each decision query in under 50 ms", () => {
    const model = modelFor(DRY_2026);
    const player = midfieldDriver(model);
    let state = startState(model, player, "beginner");
    for (;;) {
      const started = performance.now();
      const next = nextDecision(model, state);
      expect(performance.now() - started).toBeLessThan(50);
      if (!next.decision) break;
      state = applyCall(model, next.state, stay);
    }
  });
});

describe("reaction difficulty", () => {
  const model = modelFor(DRY_2026);

  /** Finds a lap and player where a rival has old tyres and is the given distance away; returns the state before it. */
  function findCase(near: boolean): { state: RaceState; rival: string; player: string } | null {
    for (const player of playableDrivers(model)) {
      let state = startState(model, player, "reaction");
      while (!carIn(state, player).finished) {
        const lap = state.lap + 1;
        const me = carIn(state, player);
        for (const car of state.cars) {
          if (car.finished || car.code === player) continue;
          const data = model.cars.get(car.code)!;
          const nextStop = data.stopLaps[car.stops.length];
          if (nextStop === undefined || nextStop <= lap + 1 || model.lapStatus[lap] !== "GREEN") continue;
          const stintLaps = nextStop - (car.stops[car.stops.length - 1] ?? model.firstLap - 1);
          const old = car.tyreAge > 0.6 * stintLaps;
          const gap = Math.abs(car.raceTime - me.raceTime);
          if (old && (near ? gap <= 2.5 : gap >= 20)) return { state, rival: car.code, player };
        }
        state = applyCall(model, state, stay);
      }
    }
    return null;
  }

  it("makes a rival within 3 s on old tyres pit the lap after the player", () => {
    const found = findCase(true);
    expect(found, "no suitable close rival found").not.toBeNull();
    const { state, rival, player } = found!;
    const pitLap = state.lap + 1;
    const compound = model.cars.get(player)!.stopCompounds[0] ?? "HARD";
    const afterPit = applyCall(model, state, { kind: "pit", compound });
    const afterNext = applyCall(model, afterPit, stay);
    expect(carIn(afterNext, rival).stops).toContain(pitLap + 1);
    const real = model.cars.get(rival)!.stopLaps;
    expect(real).not.toContain(pitLap + 1);
  });

  it("leaves a rival 20 s away on its real schedule", () => {
    const found = findCase(false);
    expect(found, "no suitable distant rival found").not.toBeNull();
    const { state, rival, player } = found!;
    const compound = model.cars.get(player)!.stopCompounds[0] ?? "HARD";
    const afterPit = applyCall(model, state, { kind: "pit", compound });
    const afterNext = applyCall(model, afterPit, stay);
    expect(carIn(afterNext, rival).forcedStopLap).toBeUndefined();
  });

  it("does not respond in Beginner difficulty", () => {
    const found = findCase(true);
    expect(found).not.toBeNull();
    const { state, rival, player } = found!;
    const beginner: RaceState = { ...state, difficulty: "beginner" };
    const compound = model.cars.get(player)!.stopCompounds[0] ?? "HARD";
    const afterNext = applyCall(model, applyCall(model, beginner, { kind: "pit", compound }), stay);
    expect(carIn(afterNext, rival).forcedStopLap).toBeUndefined();
  });
});
