/** Where people report a problem or ask for something to be taken down (an Issues page, not an email address). */
export const TAKEDOWN_URL = "https://github.com/sohammd2/f1-race-companion/issues";

/** The disclaimer shown in full on the About page and in short on the home strip. */
export const UNOFFICIAL_DISCLAIMER =
  "This website is unofficial and is not associated in any way with the Formula 1 companies.";

/** One thing the app uses: a data source or a tool, what it supplies, and the terms it comes under. */
export interface Credit {
  /** The data family this entry covers (matches the families in `docs/data-sources.md` section 8). */
  family: string;
  /** Name shown in the list. */
  name: string;
  /** Where to find it, shown as plain text. */
  address: string;
  /** What the app takes from it. */
  use: string;
  /** Licence or terms, in plain words. */
  licence: string;
  /** Anything a reader should know about how it is used here. */
  note: string;
}

/** Every data source and tool behind the app, in the order the Credits section lists them. */
export const CREDITS: readonly Credit[] = [
  {
    family: "OpenF1",
    name: "OpenF1",
    address: "openf1.org",
    use: "Timing, tyre stints, weather and race control for practice and qualifying sessions.",
    licence: "CC BY-NC-SA 4.0",
    note: "Used for the classwork only. Car positions from OpenF1 stay on the author's laptop.",
  },
  {
    family: "Jolpica",
    name: "Jolpica-F1",
    address: "api.jolpi.ca",
    use: "Official results and season history.",
    licence: "CC BY-NC-SA 4.0",
    note: "Used for the classwork only.",
  },
  {
    family: "RaceData",
    name: "TracingInsights/RaceData",
    address: "github.com/TracingInsights/RaceData",
    use: "A second copy of the race history, used to cross-check results.",
    licence: "CC0 (public domain)",
    note: "No credit is required; it is listed to be clear about where the checks come from.",
  },
  {
    family: "Open-Meteo",
    name: "Open-Meteo",
    address: "open-meteo.com",
    use: "Weather for the Predict and Strategy screens.",
    licence: "CC BY 4.0, non-commercial use",
    note: "Weather data by Open-Meteo.com. It is a grid estimate, not a reading from the track.",
  },
  {
    family: "FastF1",
    name: "FastF1",
    address: "docs.fastf1.dev",
    use: "A Python tool that reads Formula 1 timing and exports it to JSON on the author's laptop.",
    licence: "MIT (the tool). The data it reads belongs to Formula 1.",
    note: "Race files that need an F1 TV login are never published.",
  },
  {
    family: "TracingInsights",
    name: "TracingInsights/2026",
    address: "github.com/TracingInsights/2026",
    use: "2026 laps and car positions when no other source has them.",
    licence: "Apache-2.0 for the repository; no rights to the data itself are granted",
    note: "Positions from this source stay on the author's laptop and are not published.",
  },
  {
    family: "MultiViewer",
    name: "MultiViewer circuit data",
    address: "multiviewer.app",
    use: "Circuit outlines, corners and marshal sectors.",
    licence: "Terms not verified",
    note: "Credited here until the terms are confirmed.",
  },
  {
    family: "bacinger",
    name: "bacinger/f1-circuits",
    address: "github.com/bacinger/f1-circuits",
    use: "Latitude and longitude circuit shapes, including Madrid.",
    licence: "MIT",
    note: "Shapes only.",
  },
  {
    family: "Pirelli",
    name: "Pirelli press releases",
    address: "pirelli.com",
    use: "Which three tyre compounds each 2026 race offers. Facts only; no text is copied.",
    licence: "Facts only; terms not verified",
    note: "The nominations were typed in by hand, so they carry an est. mark until checked.",
  },
];

/** One label the app puts next to a number, and what it means. */
export interface EstimateNote {
  label: string;
  meaning: string;
}

/** The "est." explanations: what is estimated rather than measured. */
export const ESTIMATE_NOTES: readonly EstimateNote[] = [
  {
    label: "Tyre age",
    meaning: "When a source does not say how old a tyre is, the app works it out from the stint start and the laps since.",
  },
  {
    label: "Car positions",
    meaning: "Positions are resampled to a steady rate and fitted to the track outline, so a dot can sit a little off the real car.",
  },
  {
    label: "Weather",
    meaning: "Open-Meteo gives a grid estimate for the circuit, not a reading taken at the track.",
  },
  {
    label: "Qualifying windows",
    meaning: "Laps are sorted into Q1, Q2 and Q3 by their start time, so a lap near a boundary can land in the wrong part.",
  },
  {
    label: "Tyre nominations",
    meaning: "The three compounds per race were typed in by hand from Pirelli's announcements.",
  },
  {
    label: "Lap records",
    meaning: "Circuit lap records come from public data and may lag behind a new record.",
  },
];
