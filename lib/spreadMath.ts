import type { SuggestedLeg } from '@/lib/kit/order-types';

export type OptionType = 'call' | 'put';
export type NetEffect = 'debit' | 'credit';
export type VerticalName = 'bull_call' | 'bear_put' | 'bull_put' | 'bear_call';

/** A structure leg; reuses the research parser's leg shape. */
export type SpreadLeg = SuggestedLeg;

export interface LegQuote {
  bid: number | null | undefined;
  ask: number | null | undefined;
}

export interface VerticalShape {
  name: VerticalName;
  optionType: OptionType;
  netEffect: NetEffect;
  longStrike: number;
  shortStrike: number;
  width: number;
}

export interface VerticalPayoff {
  /** Per-share bounds at expiry. */
  maxProfit: number;
  maxLoss: number;
  breakeven: number;
}

export const VERTICAL_LABELS: Record<VerticalName, string> = {
  bull_call: 'Bull call spread',
  bear_put: 'Bear put spread',
  bull_put: 'Bull put spread',
  bear_call: 'Bear call spread',
};

/** Round to a cent — option prices never carry sub-penny precision here. */
function cents(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Debit when the long leg is the richer one: the lower strike for calls, the
 * higher for puts.
 */
function effectOf(optionType: OptionType, longStrike: number, shortStrike: number): NetEffect {
  const longIsLower = longStrike < shortStrike;
  return (optionType === 'call') === longIsLower ? 'debit' : 'credit';
}

function nameOf(optionType: OptionType, netEffect: NetEffect): VerticalName {
  if (optionType === 'call') return netEffect === 'debit' ? 'bull_call' : 'bear_call';
  return netEffect === 'debit' ? 'bear_put' : 'bull_put';
}

/**
 * Classify two legs as a vertical, or explain why they are not one. Same
 * option type, one long and one short, distinct strikes, 1:1.
 */
export function classifyVertical(
  legs: SpreadLeg[]
): { ok: true; shape: VerticalShape } | { ok: false; reason: string } {
  if (legs.length !== 2) return { ok: false, reason: 'a vertical has exactly two legs' };
  const long = legs.find((l) => l.side === 'long');
  const short = legs.find((l) => l.side === 'short');
  if (!long || !short) return { ok: false, reason: 'a vertical needs one long and one short leg' };
  if (long.optionType !== short.optionType) {
    return { ok: false, reason: 'both legs of a vertical must be calls or both puts' };
  }
  if (long.strike === short.strike) return { ok: false, reason: 'a vertical needs two distinct strikes' };
  const optionType = long.optionType;
  const netEffect = effectOf(optionType, long.strike, short.strike);
  return {
    ok: true,
    shape: {
      name: nameOf(optionType, netEffect),
      optionType,
      netEffect,
      longStrike: long.strike,
      shortStrike: short.strike,
      width: cents(Math.abs(long.strike - short.strike)),
    },
  };
}

/**
 * Build the two legs of a named vertical from an anchor strike and a width.
 * The anchor is the leg nearer the money as traders quote it: the LONG strike
 * for debit spreads, the SHORT strike for credit spreads.
 */
export function buildVertical(name: VerticalName, anchorStrike: number, width: number): SpreadLeg[] {
  const optionType: OptionType = name.endsWith('call') ? 'call' : 'put';
  const isDebit = name === 'bull_call' || name === 'bear_put';
  // Calls: the other leg is higher; puts: lower.
  const other = optionType === 'call' ? anchorStrike + width : anchorStrike - width;
  const longStrike = isDebit ? anchorStrike : other;
  const shortStrike = isDebit ? other : anchorStrike;
  return [
    { side: 'long', optionType, strike: longStrike },
    { side: 'short', optionType, strike: shortStrike },
  ];
}

/** Per-share payoff envelope at expiry for a vertical opened at `netPrice`. */
export function verticalPayoff(shape: VerticalShape, netPrice: number): VerticalPayoff {
  const { netEffect, optionType, longStrike, shortStrike, width } = shape;
  if (netEffect === 'debit') {
    const breakeven = optionType === 'call' ? longStrike + netPrice : longStrike - netPrice;
    return { maxProfit: cents(width - netPrice), maxLoss: cents(netPrice), breakeven: cents(breakeven) };
  }
  const breakeven = optionType === 'call' ? shortStrike + netPrice : shortStrike - netPrice;
  return { maxProfit: cents(netPrice), maxLoss: cents(width - netPrice), breakeven: cents(breakeven) };
}

function usable(q: LegQuote | undefined): q is { bid: number; ask: number } {
  if (!q) return false;
  const { bid, ask } = q;
  if (typeof bid !== 'number' || typeof ask !== 'number') return false;
  if (!Number.isFinite(bid) || !Number.isFinite(ask)) return false;
  return bid >= 0 && ask > 0 && ask >= bid;
}

export type NetSide = 'open' | 'close';
export type NetPricing = 'natural' | 'mid';

/**
 * Net per-share price of the whole structure for one side of the trade.
 *
 * `natural` is the price that fills now: opening pays the ask on longs and
 * takes the bid on shorts; closing takes the bid on longs and pays the ask on
 * shorts — the exit side of the book, per leg. `mid` uses each leg's midpoint.
 *
 * The result is the MAGNITUDE in the structure's own terms: for a debit
 * vertical, what is paid to open / received to close; for a credit vertical,
 * what is received to open / paid to close. Null when any leg is unquoted or
 * the net lands outside (0, width).
 */
export function netPrice(
  legs: SpreadLeg[],
  quotes: LegQuote[],
  side: NetSide,
  pricing: NetPricing = 'natural'
): number | null {
  const c = classifyVertical(legs);
  if (!c.ok || quotes.length !== legs.length || !quotes.every(usable)) return null;
  let longMinusShort = 0;
  legs.forEach((leg, i) => {
    const q = quotes[i] as { bid: number; ask: number };
    longMinusShort += (leg.side === 'long' ? 1 : -1) * legPrice(q, leg.side, side, pricing);
  });
  const net = cents(c.shape.netEffect === 'debit' ? longMinusShort : -longMinusShort);
  return net > 0 && net < c.shape.width ? net : null;
}

/** The price one leg trades at for this side of the structure. */
function legPrice(
  q: { bid: number; ask: number },
  legSide: 'long' | 'short',
  side: NetSide,
  pricing: NetPricing
): number {
  if (pricing === 'mid') return (q.bid + q.ask) / 2;
  // Buying the leg pays the ask; selling it takes the bid.
  const buying = (legSide === 'long') === (side === 'open');
  return buying ? q.ask : q.bid;
}

/**
 * Per-share unrealized P&L of an open vertical given its current close-side
 * net price. Positive = winning, for debit and credit alike.
 */
export function verticalPnlPerShare(netEffect: NetEffect, openNet: number, closeNet: number): number {
  return cents(netEffect === 'debit' ? closeNet - openNet : openNet - closeNet);
}

/** P&L as a percent of the capital at risk (max loss), the honest base for a spread. */
export function verticalPnlPct(pnlPerShare: number, maxLoss: number): number | null {
  return maxLoss > 0 ? Math.round((pnlPerShare / maxLoss) * 10000) / 100 : null;
}

/** Capital a vertical ties up, in dollars: max loss × quantity × multiplier. */
export function verticalCapital(maxLoss: number, quantity: number, multiplier = 100): number {
  return cents(maxLoss * quantity * multiplier);
}
