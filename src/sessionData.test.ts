import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { clearWeekendCache, indexRound, loadSessionIndex, loadWeekend, sessionLaps, weekendUrl, type FetchLike, type Weekend } from "./sessionData";

const file = (round: number): Weekend => JSON.parse(readFileSync(`public/data/sessions/2026-round-${String(round).padStart(2, "0")}.json`, "utf8"));

function fakeFetch(status: number, body: unknown = null) {
  const calls: string[] = [];
  const impl: FetchLike = async (url) => {
    calls.push(url);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { calls, impl };
}

describe("sessionData", () => {
  beforeEach(clearWeekendCache);

  it("builds the weekend file address", () => {
    expect(weekendUrl(2026, 2)).toBe("data/sessions/2026-round-02.json");
  });

  it("loads a weekend once per address", async () => {
    const { calls, impl } = fakeFetch(200, file(1));
    const first = await loadWeekend(2026, 1, impl);
    await loadWeekend(2026, 1, impl);
    expect(first?.round).toBe(1);
    expect(calls).toHaveLength(1);
  });

  it("returns null for a 404 and throws for other failures without caching them", async () => {
    expect(await loadWeekend(2025, 3, fakeFetch(404).impl)).toBeNull();
    await expect(loadWeekend(2026, 5, fakeFetch(500).impl)).rejects.toThrow(/500/);
    expect((await loadWeekend(2026, 5, fakeFetch(200, file(5)).impl))?.round).toBe(5);
  });

  it("turns columnar laps into rows", () => {
    const session = file(2).sessions.find((s) => s.name === "Sprint Qualifying")!;
    const rows = sessionLaps(session, "RUS");
    expect(rows).toHaveLength(session.drivers.RUS.lap.length);
    expect(rows[1]).toMatchObject({ lap: 2, time: 93.03, s1: 24.276, compound: "MEDIUM", tyreLife: 2, pitIn: false, accurate: true });
    expect(sessionLaps(session, "ZZZ")).toEqual([]);
  });
});

describe("session index loading", () => {
  it("loads the index, returns null for a 404 and throws for other failures", async () => {
    expect(await loadSessionIndex(fakeFetch(404).impl)).toBeNull();
    await expect(loadSessionIndex(fakeFetch(500).impl)).rejects.toThrow(/500/);
    const index = { rounds: [{ year: 2026, round: 1, sessions: [] }] };
    const loaded = await loadSessionIndex(fakeFetch(200, index).impl);
    expect(indexRound(loaded!, 2026, 1)?.round).toBe(1);
    expect(indexRound(loaded!, 2025, 1)).toBeUndefined();
  });
});
