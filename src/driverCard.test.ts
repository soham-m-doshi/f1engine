// The Replay map's driver card: which dot a click picks, what the card says, and where it opens.
import { describe, expect, it } from "vitest";
import { cardPlacement, coversCar, DOT_HIT_PX, driverCardHtml, driverCardModel, nearestCar } from "./driverCard";
import type { DriverReplay, Point, Standing } from "./replayData";
import type { Retirement } from "./retirements";

const driver: DriverReplay = {
  number: "1",
  code: "VER",
  team: "Red Bull Racing",
  color: "#3671c6",
  gridPosition: 1,
  pitLaneStart: false,
  pitStops: [],
  laps: [{ lap: 1, start: 0, compound: "MEDIUM", tyreLaps: 1 }],
  x: [],
  y: [],
};

function standing(overrides: Partial<Standing> = {}): Standing {
  return {
    driver,
    lap: { lap: 12, start: 900, compound: "HARD", tyreLaps: 4 },
    position: [0, 0],
    inPitLane: false,
    estimated: false,
    pitPhase: null,
    condition: "OK",
    progress: 11.5,
    gapToLeader: { seconds: 4.43 },
    interval: { seconds: 1.07 },
    ...overrides,
  };
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

describe("picking a car by its dot", () => {
  const spots = new Map<string, Point>([
    ["1", [100, 100]],
    ["16", [108, 100]],
    ["44", [300, 300]],
  ]);

  it("picks a car from a click a little off its dot, further than the dot's own 6 px radius", () => {
    expect(nearestCar(spots, [300, 314], DOT_HIT_PX.mouse)).toBe("44");
  });

  it("gives the nearest car when two dots overlap", () => {
    expect(nearestCar(spots, [106, 101], DOT_HIT_PX.mouse)).toBe("16");
    expect(nearestCar(spots, [101, 99], DOT_HIT_PX.mouse)).toBe("1");
  });

  it("picks nothing from a click on empty track", () => {
    expect(nearestCar(spots, [200, 200], DOT_HIT_PX.mouse)).toBeNull();
  });

  it("gives a finger more room than a mouse", () => {
    expect(nearestCar(spots, [300, 320], DOT_HIT_PX.mouse)).toBeNull();
    expect(nearestCar(spots, [300, 320], DOT_HIT_PX.touch)).toBe("44");
  });
});

describe("what the card says", () => {
  it("reads place, gap and interval as the timing tower writes them, and the tyre with its age", () => {
    const model = driverCardModel(standing(), 2, undefined, undefined, clock);
    expect(model).toMatchObject({ place: "P3", gapToLeader: "+4.4", interval: "+1.1", compound: "HARD", tyreLaps: 4 });
    expect(model.retired).toBe(false);
    expect(model.retirement).toBeNull();
  });

  it("calls the car in front the leader", () => {
    const model = driverCardModel(standing({ gapToLeader: undefined, interval: undefined }), 0, undefined, undefined, clock);
    expect(model.place).toBe("P1");
    expect(model.gapToLeader).toBe("Leader");
    expect(model.interval).toBe("Leader");
  });

  it("writes lapped cars as the tower does", () => {
    const model = driverCardModel(standing({ gapToLeader: { laps: 2 }, interval: { laps: 1 } }), 15, undefined, undefined, clock);
    expect(model.gapToLeader).toBe("+2 Laps");
    expect(model.interval).toBe("+1 Lap");
  });

  it("says a car is in the pit lane without any pit lane time", () => {
    const model = driverCardModel(standing({ inPitLane: true }), 4, undefined, undefined, clock);
    expect(model.status).toBe("In the pit lane");
    const html = driverCardHtml(model, driver.color);
    expect(html).toContain("In the pit lane");
    expect(html).not.toMatch(/pit lane time|\d+(\.\d+)?\s?s\b/i);
  });

  it("falls back to the last lap that had a tyre recorded, and says when its age is unknown", () => {
    const withAge = driverCardModel(standing({ lap: { lap: 12, start: 900, compound: "UNKNOWN", tyreLaps: null } }), 3, undefined, undefined, clock);
    expect(withAge.compound).toBe("MEDIUM");
    const noAge = driverCardModel(standing({ lap: { lap: 12, start: 900, compound: "SOFT", tyreLaps: null } }), 3, undefined, undefined, clock);
    expect(driverCardHtml(noAge, driver.color)).toContain("soft, age not known");
  });

  it("shows a retired car's tag and how its race ended instead of gaps", () => {
    const retirement: Retirement = {
      driverNumber: "1",
      code: "VER",
      label: "DNF",
      lap: 23,
      incidentTime: 2400,
      inGarageFrom: 2600,
      cause: "Collision with <HAM> at Turn 1",
      parkedAt: null,
      involved: [],
    };
    const model = driverCardModel(standing(), 18, "DNF", retirement, clock);
    expect(model.place).toBe("DNF");
    expect(model.retired).toBe(true);
    expect(model.gapToLeader).toBe("");
    expect(model.retirement).toEqual({ summary: "Out after 23 laps · 40:00", cause: "Collision with <HAM> at Turn 1" });
    const html = driverCardHtml(model, driver.color);
    expect(html).not.toContain("Gap to leader");
    // Race control text goes in as text, never as markup.
    expect(html).toContain("&lt;HAM&gt;");
  });

  it("draws the tyre with the tower's tyre icon", () => {
    expect(driverCardHtml(driverCardModel(standing(), 1, undefined, undefined, clock), driver.color)).toContain('class="tyre"');
  });
});

describe("where the card opens", () => {
  const size = { width: 300, height: 180 };
  const area = { width: 900, height: 600 };

  it("opens beside the car without covering it", () => {
    const car: Point = [200, 300];
    const [left, top] = cardPlacement(car, size, area);
    expect(coversCar({ left, top, ...size }, car)).toBe(false);
    expect(left).toBeGreaterThan(car[0]);
  });

  it("flips to the car's left near the right edge, staying inside the map", () => {
    const car: Point = [850, 300];
    const [left, top] = cardPlacement(car, size, area);
    expect(left + size.width).toBeLessThan(car[0]);
    expect(top).toBeGreaterThanOrEqual(8);
    expect(top + size.height).toBeLessThanOrEqual(area.height - 8);
  });

  it("goes above or below on a narrow (phone) map and still leaves the car uncovered", () => {
    const phone = { width: 360, height: 640 };
    for (const car of [[180, 100], [180, 560], [40, 320]] as Point[]) {
      const [left, top] = cardPlacement(car, size, phone);
      expect(coversCar({ left, top, ...size }, car)).toBe(false);
      expect(left).toBeGreaterThanOrEqual(8);
      expect(left + size.width).toBeLessThanOrEqual(phone.width - 8);
    }
  });
});
