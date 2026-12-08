// With the new solver the map and the timing tower read one place per car, so they never disagree
// (Soham, Shanghai 2026 at 16:48, 2026-11-29). Clock times are seconds after lights out.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { BACKWARDS_METRES, buildScene, drawnLapMetres, drawnSpots, JUMP_METRES, type Scene } from "../../scripts/mapTowerCheck";
import type { Point, Replay } from "../replayData";
import { removeTinyLoops } from "../smoothing";
import { prepareRace } from "../testRaces";
import { sharedEdges } from "./sharedPlace";
import { solveRace } from "./solveRace";
import type { RaceLines, RaceWithLines } from "./types";

const read = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;
const lines = read<Record<string, RaceLines>>("solver-data/pit-lines.json");
const RACE = "2026-round-02";

function withLines(race: string): RaceWithLines {
  const replay = read<Replay>(`public/data/${race}.json`);
  Object.assign(replay.track, removeTinyLoops(replay.track.outline, replay.track.heights, replay.track.sectorLines));
  return { replay, lines: lines[race] };
}

/** Times from `from` to `to` (clock seconds), every quarter second. */
const quarters = (from: number, to: number) => Array.from({ length: Math.round((to - from) * 4) + 1 }, (_, i) => from + i / 4);

describe("Shanghai 2026 with the new solver", () => {
  let scene: Scene;
  let lap: number;
  beforeAll(() => {
    const solved = solveRace({
      race: withLines(RACE),
      sameTrack: ["2024-round-05", "2025-round-02"].map(withLines),
      currentSpot: sharedEdges(prepareRace(`${RACE}.json`)).edgeSpot,
    });
    scene = buildScene(`${RACE}.json`, "solver", solved);
    lap = scene.along[scene.along.length - 1] / 10;
  }, 300000);

  /** The tower's order, and where the map draws each car (canvas px, and metres round the lap), at a clock time. */
  function moment(clock: number) {
    const seconds = scene.replay.lightsOut + clock;
    const standings = scene.standingsAt(seconds);
    const spots = drawnSpots(scene, standings, scene.carStates(seconds));
    const code = (name: string) => standings.find((s) => s.driver.code === name)!;
    const spot = (name: string): Point => spots.get(code(name).driver.number)!;
    const pitting = (name: string) => code(name).driver.pitStops.some((stop) => seconds >= stop.entry - 15 && seconds <= stop.exit + 15);
    return {
      place: (name: string) => standings.indexOf(code(name)),
      spot,
      /** How far (m) the map draws `ahead` in front of `behind` along the lap. */
      drawnLead: (ahead: string, behind: string) => {
        const [a, b] = [drawnLapMetres(scene, spot(ahead), undefined, pitting(ahead)).metres, drawnLapMetres(scene, spot(behind), undefined, pitting(behind)).metres];
        return ((((a - b) % lap) + 1.5 * lap) % lap) - 0.5 * lap;
      },
    };
  }

  it("keeps Ocon behind Colapinto on the map and in the tower from 16:30 to 16:45 (his feed jumps 300 m)", () => {
    const wrong = quarters(990, 1005).filter((clock) => {
      const now = moment(clock);
      return now.drawnLead("COL", "OCO") <= 0 || now.place("COL") > now.place("OCO");
    });
    expect(wrong).toEqual([]);
  });

  it("has Lawson ahead of Verstappen around 16:49, as official timing has him at both line crossings", () => {
    for (const clock of quarters(1005, 1015)) {
      const now = moment(clock);
      expect(now.place("LAW"), `${clock} s`).toBeLessThan(now.place("VER"));
      expect(now.drawnLead("LAW", "VER"), `${clock} s`).toBeGreaterThan(0);
    }
  });

  it("orders Colapinto and Gasly as the map draws them while Gasly is in the pit lane at 16:48", () => {
    for (const clock of quarters(1003, 1012)) {
      const now = moment(clock);
      const drawn = now.drawnLead("COL", "GAS");
      if (Math.abs(drawn) < 2) continue;
      expect(now.place("COL") < now.place("GAS"), `${clock} s: COL drawn ${drawn.toFixed(1)} m ahead`).toBe(drawn > 0);
    }
  });

  // Official times: Russell entered the lane first (16:31.9, Hamilton 16:33.1) and stood in his box
  // 16:39.6-16:42.9, Hamilton 16:42.9-16:45.4; Russell left the lane first (16:55.2, Hamilton 16:55.4).
  // A pass in the pit lane changes the order (Soham, 2026-11-30): entry order until Russell stops,
  // Hamilton ahead once past the stopped Russell, Russell ahead again from Hamilton leaving his box.
  it("keeps Russell and Hamilton in pit lane order: entry, the passes at their boxes, exit", () => {
    const expected = (clock: number) => (clock < 999.5 || clock >= 1005.5 ? "RUS" : clock >= 1002 && clock <= 1002.75 ? "HAM" : null);
    const wrong = quarters(993.25, 1015).flatMap((clock) => {
      const ahead = expected(clock);
      if (!ahead) return [];
      const behind = ahead === "RUS" ? "HAM" : "RUS";
      const now = moment(clock);
      const faults = [now.place(ahead) > now.place(behind) ? "tower" : "", now.drawnLead(ahead, behind) <= 0 ? "map" : ""].filter(Boolean);
      return faults.length ? [`${clock} s ${ahead} behind on the ${faults.join(" and ")}`] : [];
    });
    expect(wrong).toEqual([]);
  });

  it("draws Hamilton and Russell apart in the pit lane from 16:46 to 16:50", () => {
    for (const clock of quarters(1006, 1010)) {
      const now = moment(clock);
      const [a, b] = [now.spot("HAM"), now.spot("RUS")];
      // Both dots show: their centres are at least most of a dot (12 px) apart.
      expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${clock} s`).toBeGreaterThanOrEqual(10);
    }
  });
});

describe("Baku 2024 with the new solver", () => {
  let scene: Scene;
  beforeAll(() => {
    scene = buildScene("2024-round-17.json", "solver");
  }, 300000);

  // Hamilton and Ocon start from the pit lane, released at 0:13; the current chain hands them to the
  // shared places at 0:16, where they were drawn about 110 m backwards (the shared progress was still
  // the progress timeline's catch-up from behind the grid).
  it("moves the pit-lane starters on, without a jump or a step back, from their release to 0:25", () => {
    const lap = scene.along[scene.along.length - 1] / 10;
    const faults: string[] = [];
    for (const code of ["HAM", "OCO"]) {
      let last: { spot: Point; metres: number } | null = null;
      for (const clock of quarters(13, 25)) {
        const seconds = scene.replay.lightsOut + clock;
        const standings = scene.standingsAt(seconds);
        const number = standings.find((s) => s.driver.code === code)!.driver.number;
        const spot = drawnSpots(scene, standings, scene.carStates(seconds)).get(number)!;
        const metres = drawnLapMetres(scene, spot).metres;
        if (last) {
          const moved = Math.hypot(spot[0] - last.spot[0], spot[1] - last.spot[1]) * scene.metresPerPixel;
          const along = ((((metres - last.metres) % lap) + 1.5 * lap) % lap) - 0.5 * lap;
          if (moved > JUMP_METRES || along < -BACKWARDS_METRES) faults.push(`${code} ${clock} s: moved ${moved.toFixed(0)} m, ${along.toFixed(0)} m along`);
        }
        last = { spot, metres };
      }
    }
    expect(faults).toEqual([]);
  });
});
