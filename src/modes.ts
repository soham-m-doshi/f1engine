/** The app's screens: the four-quarter home and the four modes it opens. */
export type Mode = "home" | "replay" | "predict" | "strategy" | "data" | "about";

/** Every screen: home, the four modes in home-screen order, then About (a link, not a card). */
export const MODES: readonly Mode[] = ["home", "replay", "predict", "strategy", "data", "about"];

/** Address parameters that belong to Replay only (the race and session it shows). */
const REPLAY_PARAMS = ["year", "round", "session"] as const;

function isMode(name: string): name is Mode {
  return (MODES as readonly string[]).includes(name);
}

/**
 * The screen an address opens: `?mode=` names it; an unknown or missing mode opens the home,
 * except that an old Replay link (`?year=2026&round=3`, no mode) still opens Replay.
 */
export function modeFromUrl(search: string): Mode {
  const params = new URLSearchParams(search);
  const named = params.get("mode");
  if (named !== null) return isMode(named) ? named : "home";
  return REPLAY_PARAMS.some((name) => params.has(name)) ? "replay" : "home";
}

/**
 * The query string (with its leading "?", or "" for the home) that opens `mode`. Replay keeps
 * the race (`year`, `round`) from `current`; the other screens drop it.
 */
export function urlForMode(mode: Mode, current: URLSearchParams): string {
  if (mode === "home") return "";
  const next = new URLSearchParams({ mode });
  if (mode === "replay") {
    for (const name of REPLAY_PARAMS) {
      const value = current.get(name);
      if (value !== null) next.set(name, value);
    }
  }
  return `?${next.toString()}`;
}
