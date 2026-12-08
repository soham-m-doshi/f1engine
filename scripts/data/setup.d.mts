export function missingReplays<Race extends { file: string }>(races: Race[], dataDir: string): Race[];
export function setupPlan(options: { years: number[]; kinds: string[]; dataDir: string; races: number; missing: { year: number; round: number }[] }): string[];
