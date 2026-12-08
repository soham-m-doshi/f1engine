import { mountSlot } from "./animationSlots";

/**
 * Fills `host` with a mode that is not built yet: its name, one line saying so, the
 * `underConstruction` animation slot and a way back to the home. Returns a disposer.
 */
export function renderUnderConstruction(host: HTMLElement, modeName: string, onHome: () => void): () => void {
  const card = document.createElement("section");
  card.className = "under-construction";
  const heading = document.createElement("h2");
  heading.tabIndex = -1;
  heading.dataset.screenHeading = "";
  heading.textContent = modeName;
  const slotHost = document.createElement("div");
  slotHost.className = "under-construction-slot";
  const line = document.createElement("p");
  line.textContent = `${modeName} is under construction. Replay, Predict and Strategy work today.`;
  const back = document.createElement("button");
  back.type = "button";
  back.className = "under-construction-home";
  back.textContent = "Back to home";
  back.addEventListener("click", onHome);
  card.append(heading, slotHost, line, back);
  host.replaceChildren(card);
  const unmountSlot = mountSlot("underConstruction", slotHost);
  return () => {
    unmountSlot();
    card.remove();
  };
}
