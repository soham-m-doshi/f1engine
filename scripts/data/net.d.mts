export class SourceDownError extends Error {}
export function parseEnv(text: string): Record<string, string>;
export function loadEnv(path?: string, environment?: Record<string, string | undefined>): Record<string, string | undefined>;
export function authHeaders(url: string, env: Record<string, string | undefined>): Record<string, string>;
export function writeWhole(path: string, content: string | Uint8Array): void;
export interface Net {
  json(url: string, options?: { cacheFile?: string; refresh?: boolean; usable?: (data: unknown) => boolean }): Promise<unknown>;
  totals: { requests: number; bytes: number; cached: number };
}
export function createNet(options?: {
  env?: Record<string, string | undefined>;
  fetchImpl?: (url: string, init?: { headers?: Record<string, string> }) => Promise<unknown>;
  sleep?: (ms: number) => Promise<void>;
  gaps?: Record<string, number>;
}): Net;
