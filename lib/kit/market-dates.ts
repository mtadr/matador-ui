/**
 * What is coming up besides economic reports and earnings: Fed speakers, bond
 * auctions, options expirations, company conferences, market holidays. Each
 * follows its usual place in the calendar. The kit does not look anything up,
 * so check a real calendar before you trade on a date.
 */
import { addDays, isTradingDay, weekday } from '@/lib/kit/clock';
import { getMarketHoliday } from '@/lib/marketHours';

export interface MarketDate {
  day: string;
  text: string;
  /** Happens some time in the week that starts on `day`. */
  allWeek?: boolean;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** The `nth` given weekday of a month: `nthDay(2026, 12, 5, 3)` is the third Friday. */
function nthDay(year: number, month: number, dow: number, nth: number): string {
  const first = `${year}-${pad(month)}-01`;
  return addDays(first, ((dow - weekday(first) + 7) % 7) + (nth - 1) * 7);
}

const orDayBefore = (day: string): string => (isTradingDay(day) ? day : orDayBefore(addDays(day, -1)));
const orDayAfter = (day: string): string => (isTradingDay(day) ? day : orDayAfter(addDays(day, 1)));

/** Conferences and yearly events, by month, in the week of the nth Monday. */
const YEARLY: Array<[month: number, nth: number, text: string]> = [
  [1, 1, 'CES in Las Vegas: chip and AI launches (NVDA, AMD, INTC)'],
  [1, 2, 'J.P. Morgan Healthcare Conference: drug maker updates (LLY)'],
  [1, 3, 'World Economic Forum in Davos'],
  [3, 1, 'Mobile World Congress in Barcelona (QCOM)'],
  [3, 3, 'NVIDIA GTC: AI chip keynote (NVDA)'],
  [5, 3, 'Google I/O developer conference (GOOGL)'],
  [6, 1, 'Computex in Taipei: chip launches (NVDA, AMD, INTC)'],
  [6, 2, 'Apple WWDC: software preview (AAPL)'],
  [8, 3, 'Jackson Hole: central bank symposium'],
  [9, 2, 'Apple fall event: new iPhones (AAPL)'],
  [9, 3, 'Meta Connect: headsets and AI (META)'],
  [10, 2, 'IMF and World Bank annual meetings'],
];

function monthDates(year: number, month: number): MarketDate[] {
  const nextMonth = month === 12 ? [year + 1, 1] : [year, month + 1];
  const quarterEnd = month % 3 === 0;
  const expiration = orDayBefore(nthDay(year, month, 5, 3));
  const monthEnd = orDayBefore(addDays(`${nextMonth[0]}-${pad(nextMonth[1])}-01`, -1));
  const dates: MarketDate[] = [
    { day: orDayAfter(nthDay(year, month, 2, 1)), text: 'Fed speakers: two regional bank presidents' },
    { day: orDayAfter(nthDay(year, month, 3, 2)), text: '10-year Treasury auction, results at 13:00 ET' },
    { day: orDayAfter(nthDay(year, month, 4, 2)), text: '30-year Treasury auction, results at 13:00 ET' },
    { day: orDayAfter(nthDay(year, month, 4, 3)), text: 'Fed speakers: policy panel on rates' },
    { day: orDayBefore(addDays(nthDay(nextMonth[0], nextMonth[1], 5, 3), -30)), text: 'VIX options and futures expire at the open' },
    { day: expiration, text: quarterEnd ? 'Quarterly options and futures expiration; S&P 500 rebalances at the close' : 'Monthly options expiration' },
    { day: orDayAfter(nthDay(year, month, 1, 4)), text: '2-year Treasury auction, results at 13:00 ET' },
    { day: monthEnd, text: month === 12 ? 'Year-end fund rebalancing into the close' : quarterEnd ? 'Quarter-end fund rebalancing into the close' : 'Month-end fund rebalancing into the close' },
    { day: nthDay(year, month, 0, 1), text: 'OPEC+ meets on oil output (XOM, CVX)' },
  ];
  if (month % 3 === 1) dates.push({ day: `${year}-${pad(month)}-02`, text: 'Tesla quarterly delivery numbers (TSLA)' });
  if (month === 5) dates.push({ day: nthDay(year, 5, 6, 1), text: 'Berkshire Hathaway annual meeting' });
  if (month === 6) dates.push({ day: orDayBefore(nthDay(year, 6, 5, 4)), text: 'Russell index changes take effect at the close' });
  if (month === 11) dates.push({ day: addDays(nthDay(year, 11, 4, 4), 4), text: 'AWS re:Invent: cloud and AI launches (AMZN)', allWeek: true });
  for (const [m, nth, text] of YEARLY) if (m === month) dates.push({ day: nthDay(year, month, 1, nth), text, allWeek: true });
  return dates;
}

/** Everything from `from` through `days` later, soonest first. */
export function marketDates(from: string, days: number): MarketDate[] {
  const last = addDays(from, days);
  const year = Number(from.slice(0, 4));
  const month = Number(from.slice(5, 7));
  const dates = [0, 1].flatMap((i) => (month + i > 12 ? monthDates(year + 1, month + i - 12) : monthDates(year, month + i)));
  for (let day = from; day <= last; day = addDays(day, 1)) {
    const holiday = getMarketHoliday(day);
    if (holiday) dates.push({ day, text: holiday.type === 'closed' ? `Markets closed: ${holiday.name}` : `Markets close early, 13:00 ET: ${holiday.name}` });
  }
  return dates.filter((d) => d.day >= from && d.day <= last).sort((a, b) => a.day.localeCompare(b.day));
}
