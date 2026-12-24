import { format, startOfMonth, endOfMonth, subMonths } from 'date-fns';
import type { DayWindow } from '@/lib/dashboardTransactions';

export type MonthCacheMode = 'all' | 'live' | 'paper';

/** What decides which rows a month shows. */
export type MonthCacheScope = {
  /** The viewed month, `yyyy-MM`. */
  month: string;
  mode: MonthCacheMode;
  isAllAccounts: boolean;
  accountNumbers: string[];
  selectedAccountIndex: number | undefined;
};

export type MonthCacheEntry<T> = {
  rows: T[];
  /** ET days the rows were painted without; empty once settled. */
  pending: DayWindow[];
  /** True once the rows cover every pending day (or none were pending). */
  settled: boolean;
  /** Epoch ms of the read the rows came from. */
  fetchedAt: number;
};

/** `fetch`: nothing held, load with the spinner. `revalidate`: show the held rows, re-read quietly. `fresh`: no request. */
export type MonthLoadPlan = 'fetch' | 'revalidate' | 'fresh';

/**
 * The transaction window the calendar loads: the viewed month plus two months
 * of lookback, so opens belonging to positions closed this month are present
 * for FIFO pairing.
 *
 * One helper because the fetch and the capital replay MUST agree on it. They
 * drifted once already — the fetch used native `setMonth(m - 2)`, which clamps
 * (Aug 31 minus two months lands on Jul 1, not Jun 30), while the replay used
 * date-fns `subMonths`. On the six days a year the two disagree, the replay
 * claimed a month of coverage that was never fetched, which is precisely the
 * lie `peakCapitalOverRange`'s window guard exists to prevent.
 */
export function capitalWindowFor(month: Date): { start: Date; end: Date } {
  return { start: startOfMonth(subMonths(month, 2)), end: endOfMonth(month) };
}

/**
 * `start-at` / `end-at` for a month's read. A current or future month ends
 * tomorrow UTC so fills late in the user's local day are captured (6pm PT
 * on the 30th = 1am UTC on the 1st); a past month ends on its last day.
 */
export function monthRequestRange(month: Date, now: Date): { startAt: string; endAt: string } {
  const { start, end } = capitalWindowFor(month);
  const startAt = format(start, 'yyyy-MM-dd') + 'T00:00:00Z';
  if (format(month, 'yyyy-MM') >= format(now, 'yyyy-MM')) {
    const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 23, 59, 59));
    return { startAt, endAt: tomorrow.toISOString() };
  }
  return { startAt, endAt: format(end, 'yyyy-MM-dd') + 'T23:59:59Z' };
}

export const MONTH_CACHE_TTL_MS = 5 * 60 * 1000;
export const MONTH_CACHE_CAPACITY = 12;

/**
 * The account part of the key. All-Accounts names every account in the
 * aggregate (sorted), so a changed account list is a different scope; a
 * single account names its number. Null when the account is not resolved
 * yet — such a read is never cached.
 */
export function accountScopeKey(scope: Pick<MonthCacheScope, 'isAllAccounts' | 'accountNumbers' | 'selectedAccountIndex'>): string | null {
  if (scope.isAllAccounts) {
    if (scope.accountNumbers.length === 0) return null;
    return `all:${[...scope.accountNumbers].sort().join(',')}`;
  }
  const index = scope.selectedAccountIndex;
  if (index == null || index < 0 || index >= scope.accountNumbers.length) return null;
  return `acct:${scope.accountNumbers[index]}`;
}

export function bodyMatchesScope(
  body: unknown,
  scope: Pick<MonthCacheScope, 'isAllAccounts' | 'accountNumbers' | 'selectedAccountIndex'>,
): boolean {
  const context = (body as { context?: unknown } | null)?.context;
  if (typeof context !== 'string') return true;
  const match = /^\/accounts\/([^/]+)\/transactions$/.exec(context);
  if (!match) return false;
  const served = match[1];
  // The route answers `all` whenever it read more than one account, so a
  // single-account answer under All is a switch's in-flight read — unless
  // the member has only that one account.
  if (scope.isAllAccounts) {
    return served === 'all' || (scope.accountNumbers.length === 1 && scope.accountNumbers[0] === served);
  }
  const index = scope.selectedAccountIndex;
  return index != null && scope.accountNumbers[index] === served;
}

/** The cache key for a scope, or null when the account is not resolved. */
export function monthCacheKey(scope: MonthCacheScope): string | null {
  const account = accountScopeKey(scope);
  return account === null ? null : `${account}|${scope.mode}|${scope.month}`;
}

/** What to do when a month is shown, given what the cache holds for it. */
export function planMonthLoad<T>(entry: MonthCacheEntry<T> | undefined, now: number, ttlMs = MONTH_CACHE_TTL_MS): MonthLoadPlan {
  if (!entry) return 'fetch';
  if (!entry.settled || now - entry.fetchedAt > ttlMs) return 'revalidate';
  return 'fresh';
}

/** A small LRU: the least recently read or written month is dropped first. */
export class MonthCache<T> {
  private readonly entries = new Map<string, MonthCacheEntry<T>>();

  constructor(private readonly capacity = MONTH_CACHE_CAPACITY) {}

  get(key: string): MonthCacheEntry<T> | undefined {
    const entry = this.entries.get(key);
    if (entry) {
      this.entries.delete(key);
      this.entries.set(key, entry);
    }
    return entry;
  }

  /** Read without touching the LRU order (render-time reads). */
  peek(key: string): MonthCacheEntry<T> | undefined {
    return this.entries.get(key);
  }

  set(key: string, entry: MonthCacheEntry<T>): void {
    this.entries.delete(key);
    this.entries.set(key, entry);
    while (this.entries.size > this.capacity) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}
