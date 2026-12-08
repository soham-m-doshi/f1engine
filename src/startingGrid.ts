import { COMPOUND_STYLE } from "./colors";
import { buildGridCard, loadGridContext, type GridCardModel, type GridContext } from "./gridCard";
import { teamLogoUrl } from "./teams";
import type { Compound, DriverReplay, Point, Replay } from "./replayData";

export type Facing = "left" | "right";

/** The tyre a driver starts the race on: the one fitted for the first racing lap. */
export function startingCompound(driver: DriverReplay, firstLap: number): Compound {
  return (driver.laps.find((lap) => lap.lap === firstLap) ?? driver.laps[0])?.compound ?? "UNKNOWN";
}

/** Which way the cars face on the map at the start: the track's direction just after the line. */
export function startFacing(outline: Point[]): Facing {
  const ahead = outline[Math.min(3, outline.length - 1)];
  return ahead[0] >= outline[0][0] ? "right" : "left";
}

/** An SVG path of the track outline, scaled into a `size` x `size` box. */
function outlinePath(outline: Point[], size: number): string {
  const xs = outline.map(([x]) => x);
  const ys = outline.map(([, y]) => y);
  const [minX, minY] = [Math.min(...xs), Math.min(...ys)];
  const scale = size / Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY);
  return (
    outline
      .map(([x, y], i) => `${i === 0 ? "M" : "L"}${((x - minX) * scale).toFixed(1)},${(size - (y - minY) * scale).toFixed(1)}`)
      .join(" ") + " Z"
  );
}

/** A colour made darker by `share` (0-1), for the shaded parts of a car. */
function darker(hex: string, share: number): string {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  if (channels.some(Number.isNaN)) return hex;
  return `#${channels.map((c) => Math.round(c * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * A top-down F1 car in the team's colour, facing left or right: front wing with endplates, nose,
 * sidepods, halo and helmet, engine cover and rear wing, with the starting tyre's colour on each
 * wheel's sidewall. Drawn nose-up in a 24 x 56 box, then turned on its side.
 */
export function topDownCar(teamColor: string, compound: Compound, facing: Facing = "right", logoUrl?: string): string {
  const tyre = (COMPOUND_STYLE[compound] ?? COMPOUND_STYLE.UNKNOWN).color;
  const shade = darker(teamColor, 0.35);
  const wheel = (x: number, y: number, height: number) =>
    `<rect x="${x}" y="${y}" width="5" height="${height}" rx="1.6" fill="#141414" />
     <rect x="${x + 0.6}" y="${y + 1.2}" width="3.8" height="${height - 2.4}" rx="1.2" fill="none" stroke="${tyre}" stroke-width="0.8" />`;
  // Turn the upright car so its nose points the way it faces: (x, y) -> (56 - y, x) for right.
  const turn = facing === "right" ? "translate(56 0) rotate(90)" : "translate(0 24) rotate(-90)";
  // The team logo lies flat on the engine cover, behind the cockpit, kept upright to read.
  const logoX = facing === "right" ? 11 : 33;
  const logo = logoUrl
    ? `<image class="grid-car-logo" href="${logoUrl}" x="${logoX}" y="7.5" width="12" height="9" preserveAspectRatio="xMidYMid meet" />`
    : "";
  return `
    <svg class="grid-car" viewBox="0 0 56 24" aria-hidden="true">
      <g transform="${turn}">
        <!-- floor, under everything -->
        <path d="M6 20 L18 20 L19.5 44 L4.5 44 Z" fill="#1b1b1b" />
        ${wheel(0, 9, 9)}${wheel(19, 9, 9)}${wheel(-0.5, 40, 11)}${wheel(19.5, 40, 11)}
        <!-- suspension arms -->
        <path d="M5 13.5 L10 15 M19 13.5 L14 15 M4.5 45 L9 43 M19.5 45 L15 43" stroke="#2a2a2a" stroke-width="0.9" />
        <!-- front wing: main plane, flap and endplates -->
        <rect x="1" y="2" width="22" height="2.6" rx="0.8" fill="${teamColor}" />
        <rect x="1.5" y="4.6" width="21" height="1.4" rx="0.6" fill="${shade}" />
        <rect x="0.5" y="1.2" width="1.4" height="5.6" rx="0.5" fill="#222" />
        <rect x="22.1" y="1.2" width="1.4" height="5.6" rx="0.5" fill="#222" />
        <!-- nose, tub and sidepods -->
        <path d="M10.8 4 L13.2 4 L14.5 16 L9.5 16 Z" fill="${teamColor}" />
        <path d="M9.5 16 L14.5 16 L17.5 25 L18 36 L15.5 46 L8.5 46 L6 36 L6.5 25 Z" fill="${teamColor}" />
        <path d="M6.5 25 L9 25 L9 37 L6 36 Z M17.5 25 L15 25 L15 37 L18 36 Z" fill="${shade}" />
        <!-- cockpit, halo and helmet -->
        <ellipse cx="12" cy="26.5" rx="2.8" ry="4.4" fill="#0d0d0d" />
        <circle cx="12" cy="27.5" r="1.8" fill="#f2f2f2" />
        <path d="M9.3 23.5 Q12 20.5 14.7 23.5 M12 21.6 L12 24" stroke="#3a3a3a" stroke-width="1.1" fill="none" />
        <!-- engine cover spine -->
        <path d="M11 32 L13 32 L12.6 45 L11.4 45 Z" fill="${shade}" />
        <!-- rear wing with endplates -->
        <rect x="3" y="49" width="18" height="3.4" rx="0.8" fill="${teamColor}" />
        <rect x="3.5" y="52.4" width="17" height="1.4" rx="0.5" fill="${shade}" />
        <rect x="2.4" y="48.4" width="1.4" height="6" rx="0.5" fill="#222" />
        <rect x="20.2" y="48.4" width="1.4" height="6" rx="0.5" fill="#222" />
      </g>
      ${logo}
    </svg>`;
}

/**
 * The starting grid seen from above, full screen and in landscape: tarmac, two staggered rows of
 * white grid boxes with pole at the front, the start line ahead of them, and the cars pointing the
 * way they face on the map (towards turn 1). Pit-lane starters wait in the pit lane underneath.
 */
export class StartingGrid {
  private readonly element: HTMLDivElement;
  private readonly card = document.createElement("div");
  private context: Promise<GridContext> | null = null;
  private opener: HTMLElement | null = null;

  constructor(
    container: HTMLElement,
    private readonly replay: Replay,
    onClose: () => void,
  ) {
    const facing = startFacing(replay.track.outline);
    this.element = document.createElement("div");
    this.element.className = `starting-grid facing-${facing} hidden`;
    this.element.setAttribute("role", "dialog");
    this.element.setAttribute("aria-label", "Starting grid");

    const starters = [...replay.drivers].sort((a, b) => (a.gridPosition ?? 99) - (b.gridPosition ?? 99));
    const slots = document.createElement("ol");
    slots.className = "grid-slots";
    // Each slot spans two half-columns; even slots start one half-column further back: the stagger.
    slots.style.gridTemplateColumns = `repeat(${starters.length + 1}, minmax(0, 1fr))`;
    starters.forEach((driver, index) => {
      const slot = document.createElement("li");
      slot.className = `grid-slot grid-row-${index % 2 === 0 ? "pole-side" : "other-side"}${driver.pitLaneStart ? " pit-lane-start" : ""}`;
      slot.style.gridColumn = `${index + 1} / span 2`;
      this.makeOpenable(slot, driver);
      slot.innerHTML = `
        <span class="grid-label"><span class="grid-position">${driver.gridPosition ?? ""}</span> ${driver.code}</span>
        <span class="grid-box">
          ${driver.pitLaneStart ? `<span class="grid-empty">Pit lane</span>` : topDownCar(driver.color, startingCompound(driver, replay.firstLap), facing, teamLogoUrl(driver.team))}
        </span>`;
      slots.append(slot);
    });

    const pitStarters = starters.filter((driver) => driver.pitLaneStart);
    this.element.innerHTML = `
      <div class="grid-header">
        <h2>Starting grid · ${replay.location} ${replay.year}</h2>
        <span class="grid-hint">Click anywhere or press Esc to close</span>
        <button class="grid-close" aria-label="Close the starting grid">✕</button>
      </div>`;
    const field = document.createElement("div");
    field.className = "grid-field";
    field.innerHTML = `<div class="grid-start-line" aria-hidden="true"></div>`;
    const tarmac = document.createElement("div");
    tarmac.className = "grid-tarmac";
    tarmac.append(slots);
    field.append(tarmac);
    this.element.append(field);
    if (pitStarters.length) {
      this.element.insertAdjacentHTML(
        "beforeend",
        `<div class="grid-pit-lane">
          <span class="grid-pit-label">Pit lane</span>
          ${pitStarters
            .map(
              (driver) => `<span class="grid-pit-car" data-code="${driver.code}" title="${driver.code} starts from the pit lane">
                ${topDownCar(driver.color, startingCompound(driver, replay.firstLap), facing, teamLogoUrl(driver.team))}
                <span class="grid-label">${driver.code}</span>
              </span>`,
            )
            .join("")}
        </div>`,
      );
    }
    this.element.insertAdjacentHTML(
      "beforeend",
      `<div class="grid-caption">
        <svg class="grid-track" viewBox="-4 -4 88 88" aria-hidden="true">
          <path d="${outlinePath(replay.track.outline, 80)}" />
        </svg>
      </div>`,
    );
    this.element.querySelectorAll<HTMLElement>(".grid-pit-car").forEach((car) => {
      const driver = starters.find((d) => d.code === car.dataset.code);
      if (driver) this.makeOpenable(car, driver);
    });
    this.card.className = "grid-card";
    this.card.hidden = true;
    this.card.setAttribute("role", "dialog");
    this.card.setAttribute("aria-label", "Driver on the grid");
    this.card.addEventListener("click", (event) => event.stopPropagation());
    this.element.append(this.card);
    // A click anywhere else closes the card first; the next one closes the grid.
    this.element.addEventListener("click", () => (this.card.hidden ? onClose() : this.hideCard()));
    // Esc closes the card before the grid: this runs ahead of the page's own Esc handler.
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape" || this.card.hidden) return;
        event.stopImmediatePropagation();
        this.hideCard();
      },
      true,
    );
    container.append(this.element);
  }

  setVisible(visible: boolean): void {
    this.element.classList.toggle("hidden", !visible);
    if (!visible && !this.card.hidden) this.hideCard();
  }

  /** Clicking, or pressing Enter or Space on, a driver's slot opens their card. */
  private makeOpenable(target: HTMLElement, driver: DriverReplay): void {
    target.tabIndex = 0;
    target.setAttribute("role", "button");
    target.setAttribute("aria-label", `${driver.code}: show grid details`);
    const open = (event: Event) => {
      event.stopPropagation();
      void this.showCard(driver, target);
    };
    target.addEventListener("click", open);
    target.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open(event);
      }
    });
  }

  private hideCard(): void {
    this.card.hidden = true;
    this.opener?.focus();
    this.opener = null;
  }

  private async showCard(driver: DriverReplay, target: HTMLElement): Promise<void> {
    this.opener = target;
    this.renderCard(`<p class="grid-card-note">Loading championship and qualifying data...</p>`, driver, target);
    this.context ??= loadGridContext(this.replay.year, this.replay.round, import.meta.env.BASE_URL);
    const context = await this.context;
    if (this.card.hidden || this.opener !== target) return;
    const result = this.replay.results.find((r) => r.number === driver.number);
    const model = buildGridCard({
      code: driver.code,
      team: driver.team,
      year: this.replay.year,
      round: this.replay.round,
      gridPosition: driver.gridPosition,
      qualifyingPosition: result?.qualifyingPosition ?? null,
      status: result?.status,
      pitLaneStart: driver.pitLaneStart,
      raceControl: this.replay.raceControl,
      context,
    });
    this.renderCard(cardBody(model), driver, target);
  }

  private renderCard(body: string, driver: DriverReplay, target: HTMLElement): void {
    this.card.innerHTML = `
      <div class="grid-card-head">
        <span class="grid-card-dot" style="background:${driver.color}"></span>
        <strong>${driver.code}</strong>
        <span class="grid-card-team">${driver.team}</span>
        <button class="grid-card-close" aria-label="Close">✕</button>
      </div>
      ${body}`;
    this.card.querySelector(".grid-card-close")!.addEventListener("click", () => this.hideCard());
    this.card.hidden = false;
    // Beside the slot, kept inside the screen.
    const area = this.element.getBoundingClientRect();
    const slot = target.getBoundingClientRect();
    const { width, height } = this.card.getBoundingClientRect();
    const left = Math.min(Math.max(slot.left - area.left + slot.width / 2 - width / 2, 8), area.width - width - 8);
    const below = slot.bottom - area.top + 8;
    const top = below + height > area.height ? slot.top - area.top - height - 8 : below;
    this.card.style.left = `${left}px`;
    this.card.style.top = `${Math.max(top, 8)}px`;
  }
}

/** The card's lines for a driver: grid place, qualifying, championship, notes. */
function cardBody(model: GridCardModel): string {
  const grid = model.gridPosition === null ? "No grid place" : `Grid place P${model.gridPosition}`;
  const q = model.qualifying;
  const qualifying =
    q.kind === "time"
      ? `${q.time} in ${q.segment} (${q.session})${model.qualifyingPosition ? `, qualified P${model.qualifyingPosition}` : ""}`
      : q.kind === "no-time"
        ? q.reason
        : "No qualifying data for this weekend";
  const c = model.championship;
  const championship =
    c.kind === "points"
      ? `P${c.position} with ${c.points} ${c.points === 1 ? "point" : "points"}`
      : c.kind === "first-round"
        ? "First round of the season: no points yet"
        : c.missingRounds.length
          ? `No data (rounds ${c.missingRounds.join(", ")} missing)`
          : "No data";
  const notes = model.notes.length
    ? `<ul class="grid-card-notes">${model.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join("")}</ul>`
    : `<p class="grid-card-note">No notes: nothing unusual about this start.</p>`;
  return `
    <p class="grid-card-place">${grid}</p>
    <dl class="grid-card-facts">
      <dt>Qualifying</dt><dd>${escapeHtml(qualifying)}</dd>
      <dt>Championship before this race</dt><dd>${championship}</dd>
    </dl>
    ${notes}`;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}
