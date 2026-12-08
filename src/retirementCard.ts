import type { Retirement } from "./retirements";
import { faded } from "./trackView";

/**
 * A small card over the map about a car that is out of the race: what happened, on which lap,
 * and a button to jump to the moment it happened.
 */
export class RetirementCard {
  private readonly element: HTMLDivElement;

  constructor(
    container: HTMLElement,
    private readonly onJump: (retirement: Retirement) => void,
  ) {
    this.element = document.createElement("div");
    this.element.className = "retirement-card";
    this.element.hidden = true;
    this.element.setAttribute("role", "dialog");
    container.append(this.element);
  }

  /** Show the card for `retirement` next to canvas point (x, y). */
  show(retirement: Retirement, color: string, [x, y]: [number, number], formatTime: (seconds: number) => string): void {
    this.element.innerHTML = `
      <div class="retirement-card-head">
        <span class="retirement-card-dot" style="background:${faded(color)}"></span>
        <strong>${retirement.code}</strong>
        <span class="retirement-card-label">${retirement.label}</span>
        <button class="retirement-card-close" aria-label="Close">✕</button>
      </div>
      <p class="retirement-card-lap">${retirement.label === "DNS" ? "No laps" : `Out after ${retirement.lap} ${retirement.lap === 1 ? "lap" : "laps"} · ${formatTime(retirement.incidentTime)}`}</p>
      <p class="retirement-card-cause"></p>
      ${retirement.label === "DNS" ? "" : `<button class="retirement-card-jump">Jump to the incident</button>`}`;
    // Race control text goes in as text, never as markup.
    this.element.querySelector(".retirement-card-cause")!.textContent = retirement.cause;
    this.element.querySelector(".retirement-card-close")!.addEventListener("click", () => this.hide());
    this.element.querySelector(".retirement-card-jump")?.addEventListener("click", () => {
      this.hide();
      this.onJump(retirement);
    });
    this.element.hidden = false;
    // Beside the car, but flipped to its left (or moved up) when it would run off the map.
    const area = this.element.parentElement!.getBoundingClientRect();
    const { width, height } = this.element.getBoundingClientRect();
    const left = x + 16 + width > area.width ? x - 16 - width : x + 16;
    const top = Math.min(y - 12, area.height - height - 8);
    this.element.style.left = `${Math.max(left, 8)}px`;
    this.element.style.top = `${Math.max(top, 8)}px`;
  }

  hide(): void {
    this.element.hidden = true;
  }

  contains(target: EventTarget | null): boolean {
    return target instanceof Node && this.element.contains(target);
  }
}
