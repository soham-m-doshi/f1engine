import { COMPOUND_STYLE } from "./colors";
import type { Compound, DriverReplay, Gap, LapInfo, Standing } from "./replayData";
import { teamBadge } from "./teams";

/** A small tyre: dark rubber, a ring in the compound's color, and its letter. */
export function tyreIcon(compound: Compound): string {
  // Fall back to "?" for any compound name the data might contain that we don't know.
  const { color, letter } = COMPOUND_STYLE[compound] ?? COMPOUND_STYLE.UNKNOWN;
  return `
    <svg class="tyre" viewBox="0 0 24 24" role="img" aria-label="${compound.toLowerCase()} tyre">
      <circle cx="12" cy="12" r="11" fill="#1b1b1b" />
      <circle cx="12" cy="12" r="8" fill="none" stroke="${color}" stroke-width="3" />
      <text x="12" y="12.5" fill="${color}" text-anchor="middle" dominant-baseline="middle"
        font-size="8" font-weight="700" font-family="system-ui, sans-serif">${letter}</text>
    </svg>`;
}

/**
 * The tyre a car is on: its current lap's, or, when that lap has none recorded (a car that
 * retired part-way round, or lost timing), the last lap's that has one.
 */
export function lastKnownTyre({ driver, lap }: Standing): Pick<LapInfo, "compound" | "tyreLaps"> {
  if (lap.compound !== "UNKNOWN") return lap;
  const known = driver.laps.filter((earlier) => earlier.lap <= lap.lap && earlier.compound !== "UNKNOWN").at(-1);
  return known ?? lap;
}

/** A gap as the broadcast tower writes it: "+4.4", "+1:08.1", "+1 Lap", "+2 Laps". */
export function formatGap(gap: Gap | undefined): string {
  if (gap === undefined) return "";
  if ("laps" in gap) return `+${gap.laps} Lap${gap.laps > 1 ? "s" : ""}`;
  // Rounded to tenths first, so 119.97 s reads "+2:00.0", not "+1:60.0".
  const tenths = Math.round(gap.seconds * 10);
  if (tenths < 600) return `+${(tenths / 10).toFixed(1)}`;
  const minutes = Math.floor(tenths / 600);
  return `+${minutes}:${((tenths - minutes * 600) / 10).toFixed(1).padStart(4, "0")}`;
}

/** What the tower's one value column shows: the gap to the leader, or the interval to the car ahead. */
export type GapMode = "gap" | "interval";

export const GAP_MODE_STORAGE_KEY = "timing-tower-gap-mode";

/** The other mode: the leader's cell switches between the two. */
export function otherGapMode(mode: GapMode): GapMode {
  return mode === "gap" ? "interval" : "gap";
}

/** A saved mode, or the default (gap to the leader) for anything else. */
export function gapModeFrom(saved: string | null): GapMode {
  return saved === "interval" ? "interval" : "gap";
}

/** The leader's cell: the mode's word, and what clicking it does (tooltip and accessible name). */
export function leaderCell(mode: GapMode): { text: string; tooltip: string; label: string } {
  const next = mode === "gap" ? "Interval" : "Gap to leader";
  return {
    text: mode === "gap" ? "Leader" : "Interval",
    tooltip: `Click to switch to ${next}`,
    label: `Showing ${mode === "gap" ? "gap to leader" : "interval"}. Switch to ${next.toLowerCase()}`,
  };
}

/** What a tower row shows in its value column, and whether it is greyed out. */
export interface TowerRowText {
  retired: boolean;
  value: string;
}

/**
 * A row's text at `index` in the running order. `outTag` is the car's retirement tag (DNF, DNS)
 * once it is out (retirements.ts outOfRaceTags); a car that retired into the pits never stops on
 * track, so the tag, not the car's condition, is what greys it out (I-044). A car stopped on track
 * long enough to count as retired but with no tag reads "OUT". A car in the pit lane reads "PIT".
 */
export function towerRowText(standing: Standing, index: number, outTag: string | undefined, mode: GapMode = "gap"): TowerRowText {
  const tag = outTag ?? (standing.condition === "RETIRED" ? "OUT" : undefined);
  // An unclassified car (NC) ran to the flag and is not faded on the map, so it isn't greyed here either.
  if (tag !== undefined) return { retired: tag !== "NC", value: tag };
  if (index === 0) return { retired: false, value: leaderCell(mode).text };
  if (standing.inPitLane) return { retired: false, value: "PIT" };
  return { retired: false, value: formatGap(mode === "gap" ? standing.gapToLeader : standing.interval) };
}

interface TowerRow {
  element: HTMLLIElement;
  position: HTMLSpanElement;
  value: HTMLSpanElement;
  compound: HTMLSpanElement;
  shownCompound?: Compound;
}

/**
 * The leaderboard beside the track, one view (Soham, 2026-11-20): position, team badge, code, one
 * value (gap to the leader or interval, switched from the leader's cell), the tyre letter and a
 * status slot for later marks. Rows are built once and reordered each frame.
 */
export class TimingTower {
  private readonly rows = new Map<string, TowerRow>();
  private mode: GapMode;
  private redraw: (() => void) | null = null;
  /** The two-way arrow at the right of the tower's header line; it switches the column like the leader's cell. */
  private readonly switchButton: HTMLButtonElement;

  constructor(
    private readonly list: HTMLOListElement,
    drivers: DriverReplay[],
  ) {
    list.replaceChildren();
    for (const driver of drivers) this.rows.set(driver.number, this.buildRow(driver));
    this.switchButton = document.createElement("button");
    this.switchButton.type = "button";
    this.switchButton.className = "tower-switch";
    // Two arrows, one each way, one cap height tall so the icon matches the Lap text (I-054). The
    // strokes (round caps included) reach the viewBox's top and bottom edges, so ink height = box height.
    this.switchButton.innerHTML = `<svg class="tower-switch-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none"
      stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
      <path d="M1.8 4.5H14.2M10.5 0.8L14.2 4.5L10.5 8.2M14.2 11.5H1.8M5.5 7.8L1.8 11.5L5.5 15.2"/></svg>`;
    this.switchButton.addEventListener("click", () => this.switchMode());
    // On the tower's header line, beside the lap counter (or the panel, if a page has no header).
    const home = list.parentElement?.querySelector(".tower-header") ?? list.parentElement;
    list.parentElement?.querySelector(".tower-switch")?.remove();
    home?.append(this.switchButton);
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(GAP_MODE_STORAGE_KEY);
    } catch {
      // Storage blocked: start on the gap to the leader.
    }
    this.mode = gapModeFrom(saved);
    // Only the leader's cell carries the switch (data-switch); other rows ignore clicks and keys.
    list.addEventListener("click", (event) => {
      if ((event.target as HTMLElement).closest("[data-switch]")) this.switchMode();
    });
    list.addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && (event.target as HTMLElement).closest("[data-switch]")) {
        event.preventDefault();
        this.switchMode();
      }
    });
  }

  private switchMode(): void {
    this.mode = otherGapMode(this.mode);
    try {
      localStorage.setItem(GAP_MODE_STORAGE_KEY, this.mode);
    } catch {
      // Not saved; the switch still works for this visit.
    }
    this.redraw?.();
  }

  private buildRow(driver: DriverReplay): TowerRow {
    const element = document.createElement("li");
    element.className = "tower-row";
    element.title = driver.team;
    element.innerHTML = `
      <span class="tower-position"></span>
      <span class="tower-team"></span>
      <span class="tower-code">${driver.code}</span>
      <span class="tower-value"></span>
      <span class="tower-compound"></span>
      <span class="tower-status"></span>`;
    element.querySelector(".tower-team")!.append(teamBadge(driver.team, driver.color));

    const part = (name: string) => element.querySelector<HTMLSpanElement>(`.${name}`)!;
    return { element, position: part("tower-position"), value: part("tower-value"), compound: part("tower-compound") };
  }

  /** Makes `cell` the leader's mode switch, or a plain value cell again. */
  private setSwitch(cell: HTMLSpanElement, isLeader: boolean): void {
    if (!isLeader) {
      if (cell.dataset.switch === undefined) return;
      delete cell.dataset.switch;
      for (const name of ["role", "tabindex", "aria-label", "title"]) cell.removeAttribute(name);
      return;
    }
    const { tooltip, label } = leaderCell(this.mode);
    cell.dataset.switch = "";
    cell.setAttribute("role", "button");
    cell.tabIndex = 0;
    cell.setAttribute("aria-label", label);
    cell.title = tooltip;
  }

  /** `outTags`: the cars out of the race right now, with their tag (retirements.ts outOfRaceTags). */
  update(standings: Standing[], outTags = new Map<string, string>()): void {
    this.redraw = () => this.update(standings, outTags);
    const { tooltip, label } = leaderCell(this.mode);
    this.switchButton.title = tooltip;
    this.switchButton.setAttribute("aria-label", label);
    standings.forEach((standing, index) => {
      const row = this.rows.get(standing.driver.number)!;
      row.position.textContent = String(index + 1);
      const { compound } = lastKnownTyre(standing);
      if (row.shownCompound !== compound) {
        // The tyre as a small circle: rubber, a ring in the compound's colour and its letter (DAT-11: letter and colour).
        row.compound.innerHTML = tyreIcon(compound);
        row.compound.title = `${compound.toLowerCase()} tyre`;
        row.shownCompound = compound;
      }
      const text = towerRowText(standing, index, outTags.get(standing.driver.number), this.mode);
      row.element.classList.toggle("retired", text.retired);
      row.value.textContent = text.value;
      this.setSwitch(row.value, index === 0);
      // appendChild moves an existing row, so this puts rows in running order.
      this.list.appendChild(row.element);
    });
  }
}
