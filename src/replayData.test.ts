import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildNotifications, cleanRaceControlText, firstDriverCode } from "./notifications";
import { flagDisplay, pitPhaseText } from "./raceStatus";
import { lightsOn } from "./startLights";
import {
  activeSectorFlags,
  buildCarConditions,
  flaggedTimingSectors,
  pitPhase,
  timingSectorOfMarshalSector,
  buildProgressTimeline,
  currentLap,
  lapFraction,
  positionAt,
  inPitLane,
  lapsCompletedAtFirstSight,
  lineCrossings,
  lineCrossingTime,
  secondsBehind,
  standingsAt,
  trackStatusAt,
  type DriverReplay,
  type Point,
  type Replay,
} from "./replayData";
import { formatGap, tyreIcon } from "./timingTower";

const sepang = JSON.parse(readFileSync("public/data/2026-round-16.json", "utf8")) as Replay;
const timeline = buildProgressTimeline(sepang);
const conditions = buildCarConditions(sepang);
const driver = (code: string): DriverReplay => sepang.drivers.find((d) => d.code === code)!;
const replayEnd = (sepang.frameCount - 1) * sepang.frameSeconds;
/** When the leader (Antonelli) finished lap 9: the start of his lap 10. */
const endOfLap9 = sepang.drivers.find((d) => d.code === "ANT")!.laps.find((lap) => lap.lap === 10)!.start;
const codesAt = (seconds: number) => standingsAt(sepang, timeline, conditions, seconds).map((s) => s.driver.code);

describe("Sepang replay data", () => {
  it("has every 2026 driver with a position slot for every frame", () => {
    expect(sepang.drivers).toHaveLength(22);
    for (const d of sepang.drivers) {
      expect(d.x).toHaveLength(sepang.frameCount);
      expect(d.y).toHaveLength(sepang.frameCount);
    }
  });

  it("only uses tyre compounds the app can draw (missing ones become UNKNOWN)", () => {
    const known = ["SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET", "UNKNOWN"];
    for (const d of sepang.drivers) for (const lap of d.laps) expect(known).toContain(lap.compound);
  });

  it("puts the finish line next to the pole-sitter on the grid", () => {
    const pole = positionAt(sepang, driver("VER"), 0)!;
    const [lineX, lineY] = sepang.track.sectorLines[0];
    expect(Math.hypot(pole[0] - lineX, pole[1] - lineY)).toBeLessThan(300); // 30 m
  });
});

describe("currentLap", () => {
  it("shows Leclerc switching from softs to intermediates after his lap 3 stop", () => {
    const leclerc = driver("LEC");
    expect(currentLap(leclerc, 10).compound).toBe("SOFT");
    const lap4 = leclerc.laps.find((lap) => lap.lap === 4)!;
    expect(currentLap(leclerc, lap4.start + 1)).toMatchObject({ compound: "INTERMEDIATE", tyreLaps: 1 });
  });

  it("starts the replay on the first racing lap, lap 3, after the failed formation lap", () => {
    expect(sepang.firstLap).toBe(3);
    expect(currentLap(driver("VER"), sepang.lightsOut + 1).lap).toBe(3);
  });
});

describe("pit lane", () => {
  it("knows the five drivers who pitted for intermediates and started from the pit lane", () => {
    const pitStarters = sepang.drivers.filter((d) => d.pitLaneStart).map((d) => d.code);
    expect(pitStarters.sort()).toEqual(["BOR", "HUL", "PER", "PIA", "STR"]);
  });

  it("has Piastri in the pit lane at lights out and out of it a lap later", () => {
    expect(inPitLane(driver("PIA"), sepang.lightsOut)).toBe(true);
    expect(inPitLane(driver("PIA"), 120)).toBe(false);
  });
});

describe("trackStatusAt", () => {
  it("is green at the start, safety car from the end of lap 9, green again at the finish", () => {
    expect(trackStatusAt(sepang, 0)).toBe("GREEN");
    expect(trackStatusAt(sepang, endOfLap9 + 30)).toBe("SC");
    expect(trackStatusAt(sepang, sepang.raceFinish)).toBe("GREEN");
  });
});

describe("lapFraction", () => {
  const square: Point[] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];

  it("measures smoothly along the track, not just at outline points", () => {
    expect(lapFraction(square, [5, 0])).toBeCloseTo(0.125);
    expect(lapFraction(square, [10, 5])).toBeCloseTo(0.375);
  });
});

describe("lap counting from positions", () => {
  it("starts grid cars before the first racing lap and counts a lap at each line crossing", () => {
    expect(lapsCompletedAtFirstSight(3, 0.97)).toBe(1); // on the grid, just behind the line
    expect(lapsCompletedAtFirstSight(3, 0.05)).toBe(2); // already past the line
    expect(lineCrossings(0.98, 0.02)).toBe(1);
    expect(lineCrossings(0.4, 0.45)).toBe(0);
    expect(lineCrossings(0.02, 0.98)).toBe(-1);
  });

  it("times a line crossing within the frame: 0.1 lap before and 0.3 after means a quarter through", () => {
    expect(lineCrossingTime(10, 0.9, 0.3, 0.5)).toBeCloseTo(4.625); // frame 9 (4.5 s) + 0.25 x 0.5 s
  });

  it("keeps Leclerc on the lead lap after his long pit stop (he was never lapped)", () => {
    const leclerc = standingsAt(sepang, timeline, conditions, endOfLap9 - 0.5).find((s) => s.driver.code === "LEC")!;
    expect(leclerc.gapToLeader).toMatchObject({ seconds: expect.any(Number) });
  });
});

describe("standingsAt", () => {
  it("shows the official grid order before lights out", () => {
    expect(codesAt(0).slice(0, 7)).toEqual(["VER", "HAM", "ANT", "LEC", "NOR", "PIA", "RUS"]);
  });

  it("keeps the pit-lane starters at the back until they leave the pit lane", () => {
    const justAfterStart = codesAt(sepang.lightsOut + 2);
    expect(justAfterStart.slice(0, 3)).toEqual(["VER", "HAM", "ANT"]);
    expect(justAfterStart.slice(-5).sort()).toEqual(["BOR", "HUL", "PER", "PIA", "STR"]);
  });

  it("matches the official order at the end of lap 9 (ANT, VER, RUS)", () => {
    expect(codesAt(endOfLap9 - 0.5).slice(0, 3)).toEqual(["ANT", "VER", "RUS"]);
  });

  it("finishes all 22 in the official order, retirements last", () => {
    const official = sepang.results.map((r) => sepang.drivers.find((d) => d.number === r.number)!.code);
    expect(codesAt(replayEnd)).toEqual(official);
  });

  it("marks Lawson as having no position at the start, where his data is missing", () => {
    const lawson = standingsAt(sepang, timeline, conditions, 0).find((s) => s.driver.code === "LAW")!;
    expect(lawson.position).toBeNull();
  });

  it("gives every car but the leader a gap that grows down the order", () => {
    const standings = standingsAt(sepang, timeline, conditions, endOfLap9 - 0.5);
    expect(standings[0].gapToLeader).toBeUndefined();
    const seconds = standings
      .slice(1)
      .map((s) => s.gapToLeader)
      .filter((gap) => gap !== undefined && "seconds" in gap)
      .map((gap) => (gap as { seconds: number }).seconds);
    expect(seconds[0]).toBeGreaterThan(0);
    expect(seconds).toEqual([...seconds].sort((a, b) => a - b));
  });

  it("puts VER about 0.9 s behind ANT at the end of lap 9, like the official timing", () => {
    const verstappen = standingsAt(sepang, timeline, conditions, endOfLap9 - 0.5)[1];
    expect(verstappen.driver.code).toBe("VER");
    expect((verstappen.interval as { seconds: number }).seconds).toBeCloseTo(0.9, 0);
  });
});

describe("secondsBehind", () => {
  it("finds when the car ahead was at this car's progress", () => {
    const ahead = Float64Array.from([0, 0.1, 0.2, 0.3, 0.4]); // 0.1 laps per frame
    expect(secondsBehind(ahead, 0.2, 4, 0.25)).toBeCloseTo(0.5); // 2 frames ago
  });
});


describe("tyreIcon", () => {
  it("draws a ? tyre instead of crashing on a compound name it doesn't know", () => {
    expect(tyreIcon("None" as never)).toContain(">?<");
  });
});

describe("formatGap", () => {
  it("writes gaps as the broadcast tower does: seconds, minutes past a minute, laps", () => {
    expect(formatGap({ seconds: 1.234 })).toBe("+1.2");
    expect(formatGap({ seconds: 68.06 })).toBe("+1:08.1");
    expect(formatGap({ seconds: 119.97 })).toBe("+2:00.0");
    expect(formatGap({ laps: 1 })).toBe("+1 Lap");
    expect(formatGap({ laps: 2 })).toBe("+2 Laps");
  });
});

describe("activeSectorFlags", () => {
  it("shows the double yellow in marshal sector 5 on lap 5, and clears it 10 s later", () => {
    expect(activeSectorFlags(sepang, sepang.lightsOut + 397).get(5)).toBe("DOUBLE YELLOW");
    expect(activeSectorFlags(sepang, sepang.lightsOut + 407).has(5)).toBe(false);
  });
});

describe("flag sectors", () => {
  it("draws the sector lines where the official sector times put them (26% and 59.5% of the lap)", () => {
    const [, sector2, sector3] = sepang.track.sectorLines.map((line) => lapFraction(sepang.track.outline, line));
    expect(sector2).toBeCloseTo(0.26, 1);
    expect(sector3).toBeCloseTo(0.6, 1);
  });

  it("puts marshal zones 4-5 (marshals at turn 3) in sector 1 and 17-18 (turn 15) in sector 3", () => {
    expect([4, 5].map((zone) => timingSectorOfMarshalSector(sepang, zone))).toEqual([1, 1]);
    expect([17, 18].map((zone) => timingSectorOfMarshalSector(sepang, zone))).toEqual([3, 3]);
  });

  it("reports one whole sector for the lap 5 double yellow, even though two zones are flagged", () => {
    expect(flaggedTimingSectors(sepang, sepang.lightsOut + 397)).toEqual({ flag: "DOUBLE YELLOW", sectors: [1] });
    expect(flaggedTimingSectors(sepang, sepang.lightsOut + 407)).toBeNull();
  });
});

describe("pitPhase", () => {
  it("shows Leclerc heading to his box, then a stop timer, then his 12.2 s stop time, never lane time", () => {
    const leclerc = driver("LEC");
    const { entry, boxIn, boxOut, exit } = leclerc.pitStops[0];
    expect(pitPhaseText(pitPhase(leclerc, entry + 1, sepang.lightsOut))).toBe("to box");
    expect(pitPhase(leclerc, boxIn! + 2, sepang.lightsOut)).toMatchObject({ phase: "stopped", stoppedFor: 2 });
    expect(pitPhaseText(pitPhase(leclerc, boxIn! + 2, sepang.lightsOut))).toBe("stop 2.0 s");
    expect(pitPhaseText(pitPhase(leclerc, boxOut! + 1, sepang.lightsOut))).toBe("stop 12.2 s ✓");
    expect(pitPhase(leclerc, exit + 1, sepang.lightsOut)).toBeNull();
  });

  it("shows pit-lane starters as a pit lane start, with no timer, until they're released", () => {
    expect(pitPhaseText(pitPhase(driver("PIA"), sepang.lightsOut + 5, sepang.lightsOut))).toBe("Pit lane start");
  });
});

describe("starting lights", () => {
  it("lights one red light a second over the last five seconds, then all go out", () => {
    expect([-6, -5, -4.5, -3, -1, -0.1, 0, 1].map(lightsOn)).toEqual([0, 1, 1, 3, 5, 5, 0, 0]);
  });
});

describe("flagDisplay", () => {
  it("names the sector for a sector yellow, but a safety car takes priority", () => {
    const sectorFlag = { flag: "DOUBLE YELLOW" as const, timingSectors: [1] };
    expect(flagDisplay({ onGrid: false, status: "YELLOW", sectorFlag }).label).toBe("DOUBLE YELLOW · Sector 1");
    expect(flagDisplay({ onGrid: false, status: "SC", sectorFlag }).label).toBe("Safety car");
    expect(flagDisplay({ onGrid: true, status: "GREEN", sectorFlag: null }).label).toBe("Standing start");
    expect(flagDisplay({ onGrid: false, status: "GREEN", sectorFlag: null }).label).toBe(""); // blank when green
  });
});

describe("buildCarConditions", () => {
  const frameAt = (seconds: number) => Math.floor(seconds / sepang.frameSeconds);

  it("leaves every car alone while it pulls away from the grid", () => {
    for (const seconds of [sepang.lightsOut + 1, sepang.lightsOut + 5, sepang.lightsOut + 10]) {
      expect(conditions.every((frames) => frames[frameAt(seconds)] === "OK")).toBe(true);
    }
  });

  it("does not flag Leclerc anywhere on his pit road, entry to exit", () => {
    const index = sepang.drivers.findIndex((d) => d.code === "LEC");
    const { entry, exit } = sepang.drivers[index].pitStops[0];
    for (let seconds = entry; seconds <= exit; seconds += 1) expect(conditions[index][frameAt(seconds)]).toBe("OK");
  });

  it("marks Bottas as out of the race a minute after he stops, and not before", () => {
    const index = sepang.drivers.findIndex((d) => d.code === "BOT");
    const stop = buildNotifications(sepang, conditions).find((n) => n.kind === "car" && n.code === "BOT")!.time;
    expect(conditions[index][frameAt(stop + 10)]).toBe("STOPPED");
    expect(conditions[index][frameAt(stop + 90)]).toBe("RETIRED");
    expect(conditions[index][sepang.frameCount - 1]).toBe("RETIRED"); // still out after the flag
  });

  it("flags only a small share of moments, not every slow corner", () => {
    const all = conditions.flat();
    const flagged = all.filter((condition) => condition !== "OK" && condition !== "RETIRED").length;
    expect(flagged / all.length).toBeLessThan(0.02);
  });
});

describe("notifications", () => {
  const notifications = buildNotifications(sepang, conditions);

  it("reports Leclerc's lap 3 pit stop with its stationary time only", () => {
    const leclerc = notifications.find((n) => n.kind === "pit" && n.code === "LEC")!;
    expect(leclerc.text).toBe("Pit stop 12.2 s");
  });

  it("explains the lap 6 yellow with race control's reason: marshals on track at turn 3", () => {
    const incident = notifications.find((n) => n.kind === "incident" && n.time > sepang.lightsOut + 387 && n.time < sepang.lightsOut + 407)!;
    expect(incident.text).toBe("MARSHALS ON TRACK AT TURN 3");
  });

  it("reports Bottas stopping on track in sector 3 before the safety car, with his car number", () => {
    const bottas = notifications.find((n) => n.kind === "car" && n.code === "BOT")!;
    expect(bottas.text).toBe("Stopped on track · Sector 3");
    expect(bottas.driverNumber).toBe("77");
    expect(bottas.time).toBeLessThan(sepang.trackStatus.find((change) => change.status === "SC")!.start);
  });

  it("does not report brief moments, like a car stopped for a quarter of a second", () => {
    expect(notifications.filter((n) => n.kind === "car" && n.code === "BEA")).toEqual([]);
  });

  it("reports the pit-lane starters as starting from the pit lane", () => {
    const piastri = notifications.find((n) => n.code === "PIA")!;
    expect(piastri.text).toBe("Started from the pit lane");
  });

  it("includes track-limits deletions as penalties, oldest first", () => {
    const penalties = notifications.filter((n) => n.kind === "penalty");
    expect(penalties[0]).toMatchObject({ code: "GAS" });
    expect(notifications.map((n) => n.time)).toEqual([...notifications.map((n) => n.time)].sort((a, b) => a - b));
  });

  it("strips car numbers and clock times from race control text", () => {
    const message = "CAR 10 (GAS) TIME 2:21.833 DELETED - TRACK LIMITS AT TURN 12 LAP 3 16:41:19";
    expect(cleanRaceControlText(message)).toBe("TIME 2:21.833 DELETED - TRACK LIMITS AT TURN 12 LAP 3");
    expect(firstDriverCode(message)).toBe("GAS");
    expect(cleanRaceControlText("TURN 9 INCIDENT INVOLVING CARS 16 (LEC) AND 27 (HUL) NOTED (16:40:50)")).toBe(
      "TURN 9 INCIDENT INVOLVING CARS 16 (LEC) AND 27 (HUL) NOTED",
    );
  });
});
