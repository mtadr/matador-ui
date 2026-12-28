import { CHECK_RECIPES, CHECK_TEMPLATES, WATCHDOG_RECIPES, WATCHDOG_TEMPLATES, checkRecipeTemplates, watchdogRecipeTemplates } from '@/lib/kit/rule-templates';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer } from '@/lib/kit/api';
import { Book, capitalOf, exitPrice, profitOf } from '@/lib/kit/book';
import { DAY, addDays, etTime, isTradingDay, marketCloseTime, todayKey, tradingDaysBefore } from '@/lib/kit/clock';
import { briefingTime, dailyBriefing, researchDays } from '@/lib/kit/briefing';
import { earningsCalendar, economicCalendar, publishedReports, upcomingEvents } from '@/lib/kit/events';
import { FLOW_CHANNELS, flowFeed } from '@/lib/kit/flow';
import { LISTINGS, optionLadder, optionQuote, stockPrice } from '@/lib/kit/market';
import { LIVE, TRADE_PAGE } from '@/lib/kit/seed';
import { redeemLink, requestLink } from '@/lib/kit/session';
import { flowSignals, sampleTrades, type FlowSignal } from '@/lib/kit/signals';

const MAIN = 'PAPER-DEMO-01';

async function call(book: Book, method: string, path: string, body?: Record<string, unknown>) {
  const res = answer(book, method, new URL(`/api/${path}`, 'http://localhost'), body);
  return { status: res.status, body: await res.json() };
}

/** Previews and places an order the way the ticket does. */
async function order(book: Book, intent: Record<string, unknown>, limit: number, quantity = 1) {
  const shown = await call(book, 'POST', 'ai/orders/preview', { account_number: MAIN, intent: { quantity, ...intent } });
  if (shown.status !== 200) return shown;
  return call(book, 'POST', 'ai/orders/place', { preview_id: shown.body.preview.preview_id, overrides: { quantity, limit_price: limit } });
}

function spyCalls() {
  return optionLadder('SPY', { strikes: 9, expiration: null, offset: 0 }).rows.map(({ call: c }) => ({ symbol: c.occSymbol, ask: c.ask }));
}

test('a paper trade can be placed, seen and closed', async () => {
  const book = new Book();
  const before = book.positions.length;
  const cash = book.cash(MAIN);
  const { symbol, ask } = spyCalls()[4];
  const placed = await order(book, { occ_symbol: symbol, side: 'buy' }, ask + 1);
  assert.equal(placed.body.ok, true);
  assert.equal(book.positions.length, before + 1);
  assert.ok(book.cash(MAIN) < cash);

  const holdings = await call(book, 'GET', `paper-accounts/holdings?account=${MAIN}`);
  assert.ok(JSON.stringify(holdings.body.holdings).includes(symbol));

  const closed = await call(book, 'POST', 'positions/close', { accountNumber: MAIN, symbol: 'SPY' });
  assert.equal(closed.body.status, 'liquidated');
  assert.ok(!book.positions.some((p) => p.account === MAIN && p.legs[0].contract.underlying === 'SPY'));
});

test('a vertical spread opens as one trade and closes as one', async () => {
  const book = new Book();
  const [a, b] = [spyCalls()[4], spyCalls()[6]];
  const placed = await order(book, { structure: 'bull_call', leg_occ_symbols: [a.symbol, b.symbol] }, 5);
  assert.equal(placed.body.ok, true);
  const spread = book.positions.at(-1)!;
  assert.equal(spread.legs.length, 2);
  await call(book, 'POST', `positions/structures/${spread.id}/close`);
  assert.ok(!book.positions.includes(spread));
});

test('a low limit rests, and can be canceled', async () => {
  const book = new Book();
  const before = book.orders.length;
  await order(book, { occ_symbol: spyCalls()[4].symbol, side: 'buy' }, 0.05);
  assert.equal(book.orders.length, before + 1);
  await call(book, 'DELETE', `paper-accounts/${MAIN}/working-orders?id=${book.orders.at(-1)!.id}`);
  assert.equal(book.orders.length, before);
});

test('an order larger than the buying power is refused', async () => {
  const refused = await order(new Book(), { occ_symbol: spyCalls()[0].symbol, side: 'buy' }, 90, 100);
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /buying power/);
});

test('unknown paths and symbols answer 404 and never reach a network', async () => {
  assert.equal((await call(new Book(), 'GET', 'nothing/here')).status, 404);
  assert.equal((await call(new Book(), 'GET', 'option-ladder?symbol=TOOLONG')).status, 404);
});

test('any symbol gets its own sample chart, options and trades', async () => {
  const book = new Book();
  for (const symbol of ['IBM', 'F', 'ZZZZ']) {
    const chart = await call(book, 'GET', `candles?symbol=${symbol}&interval=10m&days=2`);
    assert.equal(chart.status, 200);
    assert.ok(chart.body.candles.length > 20);
    assert.ok(stockPrice(symbol, Date.now()) > 0);
    const occ = optionLadder(symbol, { strikes: 5, expiration: null, offset: 0 }).rows[2].call;
    assert.ok(occ);
    assert.equal((await call(book, 'GET', `option-quote?symbol=${encodeURIComponent(occ.occSymbol)}`)).status, 200);
  }
  assert.notEqual(stockPrice('IBM', Date.now()), stockPrice('ZZZZ', Date.now()));
});

test('a contract chart that starts on a holiday shows the last trading day', async () => {
  const symbol = spyCalls()[0].symbol;
  const from = etTime('2026-12-25', '09:30');
  const { body } = await call(new Book(), 'GET', `option-price-history?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${etTime('2026-12-25', '18:00')}`);
  assert.ok(body.points.length > 100);
  assert.ok(body.points.every((p: { t: number }) => p.t * 1000 < from));
});

test('the "zero trades" day has no trades, and its note says so', () => {
  const book = new Book();
  const note = book.notes.find((n) => n.notes.includes('Zero trades'))!;
  assert.ok(note);
  assert.equal(book.transactions.filter((t) => t['transaction-date'] === note.trade_date).length, 0);
});

/** Wins as a share of wins and losses, by day and by trade, for one month. */
function winRates(book: Book, month: string) {
  const net = new Map<string, { day: string; pnl: number }>();
  for (const r of book.ledger) {
    if (r.positionId === null || book.positions.some((p) => p.id === r.positionId)) continue;
    // A trade counts on the day it closes, and the ledger is in time order.
    net.set(String(r.positionId), { day: todayKey(r.at), pnl: (net.get(String(r.positionId))?.pnl ?? 0) + r.amount });
  }
  for (const [id, { day }] of net) if (!day.startsWith(month)) net.delete(id);
  const days = new Map<string, number>();
  for (const { day, pnl } of net.values()) days.set(day, (days.get(day) ?? 0) + pnl);
  const rate = (all: number[]) => all.filter((n) => n > 0.001).length / all.filter((n) => Math.abs(n) > 0.001).length;
  return { byDay: rate([...days.values()]), byTrade: rate([...net.values()].map((r) => r.pnl)) };
}

test('last month wins 65 to 80% and every other month 45 to 65%, by day and by trade', () => {
  for (const at of ['2026-12-26', '2027-01-20', '2027-04-30', '2027-08-31']) {
    const book = new Book(etTime(at, '20:30'));
    let month = at.slice(0, 7);
    for (let back = 0; back <= 6; back++) {
      const [low, high] = back === 1 ? [0.65, 0.8] : [0.45, 0.65];
      for (const [by, rate] of Object.entries(winRates(book, month))) assert.ok(rate >= low && rate <= high, `${at}, ${month}, ${by}: ${rate}`);
      month = addDays(`${month}-01`, -1).slice(0, 7);
    }
  }
});

test('the total stays between $35k and $150k at every close', () => {
  for (const at of ['2026-12-26', '2027-02-16', '2027-08-31']) {
    const now = etTime(at, '12:00');
    const book = new Book(now);
    const start = todayKey(book.ledger[0].at);
    for (const day of tradingDaysBefore(at, 160).filter((d) => d >= start)) {
      const values = book.accounts.map((a) => ({ kind: a.kind, value: book.equity(a.number, etTime(day, '16:05')) }));
      const live = values.filter((v) => v.kind === 'live').reduce((sum, v) => sum + v.value, 0);
      const all = values.reduce((sum, v) => sum + v.value, 0);
      assert.ok(live >= 35_000 && all <= 150_000, `${day}: live ${live}, all ${all}`);
    }
  }
});

test('today fills up as the day goes on, and never changes a past day', () => {
  for (const day of ['2026-12-28', '2027-01-04', '2027-03-15', '2027-06-01']) {
    const at = (time: string) => {
      const now = etTime(day, time);
      const rows = new Book(now).transactions;
      assert.ok(rows.every((t) => Date.parse(t['executed-at']) <= now), `${day} ${time} has a trade from the future`);
      const fills = rows.map((t) => [t.symbol, t.price, t['executed-at'], t['account-number']].join(' '));
      return { today: fills.filter((_, i) => rows[i]['transaction-date'] === day), past: new Set(rows.filter((t) => t['transaction-date'] < day && t.action.endsWith('Close')).map((t) => `${t.symbol} ${t.price} ${t['executed-at']}`)) };
    };
    const [early, noon, late] = ['08:00', '12:00', '18:00'].map(at);
    assert.deepEqual([early, noon, late].map((x) => x.today.length), [0, 6, 10]);
    assert.ok(noon.today.every((fill) => late.today.includes(fill)));
    assert.deepEqual(noon.past, early.past);
    assert.deepEqual(late.past, early.past);
  }
  const weekend = new Book(etTime('2026-12-26', '12:00')).transactions;
  assert.equal(weekend.filter((t) => t['transaction-date'] === '2026-12-26').length, 0);
});

test('the sample book builds, stays modest and adds up on any date', () => {
  for (let i = 0; i < 12; i++) {
    const now = Date.parse('2027-01-01T15:00:00Z') + i * 31.3 * DAY;
    const book = new Book(now, 'all');
    assert.equal(book.positions.length, 9);
    for (const p of book.positions) {
      const gain = profitOf(p, exitPrice(p.legs, now)) / capitalOf(p.legs, p.openPrice, p.quantity);
      assert.ok(Math.abs(gain) < 0.6, `${p.legs[0].contract.symbol} is ${gain} at ${new Date(now).toISOString()}`);
    }
    for (const a of book.accounts) assert.equal(book.ledger.filter((r) => r.account === a.number).at(-1)!.balance, book.cash(a.number));
  }
});

test('prices do not jump overnight or over a weekend', () => {
  const days = tradingDaysBefore('2027-03-01', 40);
  for (const day of days) {
    let next = addDays(day, 1);
    while (!isTradingDay(next)) next = addDays(next, 1);
    const gap = stockPrice('SPY', etTime(next, '04:00')) / stockPrice('SPY', etTime(day, '20:00') - 1) - 1;
    assert.ok(Math.abs(gap) < 0.012, `${day}: ${gap}`);
  }
});

test('the events panel is never empty, and only names trading days', () => {
  for (let i = 0; i < 60; i++) {
    const now = Date.parse('2026-12-20T15:00:00Z') + i * DAY;
    const days = economicCalendar(now);
    assert.ok(days.length > 0 && earningsCalendar(new Set(), now).length > 0);
    assert.ok(days.every((d) => isTradingDay(d.date) && d.data.length > 0));
  }
});

test('the size filter changes the earnings list on every day', () => {
  for (const { date, data } of earningsCalendar(new Set(), Date.parse('2026-12-14T15:00:00Z'))) {
    const counts = [10, 50, 100, 250, 500].map((floor) => data.filter((e) => (e.marketCap ?? 0) >= floor * 1e9).length);
    assert.ok(counts.every((n, i) => n > 0 && (i === 0 || n < counts[i - 1])), `${date}: ${counts}`);
  }
});

test('earnings names can be opened and priced', async () => {
  const book = new Book(Date.parse('2026-12-16T15:00:00Z'));
  for (const e of earningsCalendar(new Set(), Date.parse('2026-12-14T15:00:00Z')).flatMap((d) => d.data)) {
    const { status } = await call(book, 'GET', `candles?symbol=${e.symbol}&interval=5m&days=1`);
    assert.equal(status, 200, e.symbol);
  }
});

test('upcoming events are mostly more than reports and earnings, all year', () => {
  for (let i = 0; i < 365; i++) {
    const now = Date.parse('2026-12-20T15:00:00Z') + i * DAY;
    const lines = upcomingEvents(now).briefing.upcoming_events;
    assert.ok(lines.length >= 7 && lines.length <= 10, `${new Date(now).toISOString()}: ${lines.length}`);
    assert.equal(new Set(lines).size, lines.length);
    assert.equal(lines.filter((l) => l.startsWith('ONGOING')).length, 1);
    assert.ok(lines.every((l) => l.length < 420 && l.endsWith('.')), lines.join('\n'));
  }
});

test('the briefing agrees with the sample prices, and next week waits for the weekend', () => {
  const friday = Date.parse('2026-12-18T15:00:00Z');
  const row = dailyBriefing(friday);
  assert.match(row.market_context ?? '', new RegExp(`\\$${stockPrice('SPY', etTime('2026-12-17', '16:00')).toFixed(2)}`));
  assert.ok(row.briefing?.sector_rotation?.includes('INFLOWS') && row.briefing.risk_flags?.length);
  assert.ok(publishedReports(friday).every((d) => d.date < '2026-12-21'));
  assert.ok(publishedReports(friday + DAY).some((d) => d.date >= '2026-12-21'));
});

test('each research day has six picks at its own prices, and older days are locked', () => {
  const now = Date.parse('2026-12-18T15:00:00Z');
  const { days, archive } = researchDays(now);
  assert.equal(archive, '2026-12-03');
  assert.deepEqual([days[0], days.at(-1)], ['2026-12-18', '2026-12-04']);
  for (const day of days) {
    const row = dailyBriefing(briefingTime(day, now)!);
    assert.equal(row.run_date, day);
    assert.equal(new Set(row.entries.map((e) => e.ticker)).size, 6);
    assert.ok(row.entries.every((e, i) => i === 0 || e.alpha_score <= row.entries[i - 1].alpha_score));
    assert.ok(row.entries.every((e) => !e.suggested_structure));
  }
  assert.equal(briefingTime(archive, now), null);
  assert.equal(briefingTime('2026-12-13', now), null);
  assert.equal(researchDays(Date.parse('2026-12-25T15:00:00Z')).days[0], '2026-12-24', 'a closed day has no briefing of its own');
});

test('the replay quotes meet the price each sample trade closed at', () => {
  const book = new Book();
  const closes = book.transactions.filter((t) => t.action.endsWith('to Close') && t['instrument-type'] !== 'Equity');
  assert.ok(closes.length > 60);
  for (const t of closes) {
    const quote = book.quoteHistory(t.symbol)(Date.parse(t['executed-at']));
    const price = t.action.startsWith('Buy') ? quote.ask : quote.bid;
    assert.ok(Math.abs(price - Number(t.price)) < 0.011, `${t.symbol}: ${price} against ${t.price}`);
  }
});

test('a past day has chart bars for the whole session', async () => {
  const [day] = tradingDaysBefore('2026-12-10', 1);
  const { body } = await call(new Book(Date.parse('2026-12-20T15:00:00Z')), 'GET', `candles?symbol=SPY&interval=2m&days=1&endDate=${day}`);
  const times = body.candles.map((c: { time: number }) => c.time * 1000);
  assert.ok(times.some((t: number) => t === etTime(day, '09:30')) && Math.max(...times) < etTime(day, '20:00'));
});

test('a sign-in link works once, for 15 minutes, and signing out ends the session', async () => {
  const book = new Book();
  assert.equal((await call(book, 'POST', 'auth/magic-link', { email: 'not an email' })).status, 400);
  const sent = await call(book, 'POST', 'auth/magic-link', { email: ' You@Example.com ' });
  assert.equal(sent.body.email, 'you@example.com');
  const token = sent.body.link.split('token=')[1];
  assert.equal((await call(book, 'POST', 'auth/verify', { token: 'wrong' })).status, 400);
  assert.equal((await call(book, 'GET', 'auth/session')).body.session, null);
  assert.equal((await call(book, 'POST', 'auth/verify', { token })).status, 200);
  assert.equal((await call(book, 'POST', 'auth/verify', { token })).status, 400, 'a used link is refused');
  assert.equal((await call(book, 'GET', 'auth/session')).body.session.email, 'you@example.com');
  await call(book, 'POST', 'auth/sign-out');
  assert.equal((await call(book, 'GET', 'auth/session')).body.session, null);
  const late = requestLink('you@example.com', 0)!.link.split('token=')[1];
  assert.equal(redeemLink(late, 16 * 60_000), null, 'an old link is refused');
});

test('live and paper money stay apart, and the live account only shows its numbers', async () => {
  const book = new Book(undefined, 'all');
  const ids = async (mode: string) => (await call(book, 'GET', `transactions?mode=${mode}`)).body.data.items.map((t: { id: string }) => t.id);
  const [all, live, paper] = [await ids('all'), await ids('live'), await ids('paper')];
  assert.ok(live.length > 20 && paper.length > 60);
  assert.equal(all.length, live.length + paper.length);
  assert.ok(book.transactions.every((t) => (t['account-number'] === LIVE) === (t.mode === 'live')));

  const value = Number((await call(book, 'GET', 'balances')).body['net-liquidating-value']);
  assert.equal(value, book.equity(LIVE));
  assert.ok(Math.abs((await call(book, 'GET', 'liquidity?mode=live')).body.at(-1).close - value) < 1);
  assert.equal((await call(book, 'GET', 'positions?is_live=true')).body.positions.length, 2);
  assert.equal((await call(book, 'GET', 'positions?is_live=false')).body.positions.length, 7);

  book.scope = MAIN;
  assert.deepEqual((await call(book, 'GET', 'liquidity?mode=live')).body, []);
  const refused = await call(book, 'POST', 'ai/orders/preview', { account_number: LIVE, intent: { occ_symbol: spyCalls()[4].symbol, side: 'buy' } });
  assert.equal(refused.status, 400);
  assert.equal((await call(book, 'POST', `paper-accounts/${LIVE}/transactions`, { type: 'deposit', amount: 100 })).status, 400);
  assert.equal((await call(book, 'POST', 'positions/close', { accountNumber: LIVE, symbol: 'MSFT' })).status, 400);
  assert.ok((await call(book, 'GET', 'channels')).body.accounts.every((a: { account_kind: string }) => a.account_kind === 'paper'));
});

test('the metrics add up', async () => {
  const { orders, positions } = (await call(new Book(), 'GET', 'metrics')).body;
  assert.equal(orders.total, orders.filled + orders.working);
  assert.equal(orders.total, orders.live + orders.paper);
  assert.equal(positions.closed, positions.wins + positions.losses);
  assert.ok(positions.losses > 40);
});

test('last month is a big winner, live and paper, on any date', () => {
  for (const at of ['2026-12-25', '2027-01-04', '2027-02-16', '2027-08-31']) {
    const book = new Book(etTime(at, '12:00'));
    const month = addDays(`${at.slice(0, 7)}-01`, -1).slice(0, 7);
    for (const [account, least] of [[MAIN, 10_000], [LIVE, 5_000]] as const) {
      const rows = book.ledger.filter((r) => r.account === account && r.type !== 'deposit' && todayKey(r.at).startsWith(month));
      const made = rows.reduce((sum, r) => sum + r.amount, 0);
      assert.ok(made > least, `${at} ${account}: ${made}`);
      assert.ok(book.ledger.filter((r) => r.account === account).every((r) => r.balance > 0));
    }
  }
});

test('there are six full months of trades and notes before this month, on any date', () => {
  for (const at of ['2026-12-26', '2027-01-04', '2027-08-31']) {
    const book = new Book(etTime(at, '12:00'));
    let month = at.slice(0, 7);
    for (let i = 0; i < 6; i++) {
      month = addDays(`${month}-01`, -1).slice(0, 7);
      const days = new Set(book.transactions.filter((t) => t['transaction-date'].startsWith(month)).map((t) => t['transaction-date']));
      assert.ok(days.size >= 12, `${at}: ${month} has ${days.size} days with trades`);
      assert.ok(book.notes.some((n) => n.trade_date.startsWith(month)), `${at}: ${month} has no note`);
    }
    assert.ok(book.ledger.every((r) => r.balance > 0));
  }
});

test('the feed has every channel, only past posts, and steps by trading day', () => {
  const noon = etTime('2026-12-22', '12:00');
  const feed = flowFeed(null, noon);
  assert.equal(feed.date, '2026-12-22');
  assert.equal(feed.next, null);
  assert.ok(FLOW_CHANNELS.every((c) => feed.counts[c] > 0));
  assert.ok(feed.messages.every((m) => Date.parse(m.posted_at) <= noon));
  assert.equal(flowFeed(null, etTime('2026-12-25', '12:00')).date, '2026-12-24');
  const half = flowFeed('2026-12-24', etTime('2026-12-28', '12:00'));
  assert.equal(half.previous, '2026-12-23');
  assert.equal(half.next, '2026-12-28');
  assert.ok(half.messages.every((m) => Date.parse(m.posted_at) < etTime('2026-12-24', '13:06')));
  assert.ok(half.messages.filter((m) => m.channel !== 'newsroom').every((m) => Date.parse(m.posted_at) < etTime('2026-12-24', '13:00')));
});

test('one account holds three SPY trades, one of them next-day at about a 20 delta, and Close all closes them', async () => {
  for (let i = 0; i < 40; i++) {
    const now = Date.parse('2026-12-21T15:00:00Z') + i * DAY;
    const spy = new Book(now).positions.filter((p) => p.account === MAIN && p.legs[0].contract.underlying === 'SPY');
    assert.equal(spy.length, 3);
    const next = spy.map((p) => ({ p, c: p.legs[0].contract })).sort((a, b) => a.c.expiration.localeCompare(b.c.expiration))[0];
    assert.ok(next.c.expiration > todayKey(now) && Date.parse(next.c.expiration) - Date.parse(todayKey(now)) <= 5 * DAY);
    const delta = Math.abs(optionQuote(next.c, next.p.openedAt).delta);
    assert.ok(delta > 0.12 && delta < 0.28, `delta ${delta} on ${todayKey(now)}`);
  }
  const book = new Book();
  const before = book.positions.length;
  await call(book, 'POST', 'positions/close', { accountNumber: MAIN, symbol: 'SPY' });
  assert.equal(book.positions.length, before - 3);
});

test('the Trade page starts with paper trades, and the live account with none', async () => {
  const book = new Book();
  const holdings = async (from: Book, kind: string) => (await call(from, 'GET', `paper-accounts/holdings?kind=${kind}`)).body.holdings;
  assert.deepEqual(await holdings(book, 'live'), []);
  assert.equal((await call(book, 'GET', 'positions?is_live=false')).body.positions.length, 7);
  assert.ok(book.positions.some((p) => p.legs[0].contract.underlying === TRADE_PAGE.symbol));
  assert.equal(book.orders.length, 1);
  assert.ok(TRADE_PAGE.recents.every((symbol) => LISTINGS[symbol]));
  const empty = new Book(undefined, 'none');
  for (const kind of ['live', 'paper']) assert.deepEqual(await holdings(empty, kind), []);
  assert.deepEqual((await call(empty, 'GET', 'paper-accounts/working-orders')).body.ordersByAccount, {});
});

test('signals agree with the sample trades', async () => {
  const book = new Book();
  const trades = sampleTrades(book);
  assert.ok(trades.length > 20);
  const last = trades.reduce((a, b) => (a.close.at > b.close.at ? a : b));
  const { body } = await call(book, 'GET', `flow/signals?date=${todayKey(last.close.at)}`);
  const exit = body.signals.find((s: FlowSignal) => s.event === 'exit' && s.order?.symbol === last.close.symbol);
  assert.equal(exit.position.pnl, last.pnl);
  const entryDay = await call(book, 'GET', `flow/signals?date=${exit.related.date}`);
  assert.ok(entryDay.body.signals.some((s: FlowSignal) => s.id === exit.related.id && s.event === 'entry'));
  const ids = body.signals.map((s: FlowSignal) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(body.signals.some((s: FlowSignal) => s.skip && s.order === null));
  // Every signal comes from a trade the dashboard shows, or placed no trade.
  for (const s of body.signals as FlowSignal[]) assert.ok(!s.position || book.transactions.some((t) => t.symbol === s.order!.symbol));
});

test('the latest day shows each kind of trade, a market close and a rejected order', () => {
  for (let i = 0; i < 12; i++) {
    const now = Date.parse('2026-12-25T15:00:00Z') + i * 30.7 * DAY;
    const book = new Book(now);
    const day = tradingDaysBefore(todayKey(now), 1)[0];
    const signals = flowSignals(book, day, now);
    for (const kind of ['stock', 'call', 'put', 'spread']) {
      for (const event of ['entry', 'exit']) assert.ok(signals.some((s) => s.position?.kind === kind && s.event === event), `${day} has no ${kind} ${event}`);
    }
    const atBell = signals.filter((s) => s.comment?.startsWith('Market Close'));
    assert.ok(atBell.length >= 3 && atBell.every((s) => s.event === 'exit' && Date.parse(s.created_at) === marketCloseTime(day)));
    for (const s of signals) {
      const names = s.audit.map((row) => row.event_name);
      assert.equal(names[0], 'notification_received');
      const { payload } = s.audit[0].data as { payload: Record<string, string> };
      assert.deepEqual([payload.ticker, payload.action, payload.event, payload.price], [s.ticker, s.action, s.event, s.price.toFixed(2)]);
      assert.ok(names.length >= 2 && new Set(names).size === names.length);
      assert.equal(s.audit.some((row) => row.is_error), s.outcome.kind === 'failed');
      const isOption = s.position ? s.position.kind !== 'stock' : s.order !== null;
      assert.equal(s.chain !== null, isOption);
      if (s.chain) assert.ok(s.chain.picked.every((symbol) => s.chain!.options.some((o) => o.symbol === symbol)), `${s.id} is not in its own chain`);
    }
    const failed = signals.filter((s) => s.outcome.kind === 'failed');
    assert.equal(failed.length, 1);
    assert.ok(failed[0].order!.status === 'REJECTED' && failed[0].position === null);
  }
});

test('a retired signal says why, and can be restored and archived again', async () => {
  const book = new Book();
  const read = async () => (await call(book, 'GET', 'signals?range=mtd')).body;
  const before = await read();
  assert.ok(before.archived.length >= 4);
  assert.ok(before.archived.every((s: { reason: { label: string; detail: string } }) => s.reason.label && s.reason.detail));
  for (const kind of ['newer', 'forward']) assert.ok(before.archived.some((s: { reason: { kind: string } }) => s.reason.kind === kind));
  const { id } = before.archived[0];
  assert.equal((await call(book, 'POST', `signals/${id}/restore`)).status, 200);
  assert.notEqual((await call(book, 'POST', `signals/${id}/restore`)).status, 200);
  const after = await read();
  assert.equal(after.archived.length, before.archived.length - 1);
  const back = after.signals.find((s: { id: number }) => s.id === id);
  assert.ok(Object.values(back.legs as Record<string, { enabled: boolean }>).every((leg) => !leg.enabled));
  for (const archive of [id, 1]) assert.equal((await call(book, 'POST', `signals/${archive}/archive`)).status, 200);
  const last = await read();
  assert.deepEqual([last.signals.length, last.archived.length], [before.signals.length - 1, before.archived.length + 1]);
  assert.deepEqual(last.archived.find((s: { id: number }) => s.id === id).record, before.archived[0].record);
});

test('the Automation page can add, switch and delete', async () => {
  const book = new Book();
  assert.equal((await call(book, 'POST', 'signals', { name: 'Mine', symbols: 'spy qqq', style: 'Trend' })).status, 200);
  assert.notEqual((await call(book, 'POST', 'signals', { name: 'Bad', symbols: 'NOPE' })).status, 200);
  await call(book, 'PATCH', 'signals/2', { mode: 'live', enabled: true });
  const { signals } = (await call(book, 'GET', 'signals?range=90d')).body;
  assert.equal(signals.length, 4);
  assert.equal(signals[1].legs.live.enabled, true);
  assert.ok(signals[0].results.paper.closed > 0);

  for (const area of ['watchdog', 'checks']) {
    const before = (await call(book, 'GET', `rules/${area}`)).body;
    assert.ok(before.rules.length > 0 && before.history.length > 0);
    const kind = area === 'checks' ? 'spread' : 'stop';
    assert.equal((await call(book, 'POST', `rules/${area}`, { name: 'Mine', kind, value: 5 })).status, 200);
    const mine = (await call(book, 'GET', `rules/${area}`)).body.rules.at(-1);
    await call(book, 'DELETE', `rules/${mine.id}`);
    assert.equal((await call(book, 'GET', `rules/${area}`)).body.rules.length, before.rules.length);
  }
});

test('every rule template can be applied, and every pack is complete', async () => {
  const sets = [
    { area: 'watchdog', templates: WATCHDOG_TEMPLATES, recipes: WATCHDOG_RECIPES, members: watchdogRecipeTemplates },
    { area: 'checks', templates: CHECK_TEMPLATES, recipes: CHECK_RECIPES, members: checkRecipeTemplates },
  ];
  const book = new Book();
  for (const { area, templates, recipes, members } of sets) {
    assert.equal(new Set(templates.map((t) => t.name)).size, templates.length);
    for (const { kind, name, value } of templates) {
      const made = await call(book, 'POST', `rules/${area}`, { kind, name, value, mode: 'live', accounts: [MAIN], blocks: true, advice: 'skip' });
      assert.equal(made.status, 200, name);
      const row = (await call(book, 'GET', `rules/${area}`)).body.rules.at(-1);
      assert.deepEqual([row.name, row.mode, row.scope, row.blocks], [name, 'live', MAIN, true]);
    }
    for (const r of recipes) assert.equal(members(r).length, r.templateIds.length, r.label);
  }
  assert.notEqual((await call(book, 'POST', 'rules/watchdog', { kind: 'stop', name: 'Bad', value: 5, accounts: ['NOPE'] })).status, 200);
});

test('a channel can be added, edited and given strategies', async () => {
  const book = new Book();
  const strategy = book.strategies[0].id;
  const made = await call(book, 'POST', 'channels', { name: 'My alerts', account_number: MAIN, strategy_ids: [strategy], webhook_enabled: true });
  assert.equal(made.body.channel.code, 'demo-my-alerts');
  assert.ok(book.strategies[0].channel_match?.includes('demo-my-alerts'));
  const turned = await call(book, 'PATCH', 'channels/demo-my-alerts', { rotate_secret: true });
  assert.notEqual(turned.body.channel.webhook_secret, made.body.channel.webhook_secret);
  const unlinked = await call(book, 'PATCH', 'channels/demo-my-alerts', { webhook_enabled: false });
  assert.deepEqual([unlinked.body.channel.webhook_enabled, unlinked.body.channel.webhook_secret], [false, null]);
  assert.equal((await call(book, 'POST', 'channels', { name: 'Quiet', account_number: MAIN })).body.channel.webhook_enabled, false);
  await call(book, 'PATCH', 'channels/demo-my-alerts', { toggle_active: true });
  const { channels } = (await call(book, 'GET', 'channels')).body;
  assert.equal(channels.find((c: { code: string }) => c.code === 'demo-my-alerts').is_active, false);
});
