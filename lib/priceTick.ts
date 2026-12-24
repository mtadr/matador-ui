import { brokerTickFor } from '@/lib/optionTickRegistry';
import { roundToIncrement } from '@/lib/optionTickSizes';

const PENNY_TICK_SYMBOLS = new Set(["SPY", "QQQ"]);

export function roundToNickel(price: number): number {
  return Math.round(price * 20) / 20;
}

export function roundToPenny(price: number): number {
  return Math.round(price * 100) / 100;
}

export function roundToHeuristicTick(price: number, symbol: string): number {
  if (PENNY_TICK_SYMBOLS.has(symbol.toUpperCase()) || price < 3) {
    return roundToPenny(price);
  }
  return roundToNickel(price);
}

export function roundToTick(price: number, symbol: string): number {
  const tick = brokerTickFor(symbol, price);
  return tick === null ? roundToHeuristicTick(price, symbol) : roundToIncrement(price, tick);
}

export function tickFor(price: number, symbol: string): number {
  const tick = brokerTickFor(symbol, price);
  if (tick !== null) return tick;
  return PENNY_TICK_SYMBOLS.has(symbol.toUpperCase()) || price < 3 ? 0.01 : 0.05;
}

/**
 * Sell-to-close premium for a resting LIMIT exit: raise `price` by `pct` percent
 * and round to the nearest nickel so a long exit collects more on the way out.
 *
 * No-ops (returns `price` unchanged, NOT re-rounded) unless this is a long exit
 * on a limit order with a positive premium — i.e. `closeAction` is 'Sell to Close',
 * `orderType` is 'Limit', and `pct > 0`. That keeps market closes and zero-premium
 * closes byte-for-byte identical to pre-premium behavior. This platform trades
 * long options only; short exits (Buy to Close) would want to pay less, so they
 * are deliberately excluded.
 */
export function applySellToClosePremium(
  price: number,
  pct: number,
  closeAction: string,
  orderType: 'Market' | 'Limit',
): number {
  if (orderType !== 'Limit' || closeAction !== 'Sell to Close' || !(pct > 0)) {
    return price;
  }
  return roundToNickel(price * (1 + pct / 100));
}
