// The pit stop times shown with Results: DHL's official stationary times first, else the app's own.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { teamFastestStops, type OfficialPitStops } from "./pitStops";
import type { PitStop, Replay } from "./replayData";
import { loadRace } from "./testRaces";

const LIGHTS_OUT = 100;

/** A stop entered at `entry`, standing still for `seconds`, in a 22 s pit lane visit. */
function stop(seconds: number | null, entry = 500): PitStop {
  return {
    entry,
    exit: entry + 22,
    laneTime: 22,
    boxIn: seconds === null ? null : entry + 10,
    boxOut: seconds === null ? null : entry + 10 + seconds,
  };
}

function race(drivers: [code: string, team: string, stops: PitStop[]][]): Replay {
  return {
    round: 1,
    lightsOut: LIGHTS_OUT,
    drivers: drivers.map(([code, team, pitStops]) => ({ code, team, pitStops })),
  } as unknown as Replay;
}

function official(stops: [code: string, seconds: number, irregular?: boolean][]): OfficialPitStops {
  return {
    source: "test",
    rounds: {
      "1": { event: "Test", stops: stops.map(([code, seconds, irregular = false]) => ({ code, seconds, lap: 10, irregular })) },
    },
  };
}

describe("each team's fastest pit stop", () => {
  const replay = race([
    ["AAA", "Alpha", [stop(3.5)]],
    ["AAB", "Alpha", [stop(2.9)]],
    ["BBB", "Beta", [stop(4.1), stop(3.2, 900)]],
  ]);

  it("measures stationary time, not pit lane time, when there are no official times", () => {
    const { stops, fastestTeam } = teamFastestStops(replay, null);
    expect(stops.get("Alpha")?.seconds).toBeCloseTo(2.9);
    expect(stops.get("Beta")?.seconds).toBeCloseTo(3.2);
    expect(stops.get("Alpha")?.official).toBe(false);
    expect(fastestTeam).toBe("Alpha");
  });

  it("prefers a team's quickest official time over its own measurement", () => {
    const { stops, fastestTeam } = teamFastestStops(
      replay,
      official([
        ["AAA", 2.6],
        ["AAB", 2.4],
      ]),
    );
    expect(stops.get("Alpha")).toEqual({ seconds: 2.4, official: true });
    expect(fastestTeam).toBe("Alpha");
  });

  it("never shows an unlisted team as faster than the slowest listed stop", () => {
    const quick = race([
      ["AAA", "Alpha", [stop(2.5)]],
      ["BBB", "Beta", [stop(1.5)]],
    ]);
    const { stops, fastestTeam } = teamFastestStops(quick, official([["AAA", 2.5]]));
    expect(stops.get("Beta")).toEqual({ seconds: 2.5, official: false });
    expect(fastestTeam).toBe("Alpha");
  });

  it("ignores official stops marked irregular", () => {
    const { stops, fastestTeam } = teamFastestStops(replay, official([["BBB", 1.0, true]]));
    expect(stops.get("Beta")?.official).toBe(false);
    expect(stops.get("Beta")?.seconds).toBeCloseTo(3.2);
    expect(fastestTeam).toBe("Alpha");
  });

  it("ignores official times from another round", () => {
    const { stops } = teamFastestStops({ ...replay, round: 2 }, official([["AAA", 2.0]]));
    expect(stops.get("Alpha")?.official).toBe(false);
  });

  it("leaves out stops before the start and stops with no known stationary time", () => {
    const { stops, fastestTeam } = teamFastestStops(
      race([
        ["AAA", "Alpha", [stop(1.0, LIGHTS_OUT - 50)]],
        ["BBB", "Beta", [stop(null)]],
      ]),
      null,
    );
    expect(stops.size).toBe(0);
    expect(fastestTeam).toBeNull();
  });

  it("shows every team DHL listed at a real race with its official time", () => {
    const replay = loadRace("2026-round-01.json");
    const times = JSON.parse(readFileSync("public/data/pitstops-2026.json", "utf8")) as OfficialPitStops;
    const listed = times.rounds["1"].stops.filter((entry) => !entry.irregular);
    const { stops, fastestTeam } = teamFastestStops(replay, times);
    const teamOf = (code: string) => replay.drivers.find((driver) => driver.code === code)!.team;
    for (const entry of listed) {
      const team = teamOf(entry.code);
      const best = Math.min(...listed.filter((other) => teamOf(other.code) === team).map((other) => other.seconds));
      expect(stops.get(team), team).toEqual({ seconds: best, official: true });
    }
    const quickest = [...listed].sort((a, b) => a.seconds - b.seconds)[0];
    expect(fastestTeam).toBe(teamOf(quickest.code));
  });
});
