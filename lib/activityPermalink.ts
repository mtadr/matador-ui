/**
 * Activity's trade permalinks. The short one, `/activity?id=<positionId>`, is
 * what links hand out (the Signals detail page, for every trade it shows):
 * Activity looks the trade up and rewrites it to the full form,
 * `/activity?date=<day>&account=<acct>&trade=<id>&replay=…`, which opens that day
 * on that account with the trade's replay up (lib/replayPermalink). The full
 * form without `replay` still opens the trade's detail dialog.
 */

import { DEFAULT_REPLAY_INTERVAL, formatReplayAt, withReplayParams } from '@/lib/replayPermalink';

export const TRADE_PARAM = 'trade';
export const ACCOUNT_PARAM = 'account';
/** The short permalink's trade id: `/activity?id=<positionId>`. */
export const ID_PARAM = 'id';

export function localDayKey(at: string | Date | null | undefined): string {
  if (at == null || at === '') return '';
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function activityTradeHref(positionId: number): string | null {
  if (!Number.isSafeInteger(positionId) || positionId <= 0) return null;
  return `/activity?${ID_PARAM}=${positionId}`;
}

const etClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Minutes after ET midnight of an instant, or null when it does not parse. */
export function etMinutesOf(at: string | Date | null | undefined): number | null {
  if (at == null || at === '') return null;
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return null;
  const parts = etClock.formatToParts(date);
  const num = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? NaN);
  const minutes = num('hour') * 60 + num('minute');
  return Number.isFinite(minutes) ? minutes : null;
}

export interface TradeRef {
  positionId: number;
  accountNumber: string | null;
  /** The underlying, e.g. "QQQ" — the replay's chart. */
  underlying: string;
  /** The traded instrument (OCC for an option) — narrows the replay's tape. */
  symbol: string;
  /** The entry fill: picks the day and where the playhead parks. */
  openedAt: string | null;
}

/**
 * Where a trade id resolves to: its Activity day and account, with the replay
 * on its underlying, narrowed to its contract and parked one minute past the
 * entry so the entry fill is already on the chart. `trade` stays in the URL:
 * it switches the account and widens the Live/Paper filter to find the row.
 */
export function tradeReplayHref(trade: TradeRef): string | null {
  const day = localDayKey(trade.openedAt);
  const entry = etMinutesOf(trade.openedAt);
  if (!day || entry === null || trade.positionId <= 0 || !trade.underlying) return null;
  const params = new URLSearchParams();
  if (trade.accountNumber) params.set(ACCOUNT_PARAM, trade.accountNumber);
  params.set(TRADE_PARAM, String(trade.positionId));
  const scope = { symbol: trade.underlying.toUpperCase(), contract: trade.symbol !== trade.underlying ? trade.symbol : undefined };
  const at = formatReplayAt(Math.min(entry + 1, 24 * 60 - 1));
  return `/activity?date=${day}&${withReplayParams(params, scope, { interval: DEFAULT_REPLAY_INTERVAL, at }).toString()}`;
}

export interface DayContractRef {
  /** 'YYYY-MM-DD' — the calendar day the row sits under. */
  day: string;
  /** The account the fills are in; Activity switches to it (useTradePermalink). */
  accountNumber: string | null;
  underlying: string;
  /** The traded instrument (OCC for an option). */
  symbol: string;
  /** The first entry fill that day, to park the playhead one minute after it. */
  openedAt: string | null;
}

/**
 * Activity's replay of one contract on one day, on its account:
 * `/activity?date=<day>&account=<acct>&replay=<SYM>&contract=<occ>&at=<hh:mm>`.
 * Null without a day or an underlying.
 */
export function dayContractReplayHref(ref: DayContractRef): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ref.day) || !ref.underlying) return null;
  const params = new URLSearchParams();
  if (ref.accountNumber) params.set(ACCOUNT_PARAM, ref.accountNumber);
  const scope = { symbol: ref.underlying.toUpperCase(), contract: ref.symbol !== ref.underlying ? ref.symbol : undefined };
  const entry = etMinutesOf(ref.openedAt);
  const at = entry === null ? null : formatReplayAt(Math.min(entry + 1, 24 * 60 - 1));
  return `/activity?date=${ref.day}&${withReplayParams(params, scope, { interval: DEFAULT_REPLAY_INTERVAL, at }).toString()}`;
}

/** The trade id a permalink asks for, or null when absent or malformed. */
export function parseTradeParam(raw: string | null): number | null {
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
