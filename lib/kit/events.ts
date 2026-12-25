/**
 * The dashboard's Events panel: made-up economic reports and earnings dates.
 * They follow today's date, so the panel is never empty. None of it is real:
 * no company here has said it reports on these days.
 */
import { COMPANIES_BY_WEEKDAY } from '@/lib/kit/companies';
import { marketDates, overhang } from '@/lib/kit/market-dates';
import { addDays, etTime, isTradingDay, todayKey, weekday } from '@/lib/kit/clock';
import type { EarningsCalendarDay, EarningsEvent, EarningsSession } from '@/types/earnings-events';
import type { EconomicCalendarDay, EconomicEvent } from '@/types/economic-events';

type Report = [time: string, name: string, impact: 'High' | 'Medium', previous: number | null, estimate: number | null];

/** Two weeks of reports by weekday, Monday first. */
const REPORTS: Report[][][] = [
  [
    [['10:00', 'New Home Sales', 'Medium', 664, 671], ['10:30', 'Dallas Fed Manufacturing Index', 'Medium', -4.1, -3.2]],
    [['08:30', 'Durable Goods Orders m/m', 'Medium', 0.4, 0.2], ['09:00', 'Housing Price Index m/m', 'Medium', 0.2, 0.3], ['10:00', 'Consumer Confidence', 'High', 98.4, 99.1]],
    [['08:30', 'Prelim GDP q/q', 'High', 2.1, 2.2], ['08:30', 'Prelim GDP Price Index q/q', 'Medium', 2.4, 2.4], ['14:00', 'FOMC Meeting Minutes', 'High', null, null]],
    [['08:30', 'Initial Jobless Claims', 'Medium', 221, 224], ['10:00', 'Pending Home Sales m/m', 'Medium', 0.8, 0.5]],
    [['08:30', 'Core PCE Price Index m/m', 'High', 0.2, 0.2], ['08:30', 'Personal Spending m/m', 'Medium', 0.4, 0.3], ['10:00', 'Consumer Sentiment', 'Medium', 71.3, 70.8]],
  ],
  [
    [['09:45', 'Final Manufacturing PMI', 'Medium', 50.8, 50.9], ['10:00', 'ISM Manufacturing PMI', 'High', 49.2, 49.6]],
    [['10:00', 'JOLTS Job Openings', 'High', 7.6, 7.5], ['10:00', 'Factory Orders m/m', 'Medium', 0.3, 0.4]],
    [['08:15', 'ADP Employment Change', 'High', 98, 110], ['10:00', 'ISM Services PMI', 'High', 52.1, 52.4], ['10:30', 'Crude Oil Inventories', 'Medium', -1.8, -0.9]],
    [['08:30', 'Initial Jobless Claims', 'Medium', 224, 223], ['08:30', 'Trade Balance', 'Medium', -71.2, -70.4]],
    [['08:30', 'Nonfarm Payrolls', 'High', 142, 135], ['08:30', 'Unemployment Rate', 'High', 4.2, 4.2], ['08:30', 'Average Hourly Earnings m/m', 'High', 0.3, 0.3]],
  ],
];

/** Why the big reports matter, for the upcoming list. */
const WHY: Record<string, string> = {
  'Consumer Confidence': 'a read on how willing households are to spend',
  'Prelim GDP q/q': 'shows whether growth is holding up',
  'FOMC Meeting Minutes': 'how split the Fed is on the next move',
  'Core PCE Price Index m/m': 'the inflation number the Fed watches most',
  'ISM Manufacturing PMI': 'below 50 means factories are shrinking',
  'JOLTS Job Openings': 'fewer openings point to a cooling job market',
  'ADP Employment Change': 'an early hint for the jobs report',
  'ISM Services PMI': 'covers the largest part of the economy',
  'Nonfarm Payrolls': 'the biggest report of the month; SPY and QQQ often gap on it',
};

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

/** What the Economic events card gets. As in the real calendar, next week appears on the weekend, and times are sent in UTC. */
export function publishedReports(now = Date.now()): EconomicCalendarDay[] {
  const today = todayKey(now);
  const isWeekend = weekday(today) % 6 === 0;
  const nextWeek = addDays(mondayOf(today), 7);
  return economicCalendar(now).filter((d) => isWeekend || d.date < nextWeek).map((d) => ({
    ...d, data: d.data.map((e) => ({ ...e, date: new Date(etTime(e.date.slice(0, 10), e.date.slice(11))).toISOString() })),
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
/** How far ahead the list looks, how many days it shows, and how many of them may carry economic reports. */
const DAYS_AHEAD = 21;
const DAY_LINES = 9;
const REPORT_DAYS = 3;

/** Before this many dated lines comes the open question with no date. */
const OVERHANG_AT = 5;

const clockTime = (time: string): string => `${Number(time.slice(0, 2)) % 12 || 12}:${time.slice(3, 5)} ${time < '12:00' ? 'AM' : 'PM'} ET`;

/** The big reports of a day as one sentence each: "Consumer Confidence at 10:00 AM ET — why it matters." */
const reportText = (e: EconomicEvent): string => `${e.event} at ${clockTime(e.date.slice(11, 16))}${WHY[e.event] ? ` — ${WHY[e.event]}` : ''}.`;

/** The list on top of the panel, written like a desk briefing: a line per day with what happens and why it matters. */
export function upcomingEvents(now = Date.now()) {
  const today = todayKey(now);
  const week = mondayOf(today);
  const lines = new Map<string, { day: string; texts: string[] }>();
  const add = (label: string, day: string, text: string) => {
    const line = lines.get(label) ?? { day, texts: [] };
    line.texts.push(text);
    lines.set(label, line);
  };
  const dayLabel = (day: string) => (day === today ? `TODAY ${monthDay(day)}` : `${monthDay(day)} (${DAY_NAMES[weekday(day)]})`);

  for (const d of marketDates(week, DAYS_AHEAD + 7)) {
    if (d.allWeek) add(d.day === week ? 'THIS WEEK' : `Week of ${monthDay(d.day)}`, d.day, d.text);
    else if (d.day >= today) add(dayLabel(d.day), d.day, d.text);
  }
  const bigDays = economicCalendar(now).filter((d) => d.date >= today && d.data.some((e) => e.impact === 'High')).slice(0, REPORT_DAYS);
  for (const { date, data } of bigDays) for (const e of data) if (e.impact === 'High' && WHY[e.event]) add(dayLabel(date), date, reportText(e));

  const dated = [...lines].sort(([, a], [, b]) => a.day.localeCompare(b.day)).slice(0, DAY_LINES).map(([label, { texts }]) => `${label}: ${texts.join(' ')}`);
  const tonight = earningsCalendar(new Set(), now).find((d) => d.date === today)?.data.filter((e) => e.time === 'amc' && e.key) ?? [];
  return {
    run_date: today,
    briefing: {
      upcoming_events: [...dated.slice(0, OVERHANG_AT), overhang(today), ...dated.slice(OVERHANG_AT)],
      earnings_tonight_risk: tonight.map((e) => e.symbol),
    },
  };
}

/** Before the open, after the close, or during the day. */
export function earningsSession(time: string | null | undefined): EarningsSession | null {
  const code = time?.toUpperCase();
  return code === 'BMO' || code === 'AMC' || code === 'DMH' ? code : null;
}
