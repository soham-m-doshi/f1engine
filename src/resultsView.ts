import { driverFlag } from "./flags";
import {
  constructorFantasyPoints,
  fantasyPoints,
  resultTimeText,
  type ConstructorBreakdown,
  type FantasyBreakdown,
  type RaceResult,
  type TeamPitStop,
} from "./points";
import type { Replay } from "./replayData";
import { teamBadge } from "./teams";

/** What Fantasy scoring needs beyond the results: the fan vote and the teams' pit stops. */
export interface FantasyExtras {
  driverOfTheDay: string | null;
  teamStops: Map<string, TeamPitStop>;
  fastestStopTeam: string | null;
}

type PointsSystem = "official" | "fantasy";

const BREAKDOWN_LABELS: [keyof Omit<FantasyBreakdown, "total">, string][] = [
  ["qualifying", "Quali"],
  ["raceResult", "Race"],
  ["positions", "Places"],
  ["overtakes", "Overtakes"],
  ["fastestLap", "Fastest lap"],
  ["driverOfTheDay", "Driver of the Day"],
  ["notClassified", "Not classified"],
];

const CONSTRUCTOR_LABELS: [keyof Omit<ConstructorBreakdown, "total">, string][] = [
  ["qualifying", "Quali"],
  ["qualifyingBonus", "Q2/Q3"],
  ["race", "Race"],
  ["pitStop", "Pit stop"],
  ["fastestPitStop", "Fastest stop"],
  ["worldRecordStop", "World record"],
  ["disqualified", "DSQ"],
];

function signed(points: number): string {
  return points > 0 ? `+${points}` : String(points);
}

/** "Quali +10 · Race +25 · Overtakes +6 …", leaving out anything that scored nothing. */
export function breakdownText(breakdown: FantasyBreakdown): string {
  return BREAKDOWN_LABELS.filter(([key]) => breakdown[key] !== 0)
    .map(([key, label]) => `${label} ${signed(breakdown[key])}`)
    .join(" · ");
}

/** The same for a constructor, with its fastest stop's time ("est." when it isn't DHL's). */
export function constructorBreakdownText(breakdown: ConstructorBreakdown, stop: TeamPitStop | undefined): string {
  const parts = CONSTRUCTOR_LABELS.filter(([key]) => breakdown[key] !== 0 || key === "qualifyingBonus").map(
    ([key, label]) => `${label} ${signed(breakdown[key])}`,
  );
  if (stop) parts.push(`fastest stop ${stop.seconds.toFixed(2)} s${stop.official ? "" : " est."}`);
  return parts.join(" · ");
}

/**
 * The finishing order shown over the map at the end of the race, with Official and
 * Fantasy points tabs. Official points come with the race's results; Fantasy points are
 * worked out from them plus the estimated overtakes.
 */
export class ResultsView {
  private readonly element: HTMLDivElement;
  private readonly list: HTMLOListElement;
  private system: PointsSystem = "official";

  constructor(
    container: HTMLElement,
    private readonly replay: Replay,
    private readonly overtakes: Map<string, number>,
    private readonly fantasy: FantasyExtras,
    private readonly onClose: () => void,
  ) {
    this.element = document.createElement("div");
    this.element.className = "results hidden";
    this.element.setAttribute("aria-label", "Race results");
    this.element.innerHTML = `
      <div class="results-header">
        <h2>${replay.event} ${replay.year} · Results</h2>
        <div class="tower-tabs results-tabs" role="tablist" aria-label="Points system">
          <button class="tower-tab" role="tab" data-system="official" aria-selected="true">Official</button>
          <button class="tower-tab" role="tab" data-system="fantasy" aria-selected="false">Fantasy</button>
        </div>
        <button class="results-close" aria-label="Close results">✕</button>
      </div>
      <ol class="results-list"></ol>
      <p class="results-note"></p>`;
    this.list = this.element.querySelector(".results-list")!;
    this.element.querySelector(".results-close")!.addEventListener("click", () => this.onClose());
    this.element.querySelectorAll<HTMLButtonElement>(".results-tabs .tower-tab").forEach((tab) =>
      tab.addEventListener("click", () => this.showSystem(tab.dataset.system as PointsSystem)),
    );
    container.append(this.element);
    this.render();
  }

  setVisible(visible: boolean): void {
    this.element.classList.toggle("hidden", !visible);
  }

  private showSystem(system: PointsSystem): void {
    this.system = system;
    this.element.querySelectorAll<HTMLButtonElement>(".results-tabs .tower-tab").forEach((tab) =>
      tab.setAttribute("aria-selected", String(tab.dataset.system === system)),
    );
    this.render();
  }

  private render(): void {
    const winnerLaps = this.replay.results[0]?.lapsCompleted ?? 0;
    const rows = this.replay.results.map((result) => this.row(result, winnerLaps));
    if (this.system === "fantasy") rows.push(this.heading("Constructors"), ...this.constructorRows());
    this.list.replaceChildren(...rows);
    this.element.querySelector(".results-note")!.textContent =
      this.system === "official"
        ? "Official FIA points: 25-18-15-12-10-8-6-4-2-1 for the top ten."
        : "F1 Fantasy 2026 race-weekend scoring (no sprint points yet). Overtakes are estimated from position data. " +
          "Pit stops are DHL's official times where DHL lists them, otherwise estimated (est.).";
  }

  private driverBreakdown(result: RaceResult): FantasyBreakdown {
    const code = this.replay.drivers.find((d) => d.number === result.number)?.code;
    return fantasyPoints(result, this.overtakes.get(result.number) ?? 0, code === this.fantasy.driverOfTheDay);
  }

  private heading(text: string): HTMLLIElement {
    const row = document.createElement("li");
    row.className = "results-heading";
    row.textContent = text;
    return row;
  }

  /** One row per team, highest Fantasy total first. */
  private constructorRows(): HTMLLIElement[] {
    const teams = [...new Set(this.replay.drivers.map((driver) => driver.team))];
    const scored = teams.map((team) => {
      const drivers = this.replay.results
        .filter((result) => result.team === team)
        .map((result) => ({ result, breakdown: this.driverBreakdown(result) }));
      const stop = this.fantasy.teamStops.get(team);
      const breakdown = constructorFantasyPoints(
        drivers,
        this.replay.results.length,
        stop ?? null,
        team === this.fantasy.fastestStopTeam,
      );
      return { team, breakdown, stop };
    });
    scored.sort((a, b) => b.breakdown.total - a.breakdown.total);
    return scored.map(({ team, breakdown, stop }, index) => {
      const row = document.createElement("li");
      row.className = "results-row";
      const position = document.createElement("span");
      position.className = "results-position";
      position.textContent = String(index + 1);
      const color = this.replay.drivers.find((driver) => driver.team === team)?.color ?? "#888888";
      const name = document.createElement("span");
      name.className = "results-name";
      const teamName = document.createElement("strong");
      teamName.textContent = team;
      const detail = document.createElement("span");
      detail.className = "results-detail";
      detail.textContent = constructorBreakdownText(breakdown, stop);
      name.append(teamName, detail);
      const points = document.createElement("span");
      points.className = "results-points";
      points.textContent = String(breakdown.total);
      points.classList.toggle("negative", breakdown.total < 0);
      row.append(position, teamBadge(team, color), name, document.createElement("span"), points);
      return row;
    });
  }

  private row(result: RaceResult, winnerLaps: number): HTMLLIElement {
    const driver = this.replay.drivers.find((d) => d.number === result.number);
    const code = driver?.code ?? "";
    const row = document.createElement("li");
    row.className = "results-row";

    const position = document.createElement("span");
    position.className = "results-position";
    position.textContent = String(result.position);

    const name = document.createElement("span");
    name.className = "results-name";
    const fullName = document.createElement("strong");
    fullName.textContent = `${result.firstName.charAt(0)}. ${result.lastName}`;
    const detail = document.createElement("span");
    detail.className = "results-detail";
    name.append(fullName, detail);

    const time = document.createElement("span");
    time.className = "results-time";
    time.textContent = resultTimeText(result, winnerLaps);

    const points = document.createElement("span");
    points.className = "results-points";
    if (this.system === "official") {
      detail.textContent = `${result.team} · #${result.number}`;
      points.textContent = String(result.points);
    } else {
      const breakdown = this.driverBreakdown(result);
      detail.textContent = breakdownText(breakdown);
      points.textContent = String(breakdown.total);
      points.classList.toggle("negative", breakdown.total < 0);
    }

    row.append(position, driverFlag(code), name, time, points);
    return row;
  }
}
