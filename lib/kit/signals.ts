/**
 * Signals for the Flow and Automation pages. Each sample trade gets the two
 * signals that would have opened and closed it, so the numbers here agree with
 * the dashboard. Every day also has a few signals that were skipped.
 */
import type { Book, TransactionRow } from '@/lib/kit/book';
import { MINUTE, addDays, etTime, todayKey, tradingDaysBefore } from '@/lib/kit/clock';
import { latestFlowDay } from '@/lib/kit/flow';
import { stockPrice } from '@/lib/kit/market';
import { hash01, seedOf } from '@/lib/kit/random';
import { DEV, LIVE, SPREADS } from '@/lib/kit/seed';
import type { Notification } from '@/types/notification';

export type LegMode = 'paper' | 'live';

export interface SampleSignal {
  id: number;
  name: string;
  style: string;
  symbols: string[];
  /** Minutes in the price bars it reads. */
  bars: number;
  legs: Partial<Record<LegMode, { account: string; enabled: boolean }>>;
}

export const SIGNAL_STYLES = ['Range breakout', 'Pullback', 'Trend'] as const;

export const SIGNALS: SampleSignal[] = [
  { id: 1, name: 'Opening range', style: 'Range breakout', symbols: ['SPY', 'QQQ', 'AAPL'], bars: 5, legs: { paper: { account: 'PAPER-DEMO-01', enabled: true }, live: { account: LIVE, enabled: true } } },
  { id: 2, name: 'Trend rider', style: 'Trend', symbols: ['NVDA', 'AMD', 'MSFT', 'TSLA', 'META'], bars: 15, legs: { paper: { account: 'PAPER-DEMO-01', enabled: true }, live: { account: LIVE, enabled: false } } },
  { id: 3, name: 'Dip buyer', style: 'Pullback', symbols: ['SPY', 'QQQ', 'NVDA', 'AMD', 'AAPL'], bars: 10, legs: { paper: { account: DEV, enabled: true } } },
];

export interface Fill {
  account: string;
  mode: LegMode;
  action: string;
  symbol: string;
  underlying: string;
  quantity: number;
  price: number;
  at: number;
}

export interface ClosedTrade {
  /** The first signal's number; the closing signal is the next one. */
  id: number;
  open: Fill;
  close: Fill;
  /** What the trade tied up. */
  cost: number;
  pnl: number;
}

const fillOf = (t: TransactionRow): Fill => ({
  account: t['account-number'], mode: t.mode, action: t.action, symbol: t.symbol, underlying: t['underlying-symbol'],
  quantity: Number(t.quantity), price: Number(t.price), at: Date.parse(t['executed-at']),
});

/** The closed trades the book started with. A sample trade is written open first, then its close. */
export function sampleTrades(book: Book): ClosedTrade[] {
  const rows = book.transactions.slice(0, book.historyLength);
  return rows.flatMap((t, i) => {
    const next = rows[i + 1];
    if (!t.action.endsWith('Open') || !next?.action.endsWith('Close') || next.symbol !== t.symbol) return [];
    const [open, close] = [fillOf(t), fillOf(next)];
    const sign = t.action.startsWith('Sell') ? -1 : 1;
    const cost = Number(t['capital-reserve'] ?? open.price * open.quantity * 100);
    return [{ id: 10_000 + i, open, close, cost, pnl: Math.round((close.price - open.price) * sign * open.quantity * 100) }];
  });
}

const sampleSignalFor = (fill: Fill): SampleSignal | undefined => SIGNALS.find((s) => s.legs[fill.mode]?.account === fill.account && s.symbols.includes(fill.underlying));

export interface FlowStep {
  at: string;
  text: string;
}

export interface FlowSignal extends Notification {
  outcome: { tone: 'good' | 'muted'; text: string };
  /** The option order it led to, or null when it was skipped. */
  order: { symbol: string; action: string; quantity: number; price: number; account: string; mode: LegMode; pnl: number | null } | null;
  steps: FlowStep[];
  /** The signal at the other end of the same trade. */
  related: { id: number; date: string; event: 'entry' | 'exit'; action: 'buy' | 'sell'; ticker: string; created_at: string } | null;
}

const ENTRY_LINES: Record<string, [up: string, down: string]> = {
  'Range breakout': ['Broke above the opening range', 'Broke below the opening range'],
  Pullback: ['Dip held and turned up', 'Bounce faded and turned down'],
  Trend: ['Trend turned up on rising volume', 'Trend turned down on rising volume'],
};
const EXIT_LINES = { win: ['Target reached', 'Trailing stop hit after a good run'], loss: ['Stop reached', 'Move failed, out early'] };

const iso = (ms: number): string => new Date(ms).toISOString();

function base(id: number, ticker: string, at: number, up: boolean, event: 'entry' | 'exit', name: string, bars: number, live: boolean): Notification {
  const action = up === (event === 'entry') ? 'buy' : 'sell';
  return {
    id, ticker, action, event, price: Number(stockPrice(ticker, at).toFixed(2)), volume: 0, qty: 1, strategy: name, market_position: up ? 'long' : 'short',
    timenow: iso(at), interval: bars, comment: '', channel: name, channel_name: name, member_id: 1, liveorder: live, skip: false, created_at: iso(at),
    strategy_name: `${name} ${up ? 'long' : 'short'}`,
  };
}

function signalFor(trade: ClosedTrade, event: 'entry' | 'exit'): FlowSignal {
  const { open, close, pnl } = trade;
  const fill = event === 'entry' ? open : close;
  const source = sampleSignalFor(open);
  const name = source?.name ?? (open.account === SPREADS ? 'Morning breakout' : 'Pullback alerts');
  // A put, or a spread that gains when the stock falls, is the short side.
  const up = !/\d{6}P\d/.test(open.symbol) && !/put/i.test(open.symbol);
  const row = base(trade.id * 2 + (event === 'exit' ? 1 : 0), open.underlying, fill.at, up, event, name, source?.bars ?? 5, open.mode === 'live');
  const other = base(trade.id * 2 + (event === 'exit' ? 0 : 1), open.underlying, event === 'entry' ? close.at : open.at, up, event === 'entry' ? 'exit' : 'entry', name, 5, false);
  const line = event === 'entry' ? ENTRY_LINES[source?.style ?? 'Range breakout'][up ? 0 : 1] : EXIT_LINES[pnl >= 0 ? 'win' : 'loss'][trade.id % 2];
  const did = event === 'entry' ? 'Opened' : 'Closed';
  const time = (seconds: number) => iso(fill.at - seconds * 1000);
  return {
    ...row, qty: fill.quantity, comment: line,
    outcome: { tone: 'good', text: `Filled ${fill.quantity}× @ ${fill.price.toFixed(2)} on ${fill.account}` },
    order: { symbol: fill.symbol, action: fill.action, quantity: fill.quantity, price: fill.price, account: fill.account, mode: fill.mode, pnl: event === 'exit' ? pnl : null },
    steps: [
      { at: time(9), text: `Signal received on ${name}` },
      { at: time(8), text: event === 'entry' ? 'Matched a strategy and passed the entry checks' : 'Found the open trade it belongs to' },
      { at: time(7), text: `Order sent to ${fill.account}` },
      { at: time(0), text: `${did} ${fill.quantity}× at $${fill.price.toFixed(2)}` },
    ],
    related: { id: other.id, date: todayKey(Date.parse(other.created_at)), event: other.event!, action: other.action, ticker: other.ticker, created_at: other.created_at },
  };
}

export const SKIP_REASONS = [
  { rule: 'Wide spread', text: 'The option spread was too wide' },
  { rule: 'First minutes', text: 'Too soon after the open' },
  { rule: null, text: 'Its strategy was turned off' },
  { rule: 'Enough open trades', text: 'The account already had enough open trades' },
] as const;

const SKIP_TIMES = ['09:33', '10:47', '11:33', '12:21'];

function skipped(day: string): FlowSignal[] {
  const seed = seedOf(`skipped ${day}`);
  return SKIP_TIMES.map((time, i) => {
    const reason = i === 0 ? SKIP_REASONS[1] : SKIP_REASONS[[0, 2, 3][(i + Math.floor(hash01(seed, 9) * 3)) % 3]];
    const at = etTime(day, time) + Math.floor(hash01(seed, i) * 14) * MINUTE * (i === 0 ? 0 : 1);
    const source = SIGNALS[Math.floor(hash01(seed + 1, i) * SIGNALS.length)];
    const ticker = source.symbols[Math.floor(hash01(seed + 2, i) * source.symbols.length)];
    const up = hash01(seed + 3, i) < 0.55;
    return {
      ...base(1e9 + (seed % 1e6) * 10 + i, ticker, at, up, 'entry', source.name, source.bars, false),
      skip: true, comment: ENTRY_LINES[source.style][up ? 0 : 1],
      outcome: { tone: 'muted', text: `Not traded · ${reason.text}` },
      order: null, related: null,
      steps: [{ at: iso(at), text: `Signal received on ${source.name}` }, { at: iso(at + 1000), text: `Skipped: ${reason.text.toLowerCase()}` }],
    };
  });
}

/** One trading day of signals, newest first. */
export function flowSignals(book: Book, wanted: string | null, now = Date.now()): FlowSignal[] {
  const day = wanted ?? latestFlowDay(now);
  const traded = sampleTrades(book).flatMap((t) => [
    ...(todayKey(t.open.at) === day ? [signalFor(t, 'entry')] : []),
    ...(todayKey(t.close.at) === day ? [signalFor(t, 'exit')] : []),
  ]);
  return [...traded, ...skipped(day)]
    .filter((s) => Date.parse(s.created_at) <= now)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export const SIGNAL_RANGES = ['today', 'yesterday', 'mtd', '30d', '90d', 'ytd'] as const;
export type SignalRange = (typeof SIGNAL_RANGES)[number];

/** First and last day a range covers. "today" is the latest trading day. */
export function rangeDays(range: SignalRange, now = Date.now()): [from: string, to: string] {
  const latest = latestFlowDay(now);
  const today = todayKey(now);
  if (range === 'today') return [latest, latest];
  if (range === 'yesterday') return Array(2).fill(tradingDaysBefore(latest, 1)[0]) as [string, string];
  if (range === 'mtd') return [`${today.slice(0, 7)}-01`, today];
  if (range === 'ytd') return [`${today.slice(0, 4)}-01-01`, today];
  return [addDays(today, range === '30d' ? -30 : -90), today];
}

export interface LegResult {
  signals: number;
  closed: number;
  wins: number;
  pnl: number;
  /** The most money in its trades at one time. */
  deployed: number;
}

function resultOf(trades: ClosedTrade[]): LegResult {
  const deployed = Math.max(0, ...trades.map((t) => (
    trades.filter((o) => o.open.at <= t.open.at && o.close.at > t.open.at).reduce((sum, o) => sum + o.cost, 0)
  )));
  return { signals: trades.length * 2, closed: trades.length, wins: trades.filter((t) => t.pnl > 0).length, pnl: trades.reduce((sum, t) => sum + t.pnl, 0), deployed };
}

/** The Signals tab: each signal with what its paper and live sides made in the range. */
export function signalResults(book: Book, range: SignalRange, now = Date.now()) {
  const [from, to] = rangeDays(range, now);
  const trades = sampleTrades(book).filter((t) => todayKey(t.close.at) >= from && todayKey(t.close.at) <= to && t.close.at <= now);
  return book.signals.map((signal) => {
    const results = (['paper', 'live'] as const).filter((mode) => signal.legs[mode]).map((mode) => [
      mode, resultOf(trades.filter((t) => t.open.mode === mode && sampleSignalFor(t.open)?.id === signal.id)),
    ] as const);
    return { ...signal, results: Object.fromEntries(results) as Partial<Record<LegMode, LegResult>> };
  });
}

export type SignalWithResults = ReturnType<typeof signalResults>[number];
