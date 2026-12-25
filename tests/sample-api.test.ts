import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer } from '@/lib/kit/api';
import { Book, capitalOf, exitPrice, profitOf } from '@/lib/kit/book';
import { DAY, addDays, etTime, isTradingDay, tradingDaysBefore } from '@/lib/kit/clock';
import { dailyBriefing } from '@/lib/kit/briefing';
import { earningsCalendar, economicCalendar, publishedReports, upcomingEvents } from '@/lib/kit/events';
import { optionLadder, stockPrice } from '@/lib/kit/market';
import { SCRIPT } from '@/lib/kit/seed';
import { redeemLink, requestLink } from '@/lib/kit/session';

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
  assert.equal((await call(new Book(), 'GET', 'option-ladder?symbol=ZZZZ')).status, 404);
});

test('the "zero trades" day has no trades, and its note says so', () => {
  const book = new Book();
  const note = book.notes.find((n) => n.notes.includes('Zero trades'))!;
  assert.ok(note);
  assert.equal(book.transactions.filter((t) => t['transaction-date'] === note.trade_date).length, 0);
});

test('the sample history is not a winning record', () => {
  const trades = SCRIPT.flatMap((day) => day.trades);
  assert.ok(trades.reduce((sum, t) => sum + t.pnl, 0) < 0);
  assert.ok(trades.filter((t) => t.pnl > 0).length < trades.length / 2);
});

test('the sample book builds, stays modest and adds up on any date', () => {
  for (let i = 0; i < 12; i++) {
    const now = Date.parse('2027-01-01T15:00:00Z') + i * 31.3 * DAY;
    const book = new Book(now);
    assert.equal(book.positions.length, 5);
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

test('the replay quotes meet the price each sample trade closed at', () => {
  const book = new Book();
  const closes = book.transactions.filter((t) => t.action.endsWith('to Close'));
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
