import { describe, expect, it } from "vitest";
import { KeyedList, type KeyedNode, type KeyedParent } from "./keyedList";
import { recentNotifications, type Notification } from "./notifications";
import { feedCode, feedKeys, flagDisplay, pitPanelCars, pitPhaseText } from "./raceStatus";
import { FLAG_SYMBOLS, flagSymbolSvg, overtakeSymbolSvg, type FlagKind } from "./raceSymbols";
import { overtakeEnabledAt, standingsAt } from "./replayData";
import { prepareRace } from "./testRaces";

/** A list element without a browser: children in order, a scroll position and a click count per item. */
class FakeList implements KeyedParent<FakeItem, FakeItem> {
  children: FakeItem[] = [];
  scrollTop = 0;
  get firstChild(): FakeItem | null {
    return this.children[0] ?? null;
  }
  insertBefore(node: FakeItem, child: FakeItem | null): void {
    node.remove();
    node.parent = this;
    const at = child === null ? -1 : this.children.indexOf(child);
    if (at === -1) this.children.push(node);
    else this.children.splice(at, 0, node);
  }
}

class FakeItem implements KeyedNode<FakeItem> {
  parent: FakeList | null = null;
  clicks = 0;
  constructor(readonly notification: Notification) {}
  get nextSibling(): FakeItem | null {
    if (!this.parent) return null;
    return this.parent.children[this.parent.children.indexOf(this) + 1] ?? null;
  }
  remove(): void {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
}

const all: Notification[] = Array.from({ length: 240 }, (_, index) => ({
  time: index * 10,
  kind: index % 3 === 0 ? "pit" : "penalty",
  code: "VER",
  text: `Message ${index}`,
}));

function feedFor(list: FakeList) {
  return new KeyedList<Notification, FakeItem, FakeItem>(list, feedKeys, (notification) => new FakeItem(notification));
}
const texts = (list: FakeList) => list.children.map((item) => item.notification.text);

describe("Race control feed (I-055)", () => {
  it("lists every message up to the replay time, newest first", () => {
    const shown = recentNotifications(all, 2000);
    expect(shown).toHaveLength(201);
    expect(shown[0].text).toBe("Message 200");
    expect(shown.at(-1)!.text).toBe("Message 0");
  });

  it("adds new messages on top and leaves the others' elements, clicks and the scroll position alone", () => {
    const list = new FakeList();
    const feed = feedFor(list);
    expect(feed.update(recentNotifications(all, 2000))).toEqual({ added: 201, removed: 0, moved: 0 });
    const oldest = list.children.at(-1)!;
    oldest.clicks++;
    list.scrollTop = 900;
    expect(feed.update(recentNotifications(all, 2000))).toEqual({ added: 0, removed: 0, moved: 0 });
    expect(feed.update(recentNotifications(all, 2025))).toEqual({ added: 2, removed: 0, moved: 0 });
    expect(texts(list).slice(0, 3)).toEqual(["Message 202", "Message 201", "Message 200"]);
    expect(list.children.at(-1)).toBe(oldest);
    expect(oldest.clicks).toBe(1);
    expect(list.scrollTop).toBe(900);
  });

  it("takes out messages that are in the future after scrubbing back, keeping the order", () => {
    const list = new FakeList();
    const feed = feedFor(list);
    feed.update(recentNotifications(all, 2390));
    const kept = list.children.find((item) => item.notification.text === "Message 50")!;
    expect(feed.update(recentNotifications(all, 500))).toEqual({ added: 0, removed: 189, moved: 0 });
    expect(texts(list)).toEqual(recentNotifications(all, 500).map((n) => n.text));
    expect(list.children.find((item) => item.notification.text === "Message 50")).toBe(kept);
    // Forward again: only the missing ones are built.
    expect(feed.update(recentNotifications(all, 700))).toEqual({ added: 20, removed: 0, moved: 0 });
    expect(texts(list)[0]).toBe("Message 70");
  });

  it("keeps two identical messages apart, and their keys steady as newer ones arrive", () => {
    const twin = { time: 5, kind: "incident" as const, text: "Same" };
    const before = feedKeys([twin, twin]);
    expect(new Set(before).size).toBe(2);
    expect(feedKeys([all[1], twin, twin]).slice(1)).toEqual(before);
  });
});

describe("Race control item lines (Soham, 2026-11-24)", () => {
  it("names the driver, or FIA for a track-wide message", () => {
    expect(feedCode({ time: 0, kind: "penalty", code: "VER", text: "x" })).toBe("VER");
    expect(feedCode({ time: 0, kind: "incident", text: "Track surface slippery in turn 4" })).toBe("FIA");
    expect(feedCode({ time: 0, kind: "pit", text: "x" })).toBe("");
  });
});

describe("Header symbols (Soham, 2026-11-24)", () => {
  const at = (update: Partial<Parameters<typeof flagDisplay>[0]>) =>
    flagDisplay({ onGrid: false, status: "GREEN", sectorFlag: null, ...update }).flag;

  it("shows the flag that fits each situation", () => {
    expect(at({})).toBe("green");
    expect(at({ status: "YELLOW" })).toBe("yellow");
    expect(at({ sectorFlag: { flag: "YELLOW", timingSectors: [2] } })).toBe("yellow");
    expect(at({ sectorFlag: { flag: "DOUBLE YELLOW", timingSectors: [1] } })).toBe("doubleYellow");
    expect(at({ status: "SC", sectorFlag: { flag: "DOUBLE YELLOW", timingSectors: [1] } })).toBe("safetyCar");
    expect(at({ status: "VSC" })).toBe("virtualSafetyCar");
    expect(at({ status: "VSC_ENDING" })).toBe("virtualSafetyCar");
    expect(at({ status: "RED" })).toBe("red");
    expect(at({ finished: true })).toBe("chequered");
    expect(at({ onGrid: true })).toBe("none");
  });

  it("gives every flag its own name and colour token, in its symbol's markup", () => {
    const kinds = Object.keys(FLAG_SYMBOLS) as FlagKind[];
    expect(kinds).toHaveLength(8);
    expect(new Set(kinds.map((kind) => FLAG_SYMBOLS[kind].name)).size).toBe(8);
    expect(new Set(kinds.map((kind) => FLAG_SYMBOLS[kind].token)).size).toBe(8);
    for (const kind of kinds) {
      const svg = flagSymbolSvg(kind);
      expect(svg).toContain(`aria-label="${FLAG_SYMBOLS[kind].name}"`);
      expect(svg).toContain(`<title>${FLAG_SYMBOLS[kind].name}</title>`);
      expect(svg).toContain(`var(${FLAG_SYMBOLS[kind].token})`);
    }
  });

  it("draws a bolt in the battery when Overtake Mode is on and strikes it through when off", () => {
    expect(overtakeSymbolSvg(true)).toContain('aria-label="Overtake mode on"');
    expect(overtakeSymbolSvg(true)).toContain("var(--status-good)");
    expect(overtakeSymbolSvg(false)).toContain('aria-label="Overtake mode off"');
    expect(overtakeSymbolSvg(false)).toContain("var(--text-faint)");
    expect(overtakeSymbolSvg(true)).toContain("M11.5 9");
    expect(overtakeSymbolSvg(false)).not.toContain("M11.5 9");
    expect(overtakeSymbolSvg(false)).toContain("M4 20L18 4");
  });

  it("switches Overtake Mode off under the Safety Car at Sepang", () => {
    const { replay } = prepareRace("2026-round-16.json");
    const safetyCar = replay.trackStatus.find((change) => change.status === "SC")!;
    expect(overtakeEnabledAt(replay, safetyCar.start + 5)).toBe(false);
    const enabled = replay.raceControl.find((message) => message.kind === "overtake" && message.enabled)!;
    expect(overtakeEnabledAt(replay, enabled.time + 1)).toBe(true);
  });
});

describe("Overtake Mode under yellow (Zandvoort)", () => {
  it("is off during the yellow after the red flag, even though the feed says enabled", () => {
    const { replay } = prepareRace("2026-round-12.json");
    expect(overtakeEnabledAt(replay, 500)).toBe(false);
    expect(overtakeEnabledAt(replay, 1500)).toBe(true);
    expect(overtakeEnabledAt(replay, 6200)).toBe(false);
  });
});

describe("Pit lane panel (I-055)", () => {
  const { replay, timeline, conditions } = prepareRace("2026-round-16.json");
  const listed = (seconds: number) =>
    pitPanelCars(standingsAt(replay, timeline, conditions, seconds).filter((standing) => standing.inPitLane)).map(
      (standing) => standing.driver.code,
    );

  it("leaves out Piastri waiting at the pit exit to start from the pit lane at Sepang", () => {
    const piastri = replay.drivers.find((driver) => driver.code === "PIA")!;
    expect(piastri.pitLaneStart).toBe(true);
    expect(listed(replay.lightsOut + 5)).not.toContain("PIA");
  });

  it("lists Leclerc from pit entry, holding his stop time until he leaves the pit lane", () => {
    const leclerc = replay.drivers.find((driver) => driver.code === "LEC")!;
    const stop = leclerc.pitStops.find((pit) => pit.entry > replay.lightsOut && pit.boxIn !== null && pit.boxOut !== null)!;
    expect(listed(stop.entry + 0.5)).toContain("LEC");
    expect(listed(stop.boxIn! + 1)).toContain("LEC");
    expect(listed(stop.exit)).toContain("LEC");
    expect(listed(stop.exit + 0.5)).not.toContain("LEC");
    const leaving = standingsAt(replay, timeline, conditions, stop.exit).find((standing) => standing.driver.code === "LEC")!;
    expect(pitPhaseText(leaving.pitPhase)).toMatch(/^stop .*✓$/);
  });
});
