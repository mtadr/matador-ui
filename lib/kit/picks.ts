/**
 * The ranked names in the morning briefing. The companies are real. Every
 * score, figure and line about them is made up or read from the sample prices.
 */
import type { WatchlistEntry } from '@/app/research/research-types';
import { etTime, tradingDaysBefore, weekday } from '@/lib/kit/clock';
import { COMPANIES_BY_WEEKDAY, type Company } from '@/lib/kit/companies';
import { stockPrice } from '@/lib/kit/market';
import { hash01, seedOf } from '@/lib/kit/random';

const REPORTING = 2;
const MOVING = 4;

const oneDecimal = (n: number): number => Math.round(n * 10) / 10;
const dollars = (n: number): string => `$${n.toFixed(2)}`;

/** What each name's story is about, and what could break it. */
const STORIES: Array<{ catalyst: string; why: string; points: [string, string]; risk: string }> = [
  { catalyst: 'Trend and volume', why: 'More shares than usual changed hands on the move.', points: ['The move held into the close.', 'Other names in the group moved the same way.'], risk: 'A weak open would put the last move in doubt.' },
  { catalyst: 'Move against its group', why: 'The rest of its group stood still, so the move is its own.', points: ['It has led its group for several sessions.', 'The next round price is close.'], risk: 'Moves without the group often fade by midday.' },
  { catalyst: 'Range break', why: 'It left a price range that held for several days.', points: ['The old edge of the range is the level to watch.', 'Volume picked up at the break.'], risk: 'A move back into the range cancels the idea.' },
  { catalyst: 'Follow-through', why: 'The day before pointed the same way.', points: ['Two sessions in a row in one direction.', 'Option prices are near their usual level.'], risk: 'Late entries carry the most risk after two strong days.' },
];

function pick(company: Company, day: string, reports: boolean, rank: number): WatchlistEntry {
  const { symbol, name, vol } = company;
  const [before, last] = tradingDaysBefore(day, 2).map((d) => stockPrice(symbol, etTime(d, '16:00')));
  const move = (last / before - 1) * 100;
  const roll = (n: number) => hash01(seedOf(`${symbol}${day}`), n);
  const up = move >= 0;
  const story = STORIES[Math.floor(roll(1) * STORIES.length)];
  const when = company.time === 'bmo' ? 'before the open' : 'after the close';
  const closed = `${symbol} closed at ${dollars(last)}, ${up ? 'up' : 'down'} ${Math.abs(move).toFixed(1)}% on the day.`;
  const busier = (1.2 + roll(2) * 1.6).toFixed(1);
  return {
    rank, ticker: symbol, company: name,
    catalyst_type: reports ? `Earnings ${when}` : story.catalyst,
    summary: reports ? `${name} reports ${when}. ${closed} Option prices already allow for a large move.` : `${closed} ${story.why}`,
    alpha_score: oneDecimal(9.3 - (rank - 1) * 0.45 - roll(3) * 0.3),
    bias: Math.abs(move) < 0.3 ? 'Neutral' : up ? 'Bullish' : 'Bearish',
    key_points: reports ? [`The sample estimate is ${dollars(company.eps)} a share.`, 'Watch what it says about next quarter.'] : story.points,
    options_signal: `${up ? 'Calls' : 'Puts'} traded ${busier} times as often as ${up ? 'puts' : 'calls'}.`,
    risk_note: reports ? 'Option prices often fall right after a report, even when the stock moves your way.' : story.risk,
    implied_move_pct: oneDecimal(vol * 100 * Math.sqrt((reports ? 5 : 2) / 252)),
    iv_rank: Math.round(20 + roll(4) * 65),
    relative_volume: oneDecimal(0.9 + roll(5) * 1.8),
    short_interest_pct: oneDecimal(0.8 + roll(6) * 5),
    liquidity: company.capB >= 100 ? 'Tight' : 'Moderate',
    ...(reports ? { earnings_date: day, earnings_session: company.time } : {}),
  };
}

/** Two companies that report that day, then the biggest movers of the session before. */
export function picksFor(day: string): WatchlistEntry[] {
  const [before, last] = tradingDaysBefore(day, 2).map((d) => etTime(d, '16:00'));
  const moved = (c: Company) => Math.abs(stockPrice(c.symbol, last) / stockPrice(c.symbol, before) - 1);
  const reporting = [...(COMPANIES_BY_WEEKDAY[weekday(day) - 1] ?? [])].sort((a, b) => b.capB - a.capB).slice(0, REPORTING);
  const moving = COMPANIES_BY_WEEKDAY.flat().filter((c) => !reporting.includes(c)).sort((a, b) => moved(b) - moved(a)).slice(0, REPORTING + MOVING - reporting.length);
  return [...reporting, ...moving].map((c, i) => pick(c, day, i < reporting.length, i + 1));
}
