export function holdBack(prefix: string, listPath?: string): void;
export function holdBackNew(name: string, listed: { file: string }[], listPath?: string): void;
export function keepMissingListings(listed: { year: number; round: number; file: string }[], dataDir: string): void;
export function exportReplays(years: number[], rounds: number[], dataDir: string): void;
