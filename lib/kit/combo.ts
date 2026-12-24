import { classifyVertical, type LegQuote, type SpreadLeg, type VerticalShape } from '@/lib/spreadMath';

const cents = (n: number): number => Math.round(n * 100) / 100;

/** The vertical two legs make; throws when they do not make one. */
export function requireVertical(legs: SpreadLeg[]): VerticalShape {
  const c = classifyVertical(legs);
  if (!c.ok) throw new Error(`Not a vertical spread: ${c.reason}`);
  return c.shape;
}

function usable(q: LegQuote | undefined | null): q is { bid: number; ask: number } {
  if (!q || typeof q.bid !== 'number' || typeof q.ask !== 'number') return false;
  return q.bid >= 0 && q.ask > 0 && q.ask >= q.bid;
}

/**
 * The spread's own two-sided price: `bid` is what it can be sold for now,
 * `ask` what it can be bought for. Null when a leg has no usable quote.
 * Kept inside 0 and the width, which is all a vertical can ever be worth.
 */
export function comboBook(
  legs: SpreadLeg[],
  quotes: Array<LegQuote | null | undefined>,
): { bid: number; ask: number } | null {
  const shape = requireVertical(legs);
  if (quotes.length !== legs.length || !quotes.every(usable)) return null;
  let buy = 0;
  let sell = 0;
  legs.forEach((leg, i) => {
    const q = quotes[i] as { bid: number; ask: number };
    const long = leg.side === 'long';
    buy += long ? q.ask : -q.bid;
    sell += long ? q.bid : -q.ask;
  });
  const clamp = (n: number) => cents(Math.min(Math.max(n, 0), shape.width));
  return shape.netEffect === 'debit'
    ? { bid: clamp(sell), ask: clamp(buy) }
    : { bid: clamp(-buy), ask: clamp(-sell) };
}
