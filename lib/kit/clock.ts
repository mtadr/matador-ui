import { fromZonedTime } from 'date-fns-tz';
import { etDateKey, isInEtSession } from '@/lib/chart-window';
import { getMarketHoliday, isMarketClosed } from '@/lib/marketHours';

const ET = 'America/New_York';
export const MINUTE = 60_000;
export const DAY = 86_400_000;

/** Days are plain `YYYY-MM-DD` keys in New York time. */
export const todayKey = (now = Date.now()): string => etDateKey(now);

/** The moment a New York clock reads `time` on `day`. */
export function etTime(day: string, time: string): number {
  return fromZonedTime(`${day}T${time.length === 5 ? `${time}:00` : time}`, ET).getTime();
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

export const weekday = (day: string): number => new Date(`${day}T12:00:00Z`).getUTCDay();

export function isTradingDay(day: string): boolean {
  const wd = weekday(day);
  return wd !== 0 && wd !== 6 && !isMarketClosed(day);
}

/** The last `count` trading days before `day`, oldest first. */
export function tradingDaysBefore(day: string, count: number): string[] {
  const days: string[] = [];
  for (let d = addDays(day, -1); days.length < count; d = addDays(d, -1)) if (isTradingDay(d)) days.unshift(d);
  return days;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY);
}

// Sessions start and end on the hour, so one answer serves each five minutes.
const sessionCache = new Map<number, boolean>();

export function inSession(ms: number): boolean {
  const slot = Math.floor(ms / (5 * MINUTE));
  const known = sessionCache.get(slot);
  if (known !== undefined) return known;
  const day = etDateKey(ms);
  const open = isTradingDay(day) && isInEtSession(ms, day);
  sessionCache.set(slot, open);
  return open;
}

/** Now while the sample market trades (04:00 to 20:00 on trading days), else the end of its last session. */
export function lastSessionMoment(ms: number): number {
  if (inSession(ms)) return ms;
  let day = etDateKey(ms);
  while (!isTradingDay(day) || etTime(day, '20:00') > ms) day = addDays(day, -1);
  return etTime(day, '20:00') - 1;
}

/** Today's session, as the market calendar states it. */
export function sessionToday(now = Date.now()) {
  const date = todayKey(now);
  const holiday = getMarketHoliday(date);
  const wd = weekday(date);
  if (wd === 0 || wd === 6) return { date, status: 'weekend', closeTime: null, holiday: null };
  if (holiday?.type === 'closed') return { date, status: 'holiday', closeTime: null, holiday: { name: holiday.name } };
  if (holiday) return { date, status: 'early-close', closeTime: '13:00', holiday: { name: holiday.name } };
  return { date, status: 'regular', closeTime: '16:00', holiday: null };
}
