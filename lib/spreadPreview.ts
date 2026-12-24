import {
  buildVertical,
  classifyVertical,
  verticalCapital,
  verticalPayoff,
  VERTICAL_LABELS,
  type NetEffect,
  type OptionType,
  type SpreadLeg,
  type VerticalName,
} from '@/lib/spreadMath';

export const VERTICAL_NAMES: VerticalName[] = ['bull_call', 'bear_put', 'bull_put', 'bear_call'];

export function isVerticalName(v: unknown): v is VerticalName {
  return typeof v === 'string' && (VERTICAL_NAMES as string[]).includes(v);
}

export function verticalOptionType(name: VerticalName): OptionType {
  return name.endsWith('call') ? 'call' : 'put';
}

/** The idea's direction as a signal reads it: bull spreads buy, bear spreads sell. */
export function verticalDirection(name: VerticalName): 'buy' | 'sell' {
  return name.startsWith('bull') ? 'buy' : 'sell';
}

/**
 * Two strikes in any order → the legs of the named vertical. The anchor
 * buildVertical wants is the lower strike for calls (the other leg is higher)
 * and the higher strike for puts.
 */
export function verticalFromStrikes(name: VerticalName, a: number, b: number): SpreadLeg[] {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (!(lo > 0) || lo === hi) throw new Error('A vertical needs two distinct positive strikes');
  const anchor = verticalOptionType(name) === 'call' ? lo : hi;
  return buildVertical(name, anchor, Math.round((hi - lo) * 1000) / 1000);
}

/**
 * Sign of a net bracket against the entry: a debit spread profits as its
 * value rises (like a long), a credit spread as the buy-back cost falls.
 */
export function bracketSign(netEffect: NetEffect): 1 | -1 {
  return netEffect === 'debit' ? 1 : -1;
}

/** One leg as a preview shows it. */
export interface PreviewSpreadLeg {
  side: 'long' | 'short';
  option_type: OptionType;
  strike: number;
  /** Padded OCC symbol ("SPY   261120C00500000"). */
  occ_symbol: string;
  streamer_symbol: string;
  bid: number;
  ask: number;
  mark: number;
}

/** The structure facts a preview carries beside its legs. Prices per share unless named dollars. */
export interface PreviewSpread {
  kind: 'vertical';
  name: VerticalName;
  label: string;
  net_effect: NetEffect;
  width: number;
  expiration_date: string;
  dte: number;
  /** The combo's net: `natural` fills now, `mid` is the midpoint of the combo book. */
  net: { natural: number; mid: number };
  /** At the preview's limit. */
  max_profit: number;
  max_loss: number;
  breakeven: number;
  /** Dollars: max loss × quantity × 100 — what the spread ties up, debit or credit. */
  buying_power: number;
}

export interface SpreadEconomics {
  name: VerticalName;
  label: string;
  netEffect: NetEffect;
  width: number;
  maxProfit: number;
  maxLoss: number;
  breakeven: number;
  maxProfitDollars: number;
  maxLossDollars: number;
  buyingPower: number;
}

/**
 * The payoff of a vertical opened at `net` (per share), in per-share and
 * dollar terms. Null when the legs are not a vertical or the net is outside
 * (0, width) — no real vertical trades there.
 */
export function spreadEconomics(
  legs: Array<Pick<SpreadLeg, 'side' | 'optionType' | 'strike'>>,
  net: number,
  quantity: number,
  multiplier = 100,
): SpreadEconomics | null {
  const c = classifyVertical(legs as SpreadLeg[]);
  if (!c.ok || !(net > 0) || net >= c.shape.width || !(quantity > 0)) return null;
  const p = verticalPayoff(c.shape, net);
  return {
    name: c.shape.name,
    label: VERTICAL_LABELS[c.shape.name],
    netEffect: c.shape.netEffect,
    width: c.shape.width,
    maxProfit: p.maxProfit,
    maxLoss: p.maxLoss,
    breakeven: p.breakeven,
    maxProfitDollars: verticalCapital(p.maxProfit, quantity, multiplier),
    maxLossDollars: verticalCapital(p.maxLoss, quantity, multiplier),
    buyingPower: verticalCapital(p.maxLoss, quantity, multiplier),
  };
}

/** Preview legs back to the structure legs spreadMath reads. */
export function previewLegsToSpreadLegs(legs: PreviewSpreadLeg[]): SpreadLeg[] {
  return legs.map((l) => ({ side: l.side, optionType: l.option_type, strike: l.strike }));
}

/** "SPY bull call 500/505" — the one-line name logs, comments and toasts use. */
export function spreadTitle(symbol: string, name: VerticalName, legs: Array<{ strike: number }>): string {
  return `${symbol} ${name.replace('_', ' ')} ${legs.map((l) => l.strike).join('/')}`;
}
