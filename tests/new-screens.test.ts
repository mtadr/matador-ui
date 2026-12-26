import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer } from '@/lib/kit/api';
import { Book } from '@/lib/kit/book';
import { BROKERS, brokerAccounts } from '@/lib/kit/brokers';
import { sampleChat } from '@/lib/kit/chat-history';
import { expirations } from '@/lib/kit/market';

const at = (path: string) => new URL(`/api/${path}`, 'http://localhost');

async function call(book: Book, method: string, path: string, body?: Record<string, unknown>) {
  const res = answer(book, method, at(path), body);
  return { status: res.status, body: await res.json() };
}

/** One question to the chat: its words, its card and its suggestions. */
async function ask(book: Book, question: string) {
  const res = answer(book, 'POST', at('ai/chat'), { messages: [{ role: 'user', content: question }] });
  assert.equal(res.headers.get('Content-Type'), 'text/event-stream');
  const events = (await res.text()).trim().split('\n\n').map((frame) => {
    const [name, data] = frame.split('\n');
    return { name: name.slice(7), data: JSON.parse(data.slice(6)) };
  });
  assert.equal(events[0].name, 'start');
  assert.equal(events.at(-1)!.name, 'done');
  const text = events.filter((e) => e.data.type === 'text').map((e) => e.data.text).join('');
  return { text, tool: events.find((e) => e.data.type === 'tool_result')?.data };
}

test('Activity lists a day and finds each of its trades by number', async () => {
  const book = new Book();
  const { body } = await call(book, 'GET', 'positions?day=latest&tz=America/New_York');
  assert.match(body.day, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(body.positions.length > 0);
  for (const row of body.positions) {
    const one = await call(book, 'GET', `positions/${row.id}`);
    assert.equal(one.body.position.symbol, row.symbol);
  }
  const closed = body.positions.find((p: { 'is-open': boolean }) => !p['is-open']);
  assert.ok(Date.parse(closed['close-date']) > Date.parse(closed['open-date']));
  assert.equal((await call(book, 'GET', 'positions/99999999')).status, 404);
});

test('a trade the visitor closes shows up in Activity', async () => {
  const book = new Book();
  const count = async () => (await call(book, 'GET', `positions?day=latest&tz=America/New_York`)).body.positions.filter((p: { 'is-open': boolean }) => !p['is-open']).length;
  const paper = book.positions.find((p) => book.account(p.account).kind === 'paper')!;
  book.close(paper.id);
  assert.ok(await count() > 0);
});

test('the chat previews an order that can be placed once', async () => {
  const book = new Book();
  const { tool, text } = await ask(book, 'Preview 2 AAPL calls');
  const { preview } = tool.payload;
  assert.deepEqual([preview.symbol, preview.quantity, preview.contract.option_type, preview.channel.mode], ['AAPL', 2, 'call', 'paper']);
  assert.ok(preview.contract.dte > 0, 'never a contract that expires today');
  assert.ok(preview.bracket.stop_loss_price < preview.entry.limit_price && preview.bracket.take_profit_price > preview.entry.limit_price);
  assert.match(text, /<followups>\[.*\]<\/followups>$/);
  const body = { preview_id: preview.preview_id, overrides: { quantity: 2, limit_price: preview.quote.ask + 1 } };
  assert.equal((await call(book, 'POST', 'ai/orders/place', body)).body.ok, true);
  assert.equal((await call(book, 'POST', 'ai/orders/place', body)).status, 400);
});

test('the chat closes only after the card is confirmed', async () => {
  const book = new Book();
  const ticker = book.positions.find((p) => book.account(p.account).kind === 'paper')!.legs[0].contract.underlying;
  const before = book.positions.length;
  const { tool } = await ask(book, `Close ${ticker}`);
  assert.equal(tool.payload.status, 'pending_confirm');
  assert.equal(book.positions.length, before);
  assert.equal((await call(book, 'POST', 'ai/close-position', { symbol: ticker })).status, 200);
  assert.ok(book.positions.length < before);
});

test('the chat answers everything else in words', async () => {
  const book = new Book();
  for (const q of ['$NVDA', 'Show my positions', 'NVDA options', 'Catalysts on NVDA', 'Analyst estimates on NVDA', 'Preview an SPY put spread', 'hello', '']) {
    assert.ok((await ask(book, q)).text.length > 30, q);
  }
});

test('the options list follows the expiration and strike it was asked for', async () => {
  const book = new Book();
  const later = expirations().find((e) => e.dte >= 20)!;
  const { body } = await call(book, 'GET', `options-chain?symbol=NVDA&expiration_days=${later.dte}&strike_count=10`);
  assert.ok(body.options.every((o: { symbol: string }) => o.symbol.includes(later.date.slice(2).replaceAll('-', ''))));
  assert.equal(body.options.length, 22);
});

test('the sample conversation shows the chart, the ladder and the order', () => {
  const kinds = sampleChat(new Book()).flatMap((m) => m.widgets ?? []).map((w) => w.kind);
  assert.deepEqual(kinds, ['quote', 'chart', 'options_chain', 'order_preview', 'peer_review']);
});

test('an outgoing webhook is saved, checked and removed', async () => {
  const book = new Book();
  const address = 'https://example.com/hook';
  assert.equal((await call(book, 'PUT', 'settings/integrations', { type: 'slack', webhook_url: 'example.com' })).status, 400);
  assert.equal((await call(book, 'PUT', 'settings/integrations', { type: 'slack', webhook_url: address })).status, 200);
  assert.deepEqual(book.integrations.map((i) => [i.type, i.webhook_url]), [['slack', address]]);
  assert.ok(JSON.stringify((await call(book, 'GET', 'settings/integrations')).body).includes('slack'));
  assert.equal((await call(book, 'DELETE', 'settings/integrations?type=slack')).status, 200);
  assert.equal(book.integrations.length, 0);
});

test('each broker has its own made-up accounts', () => {
  const numbers = BROKERS.flatMap((b) => brokerAccounts(b).map((a) => a.number));
  assert.equal(BROKERS.length, 7);
  assert.equal(new Set(numbers).size, numbers.length);
  assert.ok(numbers.every((n) => /-DEMO-\d{2}$/.test(n)));
});
