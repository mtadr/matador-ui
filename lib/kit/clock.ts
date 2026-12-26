import { fromZonedTime } from 'date-fns-tz';
import { etDateKey, isInEtSession } from '@/lib/chart-window';
import { getAllMarketHolidays, getMarketHoliday, isMarketClosed } from '@/lib/marketHours';

const ET = 'America/New_York';
export const MINUTE = 60_000;
export const DAY = 86_400_000;

/** Days are plain `YYYY-MM-DD` keys in New York time. */
export const todayKey = (now = Date.now()): string => etDateKey(now);

const noons = new Map<string, number>();

/** The moment a New York clock reads `time` on `day`. */
export function etTime(day: string, time: string): number {
  // The clocks change at 2:00 in the morning. After that, one lookup serves the whole day.
  if (time < '03:00') return fromZonedTime(`${day}T${time.length === 5 ? `${time}:00` : time}`, ET).getTime();
  let noon = noons.get(day);
  if (noon === undefined) noons.set(day, (noon = fromZonedTime(`${day}T12:00:00`, ET).getTime()));
  const [hours, minutes, seconds = 0] = time.split(':').map(Number);
  return noon + ((hours - 12) * 60 + minutes) * MINUTE + seconds * 1000;
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

export const weekday = (day: string): number => new Date(`${day}T12:00:00Z`).getUTCDay();

const tradingDays = new Map<string, boolean>();

export function isTradingDay(day: string): boolean {
  let open = tradingDays.get(day);
  if (open === undefined) {
    const wd = weekday(day);
    tradingDays.set(day, (open = wd !== 0 && wd !== 6 && !isMarketClosed(day)));
  }
  return open;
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

const daySlots = new Map<number, { start: number; index: number }>();

// The New York midnight of each day seen, with its place in the count of trading days.
const dayStarts = new Map<string, { start: number; index: number }>();

function dayStart(day: string) {
  let known = dayStarts.get(day);
  if (!known) {
    // 2024-01-01 was a Monday.
    const n = daysBetween('2024-01-01', day);
    const weekdays = Math.floor(n / 7) * 5 + Math.min(n - Math.floor(n / 7) * 7, 4);
    const holidays = getAllMarketHolidays().filter((h) => h.type === 'closed' && h.date <= day && weekday(h.date) % 6 !== 0);
    known = { start: etTime(day, '00:00'), index: weekdays - holidays.length };
    dayStarts.set(day, known);
  }
  return known;
}

/**
 * A clock that runs only while the sample market trades, so prices do not
 * jump over nights and weekends. One trading day is one `DAY`; the regular
 * session (9:30 to 4:00) takes 80% of it. `ms` must fall in a session.
 */
export function marketTime(ms: number): number {
  const slot = Math.floor(ms / (5 * MINUTE));
  let day = daySlots.get(slot);
  if (!day) daySlots.set(slot, (day = dayStart(etDateKey(ms))));
  const { start, index } = day;
  const hour = (ms - start) / (60 * MINUTE);
  if (hour < 9.5) return (index + ((hour - 4) / 5.5) * 0.1) * DAY;
  if (hour < 16) return (index + 0.1 + ((hour - 9.5) / 6.5) * 0.8) * DAY;
  return (index + 0.9 + ((hour - 16) / 4) * 0.1) * DAY;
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

/** When the closing bell rings on `day`: 4:00 pm, or 1:00 pm on a half day. */
export const closingBell = (day: string): number => etTime(day, getMarketHoliday(day) ? '13:00' : '16:00');

/** When day trades that are still open get closed: two minutes before the bell. */
export const marketCloseTime = (day: string): number => closingBell(day) - 2 * MINUTE;
