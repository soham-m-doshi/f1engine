import "@fontsource/barlow-condensed/latin-600.css";
import { CirclePlay, createElement, Database, Headset, TrendingUp, type IconNode } from "lucide";
import { COPYRIGHT_NOTICE, FAN_PROJECT_NOTICE, HOME_ENTRIES, type HomeEntry } from "./homeModel";
import { urlForMode, type Mode } from "./modes";

/** One plain line icon per card (Soham, 2026-12-01: generic icons; the animation stills were tried and undone). */
const HOME_ICONS: Readonly<Partial<Record<HomeEntry["mode"], IconNode>>> = {
  replay: CirclePlay,
  predict: TrendingUp,
  strategy: Headset,
  data: Database,
};

function quarter(entry: HomeEntry, onChoose: (mode: Mode) => void): HTMLAnchorElement {
  const link = document.createElement("a");
  link.className = "home-quarter";
  link.href = urlForMode(entry.mode, new URLSearchParams()) || "./";
  link.style.setProperty("--quarter-accent", `var(--mode-${entry.mode})`);
  const icon = createElement(HOME_ICONS[entry.mode] ?? CirclePlay, { class: "home-glyph", width: 64, height: 64, "stroke-width": 1.5, "aria-hidden": "true", focusable: "false" });
  link.append(icon);
  const name = document.createElement("span");
  name.className = "home-name";
  name.textContent = entry.name;
  const description = document.createElement("span");
  description.className = "home-description";
  description.textContent = entry.description;
  link.append(name, description);
  link.addEventListener("click", (event) => {
    // Let a modified click (new tab, new window) do what the browser normally does.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onChoose(entry.mode);
  });
  return link;
}

/** Fills `host` with the 2x2 home: one dark card per mode, and the fan-project strip. */
export function renderHome(host: HTMLElement, onChoose: (mode: Mode) => void): void {
  const heading = document.createElement("h1");
  heading.className = "visually-hidden";
  heading.tabIndex = -1;
  heading.dataset.screenHeading = "";
  heading.textContent = "F1 Race Companion: choose a mode";
  const grid = document.createElement("nav");
  grid.className = "home-grid";
  grid.setAttribute("aria-label", "Modes");
  grid.append(...HOME_ENTRIES.map((entry) => quarter(entry, onChoose)));
  const strip = document.createElement("footer");
  strip.className = "home-strip";
  const disclaimer = document.createElement("span");
  disclaimer.textContent = FAN_PROJECT_NOTICE;
  const copyright = document.createElement("span");
  copyright.textContent = COPYRIGHT_NOTICE;
  const tour = document.createElement("button");
  tour.type = "button";
  tour.className = "home-tour";
  tour.addEventListener("click", () => void import("./tourView").then(({ runTour }) => runTour()));
  tour.textContent = "Take the tour";
  const about = document.createElement("a");
  about.className = "home-tour";
  about.href = urlForMode("about", new URLSearchParams());
  about.textContent = "About";
  about.addEventListener("click", (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onChoose("about");
  });
  strip.append(disclaimer, copyright, tour, about);
  host.replaceChildren(heading, grid, strip);
}
