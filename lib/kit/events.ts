/**
 * The dashboard's Events panel: made-up economic reports and earnings dates.
 * They follow today's date, so the panel is never empty. None of it is real:
 * no company here has said it reports on these days.
 */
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

type Reporter = [symbol: string, name: string, time: 'bmo' | 'amc', eps: number, marketCap: number];

/** Who reports on which trading day of the week. Names and sizes are rough; the dates and estimates are invented. */
const REPORTERS: Reporter[][] = [
  [['AMD', 'Advanced Micro Devices', 'amc', 0.92, 230e9]],
  [['MSFT', 'Microsoft', 'amc', 3.1, 3200e9], ['TSLA', 'Tesla', 'amc', 0.58, 1050e9]],
  [['META', 'Meta Platforms', 'amc', 5.4, 1450e9]],
  [['AAPL', 'Apple', 'amc', 1.62, 3600e9]],
  [['NVDA', 'NVIDIA', 'bmo', 0.81, 3700e9]],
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

/** This week. `held` marks the companies the sample accounts own. */
export function earningsCalendar(held: Set<string>, now = Date.now()): EarningsCalendarDay[] {
  const week = weekFrom(mondayOf(todayKey(now)));
  return week.map(({ date, index }) => {
    const data = REPORTERS[index].map(([symbol, name, time, epsEstimated, marketCap]): EarningsEvent => ({
      symbol, name, date, time, eps: null, epsEstimated, revenue: null, revenueEstimated: null,
      updatedFromDate: date, fiscalDateEnding: date, marketCap, key: true, ...(held.has(symbol) ? { focus: 'held' as const } : {}),
    }));
    return { date, data, count: data.length, isCached: false };
  });
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The short list on top of the panel, taken from the two calendars so all three agree. */
export function upcomingEvents(now = Date.now()) {
  const today = todayKey(now);
  const reports = economicCalendar(now).flatMap((d) => d.data).filter((e) => e.impact === 'High' && e.date.slice(0, 10) >= today);
  const tonight = earningsCalendar(new Set(), now).find((d) => d.date === today)?.data.filter((e) => e.time === 'amc') ?? [];
  return {
    run_date: today,
    briefing: {
      upcoming_events: reports.slice(0, 4).map((e) => `${DAY_NAMES[weekday(e.date.slice(0, 10))]} ${e.date.slice(11, 16)} ET: ${e.event}`),
      earnings_tonight_risk: tonight.map((e) => e.symbol),
    },
  };
}

/** Before the open, after the close, or during the day. */
export function earningsSession(time: string | null | undefined): EarningsSession | null {
  const code = time?.toUpperCase();
  return code === 'BMO' || code === 'AMC' || code === 'DMH' ? code : null;
}
