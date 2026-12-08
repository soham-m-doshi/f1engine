// Downloads for the data importer: throttled per host, cached on disk (so a run can be stopped and
// run again), retried on rate limits, and sent with a generic User-Agent. Downloads are untrusted
// data: they are only ever parsed as JSON. Optional user keys come from a gitignored .env file.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const USER_AGENT = "data-check";
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_TRIES = 5;
/** Milliseconds between request starts, per host. Jolpica: 500 an hour; OpenF1 free: 30 a minute. */
const GAPS = { "api.jolpi.ca": 800, "api.openf1.org": 2500, "raw.githubusercontent.com": 350 };
const DEFAULT_GAP = 1000;

/** A source could not be reached (offline, rate limited for too long, server error): try again later. */
export class SourceDownError extends Error {}

/** KEY=VALUE lines of a .env file; blank lines, comments and empty values are left out. */
export function parseEnv(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const value = match[2].replace(/^(["'])(.*)\1$/, "$2");
    if (value !== "") values[match[1]] = value;
  }
  return values;
}

/** The user's optional settings: the .env file if there is one, overridden by the environment. */
export function loadEnv(path = ".env", environment = process.env) {
  return { ...(existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {}), ...environment };
}

/** A user's own key goes only to the service it belongs to. */
export function authHeaders(url, env) {
  if (new URL(url).host === "api.openf1.org" && env.OPENF1_ACCESS_TOKEN) return { Authorization: `Bearer ${env.OPENF1_ACCESS_TOKEN}` };
  return {};
}

/** Writes a file whole or not at all, so a stopped run never leaves half a file. */
export function writeWhole(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.part`, content);
  renameSync(`${path}.part`, path);
}

/**
 * A fetcher with its own throttle clocks and counters. `json(url, options)` gives the parsed JSON, or
 * null when the source has nothing there (404). `cacheFile` keeps the answer; `usable` says whether an
 * answer is complete enough to keep (an incomplete one is asked for again next run); `refresh` skips
 * the cache.
 */
export function createNet({ env = {}, fetchImpl = fetch, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), gaps = GAPS } = {}) {
  const last = new Map();
  const totals = { requests: 0, bytes: 0, cached: 0 };

  async function download(url) {
    const host = new URL(url).host;
    let backoff = 3000;
    let problem = "";
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
      const wait = (last.get(host) ?? 0) + (gaps[host] ?? DEFAULT_GAP) - Date.now();
      if (wait > 0) await sleep(wait);
      last.set(host, Date.now());
      totals.requests += 1;
      try {
        // No redirects: a key must never follow one to another host.
        const response = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT, ...authHeaders(url, env) }, redirect: "error" });
        if (response.status === 404) return null;
        if (response.ok) return Buffer.from(await response.arrayBuffer());
        problem = `answered ${response.status}`;
        if (response.status !== 429 && response.status < 500) break;
      } catch (error) {
        problem = error.cause?.code ?? error.message;
      }
      if (attempt < MAX_TRIES) await sleep(backoff);
      backoff = Math.min(backoff * 2, 60000);
    }
    throw new SourceDownError(`${new URL(url).host} ${problem} (${url})`);
  }

  async function json(url, { cacheFile, refresh = false, usable = () => true } = {}) {
    if (cacheFile && !refresh && existsSync(cacheFile)) {
      totals.cached += 1;
      return JSON.parse(readFileSync(cacheFile, "utf8"));
    }
    const body = await download(url);
    if (body === null) return null;
    if (body.length > MAX_BYTES) throw new Error(`${url} is unexpectedly large (${body.length} bytes)`);
    totals.bytes += body.length;
    const data = JSON.parse(body.toString("utf8"));
    if (cacheFile && usable(data)) writeWhole(cacheFile, body);
    return data;
  }

  return { json, totals };
}
