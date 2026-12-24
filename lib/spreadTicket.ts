import type { SpreadLeg, VerticalName, OptionType } from '@/lib/spreadMath';
import { VERTICAL_LABELS } from '@/lib/spreadMath';
import { comboBook, requireVertical } from '@/lib/kit/combo';
import { roundToTick } from '@/lib/priceTick';
import {
  spreadEconomics,
  verticalDirection,
  verticalFromStrikes,
  verticalOptionType,
  type PreviewSpread,
  type PreviewSpreadLeg,
} from '@/lib/spreadPreview';

/** One strike picked on the ladder, pinned to its contract. */
export interface TicketLegPick {
  strike: number;
  /** Padded OCC symbol, as the ladder lists it. */
  occSymbol: string;
}

/** A ladder click, as the ladder reports it. */
export interface LadderPick extends TicketLegPick {
  type: OptionType;
  expiration: string;
}

export interface SpreadTicketState {
  name: VerticalName;
  expiration: string | null;
  anchor: TicketLegPick | null;
  other: TicketLegPick | null;
}

export interface TicketLeg extends SpreadLeg {
  occSymbol: string;
}

export interface TicketBookQuote {
  bid: number;
  ask: number;
}

export interface TicketNet {
  bid: number;
  ask: number;
  /** What fills now: the ask of a debit, the bid of a credit. */
  natural: number;
  mid: number;
}

export function initialSpreadTicket(name: VerticalName = 'bull_call'): SpreadTicketState {
  return { name, expiration: null, anchor: null, other: null };
}

/**
 * The structure a click on `type` implies: the current one when it is built
 * from that type, else its same-direction counterpart (a put click under a
 * bull call is a bull put — still bullish).
 */
export function structureForType(name: VerticalName, type: OptionType): VerticalName {
  if (verticalOptionType(name) === type) return name;
  const bull = verticalDirection(name) === 'buy';
  if (type === 'call') return bull ? 'bull_call' : 'bear_call';
  return bull ? 'bull_put' : 'bear_put';
}

/**
 * Apply a ladder click. A click on the other option type or another series
 * starts over from that strike. Otherwise: the first click anchors, the
 * second completes the pair, clicking a picked strike un-picks it, and a
 * third strike starts a new pair from it.
 */
export function pickSpreadStrike(state: SpreadTicketState, pick: LadderPick): SpreadTicketState {
  const name = structureForType(state.name, pick.type);
  const leg: TicketLegPick = { strike: pick.strike, occSymbol: pick.occSymbol };
  if (name !== state.name || pick.expiration !== state.expiration || !state.anchor) {
    return { name, expiration: pick.expiration, anchor: leg, other: null };
  }
  if (state.anchor.strike === pick.strike) return { ...state, anchor: state.other, other: null };
  if (state.other?.strike === pick.strike) return { ...state, other: null };
  if (!state.other) return { ...state, other: leg };
  return { ...state, anchor: leg, other: null };
}

/**
 * Switch structure. Within one option type the strikes stand (bull call ↔
 * bear call flips which leg is long); across types they are the wrong
 * contracts, so the pick clears.
 */
export function setSpreadStructure(state: SpreadTicketState, name: VerticalName): SpreadTicketState {
  if (verticalOptionType(name) === verticalOptionType(state.name)) return { ...state, name };
  return { ...state, name, anchor: null, other: null };
}

/** The second strike `width` away from the anchor: above it for calls, below for puts (buildVertical's rule). */
export function widthTargetStrike(name: VerticalName, anchor: number, width: number): number {
  const k = verticalOptionType(name) === 'call' ? anchor + width : anchor - width;
  return Math.round(k * 1000) / 1000;
}

/**
 * Widths the listed strikes allow from the anchor, nearest first — the width
 * chips. `listed` is the ladder's strikes of the structure's option type.
 */
export function widthChoices(state: SpreadTicketState, listed: TicketLegPick[], max = 5): number[] {
  if (!state.anchor) return [];
  const anchor = state.anchor.strike;
  const call = verticalOptionType(state.name) === 'call';
  return listed
    .map((l) => Math.round((call ? l.strike - anchor : anchor - l.strike) * 1000) / 1000)
    .filter((w) => w > 0)
    .sort((a, b) => a - b)
    .slice(0, max);
}

/** Strike + width → the pair, when the target strike is listed; unchanged otherwise. */
export function applySpreadWidth(state: SpreadTicketState, width: number, listed: TicketLegPick[]): SpreadTicketState {
  if (!state.anchor || !(width > 0)) return state;
  const target = widthTargetStrike(state.name, state.anchor.strike, width);
  const other = listed.find((l) => Math.abs(l.strike - target) < 1e-6);
  return other ? { ...state, other: { strike: other.strike, occSymbol: other.occSymbol } } : state;
}

export function spreadWidth(state: SpreadTicketState): number | null {
  if (!state.anchor || !state.other) return null;
  return Math.round(Math.abs(state.anchor.strike - state.other.strike) * 1000) / 1000;
}

/** The picked pair as legs of the named vertical (long first, as buildVertical lists them); null until two strikes are picked. */
export function ticketLegs(state: SpreadTicketState): TicketLeg[] | null {
  const { anchor, other } = state;
  if (!anchor || !other || anchor.strike === other.strike) return null;
  const byStrike = new Map([[anchor.strike, anchor.occSymbol], [other.strike, other.occSymbol]]);
  return verticalFromStrikes(state.name, anchor.strike, other.strike).map((leg) => ({
    ...leg,
    occSymbol: byStrike.get(leg.strike) as string,
  }));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The combo book off each leg's live book; null while any leg is unquoted. */
export function ticketNet(legs: TicketLeg[], quotes: Record<string, TicketBookQuote | null | undefined>): TicketNet | null {
  const book = comboBook(legs, legs.map((l) => quotes[l.occSymbol] ?? null));
  if (!book) return null;
  const debit = requireVertical(legs).netEffect === 'debit';
  return { ...book, natural: debit ? book.ask : book.bid, mid: round2((book.bid + book.ask) / 2) };
}

/** The limit a ticket starts at: the natural on a swing account (far-touch fills), the mid otherwise. */
export function seedNetLimit(net: TicketNet, symbol: string, swing: boolean): number {
  return roundToTick(swing ? net.natural : net.mid, symbol);
}

export function ticketPreviewShapes(
  state: SpreadTicketState,
  quotes: Record<string, TicketBookQuote | null | undefined>,
  quantity: number,
  limit: number,
  dte: number,
): { legs: PreviewSpreadLeg[]; spread: PreviewSpread } | null {
  const legs = ticketLegs(state);
  const net = legs ? ticketNet(legs, quotes) : null;
  if (!legs || !net || !state.expiration) return null;
  const econ = spreadEconomics(legs, limit, Math.max(1, quantity));
  const width = spreadWidth(state) as number;
  const previewLegs: PreviewSpreadLeg[] = legs.map((l) => {
    const q = quotes[l.occSymbol] as TicketBookQuote;
    return {
      side: l.side,
      option_type: l.optionType,
      strike: l.strike,
      occ_symbol: l.occSymbol,
      streamer_symbol: '',
      bid: q.bid,
      ask: q.ask,
      mark: round2((q.bid + q.ask) / 2),
    };
  });
  return {
    legs: previewLegs,
    spread: {
      kind: 'vertical',
      name: state.name,
      label: VERTICAL_LABELS[state.name],
      net_effect: requireVertical(legs).netEffect,
      width,
      expiration_date: state.expiration,
      dte,
      net: { natural: net.natural, mid: net.mid },
      max_profit: econ?.maxProfit ?? NaN,
      max_loss: econ?.maxLoss ?? NaN,
      breakeven: econ?.breakeven ?? NaN,
      buying_power: econ?.buyingPower ?? NaN,
    },
  };
}

/** Why the ticket cannot order yet; null when it can. */
export function spreadTicketProblem(
  state: SpreadTicketState,
  quotes: Record<string, TicketBookQuote | null | undefined>,
  quantity: number,
  limit: number | null,
): string | null {
  const legs = ticketLegs(state);
  if (!state.anchor) return 'Pick a strike on the ladder';
  if (!legs) return 'Pick a second strike, or a width';
  if (!ticketNet(legs, quotes)) return 'Waiting for a live quote on both legs';
  if (!(quantity > 0) || !Number.isInteger(quantity)) return 'Quantity must be a whole number of spreads';
  const width = spreadWidth(state) as number;
  if (limit === null || !(limit > 0) || limit >= width) return `The net must be above $0 and below the $${width.toFixed(2)} width`;
  return null;
}

/** The ticket's target as the preview route reads it. */
export type TicketTargetBody = { channel_code: string } | { account_number: string };

export function spreadTicketPreviewBody(input: {
  symbol: string;
  state: SpreadTicketState;
  quantity: number;
  swing: boolean;
  target: TicketTargetBody;
}): { intent: Record<string, unknown> } & TicketTargetBody {
  const legs = ticketLegs(input.state);
  if (!legs || !input.state.expiration) throw new Error('A spread ticket needs two strikes on one expiration');
  return {
    intent: {
      symbol: input.symbol.toUpperCase(),
      side: verticalDirection(input.state.name),
      instrument: 'option',
      structure: input.state.name,
      leg_occ_symbols: legs.map((l) => l.occSymbol),
      expiration_date: input.state.expiration,
      quantity: input.quantity,
      price_strategy: input.swing ? 'ask' : 'midpoint',
    },
    ...input.target,
  };
}

/** POST /api/ai/orders/place body: the typed quantity and the net limit, paper. */
export function spreadTicketPlaceBody(previewId: string, quantity: number, limit: number): {
  preview_id: string;
  overrides: { quantity: number; limit_price: number; mode: 'paper' };
} {
  return { preview_id: previewId, overrides: { quantity, limit_price: limit, mode: 'paper' } };
}
