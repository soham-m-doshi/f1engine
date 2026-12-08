// The Replay session picker and the timing view for practice, sprint qualifying, sprint and qualifying.
import { indexRound, loadSessionIndex, loadWeekend, type WeekendSession } from "./sessionData";
import { findSession } from "./sessionList";
import { teamBadge } from "./teams";
import {
  chosenSession,
  formatGap,
  formatLapTime,
  NO_POSITIONS_MESSAGE,
  practiceRows,
  qualifyingRows,
  sessionPickerOptions,
  sessionSearch,
  sprintRows,
  weatherLine,
  type SessionPickerOption,
} from "./timingView";

/** Session files carry no team colours; the badge's colour bar (shown only for a team with no logo file) is the app's fallback grey. */
const NO_TEAM_COLOR = "#888888";

/**
 * Fills the session picker with the sessions the index lists for the round and returns the one in the
 * address. Choosing another reloads the page on it, as the race picker does. Without an index the
 * picker offers the Race only, so the map replay is never blocked.
 */
export async function setUpSessionPicker(picker: HTMLSelectElement, year: number, round: number): Promise<SessionPickerOption> {
  const index = await loadSessionIndex().catch((error: unknown) => {
    console.error("Session index could not load; offering the Race only.", error);
    return null;
  });
  // Practice, qualifying and sprint sessions have timings but no telemetry, so Replay (Soham, 2026-12-01)
  // offers the Race only; their data stays saved in public/data/sessions for Predict and later use.
  const options = sessionPickerOptions(index ? indexRound(index, year, round) : undefined).filter((option) => option.kind === "Race");
  const chosen = chosenSession(new URLSearchParams(location.search).get("session"), options);
  picker.replaceChildren(...options.map((option) => new Option(option.label, option.kind, false, option === chosen)));
  picker.disabled = false;
  const label = picker.closest("label");
  if (label) label.hidden = true;
  picker.addEventListener("change", () => {
    location.search = sessionSearch(year, round, picker.value as SessionPickerOption["kind"]);
  });
  return chosen;
}

interface Column {
  heading: string;
  /** Right-aligned, tabular figures. */
  numeric?: boolean;
}

interface TableRow {
  /** Position, driver code and team come first in every table. */
  position: number | null;
  code: string;
  team: string;
  cells: string[];
  cutBelow?: boolean;
}

function paragraph(className: string, text: string): HTMLParagraphElement {
  const element = document.createElement("p");
  element.className = className;
  element.textContent = text;
  return element;
}

function timingTable(caption: string, columns: Column[], rows: TableRow[]): HTMLElement {
  const table = document.createElement("table");
  table.className = "session-table";
  const captionElement = table.createCaption();
  captionElement.className = "visually-hidden";
  captionElement.textContent = caption;
  const head = table.createTHead().insertRow();
  const teamHeading = document.createElement("th");
  teamHeading.scope = "col";
  teamHeading.className = "session-team-cell";
  teamHeading.innerHTML = `<span class="visually-hidden">Team</span>`;
  head.append(teamHeading);
  for (const column of [{ heading: "Pos", numeric: true }, { heading: "Driver" }, ...columns]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = column.heading;
    if (column.numeric) cell.className = "numeric";
    head.append(cell);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    if (row.cutBelow) line.className = "cut-below";
    // The team first, as the timing tower shows it (the same badge), then the position.
    const team = line.insertCell();
    team.className = "session-team-cell";
    team.title = row.team;
    if (row.team) team.append(teamBadge(row.team, NO_TEAM_COLOR));
    const position = line.insertCell();
    position.className = "numeric";
    position.textContent = row.position === null ? "–" : String(row.position);
    const driver = document.createElement("th");
    driver.scope = "row";
    driver.className = "session-driver";
    driver.textContent = row.code;
    line.append(driver);
    row.cells.forEach((text, i) => {
      const cell = line.insertCell();
      if (columns[i].numeric) cell.className = "numeric";
      cell.textContent = text;
    });
  }
  // The table can be wider than a phone; its own box scrolls sideways, never the page.
  const scroller = document.createElement("div");
  scroller.className = "session-table-scroll";
  scroller.tabIndex = 0;
  scroller.setAttribute("role", "region");
  scroller.setAttribute("aria-label", caption);
  scroller.append(table);
  return scroller;
}

const LAP_COLUMNS: Column[] = [
  { heading: "Best lap", numeric: true },
  { heading: "Gap", numeric: true },
  { heading: "S1", numeric: true },
  { heading: "S2", numeric: true },
  { heading: "S3", numeric: true },
  { heading: "Laps", numeric: true },
];

function bestLapTable(caption: string, session: WeekendSession): HTMLElement | null {
  const rows = practiceRows(session);
  if (!rows.some((row) => row.time !== null)) return null;
  return timingTable(
    caption,
    LAP_COLUMNS,
    rows.map((row) => ({
      ...row,
      cells: [formatLapTime(row.time), formatGap(row.gap), formatLapTime(row.s1), formatLapTime(row.s2), formatLapTime(row.s3), String(row.lapsRun)],
    })),
  );
}

/** The table for one session, plus any note about what it shows, or null when it has no times. */
function sessionTable(option: SessionPickerOption, session: WeekendSession): HTMLElement[] | null {
  const caption = `${option.label} timing`;
  if (option.kind === "Q" || option.kind === "SQ") {
    const parts = option.kind === "Q" ? ["Q1", "Q2", "Q3"] : ["SQ1", "SQ2", "SQ3"];
    const rows = qualifyingRows(session);
    if (rows === null) {
      const table = bestLapTable(caption, session);
      if (table === null) return null;
      const note = paragraph("session-note", `${parts.join(", ")} times are not in this session's file, so this shows each driver's best lap.`);
      return [note, table];
    }
    const columns = parts.map((heading) => ({ heading, numeric: true }));
    const legend = paragraph("session-note", "A line marks each cut: drivers below it were knocked out there.");
    return [
      legend,
      timingTable(
        caption,
        columns,
        rows.map((row) => ({ ...row, cells: [formatLapTime(row.q1), formatLapTime(row.q2), formatLapTime(row.q3)] })),
      ),
    ];
  }
  if (option.kind === "Sprint") {
    const rows = sprintRows(session);
    if (rows.length === 0) return null;
    const columns: Column[] = [{ heading: "Time / gap", numeric: true }, { heading: "Best lap", numeric: true }, { heading: "Pts", numeric: true }];
    return [
      timingTable(
        caption,
        columns,
        rows.map((row) => ({ ...row, cells: [row.result, formatLapTime(row.bestLap), row.points === null ? "–" : String(row.points)] })),
      ),
    ];
  }
  const table = bestLapTable(caption, session);
  return table === null ? null : [table];
}

/**
 * Shows a non-race session's timing in `host`, through its four states: loading, empty (no file or no
 * times), populated, and error (with a retry). The no-positions line stays on top in every state.
 */
export async function renderSessionTiming(host: HTMLElement, year: number, round: number, option: SessionPickerOption): Promise<void> {
  const positionsNote = option.hasPositions ? [] : [paragraph("session-positions-note", NO_POSITIONS_MESSAGE)];
  const status = paragraph("session-status", `Loading ${option.label} timing…`);
  status.setAttribute("role", "status");
  host.setAttribute("aria-busy", "true");
  host.replaceChildren(...positionsNote, status);
  try {
    const weekend = await loadWeekend(year, round);
    const session = weekend ? findSession(weekend, option.kind) : undefined;
    const content = session ? sessionTable(option, session) : null;
    if (!session || content === null) {
      status.textContent = `No timing data for ${option.label} yet. Choose another session, or Race for the map replay.`;
      return;
    }
    host.replaceChildren(...positionsNote, paragraph("session-weather", weatherLine(session)), ...content);
  } catch (error) {
    console.error(`${option.label} timing could not load`, error);
    status.removeAttribute("role");
    status.setAttribute("role", "alert");
    status.classList.add("error");
    status.textContent = `Couldn't load the ${option.label} timing. Check your connection and try again.`;
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "session-retry";
    retry.textContent = "Try again";
    retry.addEventListener("click", () => void renderSessionTiming(host, year, round, option));
    host.replaceChildren(...positionsNote, status, retry);
    retry.focus();
  } finally {
    host.removeAttribute("aria-busy");
  }
}
