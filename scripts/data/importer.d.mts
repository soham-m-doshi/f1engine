export function parseList(text: string, what: string): number[];
export function importData(options: {
  years: number[];
  rounds?: number[] | null;
  kinds?: string[];
  net: import("./net.mjs").Net;
  cacheDir: string;
  dataDir: string;
  bakedDir: string;
  conflictsFile: string;
  force?: boolean;
  refreshDays?: number;
  now?: number;
  log?: (line: string) => void;
}): Promise<{ down: string | null; conflicts: unknown[] }>;
