"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import { type ActivityPosition, isOpenPosition } from '@/lib/activityPositions';
import {
  DAY_LATEST,
  DEFAULT_DAY_TIME_ZONE,
  dayPositionsUrl,
  inDayScope,
  mergeDayPositions,
  updatedSinceCursor,
  type PositionsFilter,
} from '@/lib/positionsDayScope';

/**
 * Every Nth refresh re-reads the whole day instead of the delta. The cursor
 * sees every write that stamps updated_at — closes, stop moves, exit edits,
 * inserts — but not a maintenance UPDATE that deliberately keeps updated_at
 * (the positions calendar groups by it) or a deleted row. 10 × 30 s bounds
 * how long such a row can be stale.
 */
const FULL_READ_EVERY = 10;

/** The browser's IANA zone — the zone the table dates rows in. */
function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_DAY_TIME_ZONE;
  } catch {
    return DEFAULT_DAY_TIME_ZONE;
  }
}

interface Held {
  key: string;
  day: string | null;
  rows: ActivityPosition[];
}

export interface DayPositionsOptions {
  filter: PositionsFilter;
  requestDay: string;
  refreshInterval: number;
  /** Changes whenever the account scope does — a new scope never merges into the old. */
  scopeKey: string;
  /** The table's dating rule ('YYYY-MM-DD' of a row). */
  dateOf: (p: ActivityPosition) => string;
}

export interface DayPositions {
  positions: ActivityPosition[];
  /** Whether `positions` were read for the current request (filter, day, scope). */
  isCurrent: boolean;
  /** The day DAY_LATEST resolved to; undefined until asked, null = no trades. */
  latestDay: string | null | undefined;
  error: string | null;
  /** Full re-read of the current day. */
  refetch: () => void;
}

export function useDayPositions(opts: DayPositionsOptions): DayPositions {
  const { filter, requestDay, refreshInterval, scopeKey, dateOf } = opts;
  const { abortableFetch } = useAbortableFetch();
  const [held, setHeld] = useState<Held>({ key: '', day: null, rows: [] });
  const [latestDay, setLatestDay] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const heldRef = useRef(held);
  const fetchIdRef = useRef(0);
  const ticksRef = useRef(0);
  const inflightUrlRef = useRef<string | null>(null);
  const key = `${filter}|${requestDay}|${scopeKey}`;
  // The key a read commits under is the one current when it lands: a read
  // that answers a newer request (see the dedupe below) belongs to it.
  const keyRef = useRef(key);
  useEffect(() => {
    keyRef.current = key;
  }, [key]);

  const load = useCallback(async (incremental: boolean): Promise<void> => {
    const prior = heldRef.current;
    let since = incremental && prior.key === key ? updatedSinceCursor(prior.rows) : null;
    const urlFor = (cursor: string | null) =>
      dayPositionsUrl({ filter, day: requestDay, timeZone: browserTimeZone(), updatedSince: cursor });
    if (inflightUrlRef.current === urlFor(since)) return;
    const fetchId = ++fetchIdRef.current;
    try {
      for (;;) {
        const url = urlFor(since);
        inflightUrlRef.current = url;
        const response = await abortableFetch(url, { key: 'positions-table' });
        if (!response.ok) {
          throw new Error(`Failed to fetch positions: ${response.status} ${await response.text()}`);
        }
        const data = await response.json();
        if (fetchIdRef.current !== fetchId) return;
        const day: string | null = data.day ?? null;
        const rows: ActivityPosition[] = data.positions || [];
        const delta = since !== null && data.incremental === true;
        // The latest day moved under a delta (a first trade on a closed day):
        // the held rows belong to another day, so read the new one whole.
        if (delta && day !== prior.day) {
          since = null;
          continue;
        }
        const keep = (p: ActivityPosition) => day !== null && inDayScope(p, day, dateOf, isOpenPosition);
        const next: Held = { key: keyRef.current, day, rows: delta ? mergeDayPositions(prior.rows, rows, keep) : rows };
        heldRef.current = next;
        setHeld(next);
        setError(null);
        if (requestDay === DAY_LATEST) setLatestDay(day);
        return;
      }
    } catch (err) {
      if (isAbortError(err)) return;
      if (fetchIdRef.current === fetchId) {
        setError(err instanceof Error ? err.message : 'An unknown error occurred');
      }
    } finally {
      if (fetchIdRef.current === fetchId) inflightUrlRef.current = null;
    }
  }, [abortableFetch, filter, requestDay, key, dateOf]);

  const refetch = useCallback(() => { void load(false); }, [load]);

  useEffect(() => {
    ticksRef.current = 0;
    void load(false);
    const intervalId = setInterval(() => {
      ticksRef.current += 1;
      void load(ticksRef.current % FULL_READ_EVERY !== 0);
    }, refreshInterval);
    return () => clearInterval(intervalId);
  }, [load, refreshInterval]);

  return { positions: held.rows, isCurrent: held.key === key, latestDay, error, refetch };
}
