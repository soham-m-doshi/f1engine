import type { Mode } from "./modes";

/** One card of the home screen. */
export interface HomeEntry {
  mode: Exclude<Mode, "home">;
  name: string;
  /** One line under the name, shown on hover and focus, and always on touch screens. */
  description: string;
  /**
   * The mode's accent: glyph, 2 px top rule and hover border on the dark card. Must equal the
   * `--mode-<mode>` token in `src/style.css`.
   */
  accent: string;
}

/**
 * The four cards, in reading order: top left, top right, bottom left, bottom right.
 * Muted versions of the colour-blind-safe hues in `docs/design-standards.md` (DAT-14): Paul Tol
 * indigo, teal and wine and Okabe-Ito orange, lightened and desaturated so the cards stay dark,
 * each 3:1 or more on every card state and away from the tyre hues (TOK-10).
 */
export const HOME_ENTRIES: readonly HomeEntry[] = [
  { mode: "replay", name: "Replay", description: "Watch a finished race again, car by car.", accent: "#9d95dc" },
  { mode: "predict", name: "Predict", description: "Forecast qualifying and race results.", accent: "#6db5ad" },
  { mode: "strategy", name: "Strategy", description: "Call the shots from the pit wall.", accent: "#cf8a62" },
  { mode: "data", name: "Data", description: "An encyclopedia of rules, cars and eras.", accent: "#cf8bb4" },
];

/**
 * The short unofficial line (BRD-6): on the home strip, and in the slim footer on every other screen.
 * The one source for its wording; `CREDITS.md` quotes it.
 */
export const FAN_PROJECT_NOTICE = "Unofficial fan project, not affiliated with Formula 1";

/** The copyright line: on the home strip, in the footer of every other screen and on the About page. */
export const COPYRIGHT_NOTICE = "© 2026 Soham Doshi. All rights reserved.";

/** The footer of every screen but home: the unofficial line and the copyright line. */
export const FOOTER_NOTICE = `${FAN_PROJECT_NOTICE} · ${COPYRIGHT_NOTICE}`;

/** The display name of a mode ("Home" for the home screen). */
export function modeName(mode: Mode): string {
  if (mode === "about") return "About";
  return HOME_ENTRIES.find((entry) => entry.mode === mode)?.name ?? "Home";
}
