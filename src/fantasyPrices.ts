// An estimate of each asset's next price. The game doesn't publish its formula, so this uses the rule it
// is commonly described by (recent points per million, in four bands, with bigger steps for cheaper
// assets), fits the band edges on past price changes, and measures how often it was right.
// Pure: no DOM, no fetching.

import { estimateFor, type Estimates, type FantasyData, type FantasyPlayer } from "./fantasy";
import type { PastEstimate } from "./fantasyHistory";

/** Races whose points are averaged. */
const PRICE_FORM_RACES = 3;
/** From this price up, an asset moves in the smaller steps. */
const EXPENSIVE_FROM = 18.5;
/** The small and big price steps, in millions. */
const EXPENSIVE_STEPS = [0.1, 0.3];
const CHEAP_STEPS = [0.2, 0.6];

const tenth = (value: number) => Math.round(value * 10) / 10;
const stepsFor = (price: number) => (price >= EXPENSIVE_FROM ? EXPENSIVE_STEPS : CHEAP_STEPS);

export interface PriceRule {
  /** Recent points per million below which an asset falls a lot, falls a little, and rises a little. */
  edges: [number, number, number];
  /** The lowest and highest prices seen to hold; null until one has. */
  floor: number | null;
  cap: number | null;
}

export interface PriceSample {
  /** Index into `data.rounds` of the race after which the price moved. */
  index: number;
  player: FantasyPlayer;
  price: number;
  /** Recent points per million, with that race's real points. */
  value: number;
  change: number;
}

/** Points per million: the first `count` races' newest entries and `latest`, averaged, over the price. */
function recentValue(player: FantasyPlayer, count: number, latest: number, price: number): number {
  const earlier = player.points.slice(0, count).filter((points): points is number => points !== null);
  const recent = [...earlier.slice(-(PRICE_FORM_RACES - 1)), latest];
  return recent.reduce((total, points) => total + points, 0) / recent.length / price;
}

/** Every real price change that followed a race the asset took part in. */
export function priceSamples(data: FantasyData): PriceSample[] {
  return data.players.flatMap((player) =>
    data.rounds.flatMap((_, index) => {
      const price = player.prices[index];
      const after = index === data.rounds.length - 1 ? player.price : player.prices[index + 1];
      const points = player.points[index];
      if (price === null || after === null || points === null) return [];
      return [{ index, player, price, value: recentValue(player, index, points, price), change: tenth(after - price) }];
    }),
  );
}

/** The edge that leaves the fewest samples on the wrong side; the middle one when several tie. */
function bestEdge(samples: { value: number; above: boolean }[]): number {
  const sorted = [...samples].sort((a, b) => a.value - b.value);
  // With the edge under every value, each sample that belongs below is wrong.
  let wrong = sorted.filter((sample) => !sample.above).length;
  let fewest = Infinity;
  let best: number[] = [];
  sorted.forEach((sample, i) => {
    wrong += sample.above ? 1 : -1;
    const next = sorted[i + 1]?.value;
    if (next === sample.value) return;
    const edge = next === undefined ? sample.value : (sample.value + next) / 2;
    if (wrong < fewest) {
      fewest = wrong;
      best = [edge];
    } else if (wrong === fewest) best.push(edge);
  });
  return best[Math.floor(best.length / 2)] ?? 0;
}

export function fitPriceRule(samples: PriceSample[]): PriceRule {
  // Bands 0 to 3: big fall, small fall, small rise, big rise. Odd sizes were cut short by a limit.
  const banded = samples.flatMap(({ price, value, change }) => {
    const [small, big] = stepsFor(price);
    const size = Math.abs(change);
    if (size !== small && size !== big) return [];
    const far = size === big ? 1 : 0;
    return [{ value, band: change > 0 ? 2 + far : 1 - far }];
  });
  const edge = (under: number) => bestEdge(banded.map(({ value, band }) => ({ value, above: band > under })));
  const edges: PriceRule["edges"] = [edge(0), edge(1), edge(2)];
  const held = samples.filter((sample) => sample.change === 0);
  const low = held.filter((sample) => sample.value < edges[1]).map((sample) => sample.price);
  const high = held.filter((sample) => sample.value >= edges[1]).map((sample) => sample.price);
  return { edges, floor: low.length ? Math.min(...low) : null, cap: high.length ? Math.max(...high) : null };
}

/** The price move the rule expects for an asset at `price` with that recent value. */
export function priceChangeFor(rule: PriceRule, price: number, value: number): number {
  const [small, big] = stepsFor(price);
  const [fallBig, fallSmall, riseSmall] = rule.edges;
  const step = value < fallBig ? -big : value < fallSmall ? -small : value < riseSmall ? small : big;
  const next = Math.min(Math.max(price + step, rule.floor ?? -Infinity), rule.cap ?? Infinity);
  return tenth(next - price);
}

export interface HitRate {
  count: number;
  /** Shares from 0 to 1: up, down or unchanged called right, and the exact amount. */
  direction: number;
  exact: number;
}

function hitRate(pairs: { guess: number; real: number }[]): HitRate {
  const share = (hit: (pair: { guess: number; real: number }) => boolean) =>
    pairs.length === 0 ? 0 : pairs.filter(hit).length / pairs.length;
  return {
    count: pairs.length,
    direction: share(({ guess, real }) => Math.sign(guess) === Math.sign(real)),
    exact: share(({ guess, real }) => Math.abs(guess - real) < 0.001),
  };
}

export interface PriceCheck {
  /** As the planner uses it: that race's points estimated beforehand. */
  forecast: HitRate;
  /** The rule on its own, given that race's real points. */
  withRealPoints: HitRate;
}

/** Each past price change against a rule fitted only on the changes before it. */
export function checkPriceRule(data: FantasyData, past: PastEstimate[]): PriceCheck {
  const samples = priceSamples(data);
  const forecast: { guess: number; real: number }[] = [];
  const withReal: { guess: number; real: number }[] = [];
  for (const { index, full } of past) {
    const rule = fitPriceRule(samples.filter((sample) => sample.index < index));
    for (const sample of samples.filter((candidate) => candidate.index === index)) {
      const estimate = estimateFor(sample.player, full);
      if (!estimate) continue;
      withReal.push({ guess: priceChangeFor(rule, sample.price, sample.value), real: sample.change });
      const value = recentValue(sample.player, index, estimate.points, sample.price);
      forecast.push({ guess: priceChangeFor(rule, sample.price, value), real: sample.change });
    }
  }
  return { forecast: hitRate(forecast), withRealPoints: hitRate(withReal) };
}

/** Each asset's expected price move after the next race, by player id, given that race's estimates. */
export function nextPriceChanges(data: FantasyData, estimates: Estimates): Map<string, number> {
  const rule = fitPriceRule(priceSamples(data));
  return new Map(
    data.players.flatMap((player): [string, number][] => {
      const estimate = estimateFor(player, estimates);
      if (!player.active || !estimate) return [];
      const value = recentValue(player, data.rounds.length, estimate.points, player.price);
      return [[player.id, priceChangeFor(rule, player.price, value)]];
    }),
  );
}
