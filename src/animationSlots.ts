/** The named places where an animation will later play (`docs/animation-slots.md`). */
export type Slot =
  | "intro"
  | "raceLoading"
  | "modeSwitch"
  | "predictLoading"
  | "strategyDecision"
  | "emptyState"
  | "underConstruction";

/** Puts a slot's content in `host` and returns a function that takes it out again. */
type SlotMount = (host: HTMLElement) => () => void;

/** What a screen reader hears for each slot's placeholder. */
const SLOT_LABELS: Record<Slot, string> = {
  intro: "Intro animation (coming later)",
  raceLoading: "Race loading animation (coming later)",
  modeSwitch: "Mode switch animation (coming later)",
  predictLoading: "Prediction loading animation (coming later)",
  strategyDecision: "Strategy decision animation (coming later)",
  emptyState: "Empty state animation (coming later)",
  underConstruction: "Under construction animation (coming later)",
};

/** A plain, still box marking where the slot's animation will go. */
function placeholder(slot: Slot): SlotMount {
  return (host) => {
    const marker = document.createElement("div");
    marker.className = "animation-slot";
    marker.dataset.slot = slot;
    marker.setAttribute("role", "img");
    marker.setAttribute("aria-label", SLOT_LABELS[slot]);
    // The under construction slot shows the construction sign until it has an animation (Soham, 2026-12-01).
    if (slot === "underConstruction") marker.textContent = "🚧";
    host.append(marker);
    return () => marker.remove();
  };
}

/** Slot to mount function: giving a slot its approved animation is a one-line change here. */
const SLOT_MOUNTS: Record<Slot, SlotMount> = {
  intro: placeholder("intro"),
  raceLoading: placeholder("raceLoading"),
  modeSwitch: placeholder("modeSwitch"),
  predictLoading: placeholder("predictLoading"),
  strategyDecision: placeholder("strategyDecision"),
  emptyState: placeholder("emptyState"),
  underConstruction: placeholder("underConstruction"),
};

/** Shows `slot` inside `host`; call the returned function to remove it. */
export function mountSlot(slot: Slot, host: HTMLElement): () => void {
  return SLOT_MOUNTS[slot](host);
}
