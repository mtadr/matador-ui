/** The finished conversation on the Components page. Its prices come from the sample market. */
import type { AIChatMessage, WidgetBlock, WidgetOption } from '@/contexts/AIChatContext';
import type { Book } from '@/lib/kit/book';
import { chatAnswer, reviewOf } from '@/lib/kit/chat';
import { MINUTE } from '@/lib/kit/clock';
import { nearestStrike, optionLadder, stockPrice } from '@/lib/kit/market';

const TICKER = 'NVDA';

function ladderCard(): WidgetBlock {
  const { rows, underlyingPrice } = optionLadder(TICKER, { strikes: 7, offset: 0 });
  const near = nearestStrike(TICKER, underlyingPrice);
  const options = rows.flatMap(({ strike, call, put }) => ([['call', call], ['put', put]] as const).map(([kind, side]) => ({ strike, kind, side })))
    .map(({ strike, kind, side }, i): WidgetOption => ({
      id: i, symbol: side.occSymbol, option_type: kind, strike_price: strike, bid_price: side.bid, ask_price: side.ask, streamer_symbol: side.occSymbol,
    }));
  const picked = options.find((o) => o.option_type === 'call' && o.strike_price === near);
  return { kind: 'options_chain', symbol: TICKER, options, orderSymbol: picked?.symbol ?? null };
}

export function sampleChat(book: Book, now = Date.now()): AIChatMessage[] {
  const mark = stockPrice(TICKER, now);
  const quote: WidgetBlock = { kind: 'quote', symbol: TICKER, data: { symbol: TICKER, bid: mark - 0.01, ask: mark + 0.01, last: mark, mark } };
  const asked = [`$${TICKER}`, `Preview 2 ${TICKER} calls`] as const;
  const [look, trade] = asked.map((question) => chatAnswer(book, question));
  const orderCards: WidgetBlock[] = [];
  if (trade.tool?.name === 'place_order_preview') {
    const { preview } = trade.tool.payload;
    const verdict = reviewOf(preview);
    orderCards.push(
      { kind: 'order_preview', preview },
      { kind: 'peer_review', preview_id: preview.preview_id, streaming: false, content: verdict.summary, verdict },
    );
  }
  const message = (role: AIChatMessage['role'], i: number, content: string, widgets?: WidgetBlock[]): AIChatMessage => ({
    id: `sample-${i}`, role, content, accountNumber: null, createdAt: now - (4 - i) * MINUTE, status: 'done', ...(widgets ? { widgets } : {}),
  });
  return [
    message('user', 0, asked[0]),
    message('assistant', 1, look.text, [quote, { kind: 'chart', symbol: TICKER }, ladderCard()]),
    message('user', 2, asked[1]),
    message('assistant', 3, trade.text, orderCards),
  ];
}
