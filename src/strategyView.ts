// The Strategy screen, laid out as a pit wall: a dark console of small framed screens (timing, the
// track map or Circle of Doom drawn by src/strategyMap.ts, your car's tyres, pit loss and rejoin, the
// cars ahead and their stops, the calls and the latest messages). Pick a
// 2026 race, a driver and a difficulty; the race plays lap by lap and stops at each call; at the flag
// your result sits beside what the team really did. The simulation is src/strategySim.ts; the words,
// readings and order are src/strategyModel.ts; the look is src/pitwall.css.

import "./pitwall.css";
import { mountSlot } from "./animationSlots";
import { keepWidthWithPrefix } from "./pickerWidth";
import type { PitLossHistory } from "./pitStrategy";
import { weatherAt, type Compound, type Replay, type WeatherSample } from "./replayData";
import { COMPOUND_STYLE } from "./colors";
import {
  buildRaceModel,
  lapsToWindow,
  nextDecision,
  outcome,
  applyCall,
  pitOptions,
  rivalsAhead,
  startState,
  wearFit,
  type Call,
  type Decision,
  type Difficulty,
  type RaceModel,
  type RaceState,
} from "./strategySim";
import {
  callLabel,
  canSimulate,
  chooseRound,
  compoundName,
  DIFFICULTIES,
  driverChoices,
  finalRows,
  formatChance,
  formatSeconds,
  LAP_INTERVAL_MS,
  lapMessages,
  orderRows,
  pitWallReadout,
  reasonTitle,
  resultHeadline,
  STATUS_LABELS,
  stepToward,
  stopLine,
  strategyRounds,
  STRATEGY_YEAR,
  type OrderRow,
  type PitWallReadout,
  type RaceListing,
  type StrategyRound,
} from "./strategyModel";
import { PitWallPictures, type PitWallView } from "./strategyMap";
import { tyreIcon } from "./timingTower";

const DATA_URL = `${import.meta.env.BASE_URL}data/`;
const BAKED_URL = `${import.meta.env.BASE_URL}baked/`;

/** The message log shows this many lines, newest first: enough to follow, never a scrolling list. */
const LOG_LINES = 3;
/** Cars ahead listed with their stops. */
const RIVALS_SHOWN = 3;

const ALL_COMPOUNDS: Compound[] = ["SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET"];

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  if (text !== undefined) made.textContent = text;
  return made;
}

function button(className: string, text: string, onClick: () => void): HTMLButtonElement {
  const made = element("button", className, text);
  made.type = "button";
  made.addEventListener("click", onClick);
  return made;
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return (await response.json()) as T;
}

let screenCount = 0;

/** One framed pit-wall screen: a small title bar and a body. `area` places it in the console grid. */
function pitScreen(area: string, title: string, tag: "section" | "form" = "section"): { frame: HTMLElement; body: HTMLElement } {
  const frame = element(tag, `pw-screen pw-${area}`);
  const titleId = `pw-title-${++screenCount}`;
  const heading = element("h3", "pw-screen-title", title);
  heading.id = titleId;
  frame.setAttribute("aria-labelledby", titleId);
  const body = element("div", "pw-screen-body");
  frame.append(heading, body);
  return { frame, body };
}

/** A label above a large reading, the basic unit of every screen. */
function reading(label: string, value: string, extraClass = ""): HTMLElement {
  const pair = element("div", `pw-reading ${extraClass}`.trim());
  pair.append(element("dt", "pw-label", label), element("dd", "pw-value", value));
  return pair;
}

function readings(...pairs: HTMLElement[]): HTMLDListElement {
  const list = element("dl", "pw-readings");
  list.append(...pairs);
  return list;
}

function tyre(compound: Compound, className = "pw-tyre"): HTMLElement {
  const holder = element("span", className);
  holder.innerHTML = tyreIcon(compound);
  return holder;
}

/** A team colour bar with the team named beside it, so colour is never the only cue. */
function teamMark(team: string, color: string): HTMLElement {
  const mark = element("span", "pw-team");
  const bar = element("span", "pw-team-bar");
  bar.style.backgroundColor = color;
  bar.setAttribute("aria-hidden", "true");
  mark.append(bar, element("span", "pw-team-name", team));
  return mark;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** The weather readings (after any `first` readings), or a line saying the export has none. */
function weatherReadings(weather: WeatherSample | null, ...first: HTMLElement[]): HTMLElement {
  if (!weather) {
    const holder = element("div", "pw-weather-none");
    if (first.length) holder.append(readings(...first));
    holder.append(element("p", "pw-faint", "This race's export has no weather readings."));
    return holder;
  }
  return readings(
    ...first,
    reading("Air", `${weather.airTemp.toFixed(0)} °C`),
    reading("Track", `${weather.trackTemp.toFixed(0)} °C`),
    reading("Rain", weather.rain ? "Yes" : "No", weather.rain ? "pw-warn" : ""),
    reading("Humidity", `${weather.humidity.toFixed(0)}%`),
  );
}

function timingList(rows: OrderRow[]): HTMLOListElement {
  const list = element("ol", "pw-timing-list");
  list.setAttribute("aria-label", "Running order");
  for (const row of rows) {
    const item = element("li", `pw-timing-row${row.isPlayer ? " player" : ""}${row.retired ? " retired" : ""}`);
    const bar = element("span", "pw-team-bar");
    bar.style.backgroundColor = row.color;
    bar.title = row.team;
    const age = element("span", "pw-timing-age", String(row.tyreAge));
    age.title = "Laps on this tyre";
    item.append(
      element("span", "pw-timing-pos", String(row.position)),
      bar,
      element("span", "pw-timing-code", row.code),
      tyre(row.compound, "pw-timing-tyre"),
      age,
      element("span", "pw-timing-gap", row.gap),
    );
    if (row.isPlayer) item.append(element("span", "visually-hidden", "(you)"));
    list.append(item);
  }
  return list;
}

/**
 * The race as a bar, one coloured block per stint in its compound's colour, the laps still to run
 * left empty. `compounds[i]` is stint i; `stopLaps[i]` ends it; `lapsDone` ends the current one.
 */
function stintBar(model: RaceModel, compounds: Compound[], stopLaps: number[], lapsDone: number, label: string): HTMLElement {
  const bar = element("div", "pw-stint-bar");
  const laps = model.totalLaps - model.firstLap + 1;
  const words: string[] = [];
  compounds.forEach((compound, index) => {
    const from = index === 0 ? model.firstLap : stopLaps[index - 1] + 1;
    const to = index < stopLaps.length ? stopLaps[index] : Math.max(lapsDone, from - 1);
    if (to < from) return;
    const block = element("span", "pw-stint-block");
    block.style.width = `${((to - from + 1) / laps) * 100}%`;
    block.style.backgroundColor = COMPOUND_STYLE[compound].color;
    block.title = `${compoundName(compound)}, laps ${from}–${to}`;
    bar.append(block);
    words.push(`${compoundName(compound)} laps ${from} to ${to}`);
  });
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", `${label}: ${words.join("; ") || "none yet"}`);
  return bar;
}

/**
 * Fills `host` with the Strategy screen and keeps the chosen race in the address
 * (`?mode=strategy&round=13`). Shows loading, race-can't-be-simulated, error (with Try again), setup,
 * race, decision and result states, all usable from the keyboard.
 */
export function renderStrategy(host: HTMLElement): void {
  host.classList.add("strategy-screen");
  const screen = element("section", "pw");
  const heading = element("h2", "visually-hidden", `Strategy: make the team's calls in a ${STRATEGY_YEAR} race`);
  heading.tabIndex = -1;
  heading.dataset.screenHeading = "";
  const controls = element("div", "pw-bar");
  controls.append(element("span", "pw-bar-name", "Pit wall"));
  const raceLabel = element("label", "pw-bar-label", "Round");
  const racePicker = element("select", "race-picker pw-picker");
  racePicker.disabled = true;
  raceLabel.append(racePicker);
  controls.append(raceLabel);
  const content = element("div", "pw-content");
  const announcer = element("p", "visually-hidden");
  announcer.setAttribute("role", "status");
  screen.append(heading, controls, content, announcer);
  host.replaceChildren(screen);

  const params = new URLSearchParams(location.search);
  let rounds: StrategyRound[] | null = null;
  let pitLosses: PitLossHistory = {};
  let round: number | null = params.has("round") ? Number(params.get("round")) : null;
  const models = new Map<number, RaceModel | null>();
  let latestLoad = 0;
  let chosenDriver: string | null = null;
  let chosenDifficulty: Difficulty = "beginner";
  /** Stops the race that is playing, if any. */
  let stopGame: () => void = () => {};

  function saveChoice(): void {
    const next = new URLSearchParams({ mode: "strategy" });
    if (round !== null) next.set("round", String(round));
    history.replaceState(null, "", `${location.pathname}?${next.toString()}`);
  }

  /** Loading, empty and error states: one framed screen in an otherwise empty console. */
  function stateConsole(title: string): HTMLElement {
    const holder = element("div", "pw-console pw-state-console");
    const { frame, body } = pitScreen("state", title);
    holder.append(frame);
    content.replaceChildren(holder);
    return body;
  }

  function showStatus(text: string, slot: "raceLoading" | "emptyState"): void {
    const body = stateConsole(slot === "raceLoading" ? "Loading" : "No race");
    const status = element("p", "pw-state-text", text);
    status.setAttribute("role", "status");
    mountSlot(slot, body);
    body.append(status);
  }

  function showError(text: string): void {
    const body = stateConsole("No signal");
    const status = element("p", "pw-state-text pw-error", text);
    status.setAttribute("role", "alert");
    const retry = button("pw-action", "Try again", () => void load());
    body.append(status, retry);
    retry.focus();
  }

  async function modelFor(option: StrategyRound): Promise<RaceModel | null> {
    if (models.has(option.round)) return models.get(option.round)!;
    const replay = await fetchJson<Replay>(`${BAKED_URL}${option.file}`);
    // Building the model takes a moment; let the loading message paint first.
    await new Promise((resolve) => setTimeout(resolve, 0));
    let model: RaceModel | null = null;
    try {
      model = buildRaceModel(replay, pitLosses);
      if (!canSimulate(model)) model = null;
    } catch (error) {
      console.warn(`${option.event} can't be simulated`, error);
    }
    models.set(option.round, model);
    return model;
  }

  async function load(): Promise<void> {
    const loadNumber = ++latestLoad;
    stopGame();
    content.setAttribute("aria-busy", "true");
    showStatus("Loading the race…", "raceLoading");
    try {
      if (!rounds) {
        const [races, pitLossHistory] = await Promise.all([
          fetchJson<RaceListing[]>(`${DATA_URL}races.json`),
          // Earlier seasons' pit losses sharpen the estimate; the game works without them.
          fetchJson<PitLossHistory>(`${DATA_URL}pit-loss-history.json`).catch(() => ({})),
        ]);
        rounds = strategyRounds(races);
        pitLosses = pitLossHistory;
        round = chooseRound(rounds, round);
        racePicker.replaceChildren(
          ...rounds.map((option) => new Option(`${option.round} · ${option.event}`, String(option.round), false, option.round === round)),
        );
        void keepWidthWithPrefix(racePicker);
        racePicker.disabled = false;
      }
      if (round === null) {
        showStatus(`No ${STRATEGY_YEAR} races have been exported yet.`, "emptyState");
        return;
      }
      saveChoice();
      const option = rounds.find((candidate) => candidate.round === round)!;
      const model = await modelFor(option);
      if (loadNumber !== latestLoad) return;
      if (!model) {
        showStatus(`This race can't be simulated yet: the ${option.event} has too few clean laps to model tyre wear. Choose another round above.`, "emptyState");
        return;
      }
      showSetup(model, option);
    } catch (error) {
      if (loadNumber !== latestLoad) return;
      console.error("Strategy could not load", error);
      showError("Couldn't load this race. Check your connection and try again.");
    } finally {
      if (loadNumber === latestLoad) content.removeAttribute("aria-busy");
    }
  }

  /** The pre-race console: briefing, tyre data, driver, difficulty and the start button. */
  function showSetup(model: RaceModel, option: StrategyRound): void {
    // Back and Play again come here from a race: let go of its timer, slot and pictures.
    stopGame();
    stopGame = () => {};
    const drivers = driverChoices(model);
    if (!chosenDriver || !drivers.some((driver) => driver.code === chosenDriver)) chosenDriver = drivers[0].code;
    const form = element("form", "pw-console pw-setup");
    form.setAttribute("aria-label", `Race setup: ${option.event}`);

    const briefing = pitScreen("brief", "Briefing");
    const greenLoss = model.pitLoss[model.firstLap]?.GREEN;
    briefing.body.append(
      element("p", "pw-event", option.event),
      readings(
        reading("Round", String(option.round)),
        reading("Laps", String(model.totalLaps)),
        reading("Cars", String(model.replay.drivers.length)),
        reading("Pit stop costs", greenLoss === undefined ? "–" : formatSeconds(greenLoss)),
      ),
      element("p", "pw-faint", "Pit cost is the time a stop loses under green flags, not pit lane time."),
    );

    const weather = pitScreen("weather", "Weather at the start");
    weather.body.append(weatherReadings(weatherAt(model.replay, model.replay.lightsOut)));

    const tyres = pitScreen("tyres", "Tyre data");
    const tyreList = element("ul", "pw-tyre-list");
    for (const compound of ALL_COMPOUNDS) {
      const fit = wearFit(model, compound);
      if (!fit) continue;
      const item = element("li", "pw-tyre-item");
      const longest = model.longestStint.get(compound);
      item.append(
        tyre(compound),
        element("span", "pw-tyre-name", compoundName(compound)),
        element("span", "pw-tyre-fact", `+${fit.secondsPerLap.toFixed(2)} s/lap wear`),
        element("span", "pw-tyre-fact pw-faint", longest === undefined ? "" : `longest stint ${longest} laps`),
      );
      tyreList.append(item);
    }
    tyres.body.append(tyreList);

    const driverScreen = pitScreen("driver", "Your driver");
    const driverLabel = element("label", "pw-field");
    driverLabel.append(element("span", "pw-label", "Driver"));
    const driverPicker = element("select", "race-picker pw-picker pw-driver-picker");
    for (const driver of drivers) {
      driverPicker.append(new Option(`${driver.code} · ${driver.team}`, driver.code, false, driver.code === chosenDriver));
    }
    driverLabel.append(driverPicker);
    const chosenTeam = element("p", "pw-driver-team");
    const showTeam = () => {
      const driver = drivers.find((candidate) => candidate.code === driverPicker.value)!;
      chosenTeam.replaceChildren(element("span", "pw-driver-code", driver.code), teamMark(driver.team, driver.color));
    };
    driverPicker.addEventListener("change", showTeam);
    showTeam();
    driverScreen.body.append(driverLabel, chosenTeam);

    const difficultyScreen = pitScreen("difficulty", "Difficulty");
    const difficulty = element("fieldset", "pw-difficulty-set");
    difficulty.append(element("legend", "visually-hidden", "Difficulty"));
    for (const choice of DIFFICULTIES) {
      const label = element("label", "pw-choice");
      const radio = element("input", "pw-radio");
      radio.type = "radio";
      radio.name = "strategy-difficulty";
      radio.value = choice.value;
      radio.checked = choice.value === chosenDifficulty;
      const words = element("span", "pw-choice-words");
      words.append(element("span", "pw-choice-name", choice.label), element("span", "pw-faint", choice.description));
      label.append(radio, words);
      difficulty.append(label);
    }
    difficultyScreen.body.append(difficulty);

    const startScreen = pitScreen("start", "Lights out");
    const start = element("button", "pw-call pw-call-go", "Start race");
    start.type = "submit";
    startScreen.body.append(
      element("p", "pw-faint", "Make the team's calls: when to pit and which tyres to fit. The race stops whenever a call is needed."),
      start,
    );
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      chosenDriver = driverPicker.value;
      const picked = form.querySelector<HTMLInputElement>("input[name=strategy-difficulty]:checked");
      chosenDifficulty = (picked?.value as Difficulty | undefined) ?? "beginner";
      playRace(model, option, chosenDriver, chosenDifficulty);
    });
    form.append(briefing.frame, weather.frame, tyres.frame, driverScreen.frame, difficultyScreen.frame, startScreen.frame);
    content.replaceChildren(form);
  }

  function playRace(model: RaceModel, option: StrategyRound, player: string, difficulty: Difficulty): void {
    const team = model.replay.drivers.find((driver) => driver.code === player)?.team ?? "The team";
    const game = element("div", "pw-console pw-race");
    game.setAttribute("aria-label", `Pit wall: ${option.event}`);

    // The strip across the top: lap, flag light, your place, the weather and play/pause.
    const top = element("div", "pw-top");
    const lapCounter = element("p", "pw-lap");
    const flag = element("p", "pw-flag");
    const place = element("p", "pw-place");
    const weatherNow = element("div", "pw-top-weather");
    const playPause = button("pw-play", "Pause", () => setPaused(!paused));
    // Back goes to this round's setup screen (driver, difficulty), stopping the race where it is.
    const reset = button("pw-play pw-reset", "Back", () => showSetup(model, option));
    reset.title = "Stop this race and go back to the setup screen for this round";
    reset.setAttribute("aria-label", "Back to the setup screen for this round (stops this race)");
    top.append(lapCounter, flag, place, weatherNow, playPause, reset);

    const timing = pitScreen("timing", "Timing");

    // The pictures: Replay's track map and Circle of Doom, as tabs.
    const pictures = element("section", "pw-screen pw-view");
    pictures.setAttribute("aria-label", "Race pictures");
    const tabs = element("div", "pw-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "Race pictures");
    const pictureArea = element("div", "pw-view-area");
    pictureArea.id = `pw-view-${++screenCount}`;
    pictureArea.setAttribute("role", "tabpanel");
    const pictureHint = element("p", "pw-view-hint");
    const tabFor = (label: string, view: PitWallView): HTMLButtonElement => {
      const tab = button("pw-tab", label, () => showView(view));
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-controls", pictureArea.id);
      tab.dataset.view = view;
      return tab;
    };
    tabs.append(tabFor("Pit wall", "map"), tabFor("Circle of Doom", "circle"));
    pictures.append(tabs, pictureArea, pictureHint);

    const calls = pitScreen("calls", "Calls");
    calls.frame.setAttribute("role", "group");
    const car = pitScreen("car", `Car · ${player}`);
    const pit = pitScreen("pit", "Pit stop");
    const ahead = pitScreen("ahead", "Cars ahead");
    const log = pitScreen("log", "Messages");
    const logList = element("ol", "pw-log-list");
    logList.setAttribute("aria-label", "Latest race messages, newest first");
    const logEmpty = element("p", "pw-faint", "No messages yet.");
    log.body.append(logEmpty, logList);

    game.append(top, timing.frame, pictures, calls.frame, car.frame, pit.frame, ahead.frame, log.frame);
    content.replaceChildren(game);

    let current: RaceState = startState(model, player, difficulty);
    let target = nextDecision(model, current);
    let paused = false;
    let timer: number | undefined;
    let unmountSlot: () => void = () => {};
    let finished = false;
    let decisionOnScreen: Decision | null = null;
    /** What the box buttons offer now, so they are only rebuilt when that changes. */
    let boxKey = "";
    let lastConfirmation: string | undefined;
    const view = new PitWallPictures(pictureArea, model, pitLosses, current);
    showView("map");

    function showView(next: PitWallView): void {
      for (const tab of tabs.querySelectorAll<HTMLButtonElement>(".pw-tab")) {
        const selected = tab.dataset.view === next;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
      }
      view.show(next);
      pictureHint.textContent =
        next === "map"
          ? `Ringed: ${player}, and the faded "Rejoin" dot where you would come out if you pitted this lap.`
          : `Every car around one lap. Click ${player} to see where you would rejoin; click a second car to compare an undercut.`;
    }
    tabs.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const next = tabs.querySelector<HTMLButtonElement>(".pw-tab[aria-selected=false]")!;
      next.click();
      next.focus();
    });

    function addMessages(lines: string[], className = ""): void {
      if (!lines.length) return;
      logEmpty.hidden = true;
      for (const line of lines) logList.prepend(element("li", `pw-log-line ${className}`.trim(), line));
      while (logList.children.length > LOG_LINES) logList.lastElementChild!.remove();
    }

    function renderCar(readout: PitWallReadout): void {
      const now = element("div", "pw-car-now");
      const tyreWords = element("div", "pw-car-tyre-words");
      tyreWords.append(
        element("span", "pw-value", compoundName(readout.compound)),
        element("span", "pw-label", `${plural(readout.tyreAge, "lap")} old`),
      );
      now.append(
        tyre(readout.compound, "pw-tyre pw-tyre-big"),
        tyreWords,
        readings(
          reading("Wear", readout.wearPerLap === null ? "–" : `+${readout.wearPerLap.toFixed(2)} s/lap`),
          reading("Longest real stint", readout.longestStint === null ? "–" : plural(readout.longestStint, "lap")),
        ),
      );
      const parts: HTMLElement[] = [now, stintBar(model, readout.compoundsUsed, readout.stopLaps, readout.lap, "Your stints")];
      if (readout.twoCompoundRule) {
        parts.push(
          element(
            "p",
            `pw-rule-line ${readout.twoCompoundsDone ? "pw-good" : "pw-warn"}`,
            readout.twoCompoundsDone ? "Two dry compounds used" : "Second dry compound still needed",
          ),
        );
      }
      car.body.replaceChildren(...parts);
    }

    function renderPit(readout: PitWallReadout): void {
      if (readout.pitLoss === null) {
        pit.body.replaceChildren(element("p", "pw-faint", "No more stops: the race is over for you."));
        return;
      }
      const decision = decisionOnScreen;
      const pairs = [reading("Stop costs", formatSeconds(readout.pitLoss)), reading("Rejoin", `P${readout.rejoinPosition}`, "pw-big")];
      if (decision) pairs.push(reading("Undercut chance", formatChance(decision.undercutChance)));
      const between = element("p", "pw-between");
      const rejoinAhead = readout.rejoinAhead;
      const rejoinBehind = readout.rejoinBehind;
      between.textContent = `Rejoin ${rejoinAhead ? `${rejoinAhead.gap.toFixed(1)} s behind ${rejoinAhead.code}` : "in the lead"}${
        rejoinBehind ? `, ${rejoinBehind.gap.toFixed(1)} s ahead of ${rejoinBehind.code}` : ""
      }`;
      pit.body.replaceChildren(readings(...pairs), between);
    }

    /** The cars ahead with their stops so far, so a leader's plan can be mirrored. */
    function renderAhead(position: number): void {
      if (current.cars.find((candidate) => candidate.code === player)!.finished) {
        ahead.body.replaceChildren(element("p", "pw-faint", `Your race is over: P${position}. The full order is on the timing screen.`));
        return;
      }
      const plans = rivalsAhead(model, current, RIVALS_SHOWN);
      if (!plans.length) {
        ahead.body.replaceChildren(element("p", "pw-faint", "Nobody: you lead. The cars behind are on the timing screen."));
        return;
      }
      const list = element("ol", "pw-ahead-list");
      list.setAttribute("aria-label", "Cars ahead, nearest first, with their stops");
      for (const plan of plans) {
        const driver = model.replay.drivers.find((candidate) => candidate.code === plan.code);
        const row = element("li", `pw-ahead-row${plan.pitsThisLap ? " pw-pitting" : ""}`);
        const who = element("span", "pw-rival-who");
        const bar = element("span", "pw-team-bar");
        bar.style.backgroundColor = driver?.color ?? "#888888";
        bar.setAttribute("aria-hidden", "true");
        who.append(bar, element("span", "pw-rival-code", plan.code), element("span", "visually-hidden", driver?.team ?? ""));
        const stops = plan.stops.length ? plan.stops.map((stop) => `L${stop.lap}`).join(" ") : "no stops";
        row.append(
          who,
          element("span", "pw-rival-gap", `−${plan.gap.toFixed(1)} s`),
          tyre(plan.compound, "pw-timing-tyre"),
          stintBar(
            model,
            [startCompound(plan.code), ...plan.stops.map((stop) => stop.compound)],
            plan.stops.map((stop) => stop.lap),
            current.lap,
            `${plan.code}'s stints`,
          ),
          element("span", plan.pitsThisLap ? "pw-ahead-stops pw-warn" : "pw-ahead-stops pw-faint", plan.pitsThisLap ? "Pits this lap" : stops),
        );
        list.append(row);
      }
      ahead.body.replaceChildren(list);
    }

    /** The compound a car started on. */
    function startCompound(code: string): Compound {
      return current.cars.find((candidate) => candidate.code === code)!.compoundsUsed[0];
    }

    function render(rows: OrderRow[]): void {
      const readout = pitWallReadout(model, current);
      lapCounter.replaceChildren(
        element("span", "pw-label", "Lap"),
        element("span", "pw-lap-number", `${readout.finished ? readout.lap : readout.currentLap}`),
        element("span", "pw-lap-total", `/ ${readout.totalLaps}`),
      );
      flag.className = `pw-flag pw-status pw-status-${readout.status.toLowerCase()}`;
      flag.replaceChildren(element("span", "pw-light", ""), element("span", "", STATUS_LABELS[readout.status]));
      // The place the timing screen shows: at the flag that is the result's, penalties included.
      const position = rows.find((row) => row.isPlayer)?.position ?? readout.position;
      place.replaceChildren(element("span", "pw-label", player), element("span", "pw-place-number", `P${position}`));
      weatherNow.replaceChildren(weatherReadings(readout.weather, reading("Surface", readout.wet ? "Wet" : "Dry", readout.wet ? "pw-warn" : "")));
      timing.body.replaceChildren(timingList(rows));
      renderCar(readout);
      renderPit(readout);
      renderAhead(position);
      view.draw(current, readout.pitLoss);
      if (!decisionOnScreen && !finished) racingCalls(lastConfirmation);
    }

    /** The calls screen between decisions: box this lap (once the pit window is open), or when it opens. */
    function racingCalls(confirmation?: string): void {
      const options = pitOptions(model, current);
      const waiting = lapsToWindow(model, current);
      const key = `${confirmation ?? ""}|${options.map((call) => callLabel(call)).join(",")}|${options.length ? 0 : waiting}`;
      if (key === boxKey) return;
      boxKey = key;
      unmountSlot();
      unmountSlot = () => {};
      const parts: HTMLElement[] = [];
      if (confirmation) parts.push(element("p", "pw-confirm", confirmation));
      if (options.length) {
        parts.push(element("p", "pw-call-title", `Box on lap ${current.lap + 1}?`));
        const box = element("div", "pw-options");
        box.append(
          ...options.map((call) => {
            const made = button("pw-call", "", () => boxNow(call));
            if (call.kind === "pit") made.append(tyre(call.compound));
            made.append(element("span", "", callLabel(call)));
            return made;
          }),
        );
        parts.push(box, element("p", "pw-faint", "The pit window is open: box on any lap. Space plays and pauses."));
      } else {
        parts.push(
          element("p", "pw-call-title", `Pit window opens in ${plural(waiting, "lap")}`),
          element(
            "p",
            "pw-faint",
            `${difficulty === "beginner" ? "Beginner" : "Reaction"}: the race also stops when a call is needed. Space plays and pauses.`,
          ),
        );
      }
      calls.body.replaceChildren(...parts);
      calls.frame.classList.remove("pw-alert");
    }

    /** A stop called from the box buttons, on the lap about to be run. */
    function boxNow(call: Call): void {
      if (finished || decisionOnScreen) return;
      const lap = current.lap + 1;
      addMessages([`Lap ${lap}: Your call: ${callLabel(call)}`], "pw-log-call");
      advanceTo(applyCall(model, current, call));
      target = nextDecision(model, current);
      lastConfirmation = `Lap ${lap} call made: ${callLabel(call)}`;
      announcer.textContent = `${callLabel(call)}.`;
      render(orderRows(model, current));
      playPause.focus({ preventScroll: true });
    }

    function setPaused(next: boolean): void {
      paused = next;
      playPause.textContent = paused ? "Play" : "Pause";
      playPause.setAttribute("aria-pressed", String(paused));
      top.classList.toggle("pw-paused", paused);
      window.clearTimeout(timer);
      if (!paused) schedule();
    }

    function schedule(): void {
      window.clearTimeout(timer);
      timer = window.setTimeout(tick, LAP_INTERVAL_MS);
    }

    function advanceTo(next: RaceState): void {
      addMessages(lapMessages(model, current, next));
      current = next;
    }

    function tick(): void {
      if (paused || finished) return;
      // Left the Strategy screen: hold the race where it is until the player comes back and presses Play.
      if (host.hidden) {
        setPaused(true);
        return;
      }
      if (current.lap < target.state.lap) {
        advanceTo(stepToward(model, current, target.state));
        render(orderRows(model, current));
        schedule();
        return;
      }
      advanceTo(target.state);
      if (target.decision) showDecision(target.decision);
      else showResult();
    }

    function showDecision(decision: Decision): void {
      playPause.disabled = true;
      decisionOnScreen = decision;
      boxKey = "";
      render(orderRows(model, current));
      const titleText = reasonTitle(decision.reason, model.lapStatus[decision.lap]);
      const slotHolder = element("div", "pw-slot");
      const title = element("p", "pw-call-title", `Lap ${decision.lap}: ${titleText}`);
      const options = element("div", "pw-options");
      const buttons = decision.options.map((call) => {
        const made = button(`pw-call${call.kind === "stay" ? " pw-call-stay" : ""}`, "", () => choose(call, made));
        if (call.kind === "pit") made.append(tyre(call.compound));
        made.append(element("span", "", callLabel(call)));
        return made;
      });
      options.append(...buttons);
      const words = element("div", "pw-call-words");
      words.append(title);
      if (decision.note) words.append(element("p", "pw-call-note", decision.note));
      // Who ahead pits now: box on the same lap to mirror their plan.
      const pitting = rivalsAhead(model, current, RIVALS_SHOWN).filter((plan) => plan.pitsThisLap);
      if (pitting.length) {
        words.append(
          element(
            "p",
            "pw-call-note pw-warn",
            `Pitting this lap: ${pitting.map((plan) => `${plan.code} (${plan.gap.toFixed(1)} s ahead)`).join(", ")}. Box now to mirror.`,
          ),
        );
      }
      const head = element("div", "pw-call-head");
      head.append(words, slotHolder);
      calls.body.replaceChildren(head, options);
      calls.frame.classList.add("pw-alert");
      addMessages([`Lap ${decision.lap}: Call needed: ${titleText}`], "pw-log-call");
      unmountSlot = mountSlot("strategyDecision", slotHolder);
      announcer.textContent = `Paused on lap ${decision.lap}: ${titleText}. Choose a call.`;
      buttons[0].focus({ preventScroll: true });
    }

    function choose(call: Call, pressed: HTMLButtonElement): void {
      if (!decisionOnScreen) return;
      const lap = decisionOnScreen.lap;
      pressed.classList.add("pw-chosen");
      decisionOnScreen = null;
      const next = applyCall(model, target.state, call);
      addMessages([`Lap ${lap}: Your call: ${callLabel(call)}`], "pw-log-call");
      advanceTo(next);
      target = nextDecision(model, current);
      playPause.disabled = false;
      announcer.textContent = `${callLabel(call)}. Racing.`;
      lastConfirmation = `Lap ${lap} call made: ${callLabel(call)}`;
      render(orderRows(model, current));
      playPause.focus({ preventScroll: true });
      setPaused(false);
    }

    function showResult(): void {
      finished = true;
      playPause.disabled = true;
      unmountSlot();
      const result = outcome(model, current);
      render(finalRows(model, current, result));
      lapCounter.replaceChildren(element("span", "pw-label", "Flag"), element("span", "pw-lap-number", `${model.totalLaps}`), element("span", "pw-lap-total", "laps"));
      const title = element("p", "pw-call-title", `You P${result.playerPlace} · ${team} P${result.realPlace}`);
      const headline = element("p", "pw-result-line", resultHeadline(result));
      const columns = element("div", "pw-stop-columns");
      const stopColumn = (heading: string, stops: typeof result.playerStops) => {
        const column = element("div", "pw-stop-column");
        const list = element("ul", "pw-stop-list");
        if (stops.length) {
          list.append(
            ...stops.map((stop) => {
              const item = element("li", "");
              item.append(tyre(stop.compound), element("span", "", stopLine(stop)));
              return item;
            }),
          );
        } else list.append(element("li", "pw-faint", "No stops"));
        column.append(element("h4", "pw-label", heading), list);
        return column;
      };
      columns.append(stopColumn("Your stops", result.playerStops), stopColumn(`What ${team} did`, result.realStops));
      const parts: HTMLElement[] = [title, headline, columns];
      if (result.ruleBroken) {
        const rule = element("p", "pw-rule-line pw-warn", `${result.ruleBroken} You are classified last of the finishers.`);
        rule.setAttribute("role", "alert");
        parts.push(rule);
      }
      const again = button("pw-call pw-call-go", "Play again", () => showSetup(model, option));
      parts.push(again);
      calls.body.replaceChildren(...parts);
      calls.frame.classList.remove("pw-alert");
      calls.frame.classList.add("pw-done");
      addMessages([`Chequered flag: you finished P${result.playerPlace}`], "pw-log-call");
      announcer.textContent = resultHeadline(result);
      again.focus();
    }

    stopGame = () => {
      finished = true;
      window.clearTimeout(timer);
      unmountSlot();
      view.dispose();
    };
    render(orderRows(model, current));
    setPaused(false);
  }

  racePicker.addEventListener("change", () => {
    round = Number(racePicker.value);
    void load();
  });
  // Space plays and pauses the race when focus is not on a control that uses Space itself.
  screen.addEventListener("keydown", (event) => {
    if (event.key !== " " || (event.target as HTMLElement).closest("button, select, input, textarea")) return;
    const play = screen.querySelector<HTMLButtonElement>(".pw-play");
    if (play && !play.disabled) {
      event.preventDefault();
      play.click();
    }
  });
  void load();
}
