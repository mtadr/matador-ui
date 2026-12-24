"use client";

import { parseOptionSymbol } from "@/utils/option-utils";
import { etDateKey } from "@/lib/chart-window";

export interface OptionSeriesPoint {
  /** Epoch seconds. */
  t: number;
  bid: number | null;
  ask: number | null;
  mark: number;
}

interface ContractSeries {
  points: OptionSeriesPoint[];
  at: number;
}

/** Plenty for a day's worth of distinct contracts on one underlying. */
const MAX_CONTRACTS = 24;

const series = new Map<string, ContractSeries>();
const listeners = new Map<string, Set<() => void>>();

/**
 * Stable key across the OCC / compact / streamer spellings of one contract.
 * Falls back to a whitespace-stripped upper-case form so an unparseable
 * symbol still groups with itself.
 */
export function optionSeriesKey(symbolOrOcc: string): string {
  const parsed = parseOptionSymbol(symbolOrOcc);
  if (parsed) {
    const expiry = etDateKey(parsed.expirationDate.getTime());
    return `${parsed.main}|${expiry}|${parsed.typeCode}|${parsed.strikeRaw}`;
  }
  return symbolOrOcc.replace(/\s+/g, "").toUpperCase();
}

function evictIfNeeded(): void {
  if (series.size <= MAX_CONTRACTS) return;
  let oldestKey: string | null = null;
  let oldestAt = Infinity;
  for (const [key, entry] of series) {
    if (entry.at < oldestAt) {
      oldestAt = entry.at;
      oldestKey = key;
    }
  }
  if (oldestKey !== null) series.delete(oldestKey);
}

function notify(key: string): void {
  const subs = listeners.get(key);
  if (!subs) return;
  for (const listener of subs) listener();
}

export function publishOptionSeries(
  symbolOrOcc: string,
  points: OptionSeriesPoint[],
): void {
  if (!symbolOrOcc || points.length === 0) return;
  const key = optionSeriesKey(symbolOrOcc);
  const existing = series.get(key);

  const byTime = new Map<number, OptionSeriesPoint>();
  for (const point of existing?.points ?? []) byTime.set(point.t, point);
  for (const point of points) {
    const incumbent = byTime.get(point.t);
    const banded = (p: OptionSeriesPoint) => p.bid !== null && p.ask !== null;
    if (!incumbent || (banded(point) && !banded(incumbent))) byTime.set(point.t, point);
  }

  series.set(key, {
    at: Date.now(),
    points: [...byTime.values()].sort((a, b) => a.t - b.t),
  });
  evictIfNeeded();
  notify(key);
}

/** Shared empty result — a stable identity, so `useSyncExternalStore` snapshots
 *  of an unknown contract don't look like a change on every render. */
const EMPTY: readonly OptionSeriesPoint[] = Object.freeze([]);

/**
 * Time-sorted points for a contract.
 *
 * The returned array is referentially stable until the next publish for that
 * contract, which makes it safe to use directly as a `useSyncExternalStore`
 * snapshot. Clip it in the consumer, not here — returning a filtered copy
 * would mint a new identity on every call and spin the subscription.
 */
export function readOptionSeries(symbolOrOcc: string): readonly OptionSeriesPoint[] {
  return series.get(optionSeriesKey(symbolOrOcc))?.points ?? EMPTY;
}

export interface OptionSeriesCoverage {
  firstSec: number;
  lastSec: number;
  count: number;
}

/** What the store already holds for a contract, or null when it holds nothing. */
export function optionSeriesCoverage(symbolOrOcc: string): OptionSeriesCoverage | null {
  const entry = series.get(optionSeriesKey(symbolOrOcc));
  if (!entry || entry.points.length === 0) return null;
  return {
    firstSec: entry.points[0].t,
    lastSec: entry.points[entry.points.length - 1].t,
    count: entry.points.length,
  };
}

/**
 * Whether the store already spans [fromSec, toSec] densely enough to skip a
 * network round-trip.
 *
 * Density matters as much as span: position mode contributes a handful of
 * points per round-trip, so a contract traded twice can span the whole
 * session on four points and still be useless as a price line.
 */
export function hasUsableCoverage(
  symbolOrOcc: string,
  fromSec: number,
  toSec: number,
  minPointsPerHour = 30,
): boolean {
  const coverage = optionSeriesCoverage(symbolOrOcc);
  if (!coverage) return false;
  const toleranceSec = 5 * 60;
  if (coverage.firstSec > fromSec + toleranceSec) return false;
  if (coverage.lastSec < toSec - toleranceSec) return false;
  const hours = Math.max(1 / 60, (toSec - fromSec) / 3600);
  return coverage.count / hours >= minPointsPerHour;
}

/** Subscribe to publishes for one contract. Returns an unsubscribe function. */
export function subscribeOptionSeries(symbolOrOcc: string, listener: () => void): () => void {
  const key = optionSeriesKey(symbolOrOcc);
  let subs = listeners.get(key);
  if (!subs) {
    subs = new Set();
    listeners.set(key, subs);
  }
  subs.add(listener);
  return () => {
    subs.delete(listener);
    if (subs.size === 0) listeners.delete(key);
  };
}
