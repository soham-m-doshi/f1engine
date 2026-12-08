// The guided tour over the real screens: the step list and the state logic, with no page code, so
// both can be tested. The page side (highlight, card, moving between screens) is src/tourView.ts.

/** Something the tour does to the real screen: panels open and close (view only, no data changes). */
export type TourAction = "openGrid" | "openGridCard" | "openCircle";

/** What the map area shows when a step begins: nothing extra, the starting grid, the grid with a driver card, or the Circle of Doom. */
export type TourPanel = "none" | "grid" | "gridCard" | "circle";

export type TourSectionId = "replay" | "grid" | "predict" | "strategy";

export interface TourSection {
  id: TourSectionId;
  /** Shown above the card. */
  title: string;
  /** Used in "Continue to ...". */
  short: string;
}

/** The sections in the order the full tour runs them. */
export const TOUR_SECTIONS: readonly TourSection[] = [
  { id: "replay", title: "Replay", short: "Replay" },
  { id: "grid", title: "Starting grid and Circle of Doom", short: "Starting grid and Circle of Doom" },
  { id: "predict", title: "Predict and fantasy team", short: "Predict" },
  { id: "strategy", title: "Strategy pit wall", short: "Strategy" },
];

/** A small simulated use of the feature: a mock cursor points at a control (it never clicks), then a drawn example may show. Nothing real is changed. */
export interface TourDemo {
  /** Where the mock cursor points. */
  cursor?: string;
  /** The control is real and safe: the person clicks it as often as they like (the step stays); Next only does the action if it is not already done. The cursor only points. */
  live?: boolean;
  /** What the real click does (view only), done for the person when they press Next instead. */
  then?: TourAction;
  /** A drawn mock-up of what using the feature looks like. */
  mock?: { heading: string; lines: readonly string[] };
}

export interface TourStep {
  id: string;
  section: TourSectionId;
  /** The screen this step lives on; the tour goes there first. */
  mode: "replay" | "predict" | "strategy";
  /** Where the highlight goes (a CSS selector over the real screen). */
  selector: string;
  /** Things this step opens that the tour card must not cover. */
  avoid?: readonly string[];
  title: string;
  /** At most two sentences. */
  text: string;
  /** The panel showing when the step begins (unset: whatever is showing stays); going Back restores the starting state of the step it leaves. */
  panel?: TourPanel;
  demo?: TourDemo;
  /** A control that opens something once: the person's real click moves on to the next step, the opened panel staying open. */
  advanceOnClick?: boolean;
  /** The replay is paused at a moment when the cars are spread round the ring, and put back when the step is left. */
  spreadMoment?: boolean;
  /** Highlight only this part of a big element (the Circle of Doom ring inside its canvas). */
  region?: "circleRing";
}

export const TOUR_STEPS: readonly TourStep[] = [
  { id: "replay-picker", section: "replay", mode: "replay", panel: "none", selector: ".replay-heading", title: "Pick a race",
    text: "Choose the season, the round and the session to replay. The race loads in a moment." },
  { id: "replay-play", section: "replay", mode: "replay", selector: ".transport", title: "Play and skip",
    text: "Play starts the race and the buttons jump back or forward 10 seconds. Space plays and pauses.", demo: { cursor: "#play", live: true } },
  { id: "replay-speed", section: "replay", mode: "replay", selector: "#scrubber", title: "Speed and scrubber",
    text: "Drag the bar to any moment, and pick how fast the race runs with Speed." },
  { id: "replay-tower", section: "replay", mode: "replay", selector: ".tower-panel", title: "Timing tower",
    text: "The running order with live gaps, updated as the cars move." },
  { id: "grid-button", advanceOnClick: true, section: "grid", mode: "replay", panel: "none", selector: "[data-tour=grid-button]", title: "Starting grid",
    text: "This button shows the cars lined up on the grid before the race.", demo: { cursor: "[data-tour=grid-button]", live: true, then: "openGrid" } },
  { id: "grid-slot", advanceOnClick: true, section: "grid", mode: "replay", selector: ".grid-slot", panel: "grid",
    avoid: [".grid-slot", ".grid-card:not([hidden])"], title: "Driver card",
    text: "Click a grid slot to open the driver's card: points before the race, qualifying time and notes.",
    demo: { cursor: ".grid-slot", live: true, then: "openGridCard" } },
  { id: "circle-button", advanceOnClick: true, section: "grid", mode: "replay", selector: "[data-tour=circle-button]", title: "Circle of Doom",
    text: "Every car around one lap as a ring, with where each would rejoin after a pit stop.",
    demo: { cursor: "[data-tour=circle-button]", live: true, then: "openCircle" } },
  { id: "circle-ring", spreadMoment: true, section: "grid", mode: "replay", selector: ".circle-of-doom", region: "circleRing", panel: "circle", title: "Reading the ring",
    text: "The ring is one lap and each dot is a car. The pit-loss ghosts show where a car would rejoin if it pitted now." },
  { id: "circle-click", spreadMoment: true, section: "grid", mode: "replay", selector: ".circle-of-doom", region: "circleRing", panel: "circle", title: "Click cars to compare",
    text: "Click a car to see where it would rejoin. Click a second car to compare an undercut or overcut between them.",
    demo: { mock: { heading: "Example, not real data", lines: ["Click VER: pits now, rejoins P6 behind NOR", "Then click NOR: undercut gain about 1.8 s"] } } },
  { id: "predict-table", section: "predict", mode: "predict", selector: ".predict-table-scroll", title: "Prediction table",
    text: "Our predicted order for the round, next to the real result once it has run." },
  { id: "predict-team", section: "predict", mode: "predict", selector: ".fantasy-slots", title: "My team",
    text: "Only for people who want to plan their actual F1 Fantasy team here and copy it onto the fantasy site." },
  { id: "predict-budget", section: "predict", mode: "predict", selector: ".fantasy-totals", title: "Budget and chips",
    text: "The budget box can be typed over, and the chips show what each boost changes." },
  { id: "predict-copy", section: "predict", mode: "predict", selector: "[data-key=copy]", title: "Copy team",
    text: "Copies your team as text, ready to enter on the fantasy site.",
    demo: { cursor: "[data-key=copy]", mock: { heading: "Example, nothing was copied", lines: ["Drivers: VER, NOR, LEC, PIA, RUS", "Constructors: McLaren, Ferrari"] } } },
  { id: "strategy-driver", section: "strategy", mode: "strategy", selector: ".pw-driver", avoid: [".pw-screen", ".race-picker-label"], title: "Your driver",
    text: "Choose which driver you run in this race." },
  { id: "strategy-difficulty", section: "strategy", mode: "strategy", selector: ".pw-difficulty", avoid: [".pw-screen", ".race-picker-label"], title: "Difficulty",
    text: "Beginner: rivals do what they really did. Reaction: nearby rivals answer your stops." },
  { id: "strategy-start", section: "strategy", mode: "strategy", selector: ".pw-call-go", avoid: [".pw-screen", ".race-picker-label"], title: "Start race",
    text: "Press Start race to begin making the team's calls.", demo: { cursor: ".pw-call-go" } },
  { id: "strategy-calls", section: "strategy", mode: "strategy", selector: ".pw-calls, .pw-call-go", avoid: [".pw-screen", ".race-picker-label"], title: "The calls screen",
    text: "In a race, it stops when a call is needed. When a pit window opens, Box appears with your tyre choices.",
    demo: { mock: { heading: "Example, no race started", lines: ["Box on lap 23?", "Box now: Soft, Medium or Hard"] } } },
  { id: "strategy-circle", section: "strategy", mode: "strategy", selector: ".pw-tabs, .pw-call-go", avoid: [".pw-screen", ".race-picker-label"], title: "Circle of Doom tab",
    text: "In a race, the tabs switch between the pit wall map and the Circle of Doom. It reads the same as in Replay.",
    demo: { mock: { heading: "Example, no race started", lines: ["Click your car: where it would rejoin after a stop", "Click a rival: undercut or overcut gap"] } } },
  { id: "strategy-back", section: "strategy", mode: "strategy", selector: ".pw-reset, .pw-call-go", avoid: [".pw-screen", ".race-picker-label"], title: "Back",
    text: "In a race, Back stops it and returns to the setup screen." },
];

/** The steps of the chosen sections, in tour order. */
export function stepsFor(sections: readonly TourSectionId[]): TourStep[] {
  return TOUR_SECTIONS.filter((s) => sections.includes(s.id)).flatMap((s) => TOUR_STEPS.filter((step) => step.section === s.id));
}

/** The sections a screen's "?" runs: Replay also covers the grid and Circle of Doom; the others one each; anywhere else, all. */
export function sectionsForMode(mode: string): TourSectionId[] {
  if (mode === "replay") return ["replay", "grid"];
  if (mode === "predict" || mode === "strategy") return [mode];
  return TOUR_SECTIONS.map((s) => s.id);
}

/** True when the step is the last of its section. */
export function endsSection(steps: readonly TourStep[], index: number): boolean {
  return index === steps.length - 1 || steps[index + 1].section !== steps[index].section;
}

/** The section that follows this step's in this run, or null when the run ends here. */
export function nextSectionAfter(steps: readonly TourStep[], index: number): TourSection | null {
  if (index >= steps.length - 1 || !endsSection(steps, index)) return null;
  return TOUR_SECTIONS.find((s) => s.id === steps[index + 1].section) ?? null;
}

/** "Replay, 3 of 5": the position inside the step's own section. */
export function sectionProgress(steps: readonly TourStep[], index: number): string {
  const section = steps[index].section;
  const inSection = steps.filter((s) => s.section === section);
  const title = TOUR_SECTIONS.find((s) => s.id === section)!.title;
  return `${title}, ${inSection.indexOf(steps[index]) + 1} of ${inSection.length}`;
}

/** Where the tour is: not running, or at one step of the list. */
export interface TourState {
  active: boolean;
  index: number;
  /** Steps left out because their element never appeared. */
  skipped: readonly string[];
}

export const TOUR_OFF: TourState = { active: false, index: 0, skipped: [] };

export function startTour(): TourState {
  return { active: true, index: 0, skipped: [] };
}

/** The next step, or the end of the tour when this was the last one. */
export function nextStep(state: TourState, count: number): TourState {
  if (!state.active) return state;
  return state.index + 1 >= count ? TOUR_OFF : { ...state, index: state.index + 1 };
}

export function previousStep(state: TourState): TourState {
  return state.active ? { ...state, index: Math.max(0, state.index - 1) } : state;
}

/** Leaves the tour (Skip, Esc, a tab change). */
export function stopTour(): TourState {
  return TOUR_OFF;
}

/**
 * A step whose element never appeared: marked skipped and the tour moves on in the direction it
 * was going, so a missing element can never loop; it ends when the list runs out.
 */
export function skipMissing(state: TourState, stepId: string, count: number, direction: 1 | -1 = 1): TourState {
  if (!state.active) return state;
  const skipped = state.skipped.includes(stepId) ? state.skipped : [...state.skipped, stepId];
  const index = state.index + direction;
  // Nothing before the first step: go forward instead, so a missing first step cannot repeat.
  if (index < 0) return count > 1 ? { ...state, skipped, index: 1 } : TOUR_OFF;
  if (index >= count) return TOUR_OFF;
  return { ...state, skipped, index };
}

export const TOUR_SEEN_KEY = "f1-tour-seen";

/** The slice of localStorage the tour needs. */
export interface TourStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** True the first time only: nothing stored yet. Storage that throws counts as "already offered", so it never nags. */
export function shouldOfferTour(storage: () => TourStorage): boolean {
  try {
    return storage().getItem(TOUR_SEEN_KEY) === null;
  } catch {
    return false;
  }
}

export function markTourOffered(storage: () => TourStorage): void {
  try {
    storage().setItem(TOUR_SEEN_KEY, "1");
  } catch {
    // Storage unavailable: the offer simply is not remembered.
  }
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type CardSpot = { kind: "free"; x: number; y: number; width?: number } | { kind: "sheet"; edge: "top" | "bottom" };

const boxesOverlap = (a: Box, b: Box): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/**
 * Where the tour card goes: the free rectangle nearest the highlight that touches none of `avoid`
 * (the highlight, what the step opened, the grid it explains); a phone-width screen, or no free
 * rectangle at all, gives a sheet along the top or bottom, whichever is farther from the avoided boxes.
 */
export function placeCard(avoid: readonly Box[], card: { width: number; height: number }, view: { width: number; height: number }, margin = 8): CardSpot {
  const near = 6;
  const padded = avoid.map((b) => ({ left: b.left - near, top: b.top - near, right: b.right + near, bottom: b.bottom + near }));
  const centre = {
    x: avoid.length ? avoid.reduce((sum, b) => sum + (b.left + b.right) / 2, 0) / avoid.length : view.width / 2,
    y: avoid.length ? avoid.reduce((sum, b) => sum + (b.top + b.bottom) / 2, 0) / avoid.length : view.height / 2,
  };
  // The card at its own size, then (if nothing is free) a narrower, taller one.
  for (const trial of view.width > 640 ? [card, { width: 260, height: Math.ceil((card.height * card.width) / 260) }] : []) {
    let best: { x: number; y: number; d: number } | null = null;
    for (let y = margin; y + trial.height <= view.height - margin; y += 12) {
      for (let x = margin; x + trial.width <= view.width - margin; x += 12) {
        if (padded.some((b) => boxesOverlap({ left: x, top: y, right: x + trial.width, bottom: y + trial.height }, b))) continue;
        const d = Math.hypot(x + trial.width / 2 - centre.x, y + trial.height / 2 - centre.y);
        if (!best || d < best.d) best = { x, y, d };
      }
    }
    if (best) return { kind: "free", x: best.x, y: best.y, ...(trial === card ? {} : { width: trial.width }) };
  }
  return { kind: "sheet", edge: centre.y > view.height / 2 ? "top" : "bottom" };
}

/** The square around the Circle of Doom ring inside its canvas (the same geometry circleView draws with). */
export function circleRingBox(canvas: { left: number; top: number; width: number; height: number }): Box {
  const radius = Math.max(10, Math.min(canvas.width / 2, (canvas.height - 40) / 2) - 66);
  const cx = canvas.left + canvas.width / 2;
  const cy = canvas.top + 40 + (canvas.height - 40) / 2;
  return { left: cx - radius, top: cy - radius, right: cx + radius, bottom: cy + radius };
}

/** True when a highlight fills so much of the screen that an outline round it would only be noise. */
export function isBigHighlight(box: Box, view: { width: number; height: number }): boolean {
  return ((box.right - box.left) * (box.bottom - box.top)) / (view.width * view.height) > 0.35;
}

/** What the moment picker may look at: the race clock, the flags, the pit lane and where each car is. */
export interface MomentSource {
  /** Seconds (into the replay) the search starts and stops at. */
  from: number;
  to: number;
  step: number;
  greenAt(seconds: number): boolean;
  anyoneInPitLaneAt(seconds: number): boolean;
  /** Each running car's progress (laps completed plus the fraction of the lap) at that moment. */
  progressAt(seconds: number): number[];
}

/** How much of the lap the field covers: one minus the biggest empty stretch between neighbours round the ring. */
export function fieldSpread(progress: readonly number[]): number {
  if (progress.length < 2) return 0;
  const fractions = progress.map((p) => p - Math.floor(p)).sort((a, b) => a - b);
  let biggestGap = fractions[0] + 1 - fractions[fractions.length - 1];
  for (let i = 1; i < fractions.length; i++) biggestGap = Math.max(biggestGap, fractions[i] - fractions[i - 1]);
  return 1 - biggestGap;
}

/**
 * A moment when the cars are spread round the ring so it reads well: the first green, pit-lane-free
 * moment whose spread is at least `wanted` of the lap; failing that, the best spread found. Null when
 * no moment qualifies as green and clear.
 */
export function pickSpreadMoment(source: MomentSource, wanted = 0.6): number | null {
  let best: { seconds: number; spread: number } | null = null;
  for (let t = source.from; t <= source.to; t += source.step) {
    if (!source.greenAt(t) || source.anyoneInPitLaneAt(t)) continue;
    const spread = fieldSpread(source.progressAt(t));
    if (spread >= wanted) return t;
    if (!best || spread > best.spread) best = { seconds: t, spread };
  }
  return best?.seconds ?? null;
}
