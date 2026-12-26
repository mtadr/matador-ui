/** Checks an order before it is placed: the ticket and the chat both start here. */
import { BookError, contractOf, isCredit, priceOf, spreadOf, type Book, type Leg } from '@/lib/kit/book';
import { daysBetween, todayKey } from '@/lib/kit/clock';
import { contractSymbol, expirations, nearestStrike, optionQuote, stockPrice, type OptionKind } from '@/lib/kit/market';
import { roundToTick } from '@/lib/priceTick';
import { VERTICAL_LABELS, verticalPayoff } from '@/lib/spreadMath';
import type { OrderPreviewWidgetData } from '@/contexts/AIChatContext';

type Body = Record<string, unknown>;

interface CheckedOrder { account: string; side: 'buy' | 'sell'; legs: Leg[] }

/** Previews waiting to be placed, by id. */
const waiting = new Map<string, CheckedOrder>();
const shown = new Map<string, OrderPreviewWidgetData>();

export const previewById = (id: string): OrderPreviewWidgetData | undefined => shown.get(id);

/** The checked order behind a preview. It can be placed once. */
export function takePreview(id: string): CheckedOrder {
  const order = waiting.get(id);
  if (!order) throw new BookError('This preview expired. Try the order again.');
  waiting.delete(id);
  return order;
}

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const percent = (v: unknown): number | undefined => (Number(v) > 0 ? Number(v) : undefined);

/** The channel an order names, or the account's own when it names an account. */
export function channelFor(book: Book, body: Body) {
  const channel = book.channels.find((c) => c.code === body.channel_code);
  const number = channel?.account_number ?? (text(body.channel_code).replace(/^account:/, '') || text(body.account_number));
  const account = book.paperAccount(number);
  return { code: channel?.code ?? `account:${number}`, name: channel?.name ?? account.nickname, account_number: number, mode: 'paper' as const };
}

/** The contract an order names by its symbol, or by its type, strike and expiration. */
function contractFrom(intent: Body): string {
  if (intent.occ_symbol) return text(intent.occ_symbol);
  const underlying = text(intent.symbol);
  const kind: OptionKind = intent.option_type === 'put' ? 'put' : 'call';
  const dates = expirations();
  const expiration = text(intent.expiration_date) || (dates.find((e) => e.dte >= (Number(intent.expiration_days) || 7)) ?? dates[0]).date;
  const strike = Number(intent.strike_price) || nearestStrike(underlying, stockPrice(underlying, Date.now()));
  return contractSymbol({ underlying, expiration, kind, strike });
}

/** Marks which leg is short, so the pair makes the spread the order named. */
function sideLegs(legs: Leg[], name: string): void {
  const [low, high] = [...legs].sort((a, b) => a.contract.strike - b.contract.strike);
  const longIsLow = name === 'bull_call' || name === 'bull_put';
  (longIsLow ? high : low).side = 'short';
  if (spreadOf(legs)?.name !== name) throw new BookError('These two contracts do not make that spread');
}

const cents = (n: number): number => Math.round(n * 100) / 100;

export function previewOrder(book: Book, body: Body): OrderPreviewWidgetData {
  const intent = body.intent as Body;
  const channel = channelFor(book, body);
  const symbols = Array.isArray(intent.leg_occ_symbols) ? intent.leg_occ_symbols.map(String) : [contractFrom(intent)];
  const contracts = symbols.map(contractOf);
  if (contracts.some((c) => c.expiration <= todayKey())) throw new BookError('Same-day contracts are off: pick an expiration at least 1 day out.');
  const legs: Leg[] = contracts.map((contract) => ({ contract, side: 'long' }));
  if (legs.length === 2) sideLegs(legs, text(intent.structure));
  const side = legs.length === 1 && intent.side === 'sell' ? 'sell' : 'buy';
  const [first] = contracts;
  const { bid, ask } = priceOf(legs);
  const mark = cents((bid + ask) / 2);
  const strategy = intent.price_strategy === 'bid' || intent.price_strategy === 'ask' ? intent.price_strategy : 'midpoint';
  const limit = roundToTick({ bid, ask, midpoint: mark }[strategy], first.underlying);
  const quantity = Math.max(1, Math.trunc(Number(intent.quantity)) || 1);
  const [target, stop] = [percent(intent.take_profit_pct), percent(intent.stop_loss_pct)];
  // A credit spread gains as its price falls.
  const up = isCredit(legs) || side === 'sell' ? -1 : 1;
  const bracket = {
    ...(target ? { take_profit_pct: target, take_profit_price: roundToTick(limit * (1 + (up * target) / 100), first.underlying) } : {}),
    ...(stop ? { stop_loss_pct: stop, stop_loss_price: roundToTick(limit * (1 - (up * stop) / 100), first.underlying) } : {}),
  };
  const id = `preview-${book.nextId()}`;
  waiting.set(id, { account: channel.account_number, side, legs });
  const dte = daysBetween(todayKey(), first.expiration);
  const spread = spreadFacts(legs, bid, ask, limit, quantity, dte);
  const preview: OrderPreviewWidgetData = {
    preview_id: id, idempotency_key: id, symbol: first.underlying, instrument: 'option', quantity, channel, bracket, warnings: [],
    side: spread ? (spread.structure.startsWith('bull') ? 'buy' : 'sell') : side,
    quote: { bid, ask, mark, quoted_at: new Date().toISOString() },
    entry: { price_strategy: strategy, limit_price: limit },
    est_total_cost: spread ? spread.spread.buying_power : cents(limit * quantity * 100),
    ...(spread ?? {
      contract: { occ_symbol: first.symbol, streamer_symbol: first.symbol, strike: first.strike, expiration_date: first.expiration, option_type: first.kind, dte },
    }),
  };
  shown.set(id, preview);
  return preview;
}

function spreadFacts(legs: Leg[], bid: number, ask: number, limit: number, quantity: number, dte: number) {
  const shape = spreadOf(legs);
  if (!shape) return null;
  const payoff = verticalPayoff(shape, limit);
  return {
    structure: shape.name,
    legs: legs.map(({ side, contract }) => {
      const quote = optionQuote(contract, Date.now());
      return { side, option_type: contract.kind, strike: contract.strike, occ_symbol: contract.symbol, streamer_symbol: contract.symbol, bid: quote.bid, ask: quote.ask, mark: quote.mark };
    }),
    spread: {
      kind: 'vertical' as const, name: shape.name, label: VERTICAL_LABELS[shape.name], net_effect: shape.netEffect, width: shape.width,
      expiration_date: legs[0].contract.expiration, dte, net: { natural: isCredit(legs) ? bid : ask, mid: cents((bid + ask) / 2) },
      max_profit: payoff.maxProfit, max_loss: payoff.maxLoss, breakeven: payoff.breakeven, buying_power: cents(payoff.maxLoss * quantity * 100),
    },
  };
}

/** The order as one line, such as "2 × NVDA 155 call". */
export const previewTitle = (p: OrderPreviewWidgetData): string => (
  p.contract ? `${p.quantity} ${p.symbol} ${p.contract.strike} ${p.contract.option_type}${p.quantity > 1 ? 's' : ''}` : `${p.quantity} ${p.symbol} ${p.spread?.label.toLowerCase() ?? 'spread'}`
);

