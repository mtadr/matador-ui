"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { format } from 'date-fns';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import { mergePendingDays, pendingStartAt, type DayWindow } from '@/lib/dashboardTransactions';
import {
  MonthCache,
  bodyMatchesScope,
  monthCacheKey,
  monthRequestRange,
  planMonthLoad,
  type MonthCacheEntry,
  type MonthCacheMode,
} from '@/lib/dashboardMonthCache';
import type { TransactionData } from '@/lib/tradingData';

type Options = {
  month: Date;
  enabled: boolean;
  isLoggedIn: boolean;
  mode: MonthCacheMode;
  isAllAccounts: boolean;
  accountNumbers: string[];
  selectedAccountIndex: number | undefined;
  /** Shown, uncached, when a month's first load fails outright (the layout's dataset). */
  fallback: TransactionData[];
};

type Row = TransactionData;
type InFlight = { id: number; key: string; pulse: boolean } | null;
type CachedPaint = MonthCacheEntry<Row> & { accounts?: string[] };

const NO_ROWS: Row[] = [];
const NO_WINDOWS: DayWindow[] = [];

function itemsOf(body: unknown): Row[] | null {
  const items = (body as { data?: { items?: unknown } } | null)?.data?.items;
  return Array.isArray(items) ? (items as Row[]) : null;
}

/** The cache-only read as an entry, or null when it failed. */
function paintFrom(body: unknown, now: number): CachedPaint | null {
  const rows = itemsOf(body);
  if (!rows) return null;
  const sync = (body as { sync?: { pending?: unknown; accounts?: unknown } }).sync;
  const pending = (Array.isArray(sync?.pending) ? sync.pending : []).filter(
    (w: unknown): w is DayWindow => typeof (w as DayWindow)?.start === 'string' && typeof (w as DayWindow)?.end === 'string',
  );
  const accounts = Array.isArray(sync?.accounts)
    ? sync.accounts.filter((a: unknown): a is string => typeof a === 'string')
    : undefined;
  return { rows, pending, settled: pending.length === 0, fetchedAt: now, accounts };
}

export function useDashboardMonthData(opts: Options) {
  const { month, enabled, isLoggedIn, mode, isAllAccounts, accountNumbers, selectedAccountIndex, fallback } = opts;
  const { abortableFetch } = useAbortableFetch();
  const [cache] = useState(() => new MonthCache<Row>());
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [inFlight, setInFlight] = useState<InFlight>(null);
  const fetchIdRef = useRef(0);
  // The key whose first load failed outright: it shows `fallback`, which is
  // read at render time and never cached, so it can't outlive its scope.
  const [failedKey, setFailedKey] = useState<string | null>(null);

  const monthKey = format(month, 'yyyy-MM');
  const key = useMemo(
    () => monthCacheKey({ month: monthKey, mode, isAllAccounts, accountNumbers, selectedAccountIndex }),
    [monthKey, mode, isAllAccounts, accountNumbers, selectedAccountIndex],
  );

  useEffect(() => {
    if (isLoggedIn) return;
    cache.clear();
    bump();
  }, [isLoggedIn, cache]);

  useEffect(() => {
    // Skipping a load still supersedes the one in flight, so a month left
    // mid-load never writes the spinner or the pulse back.
    if (!enabled || !isLoggedIn || key === null) {
      fetchIdRef.current++;
      return;
    }
    const held = cache.get(key);
    if (planMonthLoad(held, Date.now()) === 'fresh') {
      fetchIdRef.current++;
      return;
    }
    const fetchId = ++fetchIdRef.current;
    const live = () => fetchIdRef.current === fetchId;
    const write = (entry: MonthCacheEntry<Row>) => {
      cache.set(key, entry);
      bump();
    };
    const { startAt, endAt } = monthRequestRange(month, new Date());
    const urlFor = (start: string, m: MonthCacheMode) =>
      `/api/transactions?start-at=${encodeURIComponent(start)}&end-at=${encodeURIComponent(endAt)}&per-page=2000&mode=${m}&view=dashboard`;
    const scope = { isAllAccounts, accountNumbers, selectedAccountIndex };
    // A body served for another account (a switch landed mid-read) reads as
    // a failed one: it must never be cached under this key.
    const getJson = (url: string, slot: string) =>
      abortableFetch(url, { key: slot })
        .then((res) => res.json())
        .then((body: unknown) => (bodyMatchesScope(body, scope) ? body : null));

    const syncPending = async (paint: CachedPaint, painted: boolean) => {
      setInFlight({ id: fetchId, key, pulse: painted });
      const syncStart = pendingStartAt(paint.pending) ?? startAt;
      const items = itemsOf(await getJson(urlFor(syncStart, 'live'), 'month-transactions'));
      if (!live() || !items) return;
      const rows = mergePendingDays(paint.rows, items, { windows: paint.pending, accounts: paint.accounts });
      write({ rows, pending: [], settled: true, fetchedAt: paint.fetchedAt });
    };

    const fullRead = async () => {
      const items = itemsOf(await getJson(urlFor(startAt, mode), 'month-transactions'));
      if (!live()) return;
      if (items) write({ rows: items, pending: [], settled: true, fetchedAt: Date.now() });
      else if (!cache.peek(key)) setFailedKey(key);
    };

    const load = async () => {
      setInFlight({ id: fetchId, key, pulse: false });
      let paint: CachedPaint | null = null;
      try {
        paint = paintFrom(await getJson(`${urlFor(startAt, mode)}&sync=false`, 'month-transactions-cached'), Date.now());
      } catch (error) {
        if (isAbortError(error)) return;
      }
      if (!live()) return;
      if (!paint) return fullRead();
      // A revalidation keeps the held rows on screen until the pending days
      // land, so a re-read never blanks days the earlier sync filled in.
      const painted = !held || paint.settled;
      if (painted) write(paint);
      if (!paint.settled) await syncPending(paint, painted);
    };

    load()
      .catch((error) => {
        if (isAbortError(error) || !live() || cache.peek(key)) return;
        setFailedKey(key);
      })
      .finally(() => setInFlight((cur) => (cur?.id === fetchId ? null : cur)));
    // month, mode and the account scope all reach this effect through `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, isLoggedIn, key, cache, abortableFetch]);

  // Re-read on every render: `bump` re-renders after each cache write.
  const entry = key === null ? undefined : cache.peek(key);
  const loading = enabled && inFlight !== null && inFlight.key === key;
  return {
    rows: entry?.rows ?? (key !== null && failedKey === key ? fallback : NO_ROWS),
    isFetching: loading && !entry,
    syncingWindows: loading && inFlight.pulse && entry ? entry.pending : NO_WINDOWS,
  };
}
