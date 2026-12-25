/**
 * What is coming up besides economic reports and earnings: Fed speakers, bond
 * auctions, options expirations, company conferences, market holidays. Each
 * follows its usual place in the calendar, with a line on why traders watch it. The kit does not look anything up,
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
  [1, 1, 'CES in Las Vegas — chip and AI launches; NVDA, AMD and INTC often move on the keynotes.'],
  [1, 2, 'J.P. Morgan Healthcare Conference — drug makers update their outlooks and announce deals; watch LLY.'],
  [1, 3, 'World Economic Forum in Davos — a steady run of policy and trade headlines.'],
  [3, 1, 'Mobile World Congress in Barcelona — phone and network launches; watch QCOM.'],
  [3, 3, 'NVIDIA GTC — the AI chip roadmap; sets the tone for NVDA, AMD, AVGO and DELL.'],
  [5, 3, 'Google I/O — AI and search announcements; watch GOOGL.'],
  [6, 1, 'Computex in Taipei — PC and server chip launches; watch NVDA, AMD and INTC.'],
  [6, 2, 'Apple WWDC — software and AI preview; AAPL often sells the news.'],
  [8, 3, 'Jackson Hole central bank symposium — the Fed Chair\'s speech can reset rate expectations.'],
  [9, 2, 'Apple fall event — new iPhones and prices; watch AAPL and QCOM.'],
  [9, 3, 'Meta Connect — headsets and AI products; watch META.'],
  [10, 2, 'IMF and World Bank annual meetings — new global growth forecasts.'],
];

function monthDates(year: number, month: number): MarketDate[] {
  const nextMonth = month === 12 ? [year + 1, 1] : [year, month + 1];
  const quarterEnd = month % 3 === 0;
  const expiration = orDayBefore(nthDay(year, month, 5, 3));
  const monthEnd = orDayBefore(addDays(`${nextMonth[0]}-${pad(nextMonth[1])}-01`, -1));
  const dates: MarketDate[] = [
    { day: orDayAfter(nthDay(year, month, 2, 1)), text: 'Two regional Fed presidents speak — listen for any shift on the timing of rate cuts.' },
    { day: orDayAfter(nthDay(year, month, 3, 2)), text: '10-year Treasury auction, results at 1:00 PM ET — weak demand lifts yields and weighs on growth stocks.' },
    { day: orDayAfter(nthDay(year, month, 4, 2)), text: '30-year Treasury auction, results at 1:00 PM ET — the long end sets the tone for banks and housing.' },
    { day: orDayAfter(nthDay(year, month, 4, 3)), text: 'Fed policy panel on rates — watch the 2-year yield for the reaction.' },
    { day: orDayBefore(addDays(nthDay(nextMonth[0], nextMonth[1], 5, 3), -30)), text: 'VIX options and futures expire at the open — volatility can jump around the settlement.' },
    { day: expiration, text: quarterEnd ? 'Quarterly options and futures expiration, and the S&P 500 rebalances at the close — very heavy volume in the last hour.' : 'Monthly options expiration — prices can stick to big strikes, then move more freely on Monday.' },
    { day: monthEnd, text: 'China manufacturing PMI overnight — the first signal on whether factories are growing or shrinking; watch CAT and NKE.' },
    { day: orDayAfter(nthDay(year, month, 1, 4)), text: '2-year Treasury auction, results at 1:00 PM ET — a read on where traders see Fed policy.' },
    { day: monthEnd, text: month === 12 ? 'Last trading day of the year — funds rebalance into the close and tax selling ends.' : quarterEnd ? 'Quarter-end fund rebalancing into the close — large orders with little news behind them.' : 'Month-end fund rebalancing into the close.' },
    { day: nthDay(year, month, 0, 1), text: 'OPEC+ meets on oil output — crude reacts at the Sunday night open; watch XOM and CVX.' },
  ];
  if (month % 3 === 1) dates.push({ day: `${year}-${pad(month)}-02`, text: 'Tesla reports quarterly deliveries — the first hard number for the quarter; TSLA often gaps on it.' });
  if (month === 5) dates.push({ day: nthDay(year, 5, 6, 1), text: 'Berkshire Hathaway annual meeting — comments on cash, banks and insurance.' });
  if (month === 6) dates.push({ day: orDayBefore(nthDay(year, 6, 5, 4)), text: 'Russell index changes take effect at the close — one of the heaviest volume days of the year for small caps.' });
  if (month === 11) dates.push({ day: addDays(nthDay(year, 11, 4, 4), 4), text: 'AWS re:Invent — cloud and AI launches; watch AMZN.', allWeek: true });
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
    if (holiday?.type === 'closed') {
      dates.push({ day, text: `US markets closed for ${holiday.name}.` }, { day: orDayAfter(day), text: 'Full session resumes.' });
    } else if (holiday) {
      dates.push({ day, text: `US markets close early at 1:00 PM ET (${holiday.name}). Expect thin volume.` });
    }
  }
  return dates.filter((d) => d.day >= from && d.day <= last).sort((a, b) => a.day.localeCompare(b.day));
}

/** Open questions with no date. One shows at a time, a new one each month. */
const OVERHANGS = [
  'chip export rules. A tighter rule would weigh on NVDA, AMD, INTC and the rest of the chip group; a looser one would lift them.',
  'tariff talks. New tariffs would hit importers and heavy industry first — watch NKE, GM, CAT and BA.',
  'drug pricing policy. Price limits would weigh on LLY and the large drug makers.',
  'government funding talks. A shutdown would delay economic reports and defense orders — watch LMT and BA.',
];

export const overhang = (day: string): string => `ONGOING OVERHANG: ${OVERHANGS[Number(day.slice(5, 7)) % OVERHANGS.length]}`;
