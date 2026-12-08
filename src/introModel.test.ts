import { describe, expect, it } from "vitest";
import { INTRO_SEEN_KEY, INTRO_TIMING, introStateAt, markIntroSeen, shouldShowIntro } from "./introModel";

function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  } as unknown as Storage;
}

const broken = (): Storage => {
  throw new Error("blocked");
};

describe("shouldShowIntro", () => {
  it("shows at the plain home address on a first visit", () => {
    expect(shouldShowIntro("", () => fakeStorage())).toBe(true);
  });
  it("does not show for deep links", () => {
    expect(shouldShowIntro("?mode=predict", () => fakeStorage())).toBe(false);
    expect(shouldShowIntro("?year=2025&round=3", () => fakeStorage())).toBe(false);
    expect(shouldShowIntro("?mode=home", () => fakeStorage())).toBe(false);
  });
  it("shows once per session", () => {
    const storage = fakeStorage();
    markIntroSeen(() => storage);
    expect(storage.getItem(INTRO_SEEN_KEY)).toBe("1");
    expect(shouldShowIntro("", () => storage)).toBe(false);
  });
  it("shows every load when storage fails", () => {
    expect(shouldShowIntro("", broken)).toBe(true);
    expect(() => markIntroSeen(broken)).not.toThrow();
  });
});

describe("introStateAt", () => {
  it("starts with nothing but the drawing", () => {
    expect(introStateAt(0, false)).toEqual({ drawTime: 0, nameOpacity: 0, nextOpacity: 0, nextEnabled: false });
  });
  it("fades the name in, then enables Next, then holds", () => {
    expect(introStateAt(INTRO_TIMING.nameStart + INTRO_TIMING.nameFade / 2, false).nameOpacity).toBeCloseTo(0.5);
    expect(introStateAt(INTRO_TIMING.nextAt, false).nextEnabled).toBe(true);
    expect(introStateAt(60, false)).toEqual({ drawTime: INTRO_TIMING.markDone, nameOpacity: 1, nextOpacity: 1, nextEnabled: true });
  });
  it("keeps the order: draw, then name, then Next", () => {
    const { nameStart, nameFade, nextAt } = INTRO_TIMING;
    expect(introStateAt(nameStart - 0.01, false).nameOpacity).toBe(0);
    expect(introStateAt(nameStart + nameFade - 0.01, false).nextEnabled).toBe(false);
    expect(nextAt).toBeGreaterThanOrEqual(nameStart + nameFade);
    expect(introStateAt(nextAt - 0.01, false).nextOpacity).toBe(0);
    expect(introStateAt(nextAt, false).nameOpacity).toBe(1);
  });
  it("shows everything at once with reduced motion", () => {
    expect(introStateAt(0, true)).toEqual({ drawTime: INTRO_TIMING.markDone, nameOpacity: 1, nextOpacity: 1, nextEnabled: true });
  });
});
