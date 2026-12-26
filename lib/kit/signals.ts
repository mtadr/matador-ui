/**
 * Signals for the Flow and Automation pages. Each sample trade gets the two
 * signals that would have opened and closed it, so the numbers here agree with
 * the dashboard. Every day also has a few signals that were skipped and one
 * whose order was rejected.
 */
import { capitalOf, isCredit, type Book, type TransactionRow } from '@/lib/kit/book';
import { MINUTE, addDays, etTime, marketCloseTime, todayKey, tradingDaysBefore } from '@/lib/kit/clock';
import { latestFlowDay } from '@/lib/kit/flow';
import { optionLadder, stockPrice } from '@/lib/kit/market';
import { hash01, seedOf } from '@/lib/kit/random';
import { DEV, LIVE, SPREADS } from '@/lib/kit/seed';
import { closedLog, openedLog, rejectedLog, skippedLog, type AuditRow } from '@/lib/kit/signal-audit';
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

/** Two rows of the transaction list as one trade. */
export function tradeOf(id: number, opened: TransactionRow, closed: TransactionRow, book: Book): ClosedTrade {
  const [open, close] = [fillOf(opened), fillOf(closed)];
  const sign = opened.action.startsWith('Sell') ? -1 : 1;
  const multiplier = opened['instrument-type'] === 'Equity' ? 1 : 100;
  const legs = book.legsOf(open.symbol);
  const cost = Number(opened['capital-reserve'] ?? (legs.length > 0 ? capitalOf(legs, open.price, open.quantity) : open.price * open.quantity));
  return { id, open, close, cost, pnl: Math.round((close.price - open.price) * sign * open.quantity * multiplier * 100) / 100 };
}

/** The closed trades the book started with. A sample trade is written open first, then its close. */
export function sampleTrades(book: Book): ClosedTrade[] {
  const rows = book.transactions.slice(0, book.historyLength);
  return rows.flatMap((t, i) => {
    const next = rows[i + 1];
    if (!t.action.endsWith('Open') || !next?.action.endsWith('Close') || next.symbol !== t.symbol) return [];
    return [tradeOf(10_000 + i, t, next, book)];
  });
}

export const sampleSignalFor = (fill: Fill): SampleSignal | undefined => SIGNALS.find((s) => s.legs[fill.mode]?.account === fill.account && s.symbols.includes(fill.underlying));

/** What happened to a signal, for the line at the top of its details. */
export interface SignalOutcome {
  kind: 'filled' | 'closed' | 'skipped' | 'failed';
  label: string;
  detail: string;
  tone: SignalOutcomeTone;
  reason: string | null;
}
export type SignalOutcomeTone = 'green' | 'amber' | 'blue' | 'muted' | 'red';

export interface SignalOrder {
  action: string;
  symbol: string;
  quantity: number;
  price: number;
  account: string;
  mode: LegMode;
  at: string;
  status: 'FILLED' | 'REJECTED';
  /** Why it was rejected. */
  note: string | null;
}

/** The trade a signal opened or closed, from its first fill to its last. */
export interface SignalPosition {
  kind: 'stock' | 'call' | 'put' | 'spread';
  symbol: string;
  /** False when it was sold to open, as a credit spread is. */
  long: boolean;
  quantity: number;
  openPrice: number;
  closePrice: number;
  openAt: string;
  closeAt: string;
  /** The day the option expires; null for shares. */
  expires: string | null;
  pnl: number;
  pnlPct: number;
  mode: LegMode;
  /** Where the option's stop sat; null when the trade had none. */
  optionStop: number | null;
}

export interface ChainOption {
  id: number;
  symbol: string;
  option_type: 'call' | 'put';
  strike_price: number;
  bid_price: number;
  ask_price: number;
  streamer_symbol: string;
}

export interface SignalChain {
  /** When the prices were read. */
  at: string;
  /** The contracts the order used. */
  picked: string[];
  options: ChainOption[];
}

export interface FlowSignal extends Notification {
  outcome: SignalOutcome;
  /** The order it led to, or null when it was skipped. */
  order: SignalOrder | null;
  position: SignalPosition | null;
  chain: SignalChain | null;
  /** The stock's stop price, drawn on its chart. */
  stop: number | null;
  audit: AuditRow[];
  /** The signal at the other end of the same trade. */
  related: { id: number; date: string; event: 'entry' | 'exit'; action: 'buy' | 'sell'; ticker: string; strategy_name: string; created_at: string } | null;
}

const ENTRY_LINES: Record<string, [up: string, down: string]> = {
  'Range breakout': ['Broke above the opening range', 'Broke below the opening range'],
  Pullback: ['Dip held and turned up', 'Bounce faded and turned down'],
  Trend: ['Trend turned up on rising volume', 'Trend turned down on rising volume'],
};
const iso = (ms: number): string => new Date(ms).toISOString();
const cents = (n: number): number => Math.round(n * 100) / 100;

/** Values of `read` spread evenly over a trade. */
const samples = (from: number, to: number, read: (ms: number) => number): number[] => (
  Array.from({ length: 60 }, (_, i) => read(from + ((to - from) * i) / 59))
);

/** A stop on the stock, set far enough away that the trade never touched it. */
function stockStop(ticker: string, from: number, to: number, up: boolean): { stop: number; atr: number } {
  const entry = stockPrice(ticker, from);
  const worst = Math.max(...samples(from, to, (ms) => (entry - stockPrice(ticker, ms)) * (up ? 1 : -1)));
  const distance = Math.max(entry * 0.004, worst * 1.15);
  return { stop: cents(entry - distance * (up ? 1 : -1)), atr: cents(distance / 1.5) };
}

const stopLine = ({ stop, atr }: { stop: number; atr: number }): string => `Stop @ $${stop.toFixed(2)} (ATR: ${atr.toFixed(2)})`;

/** Calls and puts for one expiration at that moment, three strikes to each side of the order's. */
function chainAt(ticker: string, expiration: string, at: number, picked: string[]): SignalChain {
  const { rows } = optionLadder(ticker, { strikes: 61, expiration, offset: 0 }, at);
  const used = rows.flatMap((r, i) => (picked.includes(r.call.occSymbol) || picked.includes(r.put.occSymbol) ? [i] : []));
  const near = rows.slice(Math.max(0, Math.min(...used) - 3), Math.max(...used) + 4);
  const options = near.flatMap(({ strike, call, put }, i) => ([['call', call], ['put', put]] as const).map(([kind, side], k) => ({
    id: i * 2 + k, symbol: side.occSymbol, option_type: kind, strike_price: strike, bid_price: side.bid, ask_price: side.ask, streamer_symbol: side.occSymbol,
  })));
  return { at: iso(at), picked, options };
}

function positionOf(book: Book, { open, close, cost, pnl }: ClosedTrade): SignalPosition {
  const legs = book.legsOf(open.symbol);
  const quote = legs.length > 0 && !isCredit(legs) ? book.quoteHistory(open.symbol) : null;
  const low = quote && Math.min(...samples(open.at, close.at, (ms) => quote(ms).bid));
  return {
    kind: legs.length === 0 ? 'stock' : legs.length > 1 ? 'spread' : legs[0].contract.kind,
    symbol: open.symbol, long: open.action.startsWith('Buy'), quantity: open.quantity, openPrice: open.price, closePrice: close.price, openAt: iso(open.at), closeAt: iso(close.at),
    expires: legs[0]?.contract.expiration ?? null, pnl, pnlPct: cost > 0 ? (pnl / cost) * 100 : 0, mode: open.mode,
    optionStop: low === null ? null : cents(Math.min(open.price * 0.8, low * 0.93)),
  };
}

/** The latest trade of each kind that opened and closed on one day. */
export function replaySamples(book: Book): Array<{ ticker: string; position: SignalPosition }> {
  const latest = new Map<SignalPosition['kind'], { ticker: string; position: SignalPosition }>();
  const trades = sampleTrades(book).filter((t) => todayKey(t.open.at) === todayKey(t.close.at));
  for (const trade of trades.sort((a, b) => a.close.at - b.close.at)) {
    const position = positionOf(book, trade);
    latest.set(position.kind, { ticker: trade.open.underlying, position });
  }
  return [...latest.values()];
}

/** Whether the trade gains when the stock rises: shares, calls and sold put spreads do. */
function isBullish(book: Book, symbol: string): boolean {
  const legs = book.legsOf(symbol);
  return legs.length === 0 || (legs[0].contract.kind === 'call') !== isCredit(legs);
}

function base(id: number, ticker: string, at: number, up: boolean, event: 'entry' | 'exit', name: string, bars: number, live: boolean): Notification {
  const action = up === (event === 'entry') ? 'buy' : 'sell';
  return {
    id, ticker, action, event, price: Number(stockPrice(ticker, at).toFixed(2)), volume: 0, qty: 1, strategy: name, market_position: up ? 'long' : 'short',
    timenow: iso(at), interval: bars, comment: '', channel: name, channel_name: name, member_id: 1, liveorder: live, skip: false, created_at: iso(at),
    strategy_name: `${name} ${up ? 'long' : 'short'}`,
  };
}

const MARKET_CLOSE = 'Market Close — day trades are closed before the bell';

function signalFor(book: Book, trade: ClosedTrade, event: 'entry' | 'exit'): FlowSignal {
  const { open, close } = trade;
  const exits = event === 'exit';
  const fill = exits ? close : open;
  const source = sampleSignalFor(open);
  const name = source?.name ?? (open.account === SPREADS ? 'Morning breakout' : 'Pullback alerts');
  const up = isBullish(book, open.symbol);
  const make = (side: 'entry' | 'exit') => base(
    trade.id * 2 + (side === 'exit' ? 1 : 0), open.underlying, side === 'exit' ? close.at : open.at, up, side, name, source?.bars ?? 5, open.mode === 'live',
  );
  const row = make(event);
  const other = make(exits ? 'entry' : 'exit');
  const atBell = close.at === marketCloseTime(todayKey(close.at));
  const stop = stockStop(open.underlying, open.at, close.at, up);
  const legs = book.legsOf(open.symbol);
  const order: SignalOrder = { ...fill, at: iso(fill.at), status: 'FILLED', note: null };
  const position = positionOf(book, trade);
  const chain = legs.length > 0 ? chainAt(open.underlying, legs[0].contract.expiration, fill.at, legs.map((l) => l.contract.symbol)) : null;
  const reason = ENTRY_LINES[source?.style ?? 'Range breakout'][up ? 0 : 1];
  const filled = `${fill.quantity}× @ ${fill.price.toFixed(2)} on ${fill.account}`;
  const comment = exits ? (atBell ? MARKET_CLOSE : `Exit Signal: ${row.strategy_name}`) : stopLine(stop);
  const signal = { ...row, qty: fill.quantity, comment };
  return {
    ...signal, order, position, chain, stop: stop.stop,
    outcome: exits
      ? { kind: 'closed', label: 'Closed', tone: 'green', detail: filled, reason: null }
      : { kind: 'filled', label: 'Filled', tone: 'green', detail: `${filled} · closed @ ${close.price.toFixed(2)}`, reason: null },
    audit: exits ? closedLog(signal, order, position, atBell) : openedLog(signal, order, position, chain, stop.stop, reason),
    related: { id: other.id, date: todayKey(Date.parse(other.created_at)), event: other.event!, action: other.action, ticker: other.ticker, strategy_name: other.strategy_name ?? name, created_at: other.created_at },
  };
}

export const SKIP_REASONS = [
  { rule: 'Wide spread', text: 'The option spread was too wide' },
  { rule: 'First minutes', text: 'Too soon after the open' },
  { rule: null, text: 'Its strategy was turned off' },
  { rule: 'Enough open trades', text: 'The account already had enough open trades' },
] as const;

/** Signals with no trade get numbers far above the trades' own. */
const skippedId = (seed: number, i: number): number => 1e9 + (seed % 1e6) * 10 + i;

const SKIP_TIMES = ['09:33', '10:47', '11:33', '12:21'];

function skipped(day: string): FlowSignal[] {
  const seed = seedOf(`skipped ${day}`);
  return SKIP_TIMES.map((time, i) => {
    const reason = i === 0 ? SKIP_REASONS[1] : SKIP_REASONS[[0, 2, 3][(i + Math.floor(hash01(seed, 9) * 3)) % 3]];
    const at = etTime(day, time) + Math.floor(hash01(seed, i) * 14) * MINUTE * (i === 0 ? 0 : 1);
    const source = SIGNALS[Math.floor(hash01(seed + 1, i) * SIGNALS.length)];
    const ticker = source.symbols[Math.floor(hash01(seed + 2, i) * source.symbols.length)];
    const up = hash01(seed + 3, i) < 0.55;
    const signal = {
      ...base(skippedId(seed, i), ticker, at, up, 'entry', source.name, source.bars, false),
      skip: true, comment: stopLine(stockStop(ticker, at, at, up)),
    };
    return {
      ...signal, order: null, position: null, chain: null, stop: null, related: null,
      outcome: { kind: 'skipped', label: 'Skipped', tone: 'muted', detail: reason.text, reason: reason.text },
      audit: skippedLog(signal, reason.rule, reason.text),
    };
  });
}

/** The day's one order that did not go through: it asks for more than the account has. */
function rejected(book: Book, day: string): FlowSignal {
  const seed = seedOf(`rejected ${day}`);
  const at = etTime(day, '12:38');
  const source = SIGNALS[2];
  const ticker = source.symbols[Math.floor(hash01(seed, 1) * source.symbols.length)];
  const up = hash01(seed, 2) < 0.5;
  const { rows, expiration } = optionLadder(ticker, { strikes: 7, offset: 0 }, at);
  const row = rows[Math.floor(rows.length / 2)];
  const contract = up ? row.call : row.put;
  const free = book.equity(DEV, at);
  const quantity = Math.ceil((free * 1.2) / (contract.ask * 100));
  const needed = cents(quantity * contract.ask * 100);
  const note = `Not enough buying power: this needs $${needed.toFixed(2)} and $${free.toFixed(2)} is free`;
  const stop = stockStop(ticker, at, at, up);
  const signal = { ...base(skippedId(seedOf(`skipped ${day}`), 9), ticker, at, up, 'entry', source.name, source.bars, false), qty: quantity, comment: stopLine(stop) };
  const order: SignalOrder = {
    action: 'Buy to Open', symbol: contract.occSymbol, quantity, price: contract.ask, account: DEV, mode: 'paper', at: iso(at + 2000), status: 'REJECTED', note,
  };
  return {
    ...signal, order, position: null, chain: chainAt(ticker, expiration, at, [contract.occSymbol]), stop: stop.stop, related: null,
    outcome: { kind: 'failed', label: 'Failed', tone: 'red', detail: `the order was rejected · ${note}`, reason: note },
    audit: rejectedLog(signal, order, { needed, free }),
  };
}

/** One trading day of signals, newest first. */
export function flowSignals(book: Book, wanted: string | null, now = Date.now()): FlowSignal[] {
  const day = wanted ?? latestFlowDay(now);
  const traded = sampleTrades(book).flatMap((t) => [
    ...(todayKey(t.open.at) === day ? [signalFor(book, t, 'entry')] : []),
    ...(todayKey(t.close.at) === day ? [signalFor(book, t, 'exit')] : []),
  ]);
  return [...traded, ...skipped(day), rejected(book, day)]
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
  return { signals: trades.length * 2, closed: trades.length, wins: trades.filter((t) => t.pnl > 0).length, pnl: Math.round(trades.reduce((sum, t) => sum + t.pnl, 0)), deployed };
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
