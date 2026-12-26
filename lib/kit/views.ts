/** Turns the account book into the rows the screens read. */
import { addDays, daysBetween, etTime, todayKey, tradingDaysBefore } from '@/lib/kit/clock';
import { capitalOf, daysHeld, exitPrice, labelOf, profitOf, spreadOf, type Book, type Order, type Position } from '@/lib/kit/book';
import { optionQuote } from '@/lib/kit/market';
import { VERTICAL_LABELS, verticalPayoff } from '@/lib/spreadMath';
import type { StructureView } from '@/lib/spreadDisplay';

const day = (ms: number) => new Date(ms).toISOString();

/** A spread as one trade. `closed` is the price it went out at, and when. */
export function structureView(p: Position, closed?: { price: number; at: number; live: boolean }): StructureView | undefined {
  const shape = spreadOf(p.legs);
  if (!shape) return undefined;
  const payoff = verticalPayoff(shape, p.openPrice);
  return {
    id: p.id, name: shape.name, label: VERTICAL_LABELS[shape.name], symbol: labelOf(p.legs),
    underlying: p.legs[0].contract.underlying, netEffect: shape.netEffect, quantity: p.quantity, multiplier: 100,
    width: shape.width, netOpen: p.openPrice, netClose: closed?.price ?? null, netMark: closed ? null : exitPrice(p.legs), ...payoff,
    stopPrice: p.stop, takeProfitPrice: p.target, isOpen: !closed, isLive: closed?.live ?? false,
    legs: p.legs.map((l, i) => ({
      positionId: p.id * 10 + i, legIndex: i, symbol: l.contract.symbol, side: l.side, optionType: l.contract.kind,
      strike: l.contract.strike, quantity: p.quantity, openPrice: p.legPrices[i], closePrice: closed ? optionQuote(l.contract, closed.at).mark : null,
    })),
  };
}

export function holdingRow(book: Book, p: Position) {
  const account = book.account(p.account);
  const contract = p.legs[0].contract;
  const structure = structureView(p);
  const mark = exitPrice(p.legs);
  const cost = capitalOf(p.legs, p.openPrice, p.quantity);
  const pnl = profitOf(p, mark);
  return {
    id: p.id, 'account-number': p.account, 'account-nickname': account.nickname, 'account-horizon': account.horizon,
    'instrument-type': 'Equity Option', symbol: labelOf(p.legs), 'underlying-symbol': contract.underlying, quantity: p.quantity,
    'average-open-price': p.openPrice.toFixed(2), 'cost-effect': structure?.netEffect === 'credit' ? 'Credit' : 'Debit',
    multiplier: 100, mark, 'mark-source': 'sample', 'mark-delayed': false, 'mark-age-seconds': null,
    'cost-basis': cost, 'unrealized-pnl': pnl, 'unrealized-pnl-pct': cost > 0 ? (pnl / cost) * 100 : null,
    'days-held': daysHeld(p), dte: daysBetween(todayKey(), contract.expiration), 'expiration-date': contract.expiration,
    breakeven: structure?.breakeven ?? contract.strike + (contract.kind === 'call' ? 1 : -1) * p.openPrice,
    'stop-price': p.stop?.toFixed(2) ?? null, 'take-profit-price': p.target?.toFixed(2) ?? null,
    ...(structure ? { structure } : {}),
  };
}

export function orderRow(o: Order) {
  const shape = spreadOf(o.legs);
  return {
    id: o.id, symbol: labelOf(o.legs), action: shape?.netEffect === 'credit' ? 'Sell to Open' : 'Buy to Open',
    limit_price: o.limit.toFixed(2), price: o.limit.toFixed(2), quantity: o.quantity, created_at: day(o.createdAt),
    discount_timeout_at: null,
    ...(shape ? { spread: { label: `${VERTICAL_LABELS[shape.name]} ${labelOf(o.legs)}`, net_effect: shape.netEffect } } : {}),
  };
}

/** Open positions as single rows, for the dashboard's open P&L tile. */
export function openRow(book: Book, p: Position) {
  const credit = spreadOf(p.legs)?.netEffect === 'credit';
  return {
    id: p.id, symbol: labelOf(p.legs), 'account-number': p.account, quantity: p.quantity, multiplier: 100,
    'quantity-direction': credit ? 'Short' : 'Long', 'cost-effect': credit ? 'Credit' : 'Debit',
    'average-open-price': p.openPrice.toFixed(2), 'close-price': exitPrice(p.legs).toFixed(2), mode: book.account(p.account).kind,
  };
}

export type Lens = 'all' | 'live' | 'paper';

/** The accounts the screens add up: the picked one, or every account shown on the dashboard. */
export function accountsInView(book: Book, lens: Lens = 'all'): string[] {
  return book.accounts
    .filter((a) => (book.scope === 'all' ? a.showOnDashboard : a.number === book.scope))
    .filter((a) => lens === 'all' || a.kind === lens)
    .map((a) => a.number);
}

export const sum = (numbers: number[]): number => Math.round(numbers.reduce((a, b) => a + b, 0) * 100) / 100;

/**
 * Account value at the close of each trading day for a month, then now. Live
 * and paper money are never added up: 'all' shows the live accounts, as the
 * balance tile does, or the paper ones when no live account is in view.
 */
export function balanceHistory(book: Book, lens: Lens = 'all') {
  const today = todayKey();
  const live = accountsInView(book, 'live');
  const accounts = lens === 'live' || (lens === 'all' && live.length > 0) ? live : accountsInView(book, 'paper');
  if (accounts.length === 0) return [];
  const days = tradingDaysBefore(today, 23).filter((d) => d >= addDays(today, -31));
  const point = (time: string, ms: number) => {
    const total = sum(accounts.map((a) => book.equity(a, ms)));
    return { time, open: total, high: total, low: total, close: total, 'total-close': total, 'pending-cash-close': 0 };
  };
  return [...days.map((d) => point(`${d} 16:00:00`, etTime(d, '16:00'))), point(`${today} 16:00:00`, Date.now())];
}

export function quoteRow(symbol: string, contract: Parameters<typeof optionQuote>[0]) {
  const q = optionQuote(contract, Date.now());
  return { symbol, bid: q.bid, ask: q.ask, mark: q.mark, last: q.mark, delayed: false, quoteAt: new Date().toISOString() };
}
