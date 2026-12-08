// Moving between screens: what shows, the address and back button, and Replay starting and pausing.
// Tests run without a browser, so the page, address and history here are small stand-ins.
import { afterEach, describe, expect, it, vi } from "vitest";
import { FOOTER_NOTICE } from "./homeModel";
import type { Mode } from "./modes";
import { startRouter } from "./router";

const views = vi.hoisted(() => ({
  home: vi.fn(),
  predict: vi.fn(),
  strategy: vi.fn(),
  about: vi.fn(),
  underConstruction: vi.fn(),
}));

vi.mock("lucide", () => ({ createElement: () => ({}), House: {} }));
vi.mock("./homeView", () => ({ renderHome: views.home }));
vi.mock("./predictView", () => ({ renderPredict: views.predict }));
vi.mock("./strategyView", () => ({ renderStrategy: views.strategy }));
vi.mock("./aboutView", () => ({ renderAbout: views.about }));
vi.mock("./underConstructionView", () => ({ renderUnderConstruction: views.underConstruction }));

function fakeElement(mode?: string) {
  const listeners: (() => void)[] = [];
  return {
    hidden: false,
    textContent: "",
    dataset: { mode },
    focus: vi.fn(),
    prepend: vi.fn(),
    querySelector: () => null,
    addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
    click: () => listeners.forEach((listener) => listener()),
  };
}

/** Opens the app at an address such as "?mode=predict". */
function openApp(search = "") {
  const header = fakeElement();
  const modeLabel = fakeElement();
  const footer = fakeElement();
  const homeButton = fakeElement();
  const modes: Mode[] = ["home", "replay", "predict", "strategy", "data", "about"];
  const screens = Object.fromEntries(modes.map((mode) => [mode, fakeElement(mode)]));
  const page = {
    title: "",
    body: { dataset: {} as Record<string, string> },
    querySelector: () => header,
    querySelectorAll: () => Object.values(screens),
    getElementById: (id: string) => ({ "mode-label": modeLabel, "app-footer": footer, "home-button": homeButton })[id],
  };
  const location = { pathname: "/app/", search };
  const entries = [search];
  let onPopState = () => {};
  const pushState = vi.fn((_state: unknown, _title: string, url: string) => {
    location.search = url.slice(location.pathname.length);
    entries.push(location.search);
  });
  vi.stubGlobal("document", page);
  vi.stubGlobal("location", location);
  vi.stubGlobal("history", { pushState });
  vi.stubGlobal("window", { addEventListener: (_type: string, listener: () => void) => (onPopState = listener) });

  const replay = { start: vi.fn(), pause: vi.fn() };
  startRouter(replay);

  return {
    page,
    header,
    modeLabel,
    footer,
    homeButton,
    screens,
    location,
    pushState,
    replay,
    /** Chooses a mode the way a card on the home screen does. */
    choose: views.home.mock.calls.at(-1)![1] as (mode: Mode) => void,
    back() {
      entries.pop();
      location.search = entries.at(-1)!;
      onPopState();
    },
    visible: () => modes.filter((mode) => !screens[mode].hidden),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("moving between screens", () => {
  it("opens on the home screen without the header or footer, and without starting Replay", () => {
    const app = openApp();
    expect(app.visible()).toEqual(["home"]);
    expect(app.header.hidden).toBe(true);
    expect(app.footer.hidden).toBe(true);
    expect(app.page.title).toBe("F1 Race Companion");
    expect(app.replay.start).not.toHaveBeenCalled();
    expect(app.screens.home.focus).not.toHaveBeenCalled();
  });

  it("shows the chosen screen with its name, the unofficial notice and a matching address", () => {
    const app = openApp();
    app.choose("predict");
    expect(app.visible()).toEqual(["predict"]);
    expect(app.header.hidden).toBe(false);
    expect(app.footer.hidden).toBe(false);
    expect(app.footer.textContent).toBe(FOOTER_NOTICE);
    expect(app.page.title).toBe(`${app.modeLabel.textContent} · F1 Race Companion`);
    expect(app.location.search).toBe("?mode=predict");
  });

  it("opens the screen named in the address", async () => {
    const app = openApp("?mode=strategy");
    expect(app.visible()).toEqual(["strategy"]);
    await vi.waitFor(() => expect(views.strategy).toHaveBeenCalledWith(app.screens.strategy));
  });

  it("builds a screen only the first time it is opened", async () => {
    const app = openApp();
    app.choose("about");
    await vi.waitFor(() => expect(views.about).toHaveBeenCalledTimes(1));
    app.choose("home");
    app.choose("about");
    await vi.dynamicImportSettled();
    expect(views.about).toHaveBeenCalledTimes(1);
  });

  it("shows an under construction screen, with a way home, for a mode not built yet", async () => {
    const app = openApp("?mode=data");
    await vi.waitFor(() => expect(views.underConstruction).toHaveBeenCalled());
    const goHome = views.underConstruction.mock.calls[0][2] as () => void;
    goHome();
    expect(app.visible()).toEqual(["home"]);
  });

  it("returns home from the Home button", () => {
    const app = openApp("?mode=predict");
    app.homeButton.click();
    expect(app.visible()).toEqual(["home"]);
    expect(app.location.search).toBe("");
  });

  it("adds no history entry when the screen already showing is chosen", () => {
    const app = openApp();
    app.choose("home");
    expect(app.pushState).not.toHaveBeenCalled();
  });

  it("follows the browser's back button", () => {
    const app = openApp();
    app.choose("predict");
    app.back();
    expect(app.visible()).toEqual(["home"]);
  });

  it("moves keyboard focus to the new screen", async () => {
    const app = openApp();
    app.choose("predict");
    await vi.waitFor(() => expect(app.modeLabel.focus).toHaveBeenCalled());
  });

  it("starts Replay once and pauses it on leaving", () => {
    const app = openApp();
    app.choose("replay");
    app.choose("home");
    expect(app.replay.pause).toHaveBeenCalledTimes(1);
    app.choose("replay");
    expect(app.replay.start).toHaveBeenCalledTimes(1);
  });

  it("keeps the race in the address after leaving Replay and coming back", () => {
    const app = openApp("?year=2026&round=3");
    app.choose("home");
    app.choose("replay");
    expect(app.location.search).toContain("year=2026&round=3");
  });

  it("starts Replay straight away from an old race link", () => {
    const app = openApp("?year=2026&round=3");
    expect(app.visible()).toEqual(["replay"]);
    expect(app.replay.start).toHaveBeenCalledTimes(1);
  });
});
