/**
 * The chat's scripted answers. No AI model runs here: a few words in the
 * question pick an answer, and its numbers come from the sample market and
 * book. To use a real assistant, answer `POST /api/ai/chat` with the same events.
 */
import { exitPrice, labelOf, profitOf, BookError, type Book } from '@/lib/kit/book';
import { earningsCalendar, upcomingEvents } from '@/lib/kit/events';
import { LISTINGS, contractSymbol, expirations, listingOf, nearestStrike, optionLadder, stockPrice } from '@/lib/kit/market';
import { previewOrder, previewTitle } from '@/lib/kit/order-preview';
import type { ClosePositionEntry, OrderPreviewWidgetData, PeerReviewVerdictData } from '@/contexts/AIChatContext';

type Tool =
  | { name: 'place_order_preview'; payload: { ok: true; preview: OrderPreviewWidgetData } }
  | { name: 'close_position'; payload: { status: 'pending_confirm'; ticker: string; positions: ClosePositionEntry[] } };

export interface ChatAnswer {
  text: string;
  followUps: string[];
  tool?: Tool;
}

const money = (n: number): string => `$${n.toFixed(2)}`;
const signed = (n: number): string => `${n < 0 ? '−' : '+'}${money(Math.abs(n))}`;

/** The first ticker in a question. Short words such as "A" count only in capitals or after a "$". */
function tickerIn(question: string): string | null {
  const marked = /\$([a-z]{1,6})\b/i.exec(question)?.[1].toUpperCase();
  if (marked && listingOf(marked)) return marked;
  const words = question.match(/[A-Za-z]+/g) ?? [];
  const known = (w: string) => Object.hasOwn(LISTINGS, w);
  return words.find((w) => w === w.toUpperCase() && known(w)) ?? words.find((w) => w.length >= 3 && known(w.toUpperCase()))?.toUpperCase() ?? null;
}

export function closeEntries(book: Book, ticker: string): ClosePositionEntry[] {
  return book.positions
    .filter((p) => p.legs[0].contract.underlying === ticker && book.account(p.account).kind === 'paper')
    .map((p) => ({ account_number: p.account, symbol: labelOf(p.legs), quantity: p.quantity, market_position: 'long', is_live: false }));
}

function positionsAnswer(book: Book): ChatAnswer {
  const open = book.positions.filter((p) => book.account(p.account).kind === 'paper');
  if (open.length === 0) return { text: 'You have no open paper trades right now.', followUps: ['Preview 1 SPY call', 'Preview an SPY call spread'] };
  const rows = open.map((p) => {
    const now = exitPrice(p.legs);
    return `| ${labelOf(p.legs).replace(/\s+/g, ' ')} | ${p.quantity} | ${money(p.openPrice)} | ${money(now)} | ${signed(profitOf(p, now))} |`;
  });
  const total = open.reduce((sum, p) => sum + profitOf(p, exitPrice(p.legs)), 0);
  const tickers = [...new Set(open.map((p) => p.legs[0].contract.underlying))];
  return {
    text: `You have **${open.length} open paper trade${open.length === 1 ? '' : 's'}**, ${signed(total)} in all.\n\n| Trade | Qty | Paid | Now | P&L |\n|---|---|---|---|---|\n${rows.join('\n')}`,
    followUps: [`Close ${tickers[0]}`, `$${tickers[0]}`],
  };
}

function closeAnswer(book: Book, ticker: string): ChatAnswer {
  const positions = closeEntries(book, ticker);
  if (positions.length === 0) return { text: `You have no open paper trades in ${ticker}.`, followUps: ['Show my positions', `Preview 1 ${ticker} call`] };
  return {
    text: `This closes every open paper trade in ${ticker} at the sample market price. Nothing happens until you confirm.`,
    followUps: ['Show my positions'],
    tool: { name: 'close_position', payload: { status: 'pending_confirm', ticker, positions } },
  };
}

const DEFAULT_CHANNEL = 0;

function orderAnswer(book: Book, ticker: string, question: string, channelCode: unknown): ChatAnswer {
  const bearish = /\b(puts?|short|bear(ish)?)\b/i.test(question);
  const quantity = Math.min(50, Number(/\b(\d{1,2})\b/.exec(question)?.[1]) || 1);
  const channel_code = typeof channelCode === 'string' && channelCode ? channelCode : book.channels[DEFAULT_CHANNEL].code;
  const common = { symbol: ticker, quantity, side: 'buy', take_profit_pct: 50, stop_loss_pct: 25 };
  const intent = /\bspread\b/i.test(question) ? { ...common, ...spreadIntent(ticker, bearish) } : { ...common, option_type: bearish ? 'put' : 'call' };
  const preview = previewOrder(book, { channel_code, intent });
  return {
    text: `Here is a paper order for **${previewTitle(preview)}** at a ${money(preview.entry.limit_price)} limit. Review it before you place it.`,
    followUps: ['Show my positions', `${ticker} options`],
    tool: { name: 'place_order_preview', payload: { ok: true, preview } },
  };
}

/** A debit spread that buys the strike nearest the price. */
function spreadIntent(ticker: string, bearish: boolean) {
  const { strikeStep } = listingOf(ticker)!;
  const near = nearestStrike(ticker, stockPrice(ticker, Date.now()));
  const kind = bearish ? 'put' as const : 'call' as const;
  const far = near + Math.max(5, strikeStep) * (bearish ? -1 : 1);
  const expiration = (expirations().find((e) => e.dte >= 14) ?? expirations()[0]).date;
  const occ = (strike: number) => contractSymbol({ underlying: ticker, expiration, kind, strike });
  return { structure: bearish ? 'bear_put' : 'bull_call', leg_occ_symbols: [occ(near), occ(far)] };
}

function optionsAnswer(ticker: string): ChatAnswer {
  const { rows, expiration, dte, underlyingPrice } = optionLadder(ticker, { strikes: 7, offset: 0 });
  const lines = rows.map((r) => `| ${money(r.call.bid)} × ${money(r.call.ask)} | **${r.strike}** | ${money(r.put.bid)} × ${money(r.put.ask)} |`);
  return {
    text: `${ticker} is at ${money(underlyingPrice)}. These options expire ${expiration}, in ${dte} days.\n\n| Call bid × ask | Strike | Put bid × ask |\n|---|---|---|\n${lines.join('\n')}`,
    followUps: [`Preview 1 ${ticker} call`, `Preview 1 ${ticker} put`, `Preview a ${ticker} call spread`],
  };
}

const earningsOf = (book: Book, ticker: string) => (
  earningsCalendar(new Set(book.positions.map((p) => p.legs[0].contract.underlying))).flatMap((d) => d.data).find((e) => e.symbol === ticker)
);

function catalystsAnswer(book: Book, ticker: string): ChatAnswer {
  const report = earningsOf(book, ticker);
  const events = upcomingEvents().briefing.upcoming_events.slice(0, 3).map((e) => `- ${e}`);
  const own = report ? `${ticker} reports earnings on **${report.date}**.` : `${ticker} has no earnings report on this week's sample calendar.`;
  return { text: `${own} Dates that can move the whole market:\n\n${events.join('\n')}`, followUps: [`Analyst estimates on ${ticker}`, `${ticker} options`] };
}

function estimatesAnswer(book: Book, ticker: string): ChatAnswer {
  const eps = earningsOf(book, ticker)?.epsEstimated;
  return {
    text: typeof eps === 'number' ? `The sample calendar expects earnings of **${money(eps)} a share** from ${ticker}. The number is made for demo.` : `The sample calendar has no estimate for ${ticker} this week.`,
    followUps: [`Catalysts on ${ticker}`, `$${ticker}`],
  };
}

const HELP: ChatAnswer = {
  text: 'I answer from a script, with sample data. Try one of these:\n\n- **$NVDA** for a quote, a chart and options\n- **Show my positions**\n- **Preview 2 AAPL calls**, or **an SPY call spread**\n- **Close SPY**',
  followUps: ['$NVDA', 'Show my positions', 'Preview 2 AAPL calls'],
};

export function chatAnswer(book: Book, question: string, channelCode?: unknown): ChatAnswer {
  const ticker = tickerIn(question);
  const asks = (words: RegExp) => words.test(question);
  try {
    if (ticker && asks(/\b(close|exit|sell)\b/i)) return closeAnswer(book, ticker);
    if (ticker && asks(/\b(buy|order|preview|trade|long|short)\b/i)) return orderAnswer(book, ticker, question, channelCode);
    if (ticker && asks(/\b(estimates?|analysts?)\b/i)) return estimatesAnswer(book, ticker);
    if (ticker && asks(/\b(catalysts?|earnings|events?|news)\b/i)) return catalystsAnswer(book, ticker);
    if (ticker && asks(/\b(options?|chain|calls?|puts?|ladder)\b/i)) return optionsAnswer(ticker);
    if (asks(/\b(positions?|portfolio|holdings?|open trades?|p&l)/i)) return positionsAnswer(book);
    if (ticker) return { text: `**${ticker}** is at ${money(stockPrice(ticker, Date.now()))} in the sample market.`, followUps: [`Preview 1 ${ticker} call`, `Catalysts on ${ticker}`, `${ticker} options`] };
  } catch (err) {
    if (err instanceof BookError) return { text: err.message, followUps: ['Show my positions'] };
    throw err;
  }
  return HELP;
}

/** The second opinion under an order. It is scripted too, and reads only the order's own numbers. */
export function reviewOf(preview: OrderPreviewWidgetData): PeerReviewVerdictData {
  const gap = preview.quote.ask - preview.quote.bid;
  const wide = gap / preview.quote.mark > 0.08;
  const dte = preview.contract?.dte ?? preview.spread?.dte ?? 0;
  return {
    bias: { rating: preview.side === 'buy' ? 'bullish' : 'bearish', rationale: preview.spread ? 'Both legs lean the same way, and the loss has a limit.' : 'One contract type, one direction.' },
    setup: { rating: wide ? 'wide quote' : 'tight quote', rationale: `The bid and ask are ${money(gap)} apart. The limit sits at the ${preview.entry.price_strategy}.` },
    risk: { rating: `${dte} days`, rationale: `The most this order can lose is ${money(preview.est_total_cost)}.` },
    summary: wide ? 'Some concern: the quote is wide, so a fill at the limit may take a while.' : 'Looks aligned. This is a sample review, not advice.',
  };
}

const PIECE_MS = 28;

/** Sends events one at a time, the way a real assistant's answer arrives. */
function eventStream(events: Array<[name: string, data: unknown]>): Response {
  const encoder = new TextEncoder();
  let next = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (next >= events.length) return controller.close();
      const [name, data] = events[next];
      next += 1;
      await new Promise((resolve) => setTimeout(resolve, PIECE_MS));
      controller.enqueue(encoder.encode(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`));
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

const inPieces = (text: string): Array<[string, unknown]> => (text.match(/\S+\s*|\s+/g) ?? []).map((piece) => ['delta', { type: 'text', text: piece }]);

export function streamChat(book: Book, body: Record<string, unknown>): Response {
  const messages = Array.isArray(body.messages) ? (body.messages as Array<{ content?: unknown }>) : [];
  const answer = chatAnswer(book, String(messages.at(-1)?.content ?? ''), body.channelCode);
  return eventStream([
    ['start', {}],
    ...(answer.tool ? [['delta', { type: 'tool_result', ...answer.tool }] as [string, unknown]] : []),
    ...inPieces(answer.text),
    ['delta', { type: 'text', text: `\n<followups>${JSON.stringify(answer.followUps)}</followups>` }],
    ['done', {}],
  ]);
}

export function streamReview(preview: OrderPreviewWidgetData): Response {
  const verdict = reviewOf(preview);
  return eventStream([['start', { cached: false }], ...inPieces(verdict.summary), ['verdict', { verdict }], ['done', {}]]);
}
