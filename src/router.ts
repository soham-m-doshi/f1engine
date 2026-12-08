import { createElement, House } from "lucide";
import { FOOTER_NOTICE, modeName } from "./homeModel";
import { renderHome } from "./homeView";
import { modeFromUrl, urlForMode, type Mode } from "./modes";

const APP_TITLE = "F1 Race Companion";

/** What the router asks of the Replay screen, which `main.ts` owns. */
export interface ReplayHooks {
  /** Runs once, the first time Replay is shown (it needs a visible map to size itself). */
  start: () => void;
  /** Runs whenever the app leaves Replay. */
  pause: () => void;
}

/**
 * Shows one screen at a time (home or a mode), keeps the address and the back button in step
 * (`?mode=`), and loads the modes other than Replay only when they are first opened.
 */
export function startRouter(replay: ReplayHooks): void {
  const header = document.querySelector<HTMLElement>(".app-header")!;
  const modeLabel = document.getElementById("mode-label")!;
  const footer = document.getElementById("app-footer")!;
  footer.textContent = FOOTER_NOTICE;
  const screens = new Map(
    [...document.querySelectorAll<HTMLElement>("main[data-mode]")].map((screen) => [screen.dataset.mode as Mode, screen]),
  );
  let current: Mode | null = null;
  let replayStarted = false;
  /** Replay's race in the address, kept so leaving Replay and coming back keeps the same race. */
  let replayParams = new URLSearchParams(location.search);
  const mounted = new Set<Mode>(["home", "replay"]);

  function focusHeading(screen: HTMLElement): void {
    const heading = screen.querySelector<HTMLElement>("[data-screen-heading]") ?? modeLabel;
    heading.focus({ preventScroll: true });
  }

  async function show(mode: Mode, moveFocus: boolean): Promise<void> {
    if (current === "replay" && mode !== "replay") replay.pause();
    current = mode;
    for (const [key, screen] of screens) screen.hidden = key !== mode;
    header.hidden = mode === "home";
    // Home shows the same line in its own strip.
    footer.hidden = mode === "home";
    document.body.dataset.mode = mode;
    modeLabel.textContent = modeName(mode);
    document.title = mode === "home" ? APP_TITLE : `${modeName(mode)} · ${APP_TITLE}`;
    const screen = screens.get(mode)!;
    if (mode === "replay" && !replayStarted) {
      replayStarted = true;
      replay.start();
    }
    if (!mounted.has(mode)) {
      mounted.add(mode);
      if (mode === "predict") {
        const { renderPredict } = await import("./predictView");
        renderPredict(screen);
      } else if (mode === "strategy") {
        const { renderStrategy } = await import("./strategyView");
        renderStrategy(screen);
      } else if (mode === "about") {
        const { renderAbout } = await import("./aboutView");
        renderAbout(screen);
      } else {
        const { renderUnderConstruction } = await import("./underConstructionView");
        renderUnderConstruction(screen, modeName(mode), () => navigate("home"));
      }
    }
    if (moveFocus && current === mode) focusHeading(mode === "replay" ? header : screen);
  }

  function navigate(mode: Mode): void {
    if (mode === current) return;
    // Read before the address changes to the new screen's.
    if (current === "replay") replayParams = new URLSearchParams(location.search);
    const params = mode === "replay" ? replayParams : new URLSearchParams(location.search);
    history.pushState(null, "", `${location.pathname}${urlForMode(mode, params)}`);
    void show(mode, true);
  }

  renderHome(screens.get("home")!, navigate);
  const homeButton = document.getElementById("home-button")!;
  homeButton.prepend(createElement(House, { width: 20, height: 20, "aria-hidden": "true" }));
  homeButton.addEventListener("click", () => navigate("home"));
  window.addEventListener("popstate", () => void show(modeFromUrl(location.search), true));
  void show(modeFromUrl(location.search), false);
}
