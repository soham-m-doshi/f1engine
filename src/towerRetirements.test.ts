// The timing tower's one view (Soham, 2026-11-20): one value column switched from the leader's cell
// between gap to the leader and interval, the tyre letter only, no tabs. Also the I-044 regression:
// retired cars were not greyed out and read "+N LAPS"; Albon and Russell retired at Sepang 2026
// without stopping on track, so their condition never became RETIRED.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isUnclassifiedRunner, resultTimeText } from "./points";
import { standingsAt } from "./replayData";
import { findRetirements, outOfRaceTags } from "./retirements";
import { loadRace, prepareRace, raceFiles } from "./testRaces";
import { gapModeFrom, leaderCell, otherGapMode, towerRowText, type GapMode } from "./timingTower";

const { replay, timeline, conditions } = prepareRace("2026-round-16.json");
const retirements = findRetirements(replay, conditions);

function rowsAt(seconds: number, mode: GapMode = "gap") {
  const tags = outOfRaceTags(retirements, seconds);
  return standingsAt(replay, timeline, conditions, seconds, new Set(tags.keys())).map((standing, index) => ({
    code: standing.driver.code,
    standing,
    ...towerRowText(standing, index, tags.get(standing.driver.number), mode),
  }));
}

const midRace = replay.lightsOut + 30 * 60;

describe("timing tower: one value column", () => {
  it("shows the gap to the leader by default: Leader for P1, the gap for P2", () => {
    const [p1, p2] = rowsAt(midRace);
    expect(gapModeFrom(null)).toBe("gap");
    expect(p1.value).toBe("Leader");
    expect(p2.value).toMatch(/^\+\d+\.\d$/);
  });

  it("switches to the interval and back from the leader's cell", () => {
    expect(otherGapMode("gap")).toBe("interval");
    expect(otherGapMode(otherGapMode("gap"))).toBe("gap");
    const gaps = rowsAt(midRace, "gap");
    const intervals = rowsAt(midRace, "interval");
    expect(intervals[0].value).toBe("Interval");
    // From P3 down, a car's interval (to the car ahead) is smaller than its gap to the leader.
    const seconds = (text: string) => Number(text.replace("+", ""));
    const timed = intervals.slice(2).filter((row, i) => /^\+\d+\.\d$/.test(row.value) && /^\+\d+\.\d$/.test(gaps[i + 2].value));
    expect(timed.length).toBeGreaterThan(5);
    for (const row of timed) {
      const gap = gaps.find((g) => g.code === row.code)!;
      expect(seconds(row.value), row.code).toBeLessThan(seconds(gap.value));
    }
  });

  it("says what the switch does in its tooltip and accessible name", () => {
    expect(leaderCell("gap").tooltip).toBe("Click to switch to Interval");
    expect(leaderCell("interval").tooltip).toBe("Click to switch to Gap to leader");
    expect(leaderCell("gap").label).toMatch(/gap to leader.*interval/i);
  });

  it("remembers only a valid choice", () => {
    expect(gapModeFrom("interval")).toBe("interval");
    expect(gapModeFrom("tyres")).toBe("gap");
  });

  it("never shows tyre age: each value is a gap, Leader / Interval, PIT or a retirement tag", () => {
    for (const seconds of [midRace, replay.raceFinish + 1]) {
      for (const mode of ["gap", "interval"] as const) {
        for (const row of rowsAt(seconds, mode)) {
          expect(row.value, row.code).toMatch(/^(Leader|Interval|PIT|DNF|DNS|OUT|\+\d+(:\d\d)?\.\d|\+\d+ Laps?)$/);
        }
      }
    }
  });

  it("has no tabs left in the page or the code", () => {
    expect(readFileSync("index.html", "utf8")).not.toMatch(/tower-tabs|data-column=/);
    expect(readFileSync("src/main.ts", "utf8")).not.toMatch(/TowerTab|TOWER_TAB/);
  });
});

describe("timing tower greying at the start (Soham, 2026-11-28)", () => {
  it("greys no pit lane starter and no car without a position fix, only cars that did not start", () => {
    const didNotStart = retirements.filter((r) => r.label === "DNS").map((r) => r.code);
    for (const seconds of [replay.lightsOut - 7, replay.lightsOut + 5]) {
      const greyed = rowsAt(seconds).filter((row) => row.retired);
      expect(greyed.map((row) => row.code).sort()).toEqual(didNotStart.sort());
    }
    // The only greying in the tower is the "retired" class: a missing position fix dims nothing.
    expect(readFileSync("src/timingTower.ts", "utf8")).not.toContain("no-signal");
  });
});

describe("timing tower rows for retired cars (Sepang 2026)", () => {
  it("greys out every retired car at the flag and tags it DNF, never laps down", () => {
    const rows = rowsAt(replay.raceFinish + 1);
    expect(retirements.map((r) => r.code).sort()).toEqual(["ALB", "BOT", "RUS"]);
    for (const { code } of retirements) {
      const row = rows.find((r) => r.code === code)!;
      expect(row.retired, code).toBe(true);
      expect(row.value, code).toBe("DNF");
    }
  });

  it("keeps a car running, with its real gap, until its final stop", () => {
    const bottas = retirements.find((r) => r.code === "BOT")!;
    const before = rowsAt(bottas.incidentTime - 5).find((r) => r.code === "BOT")!;
    expect(before.retired).toBe(false);
    expect(before.value).toMatch(/^(\+|PIT)/);
    expect(rowsAt(bottas.incidentTime).find((r) => r.code === "BOT")!.retired).toBe(true);
  });

  it("leaves cars that finished with their gaps", () => {
    const out = new Set(retirements.map((r) => r.code));
    for (const row of rowsAt(replay.raceFinish + 1)) if (!out.has(row.code)) expect(row.retired, row.code).toBe(false);
  });
});

// Close-out item 11 (2026-12-05): Albon, Barcelona 2026, ran to the flag 11 laps down (55 of 66), so the
// official result leaves him unclassified, but the tower and results read him as a lapped finisher.
describe("an unclassified car at the flag is NC, not lapped (Barcelona 2026)", () => {
  const barcelona = prepareRace("2026-round-07.json");
  const found = findRetirements(barcelona.replay, barcelona.conditions);
  const albon = found.find((r) => r.code === "ALB")!;
  const result = (code: string) => {
    const number = barcelona.replay.drivers.find((driver) => driver.code === code)!.number;
    return barcelona.replay.results.find((r) => r.number === number)!;
  };

  it("tags Albon NC from the flag, never before, and leaves him on track", () => {
    expect(albon.label).toBe("NC");
    expect(albon.parkedAt).toBeNull();
    expect(albon.inGarageFrom).toBe(Infinity);
    expect(outOfRaceTags(found, barcelona.replay.raceFinish - 60).has(albon.driverNumber)).toBe(false);
    expect(outOfRaceTags(found, barcelona.replay.raceFinish + 1).get(albon.driverNumber)).toBe("NC");
  });

  it("writes NC in the results, while classified cars keep their laps down or DNF", () => {
    expect(resultTimeText(result("ALB"), 66)).toBe("NC");
    expect(resultTimeText(result("BEA"), 66)).toBe("DNF");
    expect(resultTimeText(result("OCO"), 66)).toBe("+2 Laps");
  });

  it("calls only cars the official result leaves unclassified NC, in every race", () => {
    const named = raceFiles.flatMap((file) =>
      loadRace(file)
        .results.filter((r) => isUnclassifiedRunner(r))
        .map((r) => `${file} ${r.lastName}`),
    );
    expect(named).toEqual(["2026-round-01.json Stroll", "2026-round-07.json Albon"]);
  });
});

// Close-out item 5 (1), 2026-12-05: a car that retired into the pits never reads RETIRED, so it kept its
// frozen place among the running cars, and the car below it showed an interval to it ("+7 Laps", Albon
// below Bearman at Barcelona 2026, 5,405 s after lights out).
describe("no running car's interval is measured to a retired car (Barcelona 2026)", () => {
  const { replay: race, timeline: progress, conditions: carConditions } = prepareRace("2026-round-07.json");
  const out = findRetirements(race, carConditions);

  it("puts every car out of the race below every car still running, all race", () => {
    const wrong: string[] = [];
    for (let seconds = race.lightsOut + 20; seconds < race.raceFinish; seconds += 5) {
      const tags = outOfRaceTags(out, seconds);
      const standings = standingsAt(race, progress, carConditions, seconds, new Set(tags.keys()));
      standings.forEach((standing, index) => {
        const above = standings[index - 1];
        if (above && tags.has(above.driver.number) && !tags.has(standing.driver.number) && standing.condition !== "RETIRED") {
          wrong.push(`${Math.round(seconds - race.lightsOut)} s ${standing.driver.code} below ${above.driver.code}`);
        }
      });
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("gives Albon an interval to a running car once Bearman is out", () => {
    const seconds = race.lightsOut + 5405;
    const tags = outOfRaceTags(out, seconds);
    const standings = standingsAt(race, progress, carConditions, seconds, new Set(tags.keys()));
    const at = standings.findIndex((standing) => standing.driver.code === "ALB");
    expect(tags.has(standings[at - 1].driver.number)).toBe(false);
  });
});

// Close-out item 5 (2), 2026-12-05: the tower greyed a car that retired into the pits as it entered the
// pit lane, while the map kept it in full colour until it reached its box (10 s for each of 149 such
// retirements in 108 races). The tower now follows the map: out once parked on track or in the box.
describe("the tower greys a retired car exactly when the map fades it (Barcelona 2026)", () => {
  const { replay: race, timeline: progress, conditions: carConditions } = prepareRace("2026-round-07.json");
  const out = findRetirements(race, carConditions);

  it("agrees second by second around every retirement", () => {
    const wrong: string[] = [];
    for (const retirement of out.filter((r) => r.label === "DNF")) {
      const until = Math.min(Number.isFinite(retirement.inGarageFrom) ? retirement.inGarageFrom + 15 : race.raceFinish, race.raceFinish);
      for (let seconds = retirement.incidentTime - 15; seconds < until; seconds += 1) {
        const tags = outOfRaceTags(out, seconds);
        const standings = standingsAt(race, progress, carConditions, seconds, new Set(tags.keys()));
        const index = standings.findIndex((standing) => standing.driver.number === retirement.driverNumber);
        const standing = standings[index];
        const greyed = towerRowText(standing, index, tags.get(retirement.driverNumber)).retired;
        const parked = retirement.parkedAt !== null && seconds >= retirement.incidentTime && seconds < retirement.inGarageFrom;
        const faded = standing.condition === "RETIRED" || seconds >= retirement.inGarageFrom || parked;
        if (greyed !== faded) wrong.push(`${retirement.code} ${Math.round(seconds - race.lightsOut)} s tower ${greyed} map ${faded}`);
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("writes NC for Albon after the flag without greying him, as the map keeps him in colour", () => {
    const seconds = race.raceFinish + 1;
    const tags = outOfRaceTags(out, seconds);
    const standings = standingsAt(race, progress, carConditions, seconds, new Set(tags.keys()));
    const index = standings.findIndex((standing) => standing.driver.code === "ALB");
    expect(towerRowText(standings[index], index, tags.get(standings[index].driver.number))).toEqual({ retired: false, value: "NC" });
  });
});
