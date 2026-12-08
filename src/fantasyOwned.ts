// What the user owns in F1 Fantasy: their current team and free transfers, and any prices and budget
// cap of their own (assets that appreciated). Pure: src/fantasyView.ts saves and loads it.

/** Points each transfer beyond the free ones costs (official 2026 rules). */
export const TRANSFER_PENALTY = 10;
/** Free transfers per race; one unused can be carried over. */
export const FREE_TRANSFERS = 2;
export const MAX_FREE_TRANSFERS = 3;

export interface Limits {
  min: number;
  max: number;
}
/** Sensible bounds, in millions, for a typed price and budget cap. */
export const PRICE_LIMITS: Limits = { min: 1, max: 60 };
export const BUDGET_LIMITS: Limits = { min: 50, max: 200 };

export interface Owned {
  /** Player ids of the team entered on the official site; empty until marked. */
  current: string[];
  freeTransfers: number;
  /** The user's own prices, by player id, in millions. */
  prices: Record<string, number>;
  /** The user's own budget cap; null for the official one. */
  budget: number | null;
}

export function emptyOwned(): Owned {
  return { current: [], freeTransfers: FREE_TRANSFERS, prices: {}, budget: null };
}

export const ownPrice = (owned: Owned, id: string): number | null => owned.prices[id] ?? null;

/** A typed amount in millions, to one decimal, or what is wrong with it. */
export function parseMillions(text: string, { min, max }: Limits): { value: number } | { error: string } {
  const trimmed = text.trim().replace(/^\$/, "").replace(/m$/i, "");
  const value = Number(trimmed);
  if (trimmed === "" || !Number.isFinite(value)) return { error: "Enter a number in millions, such as 12.4." };
  if (value < min || value > max) return { error: `Enter between ${min} and ${max} million.` };
  if (Math.abs(value * 10 - Math.round(value * 10)) > 1e-6) return { error: "Use at most one decimal place." };
  return { value: Math.round(value * 10) / 10 };
}

/** Saved data made safe to use: unknown players, bad numbers and wrong types are dropped. */
export function cleanOwned(saved: unknown, players: { id: string }[]): Owned {
  const raw = (typeof saved === "object" && saved !== null ? saved : {}) as Partial<Record<keyof Owned, unknown>>;
  const known = new Set(players.map((player) => player.id));
  const amount = (value: unknown, limits: Limits) => {
    const parsed = typeof value === "number" ? parseMillions(String(value), limits) : null;
    return parsed && "value" in parsed ? parsed.value : null;
  };
  const current = Array.isArray(raw.current) ? raw.current.filter((id): id is string => typeof id === "string" && known.has(id)) : [];
  const free = raw.freeTransfers;
  const prices: Record<string, number> = {};
  for (const [id, value] of Object.entries(typeof raw.prices === "object" && raw.prices !== null ? raw.prices : {})) {
    const price = amount(value, PRICE_LIMITS);
    if (known.has(id) && price !== null) prices[id] = price;
  }
  return {
    current: [...new Set(current)],
    freeTransfers: typeof free === "number" && Number.isInteger(free) && free >= 0 && free <= MAX_FREE_TRANSFERS ? free : FREE_TRANSFERS,
    prices,
    budget: amount(raw.budget, BUDGET_LIMITS),
  };
}

export interface Transfers {
  /** Players in the planned team who aren't in the current one. */
  made: number;
  free: number;
  /** Points lost to the transfers beyond the free ones. */
  penalty: number;
  /** A chip (Wildcard or Limitless) makes every transfer free. */
  waived: boolean;
}

/** The planned players' changes from the current team, or null when none is marked. */
export function transferCount(owned: Owned, planned: string[], waived: boolean): Transfers | null {
  if (owned.current.length === 0) return null;
  const made = planned.filter((id) => !owned.current.includes(id)).length;
  const penalty = waived ? 0 : Math.max(made - owned.freeTransfers, 0) * TRANSFER_PENALTY;
  return { made, free: owned.freeTransfers, penalty, waived };
}
