// The guided tour's page side: a highlight over the real element, a small card with Next, Back and
// Skip, a mock cursor for the simulated use of each feature, and the moves between screens. The
// steps and state logic are in src/tourModel.ts. The tour never starts a race, saves a pick or
// writes storage (apart from remembering that the first-visit card was shown).
import { urlForMode } from "./modes";
import { inPitLane, trackStatusAt, type ProgressTimeline, type Replay } from "./replayData";
import {
  circleRingBox, isBigHighlight, pickSpreadMoment, markTourOffered, placeCard, nextStep, previousStep, sectionProgress, sectionsForMode, shouldOfferTour,
  skipMissing, startTour, stepsFor, stopTour, TOUR_OFF, TOUR_SECTIONS, type Box, type TourAction, type TourPanel, type TourSectionId, type TourState, type TourStep,
} from "./tourModel";

/** How long a step waits for its element (race data, a lazily loaded screen) before it is skipped. */
const WAIT_MS = 8000;

interface Ui {
  ring: HTMLElement;
  card: HTMLElement;
  cursor: HTMLElement;
  title: HTMLElement;
  text: HTMLElement;
  mock: HTMLElement;
  count: HTMLElement;
  skip: HTMLButtonElement;
  back: HTMLButtonElement;
  next: HTMLButtonElement;
  opener: HTMLElement | null;
}

let steps: TourStep[] = [];
let state: TourState = TOUR_OFF;
let running = false;
/** Bumped on every show and stop, so a step still waiting for an element knows it has been overtaken. */
let ticket = 0;
let navigating = false;
let ui: Ui | null = null;
let current: HTMLElement | null = null;
let observer: MutationObserver | null = null;
let frame = 0;

const reducedMotion = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const pick = (selector: string): HTMLElement | null => document.querySelector<HTMLElement>(selector);
const visible = (el: HTMLElement | null): el is HTMLElement => {
  if (!el) return false;
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
};
const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

function waitFor(selector: string, ms: number): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const started = performance.now();
    const look = () => {
      const found = [...document.querySelectorAll<HTMLElement>(selector)].find(visible) ?? null;
      if (found) resolve(found);
      else if (performance.now() - started > ms) resolve(null);
      else window.setTimeout(look, 100);
    };
    look();
  });
}

const currentMode = (): string => document.body.dataset.mode ?? "home";

function goTo(mode: TourStep["mode"]): void {
  if (currentMode() === mode) return;
  if (currentMode() === "replay") closePanels();
  navigating = true;
  history.pushState(null, "", `${location.pathname}${urlForMode(mode, new URLSearchParams(location.search))}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.setTimeout(() => (navigating = false), 0);
}

const pressed = (selector: string) => pick(selector)?.getAttribute("aria-pressed") === "true";
const GRID = "[data-tour=grid-button]";
const CIRCLE = "[data-tour=circle-button]";
/** Set once the tour has touched a panel, so ending it puts back only what it changed. */
let touched = false;

/** Brings the map area to `want` (view only): closes what is not wanted, then opens what is. */
async function setPanel(want: TourPanel): Promise<void> {
  touched = true;
  const gridWanted = want === "grid" || want === "gridCard";
  if (want !== "circle" && pressed(CIRCLE)) pick(CIRCLE)?.click();
  if (!gridWanted && pressed(GRID)) pick(GRID)?.click();
  if (want === "circle" && !pressed(CIRCLE)) pick(CIRCLE)?.click();
  if (gridWanted && !pressed(GRID)) pick(GRID)?.click();
  const card = () => visible(pick(".grid-card:not([hidden])"));
  if (want === "grid" && card()) {
    // Closing and reopening the grid is how its driver card is put away.
    pick(GRID)?.click();
    pick(GRID)?.click();
  }
  if (want === "gridCard" && !card()) (await waitFor(".grid-slot", WAIT_MS))?.click();
}

const PANEL_AFTER: Record<TourAction, TourPanel> = { openGrid: "grid", openGridCard: "gridCard", openCircle: "circle" };

/** Puts back any panel the tour opened. */
function closePanels(): void {
  if (touched) void setPanel("none");
  touched = false;
}

function buildUi(): Ui {
  const ring = document.createElement("div");
  ring.className = "tour-ring";
  ring.hidden = true;
  const cursor = document.createElement("div");
  cursor.className = "tour-cursor";
  cursor.setAttribute("aria-hidden", "true");
  cursor.hidden = true;
  cursor.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24"><path d="M4 2l15 10-7 1.5L8.5 21z" fill="#fff" stroke="#000" stroke-width="1.5"/></svg><span class="tour-ripple"></span>`;
  const card = document.createElement("div");
  card.className = "tour-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Guided tour");
  card.tabIndex = -1;
  const count = document.createElement("p");
  count.className = "tour-count";
  const title = document.createElement("h2");
  title.className = "tour-title";
  const text = document.createElement("p");
  text.className = "tour-text";
  text.setAttribute("aria-live", "polite");
  const mock = document.createElement("div");
  mock.className = "tour-mock";
  mock.hidden = true;
  const actions = document.createElement("div");
  actions.className = "tour-actions";
  const make = (label: string, extra: string, onClick: () => void): HTMLButtonElement => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `tour-button ${extra}`;
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  };
  const skip = make("Skip", "tour-quiet", () => stop());
  skip.setAttribute("aria-label", "Skip the tour");
  const back = make("Back", "", () => move(previousStep(state), -1));
  const next = make("Next", "tour-primary", () => void pressNext());
  actions.append(skip, back, next);
  card.append(count, title, text, mock, actions);
  document.body.append(ring, cursor, card);
  return { ring, card, cursor, title, text, mock, count, skip, back, next, opener: null };
}

/** The loaded race, handed over by main.ts so the Circle of Doom steps can pick a readable moment. */
let source: { replay: Replay; progress: ProgressTimeline } | null = null;

export function setTourReplay(next: { replay: Replay; progress: ProgressTimeline }): void {
  source = next;
}

/** Where the replay was before the tour moved it, so it can be put back exactly. */
let savedReplay: { value: string; playing: boolean } | null = null;
/** The drivers at the chosen moment, nearest the front first, with their gaps, for the example box. */
let momentOrder: { code: string; progress: number }[] = [];

const scrubberEl = (): HTMLInputElement | null => document.querySelector<HTMLInputElement>("#scrubber");
const playingNow = (): boolean => document.getElementById("play")?.classList.contains("playing") ?? false;

function seekReplay(seconds: number): void {
  const scrubber = scrubberEl();
  if (!scrubber) return;
  scrubber.value = String(seconds);
  scrubber.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Moves the replay to a moment with the cars spread round the ring, paused, remembering where it was. */
function moveToSpreadMoment(): void {
  if (savedReplay || !source) return;
  const scrubber = scrubberEl();
  if (!scrubber) return;
  const { replay, progress } = source;
  const lapSeconds = (replay.raceFinish - replay.lightsOut) / Math.max(1, replay.totalLaps);
  const running = replay.drivers.map((driver, i) => ({ driver, progress: progress[i] })).filter((d) => d.progress);
  const frameAt = (t: number) => Math.min(replay.frameCount - 1, Math.max(0, Math.round(t / replay.frameSeconds)));
  const at = (t: number) => running.map((d) => ({ code: d.driver.code, progress: d.progress[frameAt(t)] })).filter((d) => d.progress > 1);
  const moment = pickSpreadMoment({
    from: replay.lightsOut + 8 * lapSeconds,
    to: Math.min(replay.raceFinish, replay.lightsOut + 25 * lapSeconds),
    step: 5,
    greenAt: (t) => trackStatusAt(replay, t) === "GREEN",
    anyoneInPitLaneAt: (t) => replay.drivers.some((d) => inPitLane(d, t)),
    progressAt: (t) => at(t).map((d) => d.progress),
  });
  if (moment === null) return;
  savedReplay = { value: scrubber.value, playing: playingNow() };
  if (savedReplay.playing) document.getElementById("play")?.click();
  seekReplay(moment);
  momentOrder = at(moment).sort((a, b) => b.progress - a.progress);
  momentGapSeconds = lapSeconds;
}
let momentGapSeconds = 90;

/** Puts the replay back where it was and playing or paused as it was. */
function restoreReplay(): void {
  if (!savedReplay) return;
  const { value, playing } = savedReplay;
  savedReplay = null;
  seekReplay(Number(value));
  if (playing && !playingNow()) document.getElementById("play")?.click();
}

/** What is highlighted: the element, or just the part of it the step is about. */
function highlightBox(el: HTMLElement): Box {
  const box = el.getBoundingClientRect();
  return steps[state.index]?.region === "circleRing" ? circleRingBox(box) : box;
}

/** Everything the card must stay off: the highlight and whatever the step opens. */
function avoidRects(): Box[] {
  if (!current) return [];
  const rects = [highlightBox(current)];
  for (const selector of steps[state.index]?.avoid ?? []) {
    for (const el of document.querySelectorAll<HTMLElement>(selector)) if (visible(el)) rects.push(el.getBoundingClientRect());
  }
  return rects;
}

/** Lays out the highlight and puts the card on a side with room, or as a bottom sheet when none has. */
function place(): void {
  if (!ui || !running) return;
  if (!current || !visible(current)) {
    ui.ring.hidden = true;
    return;
  }
  const target = highlightBox(current);
  const big = isBigHighlight(target, { width: window.innerWidth, height: window.innerHeight });
  ui.ring.classList.toggle("tour-ring-quiet", big);
  const pad = 6;
  Object.assign(ui.ring.style, {
    top: `${target.top - pad}px`, left: `${target.left - pad}px`, width: `${target.right - target.left + pad * 2}px`, height: `${target.bottom - target.top + pad * 2}px`,
  });
  ui.ring.hidden = false;
  const rects = avoidRects();
  const card = ui.card;
  card.classList.remove("tour-sheet", "tour-sheet-top");
  card.style.width = "";
  const spot = placeCard(rects, { width: card.offsetWidth, height: card.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
  if (spot.kind === "sheet") {
    // Phone width, or no free rectangle: a sheet on the side away from the highlight (see style.css).
    card.classList.add("tour-sheet");
    card.classList.toggle("tour-sheet-top", spot.edge === "top");
    card.style.top = card.style.left = "";
    return;
  }
  card.style.width = spot.width ? `${spot.width}px` : "";
  card.style.left = `${spot.x}px`;
  card.style.top = `${spot.y}px`;
}

function placeSoon(): void {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    place();
  });
}

function end(): void {
  restoreReplay();
  running = false;
  ticket++;
  state = TOUR_OFF;
  current = null;
  closePanels();
  observer?.disconnect();
  observer = null;
  ui?.opener?.focus?.();
  ui?.ring.remove();
  ui?.cursor.remove();
  ui?.card.remove();
  ui = null;
  window.removeEventListener("resize", placeSoon);
  window.removeEventListener("scroll", placeSoon, true);
  window.removeEventListener("keydown", onKey, true);
  window.removeEventListener("popstate", onPop);
}

function stop(): void {
  state = stopTour();
  end();
}

function move(target: TourState, direction: 1 | -1): void {
  const left = steps[state.index];
  state = target;
  if (!state.active) end();
  else void show(direction, left);
}

/** The simulated use: a mock cursor points at the control and pulses (it never clicks); a live control waits for the person's own click; an example may be drawn. */
async function runDemo(step: TourStep, mine: number): Promise<void> {
  const demo = step.demo;
  if (!demo || !ui) return;
  const still = reducedMotion();
  const target = demo.cursor ? await waitFor(demo.cursor, 2000) : null;
  if (mine !== ticket || !ui) return;
  if (target) {
    const box = target.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    const cursor = ui.cursor;
    cursor.classList.toggle("tour-still", still);
    cursor.classList.add("tour-click");
    cursor.style.transition = "none";
    cursor.style.left = `${still ? x : Math.max(8, x - 90)}px`;
    cursor.style.top = `${still ? y : Math.max(8, y - 60)}px`;
    cursor.hidden = false;
    if (step.advanceOnClick) {
      target.addEventListener(
        "click",
        () => {
          touched = true;
          window.setTimeout(() => {
            if (mine === ticket && running) move(nextStep(state, steps.length), 1);
          }, 400);
        },
        { once: true },
      );
    }
    if (!still) {
      void cursor.offsetWidth;
      cursor.style.transition = "";
      cursor.style.left = `${x}px`;
      cursor.style.top = `${y}px`;
    }
  }
  if (demo.mock) {
    let { heading: headingText, lines: mockLines } = demo.mock;
    if (step.spreadMoment && momentOrder.length >= 5) {
      const [a, b] = [momentOrder[3], momentOrder[4]];
      const gap = ((a.progress - b.progress) * momentGapSeconds).toFixed(1);
      headingText = "Example from this moment of the race";
      mockLines = [`Click ${b.code}, then ${a.code}: the ring compares an undercut between them`, `${a.code} is about ${gap} s ahead of ${b.code} on track`];
    }
    const heading = document.createElement("p");
    heading.className = "tour-mock-heading";
    heading.textContent = headingText;
    const lines = mockLines.map((line) => {
      const row = document.createElement("p");
      row.className = "tour-mock-line";
      row.textContent = line;
      return row;
    });
    ui.mock.replaceChildren(heading, ...lines);
    ui.mock.hidden = false;
  }
  place();
  window.setTimeout(place, 400);
}

/** Next: if the step is a live control the person has not clicked, do its action for them so the next step has what it needs. */
async function pressNext(): Promise<void> {
  const demo = steps[state.index]?.demo;
  const mine = ticket;
  if (demo?.live && demo.then) {
    await setPanel(PANEL_AFTER[demo.then]);
  }
  if (mine === ticket && running) move(nextStep(state, steps.length), 1);
}

async function show(direction: 1 | -1, left?: TourStep): Promise<void> {
  if (!ui) return;
  const mine = ++ticket;
  const step = steps[state.index];
  ui.count.textContent = sectionProgress(steps, state.index);
  ui.title.textContent = step.title;
  ui.text.textContent = "Loading this part…";
  ui.mock.hidden = true;
  ui.mock.replaceChildren();
  ui.cursor.hidden = true;
  ui.cursor.classList.remove("tour-click");
  ui.back.disabled = state.index === 0;
  const last = state.index === steps.length - 1;
  ui.next.textContent = last ? "Finish" : "Next";
  goTo(step.mode);
  // Going forward the screen takes this step's starting state; going Back it is restored to the starting state of the step just left.
  if (step.spreadMoment) moveToSpreadMoment();
  else restoreReplay();
  const wanted = direction === 1 ? step.panel : left?.panel;
  if (step.mode === "replay" && wanted) await setPanel(wanted);
  const found = await waitFor(step.selector, WAIT_MS);
  if (mine !== ticket || !running || !ui) return;
  if (!found) {
    // Not ready: say so plainly, then move on rather than hang.
    ui.text.textContent = "This part isn't ready, so it was skipped.";
    ui.ring.hidden = true;
    current = null;
    place();
    await pause(1200);
    if (mine !== ticket || !running) return;
    move(skipMissing(state, step.id, steps.length, direction), direction);
    return;
  }
  current = found;
  ui.text.textContent = step.text;
  found.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
  place();
  ui.card.focus({ preventScroll: true });
  window.setTimeout(place, 350);
  await runDemo(step, mine);
}

function onKey(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.stopPropagation();
    stop();
  }
}

/** The tour is stopped when the person moves to another screen themselves. */
function onPop(): void {
  if (navigating) return;
  window.setTimeout(() => {
    if (running && steps[state.index] && currentMode() !== steps[state.index].mode) stop();
  }, 0);
}

/** Starts the chosen sections (all of them by default) from their first step. */
export function runTour(sections: readonly TourSectionId[] = TOUR_SECTIONS.map((s) => s.id)): void {
  if (running) end();
  dismissOffer();
  steps = stepsFor(sections);
  running = true;
  state = startTour();
  ui = buildUi();
  ui.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  window.addEventListener("resize", placeSoon);
  window.addEventListener("scroll", placeSoon, true);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("popstate", onPop);
  // Things the tour opens (the driver card loading late) move the highlight's neighbours: place again.
  observer = new MutationObserver((records) => {
    if (records.some((r) => !(r.target as Node).parentElement?.closest(".tour-card, .tour-ring, .tour-cursor"))) placeSoon();
  });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class"] });
  void show(1);
}

let offer: HTMLElement | null = null;

function dismissOffer(): void {
  offer?.remove();
  offer = null;
}

function offerTour(): void {
  offer = document.createElement("div");
  offer.className = "tour-offer";
  offer.setAttribute("role", "region");
  offer.setAttribute("aria-label", "Guided tour offer");
  const text = document.createElement("p");
  text.className = "tour-text";
  text.textContent = "New here? Take a one-minute tour of the app.";
  const start = document.createElement("button");
  start.type = "button";
  start.className = "tour-button tour-primary";
  start.textContent = "Start";
  start.addEventListener("click", () => runTour());
  const no = document.createElement("button");
  no.type = "button";
  no.className = "tour-button tour-quiet";
  no.textContent = "No thanks";
  no.addEventListener("click", dismissOffer);
  const row = document.createElement("div");
  row.className = "tour-actions";
  row.append(no, start);
  offer.append(text, row);
  document.body.append(offer);
}

/** Wires the "?" buttons (each starts its own screen's sections) and offers the tour on the first visit, once. */
export function setupTour(): void {
  document.getElementById("tour-help")?.addEventListener("click", () => runTour(sectionsForMode(currentMode())));
  if (shouldOfferTour(() => localStorage)) {
    markTourOffered(() => localStorage);
    offerTour();
  }
}
