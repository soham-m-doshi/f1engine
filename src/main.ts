import { CircleView } from "./circleView";
import { mapLabel, mapMomentKey, mapSummary } from "./mapDescription";
import { bestRotation, rotateReplay, turnAbout } from "./mapRotation";
import { countOvertakes } from "./overtakes";
import { closed, noPanelOpen, opened, toggled, type Panel, type Panels } from "./panels";
import { keepWidthWithPrefix } from "./pickerWidth";
import { RainOverlay } from "./rain";
import { RaceStatusBox } from "./raceStatus";
import { startRouter } from "./router";
import { underConstructionTitle } from "./raceTitles";
import { buildNotifications, recentNotifications, withoutReportsAfterRetiring, type Notification } from "./notifications";
import {
  buildCarConditions,
  buildProgressTimeline,
  buildTrackPositions,
  flaggedTimingSectors,
  overtakeEnabledAt,
  replayDuration,
  standingsAt,
  safetyCarBoardAt,
  trackStatusAt,
  weatherAt,
  type Replay,
} from "./replayData";
import { DOT_HIT_PX, DriverCard, driverCardModel, nearestCar } from "./driverCard";
import { driverOfTheDay } from "./driverOfTheDay";
import { teamFastestStops, type OfficialPitStops } from "./pitStops";
import type { PitLossHistory } from "./pitStrategy";
import { ResultsView } from "./resultsView";
import { RetirementCard } from "./retirementCard";
import { findRetirements, garageOrderOf, outOfRaceTags, type Retirement } from "./retirements";
import { StartLights } from "./startLights";
import { smoothDisplayPositions } from "./smoothing";
import { solvedDrawing } from "./solver/drawing";
import { buildSharedPlaces } from "./solver/sharedPlace";
import type { SolvedStop } from "./solver/types";
import { StartingGrid } from "./startingGrid";
import { renderSessionTiming, setUpSessionPicker } from "./sessionView";
import { TimingTower } from "./timingTower";
import { MAP_BUTTONS_PX, TrackView } from "./trackView";

const DATA_URL = `${import.meta.env.BASE_URL}data/`;
const BAKED_URL = `${import.meta.env.BASE_URL}baked/`;
/** The new pit solver's windows, for the stops it draws better than the old drawing (npm run bake:solver). */
const SOLVED_URL = `${import.meta.env.BASE_URL}solved/`;

/** One entry of public/data/races.json (written by scripts/build_race_index.py). */
interface RaceListing {
  year: number;
  round: number;
  event: string;
  location: string;
  file: string;
}
/** Clicking a notification jumps this far before it, and rings the car for this long after. */
const SECONDS_BEFORE_NOTIFICATION = 3;
const FOCUS_SECONDS = 10;
/** The map keeps extra room on its right for car tags (see trackView's LABEL_SIDE_PADDING). */
const MAP_SIDE_ROOM_PX = 60;
/** Stops playback when the app leaves Replay; set once a race has started. */
let pauseReplay: () => void = () => {};

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id} in index.html`);
  return found as T;
}

const title = element<HTMLParagraphElement>("replay-title");
const seasonPicker = element<HTMLSelectElement>("season-picker");
/** Seasons listed before their races are exported (Soham, 2026-12-01): 2023 has no replay data yet. */
const PLACEHOLDER_SEASONS = [2023];
const racePicker = element<HTMLSelectElement>("race-picker");
const sessionPicker = element<HTMLSelectElement>("session-picker");
const sessionTiming = element<HTMLElement>("session-timing");
const canvas = element<HTMLCanvasElement>("track");
const trackSummary = element<HTMLParagraphElement>("track-summary");
const trackArea = element<HTMLDivElement>("track-area");
const raceSide = element<HTMLElement>("race-side");
const towerList = element<HTMLOListElement>("timing-tower");
const towerLap = element<HTMLSpanElement>("tower-lap");
const playButton = element<HTMLButtonElement>("play");
const rewindButton = element<HTMLButtonElement>("rewind");
const forwardButton = element<HTMLButtonElement>("forward");
const speedSelect = element<HTMLSelectElement>("speed");
/** How far the back and forward buttons move, in race seconds (Soham, 2026-12-01). */
const SKIP_SECONDS = 10;
const scrubber = element<HTMLInputElement>("scrubber");
const clock = element<HTMLSpanElement>("clock");

function formatTime(seconds: number): string {
  const sign = seconds < 0 ? "-" : "";
  const whole = Math.floor(Math.abs(seconds));
  return `${sign}${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** `replay` is already cleaned (scripts/bake.ts): loaded from public/baked/. */
function startReplay(
  replay: Replay,
  officialPitStops: OfficialPitStops | null,
  pitLossHistory: PitLossHistory,
  solved: SolvedStop[] | null,
): void {
  // Turn the track to fit the map as large as it can (all coordinates turn together).
  const mapArea = canvas.getBoundingClientRect();
  const angle = bestRotation(replay.track.outline, mapArea.width - MAP_SIDE_ROOM_PX, mapArea.height - MAP_BUTTONS_PX);
  // The solver's paths are in metres, the track in tenths of a metre.
  const turn = turnAbout(replay.track.outline, angle);
  for (const { path } of angle === 0 ? [] : (solved ?? [])) {
    path.points = path.points.map(([x, y]) => {
      const [turnedX, turnedY] = turn([x * 10, y * 10]);
      return [turnedX / 10, turnedY / 10];
    });
  }
  rotateReplay(replay, angle);
  const positions = buildTrackPositions(replay);
  const timeline = buildProgressTimeline(replay, positions);
  const conditions = buildCarConditions(replay, positions);
  const retirements = findRetirements(replay, conditions);
  // Non-starters are "DNS" in the tower and sit greyed out in their pit box all race (Soham, Bottas
  // at Sao Paulo 2026), like cars that retired.
  const didNotStart = new Set(retirements.filter((r) => r.label === "DNS").map((r) => r.driverNumber));
  // Kept in box order, as the notifications and cards have always read it.
  retirements.sort((a, b) => a.inGarageFrom - b.inGarageFrom);
  const view = new TrackView(canvas, replay, garageOrderOf(retirements));
  if (solved) view.useSolved(solvedDrawing(solved));
  const tower = new TimingTower(towerList, replay.drivers);
  const startingGrid = new StartingGrid(trackArea, replay, () => {
    panels = closed(panels, "grid");
    render();
  });
  const startLights = new StartLights(trackArea);
  const rain = new RainOverlay(trackArea);
  const mapButtons = document.createElement("div");
  mapButtons.className = "map-buttons";
  const gridButton = document.createElement("button");
  gridButton.className = "map-button";
  gridButton.dataset.tour = "grid-button";
  gridButton.textContent = "Starting grid";
  gridButton.title = "Show the starting grid (or click the start / finish line)";
  const resultsButton = document.createElement("button");
  resultsButton.className = "map-button";
  resultsButton.textContent = "Results";
  resultsButton.title = "Show the finishing order and points";
  const circleButton = document.createElement("button");
  circleButton.className = "map-button";
  circleButton.dataset.tour = "circle-button";
  circleButton.textContent = "Circle of Doom";
  circleButton.title = "Show every car around one lap, with where each would rejoin after a pit stop";
  mapButtons.append(gridButton, resultsButton, circleButton);
  trackArea.append(mapButtons);
  let panels: Panels = noPanelOpen;
  /** Replay time at the last render, to notice the moment the chequered flag falls. */
  let previousSeconds = 0;
  /** The car to ring on the map after jumping to a notification, until `until` (replay seconds). */
  let focus: { driverNumbers: string[]; until: number } | null = null;
  const statusBox = new RaceStatusBox(raceSide, (notification) => jumpTo(notification));
  // Incidents come from the raw data (above); only then fill gaps and smooth jumps for display.
  smoothDisplayPositions(replay, positions, timeline);
  // With the new solver, the map and the tower read one place per car, so they never disagree.
  const shared = solved ? buildSharedPlaces(replay, positions, solved) : null;
  if (shared) view.useShared(shared);
  const towerProgress = shared?.progress ?? timeline;
  void import("./tourView").then(({ setTourReplay }) => setTourReplay({ replay, progress: towerProgress }));
  // The Circle of Doom places cars by the tower's progress too.
  const circle = new CircleView(trackArea, replay, towerProgress, pitLossHistory, shared?.shareOfLap);
  const notifications = withoutReportsAfterRetiring(buildNotifications(replay, conditions), retirements);
  const pitStops = teamFastestStops(replay, officialPitStops);
  const fantasyExtras = {
    driverOfTheDay: driverOfTheDay(replay.year, replay.round),
    teamStops: pitStops.stops,
    fastestStopTeam: pitStops.fastestTeam,
  };
  const results = new ResultsView(trackArea, replay, countOvertakes(replay, timeline, conditions), fantasyExtras, () => {
    panels = closed(panels, "results");
    render();
  });
  const duration = replayDuration(replay);
  // The results open once the last car still running has taken the chequered flag.
  const everyoneFlagged = Math.min(lastCarFlagged(replay), duration);
  const colorOf = (driverNumber: string) =>
    replay.drivers.find((driver) => driver.number === driverNumber)?.color ?? "#888888";
  const retirementCard = new RetirementCard(trackArea, (retirement) => jumpToRetirement(retirement));
  const driverCard = new DriverCard(trackArea);
  /** Whether the last press on the map was a finger, which gets a larger hit area round each dot. */
  let pointer: keyof typeof DOT_HIT_PX = "mouse";
  /** A retired car sitting where it stopped or in its pit box: its dot opens the retirement card. */
  const parkedRetirement = (driverNumber: string) =>
    retirements.find(
      (r) => r.driverNumber === driverNumber && (seconds >= r.inGarageFrom || (r.parkedAt !== null && seconds >= r.incidentTime)),
    );
  /** The lap (or grid / finish) the map's label and summary last described. */
  let describedMoment = "";
  let seconds = 0;
  let playing = false;
  let lastTick = 0;

  title.textContent = `${replay.event} · ${replay.location} · ${replay.session}, laps ${replay.firstLap}–${replay.firstLap + replay.lapCount - 1}`;
  scrubber.max = String(duration);
  [rewindButton, playButton, forwardButton, speedSelect, scrubber].forEach((control) => (control.disabled = false));

  function render(): void {
    const outTags = outOfRaceTags(retirements, seconds);
    const standings = standingsAt(replay, towerProgress, conditions, seconds, new Set(outTags.keys()));
    const raceSeconds = seconds - replay.lightsOut;
    const onGrid = raceSeconds < 0;
    const flagged = onGrid ? null : flaggedTimingSectors(replay, seconds);
    // The results open by themselves when the replay reaches the chequered flag.
    if (previousSeconds < everyoneFlagged && seconds >= everyoneFlagged) panels = opened("results");
    previousSeconds = seconds;
    if (circle.visible !== panels.circle) {
      trackArea.classList.toggle("circle-mode", panels.circle);
      circle.setVisible(panels.circle);
    }
    startingGrid.setVisible(panels.grid);
    gridButton.setAttribute("aria-pressed", String(panels.grid));
    results.setVisible(panels.results);
    resultsButton.setAttribute("aria-pressed", String(panels.results));
    startLights.update(raceSeconds);
    if (focus && seconds > focus.until) focus = null;
    const inGarage = new Set(retirements.filter((r) => seconds >= r.inGarageFrom).map((r) => r.driverNumber));
    const parked = new Map(
      retirements.flatMap((r) =>
        r.parkedAt && seconds >= r.incidentTime && seconds < r.inGarageFrom
          ? [[r.driverNumber, r.parkedAt] as const]
          : [],
      ),
    );
    view.draw(standings, true, flagged?.sectors ?? [], flagged?.flag ?? null, {
      focused: focus?.driverNumbers ?? [],
      inGarage,
      parked,
      seconds,
      didNotStart,
    });
    const weather = weatherAt(replay, seconds);
    // Rain only when the weather says so: a turn race control calls slippery gets none (Soham, 2026-11-24).
    rain.update(weather?.rain ? view.stretchPoints(0, replay.track.outline.length - 1) : null);
    const overtakeEnabled = overtakeEnabledAt(replay, seconds);
    const finished = seconds >= replay.raceFinish;
    tower.update(standings, outTags);
    if (panels.grid || panels.circle || panels.results) driverCard.hide();
    const cardIndex = standings.findIndex((standing) => standing.driver.number === driverCard.driverNumber);
    if (cardIndex >= 0) {
      const standing = standings[cardIndex];
      const number = standing.driver.number;
      const retirement = retirements.find((r) => r.driverNumber === number);
      const model = driverCardModel(standing, cardIndex, outTags.get(number), retirement, (time) => formatTime(time - replay.lightsOut));
      driverCard.update(model, standing.driver.color, view.drawnDots().get(number) ?? null);
    }
    // The FIA counts laps lost behind the safety car / formation laps, so the race resumes on lap 3.
    const lap = onGrid ? replay.firstLap : Math.min(standings[0].lap.lap, replay.totalLaps);
    const lapText = `Lap ${lap}/${replay.totalLaps}`;
    if (towerLap.textContent !== lapText) towerLap.textContent = lapText;
    statusBox.update({
      onGrid,
      finished,
      overtakeEnabled,
      pitLaneStarters: standings
        .filter((standing) => standing.driver.pitLaneStart && (onGrid || standing.pitPhase?.phase === "pit-lane-start"))
        .map((standing) => standing.driver.code),
      weather,
      status: trackStatusAt(replay, seconds),
      safetyCar: safetyCarBoardAt(replay, seconds),
      sectorFlag: flagged && { flag: flagged.flag, timingSectors: flagged.sectors },
      notifications: recentNotifications(notifications, seconds),
      inPit: standings.filter((standing) => standing.inPitLane),
      formatTime: (time) => formatTime(time - replay.lightsOut),
    });
    circleButton.setAttribute("aria-pressed", String(panels.circle));
    circle.draw({
      seconds,
      standings,
      status: trackStatusAt(replay, seconds),
      flaggedSectors: flagged?.sectors ?? [],
      lap,
      totalLaps: replay.totalLaps,
    });
    const moment = {
      event: replay.event,
      year: replay.year,
      lap,
      totalLaps: replay.totalLaps,
      onGrid,
      finished,
      order: standings.map((standing) => standing.driver.code),
    };
    if (mapMomentKey(moment) !== describedMoment) {
      describedMoment = mapMomentKey(moment);
      canvas.setAttribute("aria-label", mapLabel(moment));
      trackSummary.textContent = mapSummary(moment);
    }
    clock.textContent = formatTime(raceSeconds);
    scrubber.value = String(seconds);
  }

  function setPlaying(next: boolean): void {
    playing = next;
    playButton.classList.toggle("playing", playing);
    playButton.title = playing ? "Pause" : "Play";
    playButton.setAttribute("aria-label", playButton.title);
    if (playing) {
      if (seconds >= duration) seconds = 0;
      lastTick = performance.now();
      requestAnimationFrame(tick);
    }
  }

  function tick(now: number): void {
    if (!playing) return;
    seconds = Math.min(seconds + ((now - lastTick) / 1000) * Number(speedSelect.value), duration);
    lastTick = now;
    render();
    if (seconds >= duration) setPlaying(false);
    else requestAnimationFrame(tick);
  }

  playButton.addEventListener("click", () => setPlaying(!playing));
  /** Moves back or forward, still playing or paused as before. */
  const skip = (by: number) => {
    seconds = Math.min(Math.max(seconds + by, 0), duration);
    render();
  };
  rewindButton.addEventListener("click", () => skip(-SKIP_SECONDS));
  forwardButton.addEventListener("click", () => skip(SKIP_SECONDS));
  pauseReplay = () => setPlaying(false);

  /** Go to a few seconds before a notification, paused, with the car involved ringed. */
  function jumpTo(notification: Notification): void {
    setPlaying(false);
    seconds = Math.max(notification.time - SECONDS_BEFORE_NOTIFICATION, 0);
    // Every car it's about: the one it names first, and any others in the same incident.
    const driverNumbers = [notification.driverNumber, ...(notification.involved ?? [])].filter(
      (number): number is string => number !== undefined,
    );
    focus = driverNumbers.length ? { driverNumbers, until: notification.time + FOCUS_SECONDS } : null;
    render();
  }
  /** Go to just before the incident that took a car out, with the car ringed. */
  function jumpToRetirement(retirement: Retirement): void {
    jumpTo({
      time: retirement.incidentTime,
      kind: "car",
      driverNumber: retirement.driverNumber,
      involved: retirement.involved,
      text: retirement.cause,
    });
  }
  // The starting grid graphic opens from its button or by clicking the start / finish line,
  // and closes when clicked.
  const togglePanel = (panel: Panel) => {
    panels = toggled(panels, panel);
    render();
  };
  const toggleGridGraphic = () => togglePanel("grid");
  gridButton.addEventListener("click", toggleGridGraphic);
  circleButton.addEventListener("click", () => togglePanel("circle"));
  resultsButton.addEventListener("click", () => togglePanel("results"));
  trackArea.addEventListener("click", (event) => {
    // Clicks on the buttons, the results or the (full-screen) grid are handled by those.
    if ((event.target as HTMLElement).closest(".map-buttons, .results, .starting-grid, .circle-of-doom")) return;
    if (retirementCard.contains(event.target) || driverCard.contains(event.target)) return;
    const bounds = canvas.getBoundingClientRect();
    const [x, y] = [event.clientX - bounds.left, event.clientY - bounds.top];
    // The nearest dot within reach wins. A retired car's card opens from its pit box, or from the car
    // itself while it's still on track; any other car's dot opens its driver card.
    const picked = nearestCar(view.drawnDots(), [x, y], DOT_HIT_PX[pointer]);
    const boxed = view.garageCarAt(x, y) ?? view.parkedCarAt(x, y);
    const retirement = picked ? parkedRetirement(picked) : retirements.find((r) => r.driverNumber === boxed);
    if (retirement) {
      driverCard.hide();
      retirementCard.show(retirement, colorOf(retirement.driverNumber), [x, y], (time) => formatTime(time - replay.lightsOut));
      return;
    }
    retirementCard.hide();
    if (picked) {
      driverCard.open(picked);
      render();
      return;
    }
    driverCard.hide();
    if (view.isOnFinishLine(x, y)) toggleGridGraphic();
  });
  canvas.addEventListener("mousemove", (event) => {
    const bounds = canvas.getBoundingClientRect();
    const [x, y] = [event.clientX - bounds.left, event.clientY - bounds.top];
    const overCar = nearestCar(view.drawnDots(), [x, y], DOT_HIT_PX.mouse) !== null;
    canvas.style.cursor = overCar || view.isOnFinishLine(x, y) || view.garageCarAt(x, y) || view.parkedCarAt(x, y) ? "pointer" : "";
  });
  trackArea.addEventListener("pointerdown", (event) => {
    pointer = event.pointerType === "touch" || event.pointerType === "pen" ? "touch" : "mouse";
  });
  window.addEventListener("keydown", (event) => {
    // Space plays and pauses, unless a control that uses Space itself has the focus.
    const typing = (event.target as HTMLElement | null)?.closest("input, select, textarea, button, a, [contenteditable]");
    if (event.code === "Space" && document.body.dataset.mode === "replay" && !typing && !playButton.disabled) {
      event.preventDefault();
      setPlaying(!playing);
    }
    if (event.key === "Escape" && panels.grid) toggleGridGraphic();
    if (event.key === "Escape") {
      retirementCard.hide();
      driverCard.hide();
    }
  });
  scrubber.addEventListener("input", () => {
    seconds = Number(scrubber.value);
    render();
  });
  // The map changes size with the window, and also when the columns beside it change width
  // (tower tabs, a scrollbar appearing); redraw to fit whenever it does.
  new ResizeObserver(() => {
    view.resize();
    if (circle.visible) circle.resize();
    render();
  }).observe(trackArea);

  // A race-clock time in the address (&t=15:40) opens the replay at that moment.
  const startAt = raceClockSeconds(new URLSearchParams(location.search).get("t"));
  if (startAt !== null) seconds = Math.min(Math.max(replay.lightsOut + startAt, 0), duration);

  view.resize();
  render();
}

/** When the last classified car crossed the line after the leader's chequered flag. */
function lastCarFlagged(replay: Replay): number {
  const classified = new Set(replay.results.filter((r) => r.status === "Finished" || r.status === "Lapped").map((r) => r.number));
  const finishes = replay.drivers
    .filter((driver) => classified.has(driver.number))
    .map((driver) => driver.laps.at(-1)?.end ?? null)
    .filter((end): end is number => end !== null && end >= replay.raceFinish - 1);
  return Math.max(replay.raceFinish, ...finishes);
}

/** "15:40" (minutes:seconds on the race clock, as the replay shows it) as seconds, or null. */
function raceClockSeconds(text: string | null): number | null {
  const match = text?.match(/^(-?\d+):([0-5]\d)$/);
  if (!match) return null;
  const minutes = Number(match[1]);
  return minutes * 60 + Math.sign(minutes || 1) * Number(match[2]);
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return (await response.json()) as T;
}

/**
 * The race to show: the season and round in the address (?year=2025&round=3), else the latest
 * season, and its latest exported round. The pickers reload the page with the chosen race, so
 * each race starts fresh.
 */
function setUpRacePicker(races: RaceListing[]): RaceListing | null {
  const params = new URLSearchParams(location.search);
  const exported = [...new Set(races.map((r) => r.year))].sort((a, b) => b - a);
  const seasons = [...new Set([...exported, ...PLACEHOLDER_SEASONS])].sort((a, b) => b - a);
  const requested = Number(params.get("year"));
  // A placeholder season has no races yet: its picker shows a note and the screen says so.
  const placeholder = PLACEHOLDER_SEASONS.find((y) => y === requested && !exported.includes(y));
  const year = placeholder ?? exported.find((y) => y === requested) ?? exported[0];
  const inSeason = races.filter((r) => r.year === year);
  const race = inSeason.find((r) => r.round === Number(params.get("round"))) ?? inSeason[inSeason.length - 1];
  seasonPicker.replaceChildren(
    ...seasons.map((y) => new Option(exported.includes(y) ? String(y) : `${y} 🚧`, String(y), false, y === year)),
  );
  // A new season opens at its latest round.
  seasonPicker.addEventListener("change", () => {
    location.search = `?year=${seasonPicker.value}`;
  });
  seasonPicker.disabled = false;
  if (placeholder) {
    racePicker.replaceChildren(new Option("Coming soon 🚧", ""));
    return null;
  }
  racePicker.replaceChildren(
    ...inSeason.map((r) => new Option(`${r.round} · ${r.event} (${r.location})`, String(r.round), false, r === race)),
  );
  void keepWidthWithPrefix(racePicker);
  racePicker.disabled = false;
  racePicker.addEventListener("change", () => {
    location.search = `?year=${year}&round=${racePicker.value}`;
  });
  return race;
}

async function loadReplay(): Promise<void> {
  let race: RaceListing | null = null;
  try {
    const races = await fetchJson<RaceListing[]>(`${DATA_URL}races.json`);
    if (races.length === 0) throw new Error("no races have been exported yet");
    race = setUpRacePicker(races);
    if (!race) {
      element<HTMLDivElement>("replay-body").hidden = true;
      element<HTMLDivElement>("replay-controls").hidden = true;
      sessionPicker.closest("label")!.hidden = true;
      title.textContent = `${new URLSearchParams(location.search).get("year")} season: under construction 🚧`;
      return;
    }
    const session = await setUpSessionPicker(sessionPicker, race.year, race.round);
    if (session.kind !== "Race") {
      // Practice, qualifying and sprint have timing only: the table takes the map's place.
      element<HTMLDivElement>("replay-body").hidden = true;
      element<HTMLDivElement>("replay-controls").hidden = true;
      sessionTiming.hidden = false;
      title.textContent = `${race.event} · ${session.label}`;
      await renderSessionTiming(sessionTiming, race.year, race.round, session);
      return;
    }
    // Cleaned once by npm run bake, so it opens without cleaning again.
    const replay = await fetchJson<Replay>(`${BAKED_URL}${race.file}`);
    // DHL's official pit stop times, for Fantasy constructor points; the replay works without them.
    const officialPitStops = await fetchJson<OfficialPitStops>(`${DATA_URL}pitstops-${race.year}.json`).catch(() => null);
    // Earlier seasons' pit losses, for the Circle of Doom early in a race; it works without them.
    const pitLossHistory = await fetchJson<PitLossHistory>(`${DATA_URL}pit-loss-history.json`).catch(() => ({}));
    // The new pit solver's windows, and with them the map and tower from one place per car. A race
    // without any (or without the file) is drawn the old way, as is every race with ?solver=old.
    const wantsOld = new URLSearchParams(location.search).get("solver") === "old";
    const windows = wantsOld ? [] : await fetchJson<SolvedStop[]>(`${SOLVED_URL}${race.file}`).catch((): SolvedStop[] => []);
    const solved = windows.length ? windows : null;
    // Working out every car's laps and incidents takes a moment for a full race;
    // let the browser show this message first.
    title.textContent = "Preparing the replay…";
    await new Promise((resolve) => setTimeout(resolve, 0));
    startReplay(replay, officialPitStops, pitLossHistory, solved);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (race) {
      // A race that can't be shown says so by name; the pickers still work for the others.
      console.error(`${race.file} can't be shown: ${reason}`);
      title.textContent = underConstructionTitle(race.event);
      return;
    }
    title.textContent = `Couldn't load the race data (${reason}). Try reloading, or re-export the race.`;
    title.classList.add("error");
  }
}

// Replay starts the first time its screen is shown, so the map can size itself to the window.
// The opening screen (home address only, once per session) loads lazily; the tour offer waits until it is done.
void (async () => {
  const { shouldShowIntro } = await import("./introModel");
  if (shouldShowIntro(location.search, () => sessionStorage)) {
    const { showIntro } = await import("./introView");
    await showIntro(() => sessionStorage);
  }
  const { setupTour } = await import("./tourView");
  setupTour();
})();
startRouter({
  start: () => {
    void loadReplay();
  },
  pause: () => pauseReplay(),
});
