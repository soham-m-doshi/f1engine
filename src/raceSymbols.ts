/**
 * The two symbols at the top of the race control panel (Soham, 2026-11-24): the flag, whose colour and
 * drawing follow the track status, then Overtake Mode as a battery. Each is a thin, rounded line icon
 * (Soham, 2026-11-28) with an accessible name and a tooltip; the flag's name is also written out below
 * them, so colour is never the only cue. Colours are `:root` tokens (src/theme.test.ts checks 3:1 on
 * the panel).
 */

export type FlagKind = "green" | "yellow" | "doubleYellow" | "red" | "safetyCar" | "virtualSafetyCar" | "chequered" | "none";

/** Each flag's accessible name and tooltip, and the colour token its symbol is drawn in. */
export const FLAG_SYMBOLS: Record<FlagKind, { name: string; token: string }> = {
  green: { name: "Green flag", token: "--flag-green" },
  yellow: { name: "Yellow flag", token: "--flag-yellow" },
  doubleYellow: { name: "Double yellow flags", token: "--flag-double-yellow" },
  red: { name: "Red flag", token: "--flag-red" },
  safetyCar: { name: "Safety Car", token: "--flag-sc" },
  virtualSafetyCar: { name: "Virtual Safety Car", token: "--flag-vsc" },
  chequered: { name: "Chequered flag", token: "--flag-chequered" },
  none: { name: "No flag (standing start)", token: "--flag-neutral" },
};

/** The attributes both icons share: a 24 x 24 box drawn as an outline in the current colour. */
const LINE_ICON = `viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" role="img"`;

const POLE = `<path d="M5 21V4"/>`;
/** A waving cloth on that pole. */
const CLOTH = "M5 4.5C9 2 12 7 19 4.5V13.5C12 16 9 11 5 13.5";
const FLAG = `${POLE}<path d="${CLOTH}"/>`;
/** A second line along the cloth marks the Safety Car boards. */
const BAND = `<path d="M5 9C9 6.5 12 11.5 19 9"/>`;
/** Two waving cloths on crossed poles, as in the reference picture Soham chose (2026-11-25). */
const CROSSED_FLAGS = `<path d="M7 4L17.5 21M17 4L6.5 21"/><path d="M7 4C5 2.5 3.5 5.5 1.5 4V10.5C3.5 12 6 9.5 10.8 10.2"/><path d="M17 4C19 2.5 20.5 5.5 22.5 4V10.5C20.5 12 18 9.5 13.2 10.2"/>`;
/** Filled squares make the chequer. */
const CHEQUER = [
  [6.5, 5.5],
  [12.5, 6.5],
  [9.5, 8.5],
  [15.5, 9],
]
  .map(([x, y]) => `<rect x="${x}" y="${y}" width="2.5" height="2.5" fill="currentColor" stroke="none"/>`)
  .join("");

/** The flag's line drawing; its colour comes from the kind's token. */
function flagShapes(kind: FlagKind): string {
  switch (kind) {
    case "doubleYellow":
      return CROSSED_FLAGS;
    case "safetyCar":
      return FLAG + BAND;
    case "virtualSafetyCar":
      return `${POLE}<path d="${CLOTH}" stroke-dasharray="2.5 2.5"/>${BAND}`;
    case "chequered":
      return FLAG + CHEQUER;
    default:
      return FLAG;
  }
}

/** The flag symbol's markup: colour from its token, named for screen readers and in a tooltip. */
export function flagSymbolSvg(kind: FlagKind): string {
  const { name, token } = FLAG_SYMBOLS[kind];
  return `<svg class="race-symbol race-symbol-flag" data-flag="${kind}" ${LINE_ICON} aria-label="${name}" style="color: var(${token})"><title>${name}</title>${flagShapes(kind)}</svg>`;
}

/** Overtake Mode's accessible name and tooltip, and its colour token. */
export function overtakeSymbol(enabled: boolean): { name: string; token: string } {
  return enabled ? { name: "Overtake mode on", token: "--status-good" } : { name: "Overtake mode off", token: "--text-faint" };
}

/** A battery holding a bolt when on and struck through when off, so colour is not the only cue. */
export function overtakeSymbolSvg(enabled: boolean): string {
  const { name, token } = overtakeSymbol(enabled);
  const battery = `<rect x="2" y="7" width="17" height="10" rx="3"/><path d="M22 10.5v3"/>`;
  const mark = enabled ? `<path d="M11.5 9l-3 3.5h4l-3 3"/>` : `<path d="M4 20L18 4"/>`;
  return `<svg class="race-symbol race-symbol-overtake" data-overtake="${enabled ? "on" : "off"}" ${LINE_ICON} aria-label="${name}" style="color: var(${token})"><title>${name}</title>${battery}${mark}</svg>`;
}
