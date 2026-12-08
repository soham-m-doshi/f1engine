// The driver card on the Replay map: click a car's dot to see its place, tyre and gaps, updated
// as the replay plays. It looks like the starting grid's card and reads the timing tower's values.
import type { Point, Standing } from "./replayData";
import type { Retirement } from "./retirements";
import { formatGap, lastKnownTyre, tyreIcon } from "./timingTower";
import { faded } from "./trackView";

/** How far (px) from a dot's centre a click still picks it, by pointer: dots are 6 px across the radius. */
export const DOT_HIT_PX = { mouse: 16, touch: 24 } as const;

/** The car whose dot is nearest canvas point (x, y), within `radius`; null if none is that close. */
export function nearestCar(spots: ReadonlyMap<string, Point>, [x, y]: Point, radius: number): string | null {
  let best: string | null = null;
  let bestDistance = radius;
  for (const [number, [carX, carY]] of spots) {
    const distance = Math.hypot(x - carX, y - carY);
    if (distance <= bestDistance) {
      best = number;
      bestDistance = distance;
    }
  }
  return best;
}

export interface DriverCardModel {
  code: string;
  team: string;
  /** "P3", or the retirement tag ("DNF", "DNS", "OUT") once the car is out. */
  place: string;
  retired: boolean;
  /** Tyre compound and laps on the set, or null for the age when it is not known. */
  compound: Standing["lap"]["compound"];
  tyreLaps: number | null;
  /** As the timing tower writes them: "Leader", "+4.4", "+1 Lap"; "" when there is none. */
  gapToLeader: string;
  interval: string;
  /** One line about what the car is doing now, or "" when it is just racing. */
  status: string;
  /** For a retired car: how its race ended, as race control said it. */
  retirement: { summary: string; cause: string } | null;
}

/**
 * What the card says about `standing`, at `index` in the running order. `outTag` is the car's tag
 * once it is out (retirements.ts outOfRaceTags), `retirement` how its race ended. No pit lane
 * times anywhere: only that the car is in the pit lane (pit stops show stationary time only).
 */
export function driverCardModel(
  standing: Standing,
  index: number,
  outTag: string | undefined,
  retirement: Retirement | undefined,
  formatTime: (seconds: number) => string,
): DriverCardModel {
  const tag = outTag ?? (standing.condition === "RETIRED" ? "OUT" : undefined);
  const retired = tag !== undefined;
  const { compound, tyreLaps } = lastKnownTyre(standing);
  const leader = index === 0 && !retired;
  const status = retired
    ? ""
    : standing.inPitLane
      ? "In the pit lane"
      : standing.condition === "STOPPED"
        ? "Stopped on track"
        : standing.condition === "OFF_TRACK"
          ? "Off the track"
          : standing.condition === "CRAWLING"
            ? "Going slowly"
            : "";
  return {
    code: standing.driver.code,
    team: standing.driver.team,
    place: tag ?? `P${index + 1}`,
    retired,
    compound,
    tyreLaps,
    gapToLeader: retired ? "" : leader ? "Leader" : formatGap(standing.gapToLeader),
    interval: retired ? "" : leader ? "Leader" : formatGap(standing.interval),
    status,
    retirement:
      retired && retirement
        ? {
            summary:
              retirement.label === "DNS"
                ? "Did not start"
                : retirement.label === "NC"
                  ? `Not classified · ${retirement.lap} ${retirement.lap === 1 ? "lap" : "laps"}`
                  : `Out after ${retirement.lap} ${retirement.lap === 1 ? "lap" : "laps"} · ${formatTime(retirement.incidentTime)}`,
            cause: retirement.cause,
          }
        : retired
          ? { summary: "Out of the race", cause: "" }
          : null,
  };
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** How far (px) the card keeps from the car's centre and from the map's edges. */
const CAR_CLEARANCE_PX = 20;
const EDGE_PX = 8;

/** True when `box` covers point (x, y) or comes within the car's clearance of it. */
export function coversCar(box: Box, [x, y]: Point): boolean {
  const margin = CAR_CLEARANCE_PX - 4;
  return (
    x > box.left - margin && x < box.left + box.width + margin && y > box.top - margin && y < box.top + box.height + margin
  );
}

/**
 * Where the card goes (top-left, px in the map area) for a car at (x, y): right of the car, else
 * left, below or above, the first that fits inside the map without covering the car. When none
 * fits, the side with the most room, kept inside the map.
 */
export function cardPlacement(car: Point, size: { width: number; height: number }, area: { width: number; height: number }): Point {
  const [x, y] = car;
  const { width, height } = size;
  const clamp = (value: number, max: number) => Math.min(Math.max(value, EDGE_PX), Math.max(max, EDGE_PX));
  const maxLeft = area.width - width - EDGE_PX;
  const maxTop = area.height - height - EDGE_PX;
  const candidates: Point[] = [
    [x + CAR_CLEARANCE_PX, clamp(y - height / 2, maxTop)],
    [x - CAR_CLEARANCE_PX - width, clamp(y - height / 2, maxTop)],
    [clamp(x - width / 2, maxLeft), y + CAR_CLEARANCE_PX],
    [clamp(x - width / 2, maxLeft), y - CAR_CLEARANCE_PX - height],
  ];
  const fits = ([left, top]: Point) => left >= EDGE_PX && top >= EDGE_PX && left <= maxLeft && top <= maxTop;
  const chosen = candidates.find(fits);
  if (chosen) return chosen;
  // A small map: pushed back inside it, the first spot that still leaves the car uncovered.
  const inside = candidates.map(([left, top]): Point => [clamp(left, maxLeft), clamp(top, maxTop)]);
  return inside.find(([left, top]) => !coversCar({ left, top, width, height }, car)) ?? inside[0];
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

/** The card's markup for `model`; `color` is the team colour (faded once the car is out). */
export function driverCardHtml(model: DriverCardModel, color: string): string {
  const age = model.tyreLaps === null ? "age not known" : `${model.tyreLaps} ${model.tyreLaps === 1 ? "lap" : "laps"} old`;
  const tyre = model.compound === "UNKNOWN" ? "Not known" : `${model.compound.toLowerCase()}, ${age}`;
  const facts = model.retired
    ? `<dt>Tyre</dt><dd class="driver-card-tyre">${tyreIcon(model.compound)}<span>${tyre}</span></dd>`
    : `<dt>Gap to leader</dt><dd class="driver-card-number">${model.gapToLeader || "No gap yet"}</dd>
       <dt>Interval</dt><dd class="driver-card-number">${model.interval || "No gap yet"}</dd>
       <dt>Tyre</dt><dd class="driver-card-tyre">${tyreIcon(model.compound)}<span>${tyre}</span></dd>`;
  const retirement = model.retirement
    ? `<p class="grid-card-note">${escapeHtml(model.retirement.summary)}</p>${
        model.retirement.cause ? `<p class="driver-card-cause">${escapeHtml(model.retirement.cause)}</p>` : ""
      }`
    : "";
  return `
    <div class="grid-card-head">
      <span class="grid-card-dot" style="background:${model.retired ? faded(color) : color}"></span>
      <strong>${escapeHtml(model.code)}</strong>
      <span class="grid-card-team">${escapeHtml(model.team)}</span>
      <button type="button" class="grid-card-close" aria-label="Close">✕</button>
    </div>
    <p class="grid-card-place driver-card-place">${model.place}${model.status ? ` · ${model.status}` : ""}</p>
    ${retirement}
    <dl class="grid-card-facts">${facts}</dl>`;
}

/** The card over the map: opened by a dot click, refreshed each frame, closed by its button. */
export class DriverCard {
  private readonly element: HTMLDivElement;
  private shownHtml = "";
  /** Set when the card opens or switches car: place it beside the car on the next update. */
  private placeNext = false;
  /** The car the card is about, or null while it is closed. */
  driverNumber: string | null = null;

  constructor(container: HTMLElement) {
    this.element = document.createElement("div");
    this.element.className = "driver-card";
    this.element.hidden = true;
    this.element.setAttribute("role", "dialog");
    this.element.setAttribute("aria-live", "off");
    this.element.addEventListener("click", (event) => {
      if ((event.target as HTMLElement).closest(".grid-card-close")) this.hide();
    });
    container.append(this.element);
  }

  /** Open (or switch) the card to `driverNumber`; the next `update` fills it in. */
  open(driverNumber: string): void {
    this.driverNumber = driverNumber;
    this.shownHtml = "";
    this.placeNext = true;
    this.element.setAttribute("aria-label", "Driver details");
  }

  /** Redraws the card for its car at canvas point `car` (null when the car is not drawn). */
  update(model: DriverCardModel, color: string, car: Point | null): void {
    const html = driverCardHtml(model, color);
    if (html !== this.shownHtml) {
      this.element.innerHTML = html;
      this.shownHtml = html;
    }
    this.element.hidden = false;
    if (!car) return;
    const area = this.element.parentElement!.getBoundingClientRect();
    const { width, height } = this.element.getBoundingClientRect();
    const box = { left: this.element.offsetLeft, top: this.element.offsetTop, width, height };
    // Moved only when it first opens or the car drives under it, so it doesn't chase the car.
    if (!this.placeNext && !coversCar(box, car)) return;
    this.placeNext = false;
    const [left, top] = cardPlacement(car, { width, height }, area);
    this.element.style.left = `${left}px`;
    this.element.style.top = `${top}px`;
  }

  hide(): void {
    this.element.hidden = true;
    this.driverNumber = null;
    this.shownHtml = "";
  }

  get isOpen(): boolean {
    return this.driverNumber !== null;
  }

  contains(target: EventTarget | null): boolean {
    return target instanceof Node && this.element.contains(target);
  }
}
