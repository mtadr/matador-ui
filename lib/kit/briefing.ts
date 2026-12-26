/**
 * The morning briefing: the dashboard's upcoming list and the page behind
 * "Open briefing". Every figure comes from the sample market's own prices, so
 * it agrees with the charts. None of it is news.
 */
import type { DailyWatchlistRow, RiskFlag } from '@/app/research/research-types';
import { addDays, etTime, isTradingDay, todayKey, tradingDaysBefore } from '@/lib/kit/clock';
import { upcomingEvents } from '@/lib/kit/events';
import { stockPrice } from '@/lib/kit/market';
import { picksFor } from '@/lib/kit/picks';

const SECTORS: Record<string, string[]> = {
  Chips: ['NVDA', 'AMD', 'AVGO', 'INTC'],
  Software: ['MSFT', 'PANW', 'CRWD', 'SHOP'],
  Banks: ['JPM', 'BAC', 'AXP'],
  Energy: ['XOM', 'CVX'],
  Retail: ['WMT', 'COST', 'TGT', 'HD'],
  Travel: ['MAR', 'ABNB', 'DAL', 'LUV'],
  Industrials: ['CAT', 'BA', 'LMT', 'MMM'],
};

const THEMES = [
  'AI spending: chip and server makers move together on any hint about data center budgets. NVDA, AMD, AVGO and DELL are the names to compare.',
  'Rate-sensitive groups: banks and home improvement react first when Treasury yields move. Watch JPM, BAC and HD around the auctions.',
  'Consumer split: discount stores and premium brands are telling different stories. Compare WMT and COST with TGT and NKE.',
];

const RISKS: RiskFlag[] = [
  { risk: 'Thin holiday and lunch-hour volume', severity: 'medium', details: 'Spreads widen when few people trade. Use limit orders and smaller size.' },
  { risk: 'Options near expiration', severity: 'high', details: 'Contracts with a few days left lose value fast and can swing on small moves. Check the date before you hold overnight.' },
  { risk: 'Several earnings on one day', severity: 'medium', details: 'Option prices often fall right after a report, even when the stock moves your way.' },
];

const signed = (pct: number): string => `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;

/** How far a symbol moved between two moments, in percent. */
const change = (symbol: string, from: number, to: number): number => (stockPrice(symbol, to) / stockPrice(symbol, from) - 1) * 100;

function sectorRotation(from: number, to: number): string {
  const moves = Object.entries(SECTORS)
    .map(([name, symbols]) => ({ name, pct: symbols.reduce((sum, s) => sum + change(s, from, to), 0) / symbols.length }))
    .sort((a, b) => b.pct - a.pct);
  const list = (rows: typeof moves) => rows.map((m) => `${m.name} (${signed(m.pct)})`).join('; ');
  return `INFLOWS: ${list(moves.filter((m) => m.pct >= 0))} OUTFLOWS: ${list(moves.filter((m) => m.pct < 0).reverse())}`;
}

const level = (price: number): string => (Math.round(price / 5) * 50).toLocaleString('en-US');

/** Older briefings are for members. */
export const FREE_RESEARCH_DAYS = 14;

/** The trading days anyone can read, newest first, and the first day past them. */
export function researchDays(now = Date.now()): { days: string[]; archive: string } {
  const today = todayKey(now);
  const free = Array.from({ length: FREE_RESEARCH_DAYS + 1 }, (_, i) => addDays(today, -i));
  return { days: free.filter(isTradingDay), archive: addDays(today, -FREE_RESEARCH_DAYS - 1) };
}

/** The moment a day's briefing was written, or null when that day has none to read. */
export function briefingTime(day: string | null, now = Date.now()): number | null {
  if (!day || day === todayKey(now)) return now;
  return researchDays(now).days.includes(day) ? etTime(day, '07:30') : null;
}

export function dailyBriefing(now = Date.now()): DailyWatchlistRow {
  const { run_date, briefing } = upcomingEvents(now);
  const days = tradingDaysBefore(todayKey(now), 6);
  const close = etTime(days[5], '16:00');
  const weekAgo = etTime(days[0], '16:00');
  const dayBefore = etTime(days[4], '16:00');
  const spy = stockPrice('SPY', close);
  const closes = days.map((d) => stockPrice('SPY', etTime(d, '16:00')));
  const spyDay = change('SPY', dayBefore, close);
  return {
    id: 1,
    run_date,
    session_id: null,
    entries: picksFor(run_date),
    created_at: new Date(Math.min(etTime(run_date, '07:30'), now)).toISOString(),
    market_context: `SPY last closed at $${spy.toFixed(2)}, ${signed(spyDay)} on the day and ${signed(change('SPY', weekAgo, close))} over five sessions. `
      + `QQQ moved ${signed(change('QQQ', dayBefore, close))} on the day. `
      + 'Traders are waiting on the reports and auctions listed below. A quiet tape can turn quickly around them, so know what is due before you open a trade.',
    briefing: {
      ...briefing,
      hot_themes: THEMES,
      risk_flags: RISKS,
      sector_rotation: sectorRotation(weekAgo, close),
      market_levels: { support: level(Math.min(...closes) * 0.995), resistance: level(Math.max(...closes) * 1.005), vix: '15.4' },
    },
  };
}
