// Making exactly the team's real calls must give exactly the team's real finishing place.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import type { PitLossHistory } from "./pitStrategy";
import type { Replay } from "./replayData";
import { applyCall, buildRaceModel, outcome, pitOptions, playableDrivers, startState, type Call } from "./strategySim";
import { listedRaceFiles } from "./testRaces";

const history = JSON.parse(readFileSync("public/data/pit-loss-history.json", "utf8")) as PitLossHistory;

it("gives every playable driver their real place when the team's real calls are made", { timeout: 600_000 }, () => {
  const failures: string[] = [];
  let checked = 0;
  for (const file of listedRaceFiles) {
    let model;
    try {
      model = buildRaceModel(JSON.parse(readFileSync(`public/baked/${file}`, "utf8")) as Replay, history);
    } catch {
      continue;
    }
    for (const player of playableDrivers(model)) {
      const data = model.cars.get(player)!;
      let state = startState(model, player, "beginner");
      let notOffered: number | null = null;
      while (!state.cars.find((car) => car.code === player)!.finished) {
        const lap = state.lap + 1;
        const index = data.stopLaps.indexOf(lap);
        const call: Call = index >= 0 ? { kind: "pit", compound: data.stopCompounds[index] } : { kind: "stay" };
        if (call.kind === "pit" && !pitOptions(model, state).some((option) => option.kind === "pit" && option.compound === call.compound)) {
          notOffered ??= lap;
        }
        state = applyCall(model, state, call);
      }
      const result = outcome(model, state);
      checked++;
      if (result.playerPlace !== result.realPlace) failures.push(`${file} ${player}: P${result.playerPlace} vs P${result.realPlace}`);
      if (notOffered !== null) failures.push(`${file} ${player}: real stop on lap ${notOffered} not offered`);
    }
  }
  console.log(`invariant: ${failures.length} of ${checked} fail\n${failures.slice(0, 15).join("\n")}`);
  expect(failures).toEqual([]);
});
