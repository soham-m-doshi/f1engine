// The Predict screen: pick a 2026 round and Qualifying or Race, see the predicted order beside the real
// one, and how it scored against a plain baseline, with the F1 Fantasy team planner beside it
// (src/fantasyView.ts). Logic lives in src/predictModel.ts.

import { mountSlot } from "./animationSlots";
import { createFantasyPlanner } from "./fantasyView";
import { keepWidthWithPrefix } from "./pickerWidth";
import {
  buildPrediction,
  defaultRound,
  PREDICT_YEAR,
  roundOptions,
  sessionFromParam,
  type PredictionRow,
  type PredictScreenData,
  type PredictSession,
  type ResultsIndex,
  type RoundOption,
} from "./predictModel";
import { loadSessionIndex, loadWeekend } from "./sessionData";
import { teamBadge } from "./teams";

const RESULTS_URL = `${import.meta.env.BASE_URL}data/results-${PREDICT_YEAR}.json`;

interface PredictSources {
  results: ResultsIndex;
  options: RoundOption[];
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  if (text !== undefined) made.textContent = text;
  return made;
}

async function loadSources(): Promise<PredictSources> {
  const [response, index] = await Promise.all([
    fetch(RESULTS_URL),
    loadSessionIndex().catch((error: unknown) => {
      console.error("Session index could not load; listing rounds from the results only.", error);
      return null;
    }),
  ]);
  if (!response.ok) throw new Error(`${RESULTS_URL} answered ${response.status}`);
  const results = (await response.json()) as ResultsIndex;
  return { results, options: roundOptions(index, results) };
}

function labelledSelect(labelText: string, className: string): { label: HTMLLabelElement; select: HTMLSelectElement } {
  const label = element("label", "race-picker-label predict-picker-label", labelText);
  const select = element("select", `race-picker predict-picker ${className}`);
  label.append(select);
  return { label, select };
}

/** "+3" with an up arrow (better than predicted), "-2" with a down arrow, "0" level; read out in words. */
function differenceCell(cell: HTMLTableCellElement, row: PredictionRow): void {
  cell.className = "numeric predict-diff";
  if (row.placesBetter === null) {
    cell.textContent = "–";
    return;
  }
  const better = row.placesBetter;
  const arrow = element("span", `predict-arrow ${better > 0 ? "better" : better < 0 ? "worse" : "level"}`, better > 0 ? "▲" : better < 0 ? "▼" : "=");
  arrow.setAttribute("aria-hidden", "true");
  const number = element("span", "predict-diff-number", better > 0 ? `+${better}` : String(better));
  number.setAttribute("aria-hidden", "true");
  const spoken = Math.abs(better);
  const words = element(
    "span",
    "visually-hidden",
    better === 0 ? "exactly as predicted" : `${spoken} ${spoken === 1 ? "place" : "places"} ${better > 0 ? "higher" : "lower"} than predicted`,
  );
  cell.append(arrow, number, words);
}

function predictionTable(data: PredictScreenData): HTMLElement {
  const table = element("table", "session-table predict-table");
  const caption = table.createCaption();
  caption.className = "visually-hidden";
  caption.textContent = `${data.title}, with the real ${data.session === "race" ? "result" : "qualifying order"}`;
  const head = table.createTHead().insertRow();
  const headings: [string, boolean, string?][] = [
    ["Pred", true, "Predicted place"],
    ["Driver", false],
    ["Real", true, "Real place"],
    ["Diff", true, "Places better (+) or worse (−) than predicted"],
    ["Why", false, "What the prediction leaned on most"],
  ];
  for (const [text, numeric, title] of headings) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = text;
    if (numeric) cell.className = "numeric";
    if (title) cell.title = title;
    head.append(cell);
  }
  const body = table.createTBody();
  for (const row of data.rows) {
    const line = body.insertRow();
    const place = line.insertCell();
    place.className = "numeric";
    place.textContent = String(row.place);
    const driver = element("th", "session-driver");
    driver.scope = "row";
    const who = element("span", "predict-who");
    who.append(teamBadge(row.team, "var(--text-faint)"), element("span", "session-code", row.code), element("span", "predict-team", row.team));
    driver.append(who);
    line.append(driver);
    const real = line.insertCell();
    real.className = row.realPlace === null ? "predict-not-run" : "numeric";
    real.textContent = row.realPlace === null ? "not run yet" : String(row.realPlace);
    differenceCell(line.insertCell(), row);
    const reasons = line.insertCell();
    reasons.className = "predict-reasons";
    reasons.textContent = row.reasons.join(" · ");
  }
  // Wider than a phone: the table's own box scrolls sideways, never the page.
  const scroller = element("div", "session-table-scroll predict-table-scroll");
  scroller.tabIndex = 0;
  scroller.setAttribute("role", "region");
  scroller.setAttribute("aria-label", caption.textContent);
  scroller.append(table);
  return scroller;
}

/** One line saying how the prediction did, with the explanation folded away underneath. */
function scoreCard(data: PredictScreenData): HTMLElement {
  const card = element("section", "predict-score");
  card.setAttribute("aria-label", "How the prediction scored");
  const { score } = data;
  const headline = score
    ? `${score.model.meanPlaceError.toFixed(1)} places off on average (${score.baselineName}: ${score.baseline?.meanPlaceError.toFixed(1) ?? "not known"})`
    : "Not run yet, so there is nothing to score.";
  const details = element("details", "predict-details");
  const lines = [...(score?.lines ?? []), data.usedLine, data.seasonLine];
  details.append(element("summary", "", "How this was worked out"), ...lines.map((line) => element("p", "predict-score-line", line)));
  card.append(element("p", "predict-headline", headline), details);
  return card;
}

/**
 * Fills `host` with the Predict screen and keeps the chosen round and session in the address
 * (`?mode=predict&round=16&session=race`). Shows loading, empty (no practice data), populated and
 * error (with Try again) states.
 */
export function renderPredict(host: HTMLElement): void {
  host.classList.add("predict-screen");
  const screen = element("section", "predict");
  // The header already says "Predict"; this names the screen for screen readers and takes focus on arrival.
  const heading = element("h2", "visually-hidden", `Predict a ${PREDICT_YEAR} qualifying or race result`);
  heading.tabIndex = -1;
  heading.dataset.screenHeading = "";
  const controls = element("div", "predict-controls");
  const roundPicker = labelledSelect("Round", "predict-round");
  const sessionPicker = labelledSelect("Session", "predict-session");
  sessionPicker.select.append(new Option("Qualifying", "qualifying"), new Option("Race", "race"));
  roundPicker.select.disabled = true;
  sessionPicker.select.disabled = true;
  controls.append(roundPicker.label, sessionPicker.label);
  const content = element("div", "predict-content");
  content.setAttribute("aria-live", "polite");
  const planner = createFantasyPlanner((chosen) => showView(chosen, true));
  const main = element("div", "predict-main");
  const views = element("div", "predict-views");
  views.setAttribute("role", "group");
  views.setAttribute("aria-label", "What to show");
  const viewButtons = (
    [
      ["prediction", "Prediction"],
      ["driver", "Driver stats"],
      ["constructor", "Constructor stats"],
    ] as const
  ).map(([view, text]) => {
    const choice = element("button", "fantasy-chip", text);
    choice.type = "button";
    choice.setAttribute("aria-pressed", String(view === "prediction"));
    choice.addEventListener("click", () => showView(view, false));
    choice.dataset.view = view;
    return choice;
  });
  /** Shows one tab and marks its button pressed; `focus` also moves the keyboard focus to that button. */
  function showView(view: "prediction" | "driver" | "constructor", focus: boolean): void {
    for (const other of viewButtons) other.setAttribute("aria-pressed", String(other.dataset.view === view));
    content.hidden = view !== "prediction";
    planner.table.hidden = view === "prediction";
    if (view !== "prediction") planner.showKind(view);
    if (focus) viewButtons.find((other) => other.dataset.view === view)?.focus();
  }
  views.append(...viewButtons);
  planner.table.hidden = true;
  main.append(views, content, planner.table);
  const layout = element("div", "predict-layout");
  layout.append(main, planner.panel);
  screen.append(heading, controls, layout);
  host.replaceChildren(screen);

  const params = new URLSearchParams(location.search);
  let sources: PredictSources | null = null;
  let session: PredictSession = sessionFromParam(params.get("session"));
  let round: number | null = params.has("round") ? Number(params.get("round")) : null;
  sessionPicker.select.value = session;
  /** Each load gets a number; a slower earlier load never overwrites a newer choice. */
  let latestLoad = 0;

  function saveChoice(): void {
    const next = new URLSearchParams({ mode: "predict" });
    if (round !== null) next.set("round", String(round));
    next.set("session", session);
    history.replaceState(null, "", `${location.pathname}?${next.toString()}`);
  }

  function showStatus(text: string, slot: "predictLoading" | "emptyState"): void {
    const holder = element("div", "predict-state");
    const status = element("p", "session-status", text);
    status.setAttribute("role", "status");
    content.replaceChildren(holder);
    mountSlot(slot, holder);
    holder.append(status);
  }

  function showError(text: string): void {
    const status = element("p", "session-status error", text);
    status.setAttribute("role", "alert");
    const retry = element("button", "session-retry", "Try again");
    retry.type = "button";
    retry.addEventListener("click", () => void load());
    const holder = element("div", "predict-state");
    holder.append(status, retry);
    content.replaceChildren(holder);
    retry.focus();
  }

  async function load(): Promise<void> {
    const loadNumber = ++latestLoad;
    content.setAttribute("aria-busy", "true");
    showStatus("Working out the prediction…", "predictLoading");
    try {
      if (!sources) {
        sources = await loadSources();
        planner.setResults(sources.results);
        round = defaultRound(sources.options, round);
        roundPicker.select.replaceChildren(
          ...sources.options.map(
            (option) => new Option(`${option.round} · ${option.event}${option.hasPractice ? "" : " (no practice data)"}`, String(option.round), false, option.round === round),
          ),
        );
        void keepWidthWithPrefix(roundPicker.select);
        roundPicker.select.disabled = false;
        sessionPicker.select.disabled = false;
      }
      if (round === null) {
        showStatus(`No ${PREDICT_YEAR} rounds have been exported yet.`, "emptyState");
        return;
      }
      saveChoice();
      const option = sources.options.find((candidate) => candidate.round === round);
      const event = option?.event ?? `Round ${round}`;
      // The index already says when a round has no practice, so its missing file is not fetched.
      const weekend = option?.hasPractice ? await loadWeekend(PREDICT_YEAR, round) : null;
      if (loadNumber !== latestLoad) return;
      const practised = weekend?.sessions.some((item) => item.name.startsWith("Practice")) ?? false;
      planner.setShownWeekend(practised ? weekend : null);
      if (!weekend || !practised) {
        showStatus(`No practice data for the ${event} yet, so there is nothing to predict from. Choose another round.`, "emptyState");
        return;
      }
      const data = buildPrediction(weekend, sources.results, session);
      const title = element("h3", "predict-title", data.title);
      content.replaceChildren(title, scoreCard(data), predictionTable(data));
    } catch (error) {
      if (loadNumber !== latestLoad) return;
      console.error("Predict could not load", error);
      planner.setShownWeekend(null);
      showError("Couldn't load the data for this prediction. Check your connection and try again.");
    } finally {
      if (loadNumber === latestLoad) content.removeAttribute("aria-busy");
    }
  }

  roundPicker.select.addEventListener("change", () => {
    round = Number(roundPicker.select.value);
    void load();
  });
  sessionPicker.select.addEventListener("change", () => {
    session = sessionFromParam(sessionPicker.select.value);
    void load();
  });
  void load();
}
