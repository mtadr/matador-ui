/**
 * The Flow page's feed. Every line is invented. Prices and trades come from
 * the sample market, so they agree with the charts. The desk lines are general
 * on purpose: they name no person and claim nothing about a real company.
 */
import { DAY, MINUTE, daysBetween, etTime, isTradingDay, todayKey, tradingDaysBefore } from '@/lib/kit/clock';
import { economicCalendar } from '@/lib/kit/events';
import { LISTINGS, contractSymbol, expirations, nearestStrike, optionQuote, stockPrice, type OptionKind } from '@/lib/kit/market';
import { hash01, seedOf } from '@/lib/kit/random';
import { getMarketHoliday } from '@/lib/marketHours';

export const FLOW_CHANNELS = ['newsroom', 'stockflow', 'optionsflow', 'alerts'] as const;
export type FlowChannel = (typeof FLOW_CHANNELS)[number];

export interface FlowMessage {
  id: string;
  channel: FlowChannel;
  author: string;
  content: string;
  fields: Array<{ name: string; value: string }>;
  posted_at: string;
}

type Line = [author: string, text: string];

/** General market talk. Each day shows a few. */
const DESK_LINES: Line[] = [
  ['Rates Desk', 'Short-term yields slip as traders lean toward a slower path for rates. Growth stocks catch a small bid.'],
  ['Rates Desk', 'Long bonds weaken after a soft auction. Buyers asked for a little more yield than expected.'],
  ['Rates Desk', 'The yield curve steepens for a third session. Banks firm up, homebuilders ease.'],
  ['Fed Watch', 'A Fed official says there is no rush to change rates and wants to see two more inflation reports first.'],
  ['Fed Watch', 'Another Fed speaker leans the other way: the job market is cooling, and waiting too long has a cost.'],
  ['Fed Watch', 'Rate futures barely move after the morning speeches. Traders still see one change by the middle of the year.'],
  ['Economic Desk', 'Shipping costs fall for a second week, an early hint that goods prices may stay calm.'],
  ['Economic Desk', 'A survey of small firms shows hiring plans holding steady while price plans edge lower.'],
  ['Economic Desk', 'Weekend spending trackers point to busy restaurants and quiet furniture stores.'],
  ['Energy Desk', 'Crude gives back its overnight gain as traders weigh higher supply against winter demand.'],
  ['Energy Desk', 'Natural gas jumps on a colder two-week forecast. Utilities lag the market.'],
  ['Sector Watch', 'Chip shares trade as a group today: the strongest and weakest names are less than two points apart.'],
  ['Sector Watch', 'Money rotates from software into industrials. Volume is average, so treat it as a lean, not a trend.'],
  ['Sector Watch', 'Discount stores beat luxury again this week as shoppers look for value.'],
  ['Earnings Desk', 'Option prices are building in larger moves than usual for next week\'s reports. Spreads cost less than single options here.'],
  ['Earnings Desk', 'So far this season, the size of the move after a report has mattered less than what firms say about next quarter.'],
  ['Volatility Desk', 'The market\'s fear gauge drifts lower into lunch. Same-week options lose value fast in a tape this quiet.'],
  ['Volatility Desk', 'Demand for index puts picks up while prices hold. Some large accounts are paying for protection.'],
  ['Currency Desk', 'The dollar steadies after a two-day slide. Big exporters give back a part of yesterday\'s gain.'],
  ['Market Desk', 'More stocks are rising than falling, but the index is flat. The largest names are holding it back.'],
];

const DESK_TIMES = ['07:42', '08:51', '10:17', '11:36', '13:08', '14:24', '15:12'];
const NAMES = Object.keys(LISTINGS);
const STOCKS = NAMES.filter((s) => s !== 'SPY' && s !== 'QQQ');
const ACTIVE = ['SPY', 'QQQ', 'NVDA', 'AAPL', 'TSLA', 'AMD', 'META', 'MSFT', 'SPY', 'NVDA'];

const pct = (n: number): string => `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(1)}%`;
const dollars = (n: number): string => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1000)}K`);
const moveOf = (symbol: string, from: number, to: number): number => (stockPrice(symbol, to) / stockPrice(symbol, from) - 1) * 100;

/** `count` different items, the same ones for the same seed. */
function pick<T>(items: T[], count: number, seed: number): T[] {
  return items.map((item, i) => ({ item, order: hash01(seed, i) })).sort((a, b) => a.order - b.order).slice(0, count).map((x) => x.item);
}

/** When the closing bell rings on `day`. */
const bell = (day: string): number => etTime(day, getMarketHoliday(day) ? '13:00' : '16:00');

type Post = Omit<FlowMessage, 'id' | 'posted_at' | 'fields'> & { at: number; fields?: FlowMessage['fields'] };

function news(day: string, seed: number): Post[] {
  const lastClose = bell(tradingDaysBefore(day, 1)[0]) - 1;
  const desk = pick(DESK_LINES, DESK_TIMES.length, seed);
  const posts: Post[] = desk.map(([author, content], i) => ({ channel: 'newsroom', author, content, at: etTime(day, DESK_TIMES[i]) }));
  const index = (at: number) => `SPY ${pct(moveOf('SPY', lastClose, at))}, QQQ ${pct(moveOf('QQQ', lastClose, at))}`;
  const movers = (at: number) => {
    const ranked = STOCKS.map((symbol) => ({ symbol, move: moveOf(symbol, lastClose, at) })).sort((a, b) => b.move - a.move);
    const list = (rows: typeof ranked) => rows.map((r) => `${r.symbol} ${pct(r.move)}`).join(', ');
    return [{ name: 'Strongest', value: list(ranked.slice(0, 3)) }, { name: 'Weakest', value: list(ranked.slice(-3).reverse()) }];
  };
  const summary = (at: number, lead: string, withMovers = false): Post => (
    { channel: 'newsroom', author: 'Market Desk', content: `**${lead}** ${index(at)} from the last close.`, at, ...(withMovers ? { fields: movers(at) } : {}) }
  );
  posts.push(summary(etTime(day, '07:05'), 'Before the open:'), summary(etTime(day, '09:46'), 'First 15 minutes:', true));
  posts.push(summary(etTime(day, '12:02'), 'Midday check:', true), summary(bell(day) + 4 * MINUTE, 'At the close:', true));
  for (const report of economicCalendar(etTime(day, '12:00')).find((d) => d.date === day)?.data ?? []) {
    const time = report.date.slice(11, 16);
    const forecast = report.estimate === null ? '' : ` Forecast ${report.estimate}, last time ${report.previous}.`;
    posts.push({ channel: 'newsroom', author: 'Economic Desk', content: `**Due at ${time} ET: ${report.event}.**${forecast}`, at: etTime(day, time) - 10 * MINUTE });
  }
  return posts;
}

function stockPrints(day: string, seed: number): Post[] {
  return pick(NAMES, 11, seed + 1).map((symbol, i) => {
    const at = etTime(day, '09:38') + Math.floor((i + hash01(seed + 2, i)) * 33) * MINUTE;
    const price = stockPrice(symbol, at);
    const shares = Math.round((4e6 + hash01(seed + 3, i) * 5e7) / price / 1000) * 1000;
    const vsOpen = moveOf(symbol, etTime(day, '09:30'), at);
    return {
      channel: 'stockflow', author: 'Large Trades', at,
      content: `**${symbol}** ${shares.toLocaleString('en-US')} shares in one trade at $${price.toFixed(2)}`,
      fields: [{ name: 'Value', value: dollars(shares * price) }, { name: 'Since the open', value: pct(vsOpen) }],
    };
  });
}

function optionTrades(day: string, seed: number): Post[] {
  return Array.from({ length: 16 }, (_, i) => {
    const at = etTime(day, '09:34') + Math.floor((i + hash01(seed + 4, i)) * 23) * MINUTE;
    const underlying = i % 3 === 2 ? STOCKS[Math.floor(hash01(seed + 5, i) * STOCKS.length)] : ACTIVE[i % ACTIVE.length];
    const kind: OptionKind = hash01(seed + 6, i) < 0.52 ? 'call' : 'put';
    const spot = stockPrice(underlying, at);
    const strike = nearestStrike(underlying, spot * (1 + (kind === 'call' ? 1 : -1) * hash01(seed + 7, i) * 0.04));
    const dates = expirations(at).filter((e) => e.dte >= 2);
    const { date: expiration, dte } = dates[Math.floor(hash01(seed + 8, i) * Math.min(dates.length, 7))];
    const parts = { underlying, expiration, kind, strike };
    const quote = optionQuote({ ...parts, symbol: contractSymbol(parts) }, at);
    const size = 200 + Math.round(hash01(seed + 9, i) * 38) * 100;
    const atAsk = hash01(seed + 10, i) < 0.6;
    const price = atAsk ? quote.ask : quote.bid;
    const [, month, date] = expiration.split('-').map(Number);
    return {
      channel: 'optionsflow', author: hash01(seed + 11, i) < 0.5 ? 'Sweeps' : 'Blocks', at,
      content: `**${underlying} ${strike} ${kind === 'call' ? 'Call' : 'Put'} ${month}/${date}** ${size.toLocaleString('en-US')} contracts ${atAsk ? 'bought at the ask' : 'sold at the bid'}`,
      fields: [
        { name: 'Premium', value: dollars(size * price * 100) }, { name: 'Price', value: `$${price.toFixed(2)}` },
        { name: 'Stock', value: `$${spot.toFixed(2)}` }, { name: 'Days left', value: String(dte) },
      ],
    };
  });
}

function alerts(day: string, seed: number): Post[] {
  const open = etTime(day, '09:30');
  return pick(['SPY', 'QQQ', 'NVDA', 'AAPL', 'TSLA', 'AMD'], 5, seed + 12).map((symbol, i) => {
    const at = open + Math.floor(18 + (i + hash01(seed + 13, i)) * 62) * MINUTE;
    const price = stockPrice(symbol, at);
    const up = price >= stockPrice(symbol, open);
    return {
      channel: 'alerts', author: i % 2 ? 'Pullback alerts' : 'Morning breakout', at,
      content: `${symbol} is ${up ? 'above' : 'below'} its opening price at $${price.toFixed(2)}`,
    };
  });
}

/** How far a stock has moved on `day`, in percent, from the close before to now or that day's bell. */
export function moveSinceClose(symbol: string, day: string, now = Date.now()): number {
  return moveOf(symbol, bell(tradingDaysBefore(day, 1)[0]) - 1, Math.min(now, bell(day)));
}

const cache = new Map<string, FlowMessage[]>();

/** One trading day of the feed, newest first. */
function dayMessages(day: string): FlowMessage[] {
  const known = cache.get(day);
  if (known) return known;
  const seed = seedOf(`flow ${day}`);
  const end = bell(day) + 5 * MINUTE;
  const rows = [...news(day, seed), ...stockPrints(day, seed), ...optionTrades(day, seed), ...alerts(day, seed)]
    .filter((p) => p.at <= end && (p.channel === 'newsroom' || p.at < bell(day)))
    .sort((a, b) => b.at - a.at)
    .map(({ at, fields = [], ...post }, i) => ({ ...post, fields, id: `${day}-${i}`, posted_at: new Date(at).toISOString() }));
  cache.set(day, rows);
  return rows;
}

/** The latest day with a post. Before 07:05 on a trading day, that is the day before. */
export function latestFlowDay(now = Date.now()): string {
  const today = todayKey(now);
  return isTradingDay(today) && now >= etTime(today, '07:05') ? today : tradingDaysBefore(today, 1)[0];
}

/** What had been posted on `day` by now, with the trading days on either side. */
export function flowFeed(wanted: string | null, now = Date.now()) {
  const latest = latestFlowDay(now);
  const usable = wanted && /^\d{4}-\d{2}-\d{2}$/.test(wanted) && wanted < latest && daysBetween(wanted, latest) < 365 && isTradingDay(wanted);
  const date = usable ? wanted : latest;
  const messages = dayMessages(date).filter((m) => Date.parse(m.posted_at) <= now);
  const after = date === latest ? null : [1, 2, 3, 4, 5].map((n) => todayKey(etTime(date, '12:00') + n * DAY)).find(isTradingDay) ?? null;
  const counts = Object.fromEntries(FLOW_CHANNELS.map((c) => [c, messages.filter((m) => m.channel === c).length])) as Record<FlowChannel, number>;
  return { date, previous: tradingDaysBefore(date, 1)[0], next: after, messages, counts };
}
