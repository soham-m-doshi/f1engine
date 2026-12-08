import { KeyedList } from "./keyedList";
import type { Notification } from "./notifications";
import { flagSymbolSvg, overtakeSymbolSvg, type FlagKind } from "./raceSymbols";
import { garageTime, GARAGE_STOP_SECONDS, MIN_REAL_STOP_SECONDS, type PitPhase, type SectorFlag, type Standing, type TrackStatus, type WeatherSample } from "./replayData";

const STATUS_DISPLAY: Record<TrackStatus, { label: string; flag: FlagKind }> = {
  GREEN: { label: "", flag: "green" },
  YELLOW: { label: "Yellow flag", flag: "yellow" },
  SC: { label: "Safety car", flag: "safetyCar" },
  VSC: { label: "Virtual safety car", flag: "virtualSafetyCar" },
  VSC_ENDING: { label: "VSC ending", flag: "virtualSafetyCar" },
  RED: { label: "Red flag", flag: "red" },
};

export interface RaceStatusUpdate {
  onGrid: boolean;
  /** The leader has taken the chequered flag. */
  finished: boolean;
  overtakeEnabled: boolean;
  /** Cars starting from the pit lane that haven't been released yet (codes). */
  pitLaneStarters: string[];
  weather: WeatherSample | null;
  status: TrackStatus;
  /** The Safety Car / VSC board and race control's latest word on it, while one is out. */
  safetyCar: { board: "SC" | "VSC"; phase: string } | null;
  /** Strongest sector flag out right now and the timing sectors it covers, if any. */
  sectorFlag: { flag: SectorFlag; timingSectors: number[] } | null;
  /** Every notification so far, newest first. */
  notifications: Notification[];
  /** Cars in the pit lane right now, in running order (the panel shows those pitting: pitPanelCars). */
  inPit: Standing[];
  /** Turns replay seconds into the race clock shown next to each notification. */
  formatTime: (seconds: number) => string;
}

/** The flag line's text and symbol: safety cars and red flags beat sector yellows; no text when green. */
export function flagDisplay(
  update: Pick<RaceStatusUpdate, "onGrid" | "status" | "sectorFlag"> & { finished?: boolean },
): {
  label: string;
  flag: FlagKind;
} {
  if (update.onGrid) return { label: "Standing start", flag: "none" };
  if (update.finished) return { label: "Chequered flag", flag: "chequered" };
  if ((update.status === "GREEN" || update.status === "YELLOW") && update.sectorFlag) {
    const sectors = update.sectorFlag.timingSectors.join(" & ");
    const flag: FlagKind = update.sectorFlag.flag === "DOUBLE YELLOW" ? "doubleYellow" : "yellow";
    return { label: `${update.sectorFlag.flag} · Sector ${sectors}`, flag };
  }
  return STATUS_DISPLAY[update.status];
}

/**
 * What the Pit lane panel says about a car: heading to its box, the stop timer while it's
 * stationary, then the stop time once it's moving again. (Pit lane time isn't shown: Soham only
 * wants stop times.)
 */
export function pitPhaseText(phase: PitPhase | null): string {
  if (phase === null) return "";
  if (phase.phase === "pit-lane-start") return "Pit lane start";
  if (phase.phase === "to-box") return "to box";
  if (phase.phase === "stopped") {
    return phase.stoppedFor >= GARAGE_STOP_SECONDS ? `in garage ${garageTime(phase.stoppedFor)}` : `stop ${phase.stoppedFor.toFixed(1)} s`;
  }
  if (phase.stoppedFor === null) return "leaving";
  // Under 1.5 s is an ordinary stop the speed trace under-measured, not a time to show.
  return phase.stoppedFor < MIN_REAL_STOP_SECONDS ? "stop ✓" : `stop ${phase.stoppedFor.toFixed(1)} s ✓`;
}

/** "Rain · Track 33°C · Air 26°C", or "Dry · …"; empty if the race has no weather data. */
export function weatherText(weather: WeatherSample | null): string {
  if (!weather) return "";
  return `${weather.rain ? "Rain" : "Dry"} · Track ${Math.round(weather.trackTemp)}°C · Air ${Math.round(weather.airTemp)}°C`;
}

/**
 * The cars the Pit lane panel lists: those pitting now, from pit entry to pit exit, so a finished
 * stop's time stays up until the car leaves the pit lane (Soham, 2026-11-28). A pit-lane starter
 * waiting at the exit is not listed (I-055).
 */
export function pitPanelCars(inPit: Standing[]): Standing[] {
  return inPit.filter(({ pitPhase }) => pitPhase !== null && pitPhase.phase !== "pit-lane-start");
}

/**
 * One key per Race control item, newest first: its time, kind, car and text, plus a count for an
 * identical message, counted from the oldest so a key never changes as newer items arrive.
 */
export function feedKeys(notifications: Notification[]): string[] {
  const seen = new Map<string, number>();
  const keys: string[] = new Array(notifications.length);
  for (let index = notifications.length - 1; index >= 0; index--) {
    const notification = notifications[index];
    const base = `${notification.time}|${notification.kind}|${notification.driverNumber ?? ""}|${notification.text}`;
    const repeat = seen.get(base) ?? 0;
    seen.set(base, repeat + 1);
    keys[index] = repeat === 0 ? base : `${base}#${repeat}`;
  }
  return keys;
}

/** Who a Race control item is about: the driver's code, "FIA" for a track-wide message, blank for a pit stop with no car. */
export function feedCode(notification: Notification): string {
  return notification.code ?? (notification.kind === "pit" ? "" : "FIA");
}

/** The right-hand column: flag and status lines, then the Pit lane panel, then Race control. */
export class RaceStatusBox {
  private readonly flag: HTMLSpanElement;
  private readonly overtake: HTMLSpanElement;
  private readonly label: HTMLSpanElement;
  private readonly pitLaneStart: HTMLSpanElement;
  private readonly weather: HTMLSpanElement;
  /** What the two symbols show now, so their markup is only rebuilt when it changes. */
  private shownFlag: FlagKind | null = null;
  private shownOvertake: boolean | null = null;
  private readonly feed: KeyedList<Notification, HTMLLIElement, ChildNode>;
  private readonly pitList: HTMLOListElement;
  /** Turns replay seconds into the race clock; set by each update, read when an item is built. */
  private formatTime: (seconds: number) => string = String;

  /** `onSelect` runs when a notification is clicked, to jump the replay to it. */
  constructor(
    container: HTMLElement,
    private readonly onSelect: (notification: Notification) => void,
  ) {
    const panel = document.createElement("div");
    panel.className = "race-status";
    panel.innerHTML = `
      <div class="race-status-box" aria-live="polite">
        <span class="race-status-flag">
          <span class="race-status-symbols">
            <span class="race-status-flag-symbol"></span>
            <span class="race-status-overtake"></span>
          </span>
          <span class="race-status-label"></span>
        </span>
        <span class="race-status-note" hidden></span>
        <span class="race-status-weather"></span>
      </div>
      <section class="race-section pit-section">
        <h2 class="race-section-title">Pit lane</h2>
        <ol class="pit-list" aria-label="Cars in the pit lane"></ol>
      </section>
      <section class="race-section race-feed-section">
        <h2 class="race-section-title">Race control</h2>
        <ol class="race-feed" aria-label="Pit stops, penalties and incidents"></ol>
      </section>`;
    container.append(panel);
    this.flag = panel.querySelector(".race-status-flag-symbol")!;
    this.overtake = panel.querySelector(".race-status-overtake")!;
    this.label = panel.querySelector(".race-status-label")!;
    this.pitLaneStart = panel.querySelector(".race-status-note")!;
    this.weather = panel.querySelector(".race-status-weather")!;
    this.feed = new KeyedList<Notification, HTMLLIElement, ChildNode>(panel.querySelector<HTMLOListElement>(".race-feed")!, feedKeys, (notification) =>
      this.buildFeedItem(notification),
    );
    this.pitList = panel.querySelector(".pit-list")!;
  }

  update(update: RaceStatusUpdate): void {
    this.formatTime = update.formatTime;
    let { label, flag } = flagDisplay(update);
    // Green has nothing else to report, but the header line still names it (PNL-1).
    label ||= "Green flag";
    // Under a Safety Car or VSC: that board's symbol and race control's latest word on it.
    const safetyCar = update.onGrid || update.finished ? null : update.safetyCar;
    if (safetyCar) {
      flag = safetyCar.board === "SC" ? "safetyCar" : "virtualSafetyCar";
      label = `${safetyCar.board === "SC" ? "Safety car" : "Virtual safety car"} · ${safetyCar.phase}`;
    }
    if (this.shownFlag !== flag) {
      this.shownFlag = flag;
      this.flag.innerHTML = flagSymbolSvg(flag);
    }
    if (this.shownOvertake !== update.overtakeEnabled) {
      this.shownOvertake = update.overtakeEnabled;
      this.overtake.innerHTML = overtakeSymbolSvg(update.overtakeEnabled);
    }
    this.label.textContent = label;
    // Before the pit-lane starters are released, that's the news under the header line.
    this.pitLaneStart.textContent = update.pitLaneStarters.length ? `Pit lane start · ${update.pitLaneStarters.join(", ")}` : "";
    this.pitLaneStart.hidden = update.pitLaneStarters.length === 0;
    this.weather.textContent = weatherText(update.weather);
    this.weather.classList.toggle("raining", update.weather?.rain ?? false);

    this.updatePitList(pitPanelCars(update.inPit));
    // In place: new items go on top, items after the replay time go, the rest keep their elements.
    this.feed.update(update.notifications);
  }

  private buildFeedItem(notification: Notification): HTMLLIElement {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.className = `race-feed-item race-feed-${notification.kind}`;
    button.title = "Jump to this moment";
    button.addEventListener("click", () => this.onSelect(notification));
    item.append(button);
    // Line 1: the race clock and who it's about; line 2: the message, wrapping to the panel's width.
    const meta = document.createElement("span");
    meta.className = "race-feed-meta";
    const time = document.createElement("span");
    time.className = "race-feed-time";
    time.textContent = this.formatTime(notification.time);
    const code = document.createElement("strong");
    code.className = "race-feed-code";
    code.textContent = feedCode(notification);
    meta.append(time, code);
    const text = document.createElement("span");
    text.className = "race-feed-text";
    text.textContent = notification.text;
    button.append(meta, text);
    return item;
  }

  private updatePitList(inPit: Standing[]): void {
    if (inPit.length === 0) {
      this.pitList.innerHTML = `<li class="pit-empty">No cars in the pit lane</li>`;
      return;
    }
    this.pitList.replaceChildren(
      ...inPit.map(({ driver, pitPhase }) => {
        const row = document.createElement("li");
        row.className = `pit-row pit-${pitPhase?.phase ?? "to-box"}`;
        const dot = document.createElement("span");
        dot.className = "pit-dot";
        dot.style.background = driver.color;
        const code = document.createElement("strong");
        code.textContent = driver.code;
        const status = document.createElement("span");
        status.className = "pit-status";
        status.textContent = pitPhaseText(pitPhase);
        row.append(dot, code, status);
        return row;
      }),
    );
  }
}
