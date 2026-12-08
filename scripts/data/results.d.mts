export type IndexEntry = { local?: boolean; event: string; location: string; results: Record<string, unknown>[] };
export function historyRound(event: { event: string; location: string }, raceRows: unknown[], qualifyingRows: unknown[], teams?: Map<string, string>): IndexEntry;
export function mergeResultsIndex(fromRaces: Record<string, unknown>, history?: Record<string, unknown>, previous?: Record<string, unknown>): Record<string, IndexEntry>;
export function readHistory(dataDir: string, year: number): Record<string, IndexEntry>;
export function writeHistory(dataDir: string, year: number, rounds: Record<string, unknown>): void;
export function writeResultsIndex(dataDir: string, bakedDir: string, year: number): { races: number; local: number };
