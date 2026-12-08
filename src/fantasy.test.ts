import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  cleanTeam,
  emptyTeam,
  estimatePoints,
  formOnlyWeekend,
  playerStats,
  sortRows,
  summariseTeam,
  slotRows,
  teamText,
  toggleBoost,
  toggleSlot,
  type Estimates,
  type FantasyData,
  type FantasyPlayer,
  type Team,
} from "./fantasy";
import { addHistory, pastEstimates, pointsError } from "./fantasyHistory";
import { cleanOwned, emptyOwned, parseMillions, PRICE_LIMITS } from "./fantasyOwned";
import { checkPriceRule, nextPriceChanges, priceChangeFor, type PriceRule } from "./fantasyPrices";
import { earlierRounds, type ResultsIndex } from "./predictModel";

const data = JSON.parse(readFileSync("public/data/fantasy-2026.json", "utf8")) as FantasyData;
const results = JSON.parse(readFileSync("public/data/results-2026.json", "utf8")) as ResultsIndex;

function player(id: string, kind: "driver" | "constructor", price: number, points: (number | null)[] = []): FantasyPlayer {
  return { id, kind, code: id, name: `Name ${id}`, team: kind === "driver" ? "Team" : id, price, priceChange: 0, selected: 1, active: true, points, prices: points.map(() => price), history: points.map(() => null) };
}

const players = [
  ...["A", "B", "C", "D", "E", "F"].map((id) => player(id, "driver", 10)),
  player("X", "constructor", 20),
  player("Y", "constructor", 25),
];
/** A scores 30 (35 without negatives), the others 10, X 40, Y -5 (0 without negatives). */
const estimates: Estimates = {
  drivers: new Map(["A", "B", "C", "D", "E", "F"].map((code) => [code, code === "A" ? { points: 30, noNegative: 35 } : { points: 10, noNegative: 10 }])),
  constructors: new Map([
    ["X", { points: 40, noNegative: 40 }],
    ["Y", { points: -5, noNegative: 0 }],
  ]),
};
const fullTeam: Team = { drivers: ["A", "B", "C", "D", "E"], constructors: ["X", "Y"], doubled: "B", tripled: null, chip: null };

describe("player statistics", () => {
  it("counts only the races entered, with form from the last three", () => {
    const stats = playerStats(player("A", "driver", 10, [40, null, 10, 20, 30, null]));
    expect(stats).toEqual({ seasonPoints: 100, average: 25, form: 20, perMillion: 2.5 });
  });

  it("has no average for a player who has not raced", () => {
    expect(playerStats(player("A", "driver", 10, [null]))).toEqual({ seasonPoints: 0, average: null, form: null, perMillion: null });
  });

  it("sorts either way with missing values last", () => {
    const rows = [{ name: "a", value: 1 }, { name: "b", value: null }, { name: "c", value: 3 }];
    expect(sortRows(rows, (row) => row.value, true).map((row) => row.name)).toEqual(["c", "a", "b"]);
    expect(sortRows(rows, (row) => row.value, false).map((row) => row.name)).toEqual(["a", "c", "b"]);
  });
});

describe("a team's cost and points", () => {
  it("adds the cost and doubles the 2x driver", () => {
    const summary = summariseTeam(fullTeam, players, estimates);
    expect(summary).toMatchObject({ cost: 95, left: 5, total: 30 + 20 + 30 + 40 - 5, problems: [] });
  });

  it("says what is missing from an empty team", () => {
    expect(summariseTeam(emptyTeam(), players, estimates).problems).toEqual(["Pick 5 more drivers.", "Pick 2 more constructors.", "Choose your 2x driver."]);
  });

  it("refuses a team over budget, except under Limitless", () => {
    const dear = players.map((item) => ({ ...item, price: 20 }));
    expect(summariseTeam(fullTeam, dear, estimates).problems).toEqual(["Over budget by $40.0M."]);
    expect(summariseTeam({ ...fullTeam, chip: "limitless" }, dear, estimates).problems).toEqual([]);
  });

  it("gives one driver 3x and another 2x with 3x Boost", () => {
    const summary = summariseTeam({ ...fullTeam, chip: "tripleBoost", tripled: "A" }, players, estimates);
    expect(summary.total).toBe(90 + 20 + 30 + 40 - 5);
    expect(summariseTeam({ ...fullTeam, chip: "tripleBoost" }, players, estimates).problems).toContain("Choose your 3x driver.");
  });

  it("zeroes negative categories with No Negative", () => {
    expect(summariseTeam({ ...fullTeam, chip: "noNegative" }, players, estimates).total).toBe(35 + 20 + 30 + 40);
  });

  it("moves the 2x to the highest estimate with Autopilot", () => {
    const summary = summariseTeam({ ...fullTeam, chip: "autopilot", doubled: null }, players, estimates);
    expect(summary.picks.find((pick) => pick.multiplier === 2)?.player.id).toBe("A");
    expect(summary.problems).toEqual([]);
  });

  it.each(["wildcard", "finalFix"] as const)("changes no number with %s", (chip) => {
    const { cost, total, problems } = summariseTeam({ ...fullTeam, chip }, players, estimates);
    expect({ cost, total, problems }).toEqual({ cost: 95, total: 115, problems: [] });
  });

  it("leaves picks without an estimate out of the total and says how many", () => {
    expect(summariseTeam(fullTeam, players, null)).toMatchObject({ total: null, unestimated: 7 });
  });
});

describe("a saved team", () => {
  it("starts empty from nothing or nonsense", () => {
    expect(cleanTeam(null, players)).toEqual(emptyTeam());
    expect(cleanTeam("text", players)).toEqual(emptyTeam());
  });

  it("drops unknown, repeated and wrong-kind players and their boosts", () => {
    const team = cleanTeam({ drivers: ["A", "A", "gone", "X"], constructors: ["B", "Y"], doubled: "gone", chip: "nope" }, players);
    expect(team).toEqual({ ...emptyTeam(), drivers: ["A", null, null, null, null], constructors: [null, "Y"] });
  });

  it("keeps a good team as it was", () => {
    expect(cleanTeam(JSON.parse(JSON.stringify(fullTeam)), players)).toEqual(fullTeam);
  });
});

describe("the copied list", () => {
  it("names every pick with price, boost, chip and cost", () => {
    const team: Team = { ...fullTeam, chip: "tripleBoost", tripled: "A" };
    const text = teamText(team, summariseTeam(team, players, estimates), "Abu Dhabi Grand Prix");
    expect(text).toContain("F1 Fantasy team: Abu Dhabi Grand Prix");
    expect(text).toContain("- Name A (Team) $10.0M [3x]");
    expect(text).toContain("- Name B (Team) $10.0M [2x]");
    expect(text).toContain("- Name Y $25.0M");
    expect(text).toContain("Chip: 3x Boost");
    expect(text).toContain("Cost: $95.0M of $100.0M, $5.0M left");
  });
});

describe("the fantasy data file", () => {
  it("has a points entry per finished race for 11 constructors and at least 22 drivers", () => {
    const active = data.players.filter((item) => item.active);
    expect(active.filter((item) => item.kind === "constructor")).toHaveLength(11);
    expect(active.filter((item) => item.kind === "driver").length).toBeGreaterThanOrEqual(22);
    for (const item of data.players) expect(item.points).toHaveLength(data.rounds.length);
  });

  it("estimates every active driver and constructor for the next race from season form", () => {
    const round = data.next?.round ?? data.rounds.length + 1;
    const found = estimatePoints(formOnlyWeekend(round, "Next race", data.season, data.players), earlierRounds(results, round));
    for (const item of data.players.filter((candidate) => candidate.active)) {
      const estimate = item.kind === "driver" ? found.drivers.get(item.code) : found.constructors.get(item.team);
      expect(estimate, item.name).toBeDefined();
      expect(estimate!.noNegative).toBeGreaterThanOrEqual(estimate!.points);
    }
    // The predicted winner takes the most: 10 for pole and 25 for the win.
    expect(Math.max(...[...found.drivers.values()].map((estimate) => estimate.points))).toBeGreaterThanOrEqual(35);
  });
});

describe("the categories from past races", () => {
  const racer = (code: string, history: FantasyPlayer["history"]): FantasyPlayer => ({ ...player(code, "driver", 10), history });
  const season: FantasyData = {
    season: 2026,
    fetchedOn: "",
    rounds: [1, 2, 3].map((round) => ({ round, name: "", sprint: round === 1 })),
    next: null,
    players: [
      racer("A", [{ overtakes: 4, fastestLap: 10, sprint: 6 }, { overtakes: 2, penalty: -20 }, { overtakes: 90 }]),
      racer("B", [{}, {}, {}]),
    ],
  };
  const flat: Estimates = { drivers: new Map([["A", { points: 10, noNegative: 10, sprintFromOrder: 8 }]]), constructors: new Map() };
  const parts = (sprint: boolean) => {
    const found = addHistory(flat, season, 3, sprint).drivers.get("A")!;
    return { found, by: new Map(found.parts!.map((item) => [item.label, item.points])) };
  };

  it("uses only the races before the predicted round", () => {
    const { found, by } = parts(false);
    expect(by.get("Overtakes")).toBe(3);
    expect(by.get("Fastest lap")).toBe(5);
    // 1 of the field's 4 races retired: (1 + 5 x 0.25) / (2 + 5) of -20.
    expect(by.get("Retirement or disqualification")).toBeCloseTo((2.25 / 7) * -20);
    expect(by.has("Sprint")).toBe(false);
    expect(found.points).toBeCloseTo(10 + 3 + 5 + (2.25 / 7) * -20);
    expect(found.noNegative).toBe(18);
  });

  it("adds the Sprint only on a Sprint weekend, blended with the predicted order", () => {
    expect(parts(true).by.get("Sprint")).toBe(7);
  });

  it("comes closer to the official points than the predicted order alone", () => {
    const error = pointsError(pastEstimates(data, results));
    expect(error.count).toBeGreaterThan(400);
    expect(error.full).toBeLessThan(error.orderOnly);
  });
});

describe("the next price", () => {
  const rule: PriceRule = { edges: [0.6, 0.9, 1.2], floor: 3, cap: 34 };

  it("moves in four bands, further for cheaper assets, within the limits", () => {
    expect([0.5, 0.7, 1, 1.3].map((value) => priceChangeFor(rule, 10, value))).toEqual([-0.6, -0.2, 0.2, 0.6]);
    expect([0.5, 0.7, 1, 1.3].map((value) => priceChangeFor(rule, 25, value))).toEqual([-0.3, -0.1, 0.1, 0.3]);
    expect(priceChangeFor(rule, 3.2, 0)).toBe(-0.2);
    expect(priceChangeFor(rule, 34, 2)).toBe(0);
  });

  it("calls most past directions right, and better with the real points", () => {
    const { forecast, withRealPoints } = checkPriceRule(data, pastEstimates(data, results));
    expect(withRealPoints.exact).toBeGreaterThan(0.9);
    expect(forecast.direction).toBeGreaterThan(0.7);
    expect(forecast.exact).toBeLessThanOrEqual(withRealPoints.exact);
  });

  it("is given only for assets with an estimate", () => {
    expect(nextPriceChanges(data, { drivers: new Map(), constructors: new Map() }).size).toBe(0);
  });
});

describe("the current team and transfers", () => {
  const six = { ...fullTeam, drivers: ["F", "B", "C", "D", "E"] };
  const owned = { ...emptyOwned(), current: ["A", "B", "C", "D", "E", "X", "Y"], freeTransfers: 0 };

  it("costs 10 points for each transfer beyond the free ones", () => {
    expect(summariseTeam(six, players, estimates, owned)).toMatchObject({ transfers: { made: 1, penalty: 10 }, total: 85 });
    expect(summariseTeam(six, players, estimates, { ...owned, freeTransfers: 2 }).transfers?.penalty).toBe(0);
  });

  it.each(["wildcard", "limitless"] as const)("is free with %s", (chip) => {
    expect(summariseTeam({ ...six, chip }, players, estimates, owned)).toMatchObject({ transfers: { penalty: 0, waived: true }, total: 95 });
  });

  it("counts nothing until a team is marked", () => {
    expect(summariseTeam(six, players, estimates).transfers).toBeNull();
  });
});

describe("the user's own prices", () => {
  it("replaces the price and the budget cap, and marks the pick", () => {
    const owned = { ...emptyOwned(), prices: { A: 22.5 }, budget: 108 };
    const summary = summariseTeam(fullTeam, players, estimates, owned);
    expect(summary).toMatchObject({ cost: 107.5, budget: 108, left: 0.5, problems: [] });
    expect(summary.picks[0]).toMatchObject({ price: 22.5, ownPrice: true });
    expect(teamText(fullTeam, summary, "Race")).toContain("$22.5M (my price)");
  });

  it("reads a typed amount and explains a bad one", () => {
    expect(parseMillions(" $12.4M ", PRICE_LIMITS)).toEqual({ value: 12.4 });
    for (const text of ["", "abc", "-3", "0", "999", "12.45"]) expect(parseMillions(text, PRICE_LIMITS), text).toHaveProperty("error");
  });

  it("survives a save and drops anything bad", () => {
    const good = { current: ["A"], freeTransfers: 1, prices: { A: 11.2 }, budget: 104.3 };
    expect(cleanOwned(JSON.parse(JSON.stringify(good)), players)).toEqual(good);
    expect(cleanOwned({ current: ["gone"], freeTransfers: 9, prices: { gone: 5, A: -1, B: "7" }, budget: 5000 }, players)).toEqual(emptyOwned());
    expect(cleanOwned("text", players)).toEqual(emptyOwned());
  });
});

describe("the team slots", () => {
  it("draws drivers two then three and constructors two", () => {
    expect(slotRows("driver")).toEqual([2, 3]);
    expect(slotRows("constructor")).toEqual([2]);
    expect(slotRows("driver").reduce((sum, size) => sum + size, 0)).toBe(emptyTeam().drivers.length);
    expect(slotRows("constructor").reduce((sum, size) => sum + size, 0)).toBe(emptyTeam().constructors.length);
  });

  it("adds a tapped player to the first empty slot and ignores a full team", () => {
    expect(toggleSlot([null, null], "A")).toEqual(["A", null]);
    expect(toggleSlot(["A", null, "B"], "C")).toEqual(["A", "C", "B"]);
    expect(toggleSlot(["A", "B"], "C")).toEqual(["A", "B"]);
  });

  it("removes a player tapped again, leaving its slot empty", () => {
    expect(toggleSlot(["A", "B", "C"], "B")).toEqual(["A", null, "C"]);
  });

  it("puts 2x on one driver, moves it, and clears it when tapped again", () => {
    const team = { ...fullTeam, doubled: null };
    expect(toggleBoost(team, "doubled", "A")).toEqual({ doubled: "A" });
    expect(toggleBoost({ ...team, doubled: "A" }, "doubled", "B")).toEqual({ doubled: "B" });
    expect(toggleBoost({ ...team, doubled: "A" }, "doubled", "A")).toEqual({ doubled: null });
  });

  it("never lets one driver hold both 2x and 3x", () => {
    const team = { ...fullTeam, chip: "tripleBoost" as const, doubled: "A", tripled: null };
    expect(toggleBoost(team, "tripled", "A")).toEqual({ tripled: "A", doubled: null });
  });
});
