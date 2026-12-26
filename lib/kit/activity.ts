/** The Activity page's rows: every trade of a day, closed or still open. */
import type { ActivityPosition } from '@/lib/activityPositions';
import type { Book, Position } from '@/lib/kit/book';
import { MINUTE, etTime, todayKey } from '@/lib/kit/clock';
import { optionQuote, stockPrice } from '@/lib/kit/market';
import { sampleSignalFor, sampleTrades, tradeOf, type ClosedTrade, type Fill } from '@/lib/kit/signals';
import { capitalOf, exitPrice, isCredit, labelOf } from '@/lib/kit/book';
import { accountsInView, structureView, type Lens } from '@/lib/kit/views';
import { DAY_LATEST, dateKeyIn, inDayScope, isOpenResponseRow, latestDayOnOrBefore, parseDayRequest } from '@/lib/positionsDayScope';

const iso = (ms: number): string => new Date(ms).toISOString();

/** Every closed trade: the ones the kit starts with, then the visitor's own. */
export function closedTrades(book: Book): ClosedTrade[] {
  const rows = book.transactions;
  const own = rows.slice(book.historyLength).flatMap((close, i) => {
    if (!close.action.endsWith('Close')) return [];
    const at = book.historyLength + i;
    const open = rows.slice(0, at).findLast((t) => t.action.endsWith('Open') && t.symbol === close.symbol && t['account-number'] === close['account-number']);
    // Part of a trade can be closed on its own, so the open counts for as many as went out.
    return open ? [tradeOf(10_000 + at, { ...open, quantity: close.quantity, 'capital-reserve': undefined }, close, book)] : [];
  });
  return [...sampleTrades(book), ...own];
}

/** The signal that opened a trade, or null when it was placed by hand. */
function signalFor(id: number, fill: Fill): ActivityPosition['notification'] {
  const signal = sampleSignalFor(fill);
  if (!signal) return null;
  const buys = fill.action.startsWith('Buy');
  return {
    id: id * 2, ticker: fill.underlying, action: buys ? 'buy' : 'sell', price: stockPrice(fill.underlying, fill.at).toFixed(2),
    'market-position': buys ? 'long' : 'short', comment: signal.style, 'strategy-name': signal.name, event: 'entry',
    interval: signal.bars, timenow: iso(fill.at), 'created-at': iso(fill.at),
  };
}

function channelOf(book: Book, account: string) {
  const channel = book.channels.find((c) => c.account_number === account);
  return { 'channel-code': channel?.code ?? null, 'channel-name': channel?.name ?? null };
}

const NO_GAINS = { 'realized-day-gain': '0', 'realized-day-gain-effect': 'None', 'realized-today': '0', 'realized-today-effect': 'None' } as const;

function closedRow(book: Book, { id, open, close }: ClosedTrade): ActivityPosition {
  const legs = book.legsOf(open.symbol);
  const legPrices = legs.map((l) => optionQuote(l.contract, open.at).mark);
  const position: Position = { id, account: open.account, legs, quantity: open.quantity, stop: null, target: null, openedAt: open.at, openPrice: open.price, legPrices };
  const structure = legs.length === 2 ? structureView(position, { price: close.price, at: close.at, live: open.mode === 'live' }) : undefined;
  // A trade held for days belongs to the day it closed.
  const sameDay = todayKey(open.at) === todayKey(close.at);
  return {
    id, 'account-number': open.account, 'instrument-type': legs.length > 0 ? 'Equity Option' : 'Equity', symbol: open.symbol,
    'underlying-symbol': open.underlying, quantity: open.quantity, 'average-open-price': open.price.toFixed(2), 'close-price': close.price.toFixed(2),
    'cost-effect': open.action.startsWith('Sell') ? 'Credit' : 'Debit', multiplier: legs.length > 0 ? 100 : 1, 'created-at': iso(open.at), 'updated-at': iso(close.at),
    action: open.action, 'is-live': open.mode === 'live', 'is-open': false, 'execution-date': iso(sameDay ? open.at : close.at),
    'open-date': iso(open.at), 'close-date': iso(close.at), ...channelOf(book, open.account), notification: signalFor(id, open),
    ...(structure ? { structure } : {}), ...NO_GAINS,
  };
}

function openRowFor(book: Book, p: Position): ActivityPosition {
  const structure = structureView(p);
  const opened = iso(p.openedAt);
  return {
    id: p.id, 'account-number': p.account, 'instrument-type': 'Equity Option', symbol: labelOf(p.legs), 'underlying-symbol': p.legs[0].contract.underlying,
    quantity: p.quantity, 'average-open-price': p.openPrice.toFixed(2), 'close-price': exitPrice(p.legs).toFixed(2), 'cost-effect': isCredit(p.legs) ? 'Credit' : 'Debit',
    multiplier: 100, 'created-at': opened, 'updated-at': opened, action: isCredit(p.legs) ? 'Sell to Open' : 'Buy to Open',
    'is-live': book.account(p.account).kind === 'live', 'is-open': true, 'execution-date': opened,
    ...(p.stop === null ? {} : { 'stop-price': p.stop.toFixed(2) }), ...(p.target === null ? {} : { 'take-profit-price': p.target.toFixed(2) }),
    ...channelOf(book, p.account), notification: null, ...(structure ? { structure } : {}), ...NO_GAINS,
  };
}

const openedAt = (p: ActivityPosition): string => p['created-at'];

/** One day's trades, newest first, plus the ones still open from earlier days. Null when no day was asked for. */
export function dayActivity(book: Book, query: URLSearchParams, lens: Lens) {
  const request = parseDayRequest(query);
  if (!request) return null;
  const accounts = accountsInView(book, lens);
  const rows = [
    ...book.positions.filter((p) => accounts.includes(p.account)).map((p) => openRowFor(book, p)),
    ...closedTrades(book).filter((t) => accounts.includes(t.open.account)).map((t) => closedRow(book, t)),
  ];
  const dateOf = (p: ActivityPosition) => dateKeyIn(p['execution-date'], request.timeZone);
  const today = dateKeyIn(new Date(), request.timeZone);
  const day = request.day === DAY_LATEST ? latestDayOnOrBefore(rows.map(dateOf), today) ?? today : request.day;
  const positions = rows
    .filter((p) => inDayScope(p, day, dateOf, (row) => isOpenResponseRow({ ...row })))
    .sort((a, b) => openedAt(b).localeCompare(openedAt(a)));
  return { day, positions };
}

export const closedTrade = (book: Book, id: number): ActivityPosition | null => {
  const trade = closedTrades(book).find((t) => t.id === id);
  return trade ? closedRow(book, trade) : null;
};

export function tradeById(book: Book, id: number): ActivityPosition | null {
  const open = book.positions.find((p) => p.id === id);
  return open ? openRowFor(book, open) : closedTrade(book, id);
}

/** The most money tied up at one time on a day, and when. */
export function peakCapital(book: Book, day: string, lens: Lens) {
  const accounts = accountsInView(book, lens);
  const from = etTime(day, '00:00');
  const to = from + 1440 * MINUTE;
  const steps = [
    ...closedTrades(book).filter((t) => accounts.includes(t.open.account)).flatMap((t) => [[t.open.at, t.cost], [t.close.at, -t.cost]]),
    ...book.positions.filter((p) => accounts.includes(p.account)).map((p) => [p.openedAt, capitalOf(p.legs, p.openPrice, p.quantity)]),
  ].filter(([at]) => at < to).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let used = 0;
  let peak = 0;
  let peakAt = from;
  for (const [at, change] of steps) {
    // What was already held when the day began counts too.
    if (at >= from && used > peak) [peak, peakAt] = [used, from];
    used += change;
    if (at >= from && used > peak) [peak, peakAt] = [used, at];
  }
  if (used > peak) peak = used;
  return { peak: Math.round(peak * 100) / 100, peakAt: peak > 0 ? iso(peakAt) : null, isLowerBound: false };
}
