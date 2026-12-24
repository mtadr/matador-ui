import { isMarketClosed } from '@/lib/marketHours';

/**
 * True when the market trades on `dateKey`: a weekday that the holiday table
 * doesn't mark fully closed. Early-close days count as sessions.
 */
export function isTradingDay(dateKey: string): boolean {
  // Noon UTC keeps the weekday lookup away from any DST boundary.
  const d = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  const weekday = d.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  return !isMarketClosed(dateKey);
}

/** The last trading day before `dateKey`, or null when two weeks hold none. */
function priorTradingDay(dateKey: string): string | null {
  const day = new Date(`${dateKey}T12:00:00Z`);
  for (let i = 0; i < 14; i++) {
    day.setUTCDate(day.getUTCDate() - 1);
    const key = day.toISOString().slice(0, 10);
    if (isTradingDay(key)) return key;
  }
  return null;
}

/**
 * The most recent trading day on or before `dateKey`: the day itself when it
 * trades, else the last session before it (Friday for a weekend, the day
 * before a holiday). Falls back to `dateKey` if the calendar has no session
 * in the two weeks before it, which a real calendar never does.
 */
export function lastSessionOnOrBefore(dateKey: string): string {
  if (isTradingDay(dateKey)) return dateKey;
  return priorTradingDay(dateKey) ?? dateKey;
}
