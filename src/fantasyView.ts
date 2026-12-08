// The F1 Fantasy team planner on the Predict screen: the "My team" side panel and the sortable driver
// and constructor statistics. Logic lives in src/fantasy.ts.

import "./fantasy.css";
import {
  BUDGET,
  CHIPS,
  cleanTeam,
  CONSTRUCTOR_SLOTS,
  DRIVER_SLOTS,
  emptyTeam,
  estimateFor,
  estimatePoints,
  FORM_RACES,
  formOnlyWeekend,
  playerStats,
  priceText,
  sortRows,
  summariseTeam,
  toggleBoost,
  toggleSlot,
  slotRows,
  teamText,
  type Estimate,
  type Estimates,
  type FantasyData,
  type FantasyPlayer,
  type PlayerKind,
  type PlayerStats,
  type Team,
  type TeamSummary,
} from "./fantasy";
import { addHistory, pastEstimates, pointsError, type PointsError } from "./fantasyHistory";
import { BUDGET_LIMITS, cleanOwned, emptyOwned, MAX_FREE_TRANSFERS, ownPrice, parseMillions, type Owned } from "./fantasyOwned";
import { checkPriceRule, nextPriceChanges, type PriceCheck } from "./fantasyPrices";
import { earlierRounds, type ResultsIndex } from "./predictModel";
import type { Weekend } from "./sessionData";
import { teamBadge } from "./teams";

const DATA_URL = `${import.meta.env.BASE_URL}data/fantasy-2026.json`;
const TEAM_KEY = "f1rc.fantasy.team";
const OWNED_KEY = "f1rc.fantasy.owned";

/** What the Predict screen hands the planner as it loads, and where the planner draws. */
export interface FantasyPlanner {
  /** The side panel. */
  panel: HTMLElement;
  /** The statistics table for one kind of player. */
  table: HTMLElement;
  showKind(kind: PlayerKind): void;
  setResults(results: ResultsIndex): void;
  /** The weekend in the prediction table, or null when it has nothing to predict from. */
  setShownWeekend(weekend: Weekend | null): void;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  if (text !== undefined) made.textContent = text;
  return made;
}

function button(className: string, text: string, key: string, onClick: () => void): HTMLButtonElement {
  const made = element("button", className, text);
  made.type = "button";
  made.dataset.key = key;
  made.addEventListener("click", onClick);
  return made;
}

/** What is stored under `key`, or null when nothing readable is. */
function readSaved(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

/** False when the browser won't keep the value (private window, storage blocked or full). */
function save(key: string, value: Team | Owned): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const pointsText = (value: number | null) => (value === null ? "–" : String(Math.round(value)));
const decimalText = (value: number | null, digits: number) => (value === null ? "–" : value.toFixed(digits));
const changeText = (value: number) => (value > 0 ? `▲ ${value.toFixed(1)}` : value < 0 ? `▼ ${Math.abs(value).toFixed(1)}` : "0.0");
const signedText = (value: number) => (Math.abs(value) < 0.05 ? "0.0" : `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}`);
const percent = (share: number) => `${Math.round(share * 100)}%`;

/** How the estimates have done on past rounds. */
interface Check {
  points: PointsError;
  prices: PriceCheck;
}

interface MarketRow {
  name: string;
  player: FantasyPlayer;
  stats: PlayerStats;
  estimate: number | null;
  /** The user's own price, when set. */
  own: number | null;
  /** Estimated price move after the next race. */
  next: number | null;
}

interface Column {
  key: string;
  heading: string;
  title: string;
  value: (row: MarketRow) => number | string | null;
  text: (row: MarketRow) => string;
}

const COLUMNS: Column[] = [
  { key: "price", heading: "Price", title: "Price now, in millions (* = your own price)", value: (row) => row.own ?? row.player.price, text: (row) => (row.own === null ? priceText(row.player.price) : `${priceText(row.own)}*`) },
  { key: "estimate", heading: "Est.", title: "Estimated points, without boosts or chips", value: (row) => row.estimate, text: (row) => pointsText(row.estimate) },
  { key: "season", heading: "Season", title: "Fantasy points this season", value: (row) => row.stats.seasonPoints, text: (row) => String(row.stats.seasonPoints) },
  { key: "average", heading: "Avg", title: "Average points per race entered", value: (row) => row.stats.average, text: (row) => decimalText(row.stats.average, 1) },
  { key: "form", heading: `Last ${FORM_RACES}`, title: `Recent form: average of the last ${FORM_RACES} races entered`, value: (row) => row.stats.form, text: (row) => decimalText(row.stats.form, 1) },
  { key: "perMillion", heading: "PPM", title: "Points per million: average points per race divided by price", value: (row) => row.stats.perMillion, text: (row) => decimalText(row.stats.perMillion, 2) },
  { key: "change", heading: "Change", title: "Last price change, in millions", value: (row) => row.player.priceChange, text: (row) => changeText(row.player.priceChange) },
  { key: "next", heading: "Next (est.)", title: "Estimated price move after the next race, in millions", value: (row) => row.next, text: (row) => (row.next === null ? "–" : changeText(row.next)) },
  { key: "selected", heading: "Picked", title: "Share of all teams that picked them", value: (row) => row.player.selected, text: (row) => `${row.player.selected}%` },
];

/** `onChooseKind` is called when an empty slot is tapped, so the Predict screen can open that stats list. */
export function createFantasyPlanner(onChooseKind: (kind: PlayerKind) => void = () => undefined): FantasyPlanner {
  const panel = element("aside", "fantasy-panel");
  panel.setAttribute("aria-label", "My F1 Fantasy team");
  const table = element("div", "fantasy-market");

  let data: FantasyData | null = null;
  let failed = false;
  let results: ResultsIndex | null = null;
  let shown: Weekend | null = null;
  let source: "next" | "shown" = "next";
  let team: Team = emptyTeam();
  let owned: Owned = emptyOwned();
  let stored = true;
  let checked: Check | null = null;
  /** The collapsible parts the user has open, by key. */
  const open = new Set<string>();
  /** Sections shown open until the user closes them, so the prices and breakdowns are easy to find (Soham, 2026-12-01). */
  const closed = new Set<string>();
  const openByDefault = (key: string) => key === "my-prices" || key.startsWith("breakdown-");
  let kind: PlayerKind = "driver";
  let sortKey = "season";
  let descending = true;
  /** What the last Copy did: a confirmation, or the text to copy by hand. */
  let copied: { message: string; text?: string } | null = null;

  const pickable = (wanted: PlayerKind) => (data?.players ?? []).filter((player) => player.active && player.kind === wanted);

  /** The race the estimate is for, with the predicted points, or why there are none. */
  function currentEstimate(): { estimates: Estimates | null; raceName: string; basis: string } {
    const next = data?.next ?? null;
    const useShown = source === "shown" || !next;
    const raceName = (useShown ? shown?.event : next?.name) ?? "No race chosen";
    if (!results) return { estimates: null, raceName, basis: "No estimate: the app's season results have not loaded." };
    const weekend = useShown ? shown : data && next ? formOnlyWeekend(next.round, next.name, data.season, data.players) : null;
    if (!weekend) return { estimates: null, raceName, basis: "No estimate: the round in the table has no practice data." };
    const earlier = earlierRounds(results, weekend.round);
    const upTo = earlier.at(-1)?.round;
    const basis = useShown
      ? "From the app's predicted order for this round."
      : `From season form only${upTo ? ` (results up to round ${upTo})` : ""}: no practice has been loaded for this race.`;
    return { estimates: estimateWeekend(weekend, results), raceName, basis };
  }

  function estimateWeekend(weekend: Weekend, season: ResultsIndex): Estimates | null {
    if (!data) return null;
    const known = [...data.rounds, ...(data.next ? [data.next] : [])];
    const sprint = known.find((round) => round.round === weekend.round)?.sprint ?? false;
    return addHistory(estimatePoints(weekend, earlierRounds(season, weekend.round)), data, weekend.round, sprint);
  }

  /** Expected price moves after the next race, from its practice when that is the weekend in the table. */
  function priceMoves(): Map<string, number> {
    const next = data?.next;
    if (!data || !next || !results) return new Map();
    const weekend = shown?.round === next.round ? shown : formOnlyWeekend(next.round, next.name, data.season, data.players);
    const estimates = estimateWeekend(weekend, results);
    return estimates ? nextPriceChanges(data, estimates) : new Map();
  }

  /** The estimates against past rounds, worked out once. */
  function check(): Check | null {
    if (!checked && data && results) {
      const past = pastEstimates(data, results);
      checked = { points: pointsError(past), prices: checkPriceRule(data, past) };
    }
    return checked;
  }

  function change(next: Partial<Team>): void {
    if (!data) return;
    team = cleanTeam({ ...team, ...next }, data.players);
    stored = save(TEAM_KEY, team);
    copied = null;
    render();
  }

  function changeOwned(next: Partial<Owned>): boolean {
    if (!data) return false;
    owned = cleanOwned({ ...owned, ...next }, data.players);
    stored = save(OWNED_KEY, owned);
    copied = null;
    render();
    return stored;
  }

  /** A collapsible section that stays as the user left it across redraws. */
  function disclosure(key: string, title: string, ...content: Node[]): HTMLDetailsElement {
    const details = element("details", "fantasy-details");
    details.open = open.has(key) || (openByDefault(key) && !closed.has(key));
    const summary = element("summary", "", title);
    summary.dataset.key = key;
    details.addEventListener("toggle", () => {
      if (details.open) {
        open.add(key);
        closed.delete(key);
      } else {
        open.delete(key);
        closed.add(key);
      }
    });
    details.append(summary, ...content);
    return details;
  }

  function breakdown(player: FantasyPlayer, estimate: Estimate, multiplier: number): HTMLElement {
    const noNegative = team.chip === "noNegative";
    const list = element("ul", "fantasy-breakdown");
    for (const item of estimate.parts ?? []) {
      const line = element("li", "");
      const label = element("span", "", item.label);
      if (item.detail) label.append(element("small", "", item.detail));
      line.append(label, element("span", "", signedText(noNegative ? item.noNegative : item.points)));
      list.append(line);
    }
    const base = noNegative ? estimate.noNegative : estimate.points;
    const total = element("li", "fantasy-breakdown-total");
    total.append(element("span", "", multiplier > 1 ? `Total, ${multiplier}x` : "Total"), element("span", "", (base * multiplier).toFixed(1)));
    list.append(total);
    return disclosure(`breakdown-${player.id}`, "Points breakdown", list);
  }

  function togglePlayer(player: FantasyPlayer): void {
    const field = player.kind === "driver" ? "drivers" : "constructors";
    change({ [field]: toggleSlot(team[field], player.id) });
  }

  /** One round slot: a "+" that opens the stats list when empty, the team badge or code with its price when filled. */
  function slotCell(wanted: PlayerKind, index: number, count: number, summary: TeamSummary): HTMLElement {
    const field = wanted === "driver" ? "drivers" : "constructors";
    const noun = wanted === "driver" ? "driver" : "constructor";
    const chosen = team[field][index];
    const cell = element("li", "fantasy-slot");
    const pick = summary.picks.find((candidate) => candidate.player.id === chosen);
    const place = `slot ${index + 1} of ${count}`;
    if (!pick) {
      const add = button("fantasy-slot-circle empty", "+", `slot-${field}-${index}`, () => onChooseKind(wanted));
      add.setAttribute("aria-label", `Add ${noun}, ${place}`);
      cell.append(add, element("span", "fantasy-slot-caption", `Add ${wanted === "driver" ? "Driver" : "Constructor"}`));
      return cell;
    }
    const { player } = pick;
    const circle = element("span", "fantasy-slot-circle filled");
    circle.append(wanted === "driver" ? element("span", "fantasy-slot-code", player.code) : teamBadge(player.team, "var(--text-faint)"));
    const remove = button("fantasy-slot-remove", "x", `slot-remove-${field}-${index}`, () => change({ [field]: team[field].map((id, at) => (at === index ? null : id)) }));
    remove.setAttribute("aria-label", `Remove ${player.name}, ${place}`);
    const label = element("span", "fantasy-slot-name");
    label.append(element("strong", "", player.code), wanted === "driver" ? ` ${player.name}` : "");
    cell.append(circle, remove, label, element("span", "fantasy-slot-price", priceText(pick.price)));
    if (wanted === "driver") {
      const boosts = element("span", "fantasy-slot-boosts");
      const keys: ("doubled" | "tripled")[] = team.chip === "tripleBoost" ? ["doubled", "tripled"] : team.chip === "autopilot" ? [] : ["doubled"];
      for (const key of keys) {
        const text = key === "doubled" ? "2x" : "3x";
        const toggle = button("fantasy-slot-boost", text, `boost-${key}-${index}`, () => change(toggleBoost(team, key, player.id)));
        toggle.setAttribute("aria-pressed", String(team[key] === player.id));
        toggle.setAttribute("aria-label", `${text} on ${player.name}`);
        boosts.append(toggle);
      }
      if (team.chip === "autopilot" && pick.multiplier > 1) boosts.append(element("span", "fantasy-boost", `${pick.multiplier}x`));
      cell.append(boosts);
    }
    return cell;
  }

  function slotGroup(wanted: PlayerKind, summary: TeamSummary): HTMLElement {
    const field = wanted === "driver" ? "drivers" : "constructors";
    const group = element("div", "fantasy-slot-group");
    const total = team[field].length;
    let index = 0;
    for (const size of slotRows(wanted)) {
      const row = element("ul", "fantasy-slot-row");
      for (let i = 0; i < size; i++, index++) row.append(slotCell(wanted, index, total, summary));
      group.append(row);
    }
    return group;
  }

  /** Estimated points, next price and breakdown for each pick, under the slots. */
  function pickDetails(summary: TeamSummary, estimates: Estimates | null, moves: Map<string, number>): HTMLElement {
    const list = element("ul", "fantasy-pick-details");
    for (const pick of summary.picks) {
      const item = element("li", "fantasy-pick-detail");
      const estimate = estimateFor(pick.player, estimates);
      const move = moves.get(pick.player.id);
      const line = element("p", "fantasy-pick-line");
      line.append(
        element("strong", "", pick.player.code),
        pick.multiplier > 1 ? element("span", "fantasy-boost", `${pick.multiplier}x`) : "",
        element("span", "fantasy-pick-points", estimate ? `est. ${pointsText(pick.points)} pts` : "no estimate"),
      );
      item.append(line);
      if (move !== undefined) item.append(element("p", "fantasy-note", `Next price, estimated: ${changeText(move)}`));
      if (estimate) item.append(breakdown(pick.player, estimate, pick.multiplier));
      list.append(item);
    }
    return list;
  }

  function chipButtons(): HTMLElement {
    const group = element("div", "fantasy-chips");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "Chip (one per race)");
    for (const chip of CHIPS) {
      const toggle = button("fantasy-chip", chip.name, `chip-${chip.id}`, () => change({ chip: team.chip === chip.id ? null : chip.id }));
      toggle.setAttribute("aria-pressed", String(team.chip === chip.id));
      toggle.title = chip.effect;
      group.append(toggle);
    }
    return group;
  }

  function totals(summary: TeamSummary): HTMLElement {
    const list = element("dl", "fantasy-totals");
    list.setAttribute("aria-live", "polite");
    const figure = (term: string, value: string, bad = false) => {
      const box = element("div", bad ? "fantasy-total over" : "fantasy-total");
      box.append(element("dt", "", term), element("dd", "", value));
      list.append(box);
    };
    figure("Cost", priceText(summary.cost));
    if (summary.unlimited) figure("Budget", "No limit");
    else {
      list.append(budgetFigure(summary));
    }
    figure("Est. points", pointsText(summary.total));
    return list;
  }

  /** The budget box: its figure is the team's budget and can be typed over; the money left or over is its label. */
  function budgetFigure(summary: TeamSummary): HTMLElement {
    const box = element("div", summary.left < 0 ? "fantasy-total over" : "fantasy-total");
    const term = element("dt", "", summary.left < 0 ? `Budget, over by ${priceText(-summary.left)}` : `Budget, left ${priceText(summary.left)}`);
    const value = element("dd", "");
    const input = document.createElement("input");
    input.className = owned.budget === null ? "fantasy-input fantasy-budget" : "fantasy-input fantasy-budget changed";
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.dataset.key = "budget";
    input.setAttribute("aria-label", "Team budget in millions");
    input.title = "Type your own team budget (the official one is 100.0)";
    input.value = summary.budget.toFixed(1);
    const error = element("span", "fantasy-error");
    error.setAttribute("role", "alert");
    // Saved when the box is left or Enter is pressed; a wrong figure is explained and not saved.
    const commit = () => {
      const parsed = input.value.trim() === "" ? { value: null } : parseMillions(input.value, BUDGET_LIMITS);
      if ("value" in parsed) {
        const next = parsed.value === BUDGET ? null : parsed.value;
        if (next !== owned.budget) changeOwned({ budget: next });
      } else {
        input.setAttribute("aria-invalid", "true");
        error.textContent = parsed.error;
      }
    };
    input.addEventListener("change", commit);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commit();
      }
    });
    value.append("$", input, "M", error);
    box.append(term, value);
    return box;
  }

  async function copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      copied = { message: "Copied. Paste it anywhere, then pick the same team on the official site." };
    } catch (error) {
      console.error("Clipboard refused the team", error);
      copied = { message: "This browser blocked copying. Select the text below and copy it.", text };
    }
    render();
  }

  function copySection(summary: TeamSummary, raceName: string): HTMLElement {
    const section = element("div", "fantasy-copy");
    if (summary.problems.length > 0) {
      const list = element("ul", "fantasy-problems");
      list.append(...summary.problems.map((problem) => element("li", "", problem)));
      section.append(list);
    }
    const actions = element("div", "fantasy-actions");
    const copyButton = button("session-retry", "Copy team", "copy", () => void copy(teamText(team, summary, raceName)));
    copyButton.disabled = summary.problems.length > 0;
    const clear = button("fantasy-chip", "Clear", "clear", () => change(emptyTeam()));
    clear.disabled = summary.picks.length === 0 && team.chip === null;
    actions.append(copyButton, clear);
    section.append(actions);
    if (copied) {
      const message = element("p", "fantasy-note", copied.message);
      message.setAttribute("role", "status");
      section.append(message);
      if (copied.text) {
        const box = element("textarea", "fantasy-copy-text");
        box.readOnly = true;
        box.rows = copied.text.split("\n").length;
        box.value = copied.text;
        box.setAttribute("aria-label", "Your team as text");
        box.addEventListener("focus", () => box.select());
        section.append(box);
      }
    }
    return section;
  }

  /** The team on the official site, the free transfers, and what the planned changes cost. */
  function transferSection(summary: TeamSummary): HTMLElement {
    const section = element("section", "fantasy-slots");
    section.append(element("h4", "fantasy-subtitle", "Transfers"));
    const planned = summary.picks.map((pick) => pick.player.id);
    const complete = planned.length === DRIVER_SLOTS + CONSTRUCTOR_SLOTS;
    const marked = (data?.players ?? []).filter((player) => owned.current.includes(player.id));
    const actions = element("div", "fantasy-actions");
    const mark = button("fantasy-chip", marked.length ? "Replace with this team" : "This is my current team", "mark-current", () => changeOwned({ current: planned }));
    mark.disabled = !complete;
    actions.append(mark);
    if (marked.length === 0) {
      const how = "Pick the team you have on the official site, then mark it to count the cost of changing it.";
      section.append(element("p", "fantasy-note", how), actions);
      return section;
    }
    const label = element("label", "fantasy-field", "Free transfers");
    const select = element("select", "race-picker fantasy-select");
    select.dataset.key = "free-transfers";
    for (let free = 0; free <= MAX_FREE_TRANSFERS; free++) select.append(new Option(String(free), String(free), false, free === owned.freeTransfers));
    select.addEventListener("change", () => changeOwned({ freeTransfers: Number(select.value) }));
    label.append(select);
    const { transfers } = summary;
    const cost = !transfers
      ? ""
      : transfers.waived
        ? `${transfers.made} transfers, no penalty with this chip.`
        : `${transfers.made} transfers, ${transfers.free} free: ${transfers.penalty ? `−${transfers.penalty} points, taken off the estimate` : "no penalty"}.`;
    const result = element("p", "fantasy-note", cost);
    result.setAttribute("role", "status");
    const load = button("fantasy-chip", "Load current team", "load-current", () => {
      const ids = (wanted: PlayerKind) => marked.filter((player) => player.kind === wanted).map((player) => player.id);
      change({ drivers: ids("driver"), constructors: ids("constructor") });
    });
    actions.append(load, button("fantasy-chip", "Forget", "forget-current", () => changeOwned({ current: [] })));
    section.append(element("p", "fantasy-note", `Current team: ${marked.map((player) => player.code).join(", ")}.`), label, result, actions);
    return section;
  }

  function accuracyNote(): HTMLElement {
    const found = check();
    const text = found
      ? `Checked on ${found.points.count} past scores (season form only): the estimate misses the official points by ${found.points.full.toFixed(1)} on average (${found.points.orderOnly.toFixed(1)} from the predicted order alone).`
      : "The check against past rounds needs the app's season results.";
    return element("p", "fantasy-note", text);
  }

  function priceNote(): string {
    const found = check();
    if (!found) return "Price estimates need the app's season results.";
    const { forecast, withRealPoints } = found.prices;
    return `Next (est.) is not the game's formula, which is unpublished. On ${forecast.count} past price moves, with points estimated beforehand, it got the direction right ${percent(forecast.direction)} of the time and the exact amount ${percent(forecast.exact)} (given the real points: ${percent(withRealPoints.direction)} and ${percent(withRealPoints.exact)}).${forecast.exact < 0.5 ? " Treat it as a rough guess." : ""}`;
  }

  function renderPanel(): void {
    const heading = element("h3", "fantasy-title", "My team");
    if (failed) {
      const error = element("p", "session-status error", "Couldn't load fantasy prices. Check your connection and try again.");
      error.setAttribute("role", "alert");
      panel.replaceChildren(heading, error, button("session-retry", "Try again", "retry", () => void load()));
      return;
    }
    if (!data) {
      const status = element("p", "session-status", "Loading fantasy prices…");
      status.setAttribute("role", "status");
      panel.replaceChildren(heading, status);
      return;
    }
    if (pickable("driver").length === 0) {
      panel.replaceChildren(heading, element("p", "session-status", "No fantasy players are listed yet."));
      return;
    }
    const { estimates, raceName, basis } = currentEstimate();
    const summary = summariseTeam(team, data.players, estimates, owned);
    const moves = priceMoves();

    const sourceLabel = element("label", "fantasy-field", "Estimate points for");
    const sourceSelect = element("select", "race-picker fantasy-select");
    sourceSelect.dataset.key = "source";
    if (data.next) sourceSelect.append(new Option(`Next race: ${data.next.name}`, "next", false, source === "next"));
    sourceSelect.append(new Option(`Round in the table${shown ? `: ${shown.event}` : ""}`, "shown", false, source === "shown" || !data.next));
    sourceSelect.addEventListener("change", () => {
      source = sourceSelect.value === "shown" ? "shown" : "next";
      copied = null;
      render();
    });
    sourceLabel.append(sourceSelect);

    const slots = (wanted: PlayerKind, title: string) => {
      const section = element("section", "fantasy-slots");
      section.append(element("h4", "fantasy-subtitle", title), slotGroup(wanted, summary));
      return section;
    };

    const boosts = element("div", "fantasy-boosts");
    if (team.chip === "autopilot") {
      const auto = summary.picks.find((pick) => pick.multiplier === 2);
      boosts.append(element("p", "fantasy-note", `2x driver: set by Autopilot${auto ? ` (estimated ${auto.player.code})` : ""}.`));
    } else boosts.append(element("p", "fantasy-note", team.chip === "tripleBoost" ? "Tap 2x and 3x on two drivers." : "Tap 2x on the driver who scores double."));

    const chipSection = element("section", "fantasy-slots");
    const active = CHIPS.find((chip) => chip.id === team.chip);
    chipSection.append(
      element("h4", "fantasy-subtitle", "Chip"),
      chipButtons(),
      element("p", "fantasy-note", active ? `${active.name}: ${active.effect}` : "No chip on. Tap one to see what it changes."),
    );

    const leftOut = disclosure(
      "left-out",
      "How good is the estimate?",
      accuracyNote(),
      element(
        "p",
        "fantasy-note",
        "Still left out: grid and time penalties not yet applied, and a Final Fix driver change. Overtakes, fastest lap, Driver of the Day, retirements, pit stops and Sprints come from each one's past races, so nothing about this track or weekend changes them.",
      ),
    );

    const estimateNote = element("p", "fantasy-note", `${basis}${summary.unestimated > 0 && estimates ? ` Picks with no estimate, left out of the total: ${summary.unestimated}.` : ""}`);
    panel.replaceChildren(
      heading,
      element("p", "fantasy-note", `Official prices fetched ${data.fetchedOn}.${stored ? "" : " This browser won't save your changes."}`),
      sourceLabel,
      totals(summary),
      estimateNote,
      slots("driver", "Drivers"),
      element("hr", "fantasy-divider"),
      slots("constructor", "Constructors"),
      boosts,
      pickDetails(summary, estimates, moves),
      chipSection,
      transferSection(summary),
      copySection(summary, raceName),
      leftOut,
    );
  }

  function marketRows(estimates: Estimates | null): MarketRow[] {
    const moves = priceMoves();
    return pickable(kind).map((player) => ({
      name: player.name,
      player,
      stats: playerStats(player),
      estimate: estimateFor(player, estimates)?.points ?? null,
      own: ownPrice(owned, player.id),
      next: moves.get(player.id) ?? null,
    }));
  }

  function headingCell(key: string, text: string, title: string, numeric: boolean): HTMLTableCellElement {
    const cell = document.createElement("th");
    cell.scope = "col";
    if (numeric) cell.className = "numeric";
    const sorted = sortKey === key;
    if (sorted) cell.setAttribute("aria-sort", descending ? "descending" : "ascending");
    const sort = button("fantasy-sort", `${text}${sorted ? (descending ? " ↓" : " ↑") : ""}`, `sort-${key}`, () => {
      // Numbers start highest first, names A to Z.
      descending = sortKey === key ? !descending : key !== "name";
      sortKey = key;
      render();
    });
    sort.title = `${title}. Sort by this column.`;
    cell.append(sort);
    return cell;
  }

  function renderTable(): void {
    if (!data || pickable(kind).length === 0) {
      const text = failed ? "Couldn't load fantasy prices. Use Try again in My team." : data ? "No players are listed yet." : "Loading fantasy prices…";
      table.replaceChildren(element("p", failed ? "session-status error" : "session-status", text));
      return;
    }
    const { estimates, raceName } = currentEstimate();
    const noun = kind === "driver" ? "Driver" : "Constructor";
    const made = element("table", "session-table fantasy-table");
    const caption = made.createCaption();
    caption.className = "visually-hidden";
    caption.textContent = `${noun} prices and fantasy statistics`;
    const head = made.createTHead().insertRow();
    head.append(headingCell("name", noun, `${noun} name`, false), ...COLUMNS.map((column) => headingCell(column.key, column.heading, column.title, true)));
    const column = COLUMNS.find((candidate) => candidate.key === sortKey);
    const rows = sortRows(marketRows(estimates), column ? column.value : (row) => row.name, descending);
    const body = made.createTBody();
    const field = kind === "driver" ? "drivers" : "constructors";
    const full = !team[field].includes(null);
    const summary = summariseTeam(team, data.players, estimates, owned);
    for (const row of rows) {
      const line = body.insertRow();
      const picked = team[field].includes(row.player.id);
      line.classList.toggle("picked", picked);
      const who = element("th", "fantasy-who");
      who.scope = "row";
      const toggle = button("fantasy-add", picked ? "✓" : "+", `add-${row.player.id}`, () => togglePlayer(row.player));
      toggle.setAttribute("aria-pressed", String(picked));
      toggle.setAttribute("aria-label", `${picked ? "Remove" : "Add"} ${row.player.name}`);
      const tooDear = !picked && !full && !summary.unlimited && (ownPrice(owned, row.player.id) ?? row.player.price) > summary.left + 0.001;
      toggle.disabled = (!picked && full) || tooDear;
      toggle.title = tooDear
        ? `Over budget: you have ${priceText(Math.max(summary.left, 0))} left`
        : toggle.disabled
          ? `Your ${noun.toLowerCase()} places are full: remove one first`
          : (toggle.getAttribute("aria-label") as string);
      const names = element("span", "fantasy-names");
      names.append(element("span", "fantasy-code", row.player.code), element("span", "fantasy-name", kind === "driver" ? row.player.name : row.player.team));
      const wrap = element("span", "fantasy-who-content");
      wrap.append(toggle, teamBadge(row.player.team, "var(--text-faint)"), names);
      who.append(wrap);
      line.append(who);
      for (const item of COLUMNS) {
        const cell = line.insertCell();
        cell.className = "numeric";
        cell.textContent = item.text(row);
      }
    }
    const scroller = element("div", "session-table-scroll fantasy-table-scroll");
    scroller.tabIndex = 0;
    scroller.dataset.key = "market-scroll";
    scroller.setAttribute("role", "region");
    scroller.setAttribute("aria-label", caption.textContent);
    scroller.append(made);
    const note = element(
      "p",
      "fantasy-note",
      `Tap + to add to your team. Tap a heading to sort. PPM = average points per race ÷ official price. Est. = estimate for ${raceName}. * = your own price.`,
    );
    table.replaceChildren(note, element("p", "fantasy-note", priceNote()), scroller);
  }

  /** Redraws both parts, keeping the keyboard focus and scroll positions where they were. */
  function render(): void {
    const focused = document.activeElement;
    const key = focused instanceof HTMLElement && (panel.contains(focused) || table.contains(focused)) ? focused.dataset.key : undefined;
    const inTable = key !== undefined && table.contains(focused);
    const scroller = table.querySelector(".fantasy-table-scroll");
    const scroll = scroller ? { top: scroller.scrollTop, left: scroller.scrollLeft } : null;
    const panelTop = panel.scrollTop;
    renderPanel();
    renderTable();
    panel.scrollTop = panelTop;
    const redrawn = table.querySelector(".fantasy-table-scroll");
    if (redrawn && scroll) {
      redrawn.scrollTop = scroll.top;
      redrawn.scrollLeft = scroll.left;
    }
    if (key) (inTable ? table : panel).querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true });
  }

  async function load(): Promise<void> {
    failed = false;
    render();
    try {
      const response = await fetch(DATA_URL);
      if (!response.ok) throw new Error(`${DATA_URL} answered ${response.status}`);
      const loaded = (await response.json()) as FantasyData;
      if (!Array.isArray(loaded.rounds) || !loaded.players?.every((player) => Array.isArray(player.history) && Array.isArray(player.prices))) {
        throw new Error(`${DATA_URL} is not a fantasy data file`);
      }
      data = loaded;
      checked = null;
      team = cleanTeam(readSaved(TEAM_KEY), data.players);
      // Only the team budget can be changed now: prices saved by an earlier version are dropped.
      const saved = readSaved(OWNED_KEY);
      owned = cleanOwned(saved && typeof saved === "object" ? { ...saved, prices: {} } : saved, data.players);
    } catch (error) {
      console.error("Fantasy data could not load", error);
      failed = true;
    }
    render();
  }

  void load();

  return {
    panel,
    table,
    showKind(next) {
      if (next !== kind) {
        kind = next;
        table.replaceChildren();
      }
      render();
    },
    setResults(next) {
      results = next;
      checked = null;
      render();
    },
    setShownWeekend(next) {
      shown = next;
      render();
    },
  };
}
