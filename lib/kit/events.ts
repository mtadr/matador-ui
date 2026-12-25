/**
 * The dashboard's Events panel: made-up economic reports and earnings dates.
 * They follow today's date, so the panel is never empty. None of it is real:
 * no company here has said it reports on these days.
 */
import { COMPANIES_BY_WEEKDAY } from '@/lib/kit/companies';
import { marketDates } from '@/lib/kit/market-dates';
import { addDays, isTradingDay, todayKey, weekday } from '@/lib/kit/clock';
import type { EarningsCalendarDay, EarningsEvent, EarningsSession } from '@/types/earnings-events';
import type { EconomicCalendarDay, EconomicEvent } from '@/types/economic-events';

type Report = [time: string, name: string, impact: 'High' | 'Medium', previous: number | null, estimate: number | null];

/** Two weeks of reports by weekday, Monday first. */
const REPORTS: Report[][][] = [
  [
    [['10:00', 'New Home Sales', 'Medium', 664, 671]],
    [['08:30', 'Durable Goods Orders', 'Medium', 0.4, 0.2], ['10:00', 'Consumer Confidence', 'High', 98.4, 99.1]],
    [['08:30', 'GDP Growth Rate', 'High', 2.1, 2.2], ['14:00', 'FOMC Minutes', 'High', null, null]],
    [['08:30', 'Initial Jobless Claims', 'Medium', 221, 224]],
    [['08:30', 'Core PCE Price Index', 'High', 0.2, 0.2], ['10:00', 'Consumer Sentiment', 'Medium', 71.3, 70.8]],
  ],
  [
    [['10:00', 'ISM Manufacturing PMI', 'High', 49.2, 49.6]],
    [['10:00', 'JOLTS Job Openings', 'Medium', 7.6, 7.5]],
    [['08:30', 'Inflation Rate (CPI)', 'High', 2.6, 2.6], ['14:00', 'Fed Interest Rate Decision', 'High', 3.75, 3.75]],
    [['08:30', 'Initial Jobless Claims', 'Medium', 224, 223], ['08:30', 'Producer Price Index', 'Medium', 0.1, 0.2]],
    [['08:30', 'Nonfarm Payrolls', 'High', 142, 135], ['08:30', 'Unemployment Rate', 'High', 4.2, 4.2]],
  ],
];

const mondayOf = (day: string): string => addDays(day, -((weekday(day) + 6) % 7));

/** The trading days of a week, by weekday (0 is Monday). */
function weekFrom(monday: string): Array<{ date: string; index: number }> {
  return [0, 1, 2, 3, 4].map((index) => ({ date: addDays(monday, index), index })).filter(({ date }) => isTradingDay(date));
}

const economicEvent = (date: string, [time, event, impact, previous, estimate]: Report): EconomicEvent => ({
  date: `${date}T${time}:00`, country: 'US', event, currency: 'USD', previous, estimate, actual: null, change: null,
  impact, changePercentage: 0, showHistorical: false,
});

/** This week and next. */
export function economicCalendar(now = Date.now()): EconomicCalendarDay[] {
  const monday = mondayOf(todayKey(now));
  return REPORTS.flatMap((week, w) => weekFrom(addDays(monday, w * 7)).map(({ date, index }) => {
    const data = week[index].map((r) => economicEvent(date, r));
    return { date, data, count: data.length, isCached: false };
  }));
}

/** This week, or next week once this one has no trading days left. `held` marks the companies the sample accounts own. */
export function earningsCalendar(held: Set<string>, now = Date.now()): EarningsCalendarDay[] {
  const today = todayKey(now);
  const thisWeek = weekFrom(mondayOf(today));
  const week = thisWeek.some(({ date }) => date >= today) ? thisWeek : weekFrom(addDays(mondayOf(today), 7));
  return week.map(({ date, index }) => {
    const data = COMPANIES_BY_WEEKDAY[index].map(({ symbol, name, time, eps, capB }): EarningsEvent => ({
      symbol, name, date, time, eps: null, epsEstimated: eps, revenue: null, revenueEstimated: null,
      updatedFromDate: date, fiscalDateEnding: date, marketCap: capB * 1e9, key: capB >= 50, ...(held.has(symbol) ? { focus: 'held' as const } : {}),
    })).sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0));
    return { date, data, count: data.length, isCached: false };
  });
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const monthDay = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const shortDate = (day: string): string => `${DAY_NAMES[weekday(day)]} ${monthDay(day)}`;

/** How far ahead the list looks, and how many of its lines may be economic reports. */
const DAYS_AHEAD = 21;
const REPORT_LINES = 3;
const EVENT_LINES = 9;

/** The list on top of the panel: market dates and conferences, with the biggest economic reports among them. */
export function upcomingEvents(now = Date.now()) {
  const today = todayKey(now);
  const week = mondayOf(today);
  const reports = economicCalendar(now).flatMap((d) => d.data).filter((e) => e.impact === 'High' && e.date.slice(0, 10) >= today)
    .slice(0, REPORT_LINES).map((e) => ({ day: e.date.slice(0, 10), line: `${shortDate(e.date.slice(0, 10))}: ${e.event} at ${e.date.slice(11, 16)} ET` }));
  const others = marketDates(week, DAYS_AHEAD + 7).filter((d) => d.allWeek || d.day >= today).slice(0, EVENT_LINES)
    .map((d) => ({ day: d.day, line: `${d.allWeek ? (d.day === week ? 'This week' : `Week of ${monthDay(d.day)}`) : shortDate(d.day)}: ${d.text}` }));
  const tonight = earningsCalendar(new Set(), now).find((d) => d.date === today)?.data.filter((e) => e.time === 'amc' && e.key) ?? [];
  return {
    run_date: today,
    briefing: {
      upcoming_events: [...others, ...reports].sort((a, b) => a.day.localeCompare(b.day)).map((e) => e.line),
      earnings_tonight_risk: tonight.map((e) => e.symbol),
    },
  };
}

/** Before the open, after the close, or during the day. */
export function earningsSession(time: string | null | undefined): EarningsSession | null {
  const code = time?.toUpperCase();
  return code === 'BMO' || code === 'AMC' || code === 'DMH' ? code : null;
}
