import { readdirSync } from "node:fs";

/** Where npm run bake:solver writes each race's pit windows, which the app and the built site load. */
export const SOLVED_DIR = "public/solved";

/** Every race export. */
const allRaces = () =>
  readdirSync("public/data")
    .filter((name) => /^\d{4}-round-\d{2}\.json$/.test(name))
    .map((name) => name.slice(0, -".json".length));

/** The races the solver's bake and comparison cover: every race, or those named in RACES (comma separated). */
export const solverRaces = () => process.env.RACES?.split(",") ?? allRaces();
