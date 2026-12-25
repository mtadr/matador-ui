/**
 * Answers the screens' `/api/...` requests from the sample book and the
 * made-up market, inside the browser. To use a real backend, serve the same
 * paths and drop `installSampleApi()` from components/kit/app-root.tsx.
 */
import { Book, BookError, contractOf, spreadOf, type Leg, type Order, type Position } from '@/lib/kit/book';
import { DAY, MINUTE, etTime, sessionToday, todayKey } from '@/lib/kit/clock';
import { dailyBriefing } from '@/lib/kit/briefing';
import { earningsCalendar, publishedReports } from '@/lib/kit/events';
import { LISTINGS, candles, optionHistory, optionLadder, optionQuote, priceLevels, stockPrice } from '@/lib/kit/market';
import { CHANNELS } from '@/lib/kit/seed';
import { readSession, redeemLink, requestLink, signOut } from '@/lib/kit/session';
import { accountsInView, balanceHistory, holdingRow, openRow, orderRow, quoteRow, sum } from '@/lib/kit/views';
import { getAllMarketHolidays } from '@/lib/marketHours';
import type { StrategyRow } from '@/lib/strategyForm';

type Body = Record<string, unknown>;

interface Call {
  book: Book;
  query: URLSearchParams;
  body: Body;
  /** The parts of the path a route's `(...)` groups matched. */
  parts: string[];
}

type Handler = (call: Call) => unknown;

class NotFound extends BookError {}

const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const optionalPrice = (v: unknown): number | null => (Number(v) > 0 ? Number(v) : null);

function listed(raw: string | null): string {
  const symbol = (raw ?? '').trim().toUpperCase();
  if (!LISTINGS[symbol]) throw new NotFound(`The sample market has no ${symbol || 'symbol'}. Try SPY, AAPL or NVDA.`);
  return symbol;
}

/** Previews waiting to be placed, by id. */
const previews = new Map<string, { account: string; side: 'buy' | 'sell'; legs: Leg[] }>();

function accountFrom(body: Body): string {
  const channel = CHANNELS.find((c) => c.code === body.channel_code);
  return channel?.account_number ?? (text(body.channel_code).replace(/^account:/, '') || text(body.account_number));
}

const preview: Handler = ({ book, body }) => {
  const intent = body.intent as Body;
  const account = book.account(accountFrom(body)).number;
  const symbols = Array.isArray(intent.leg_occ_symbols) ? intent.leg_occ_symbols.map(String) : [text(intent.occ_symbol)];
  const contracts = symbols.map(contractOf);
  if (contracts.some((c) => c.expiration <= todayKey())) throw new BookError('Same-day contracts are off: pick an expiration at least 1 day out.');
  const legs: Leg[] = contracts.map((contract) => ({ contract, side: 'long' }));
  if (legs.length === 2) sideLegs(legs, text(intent.structure));
  const id = `preview-${book.nextId()}`;
  const side = legs.length === 1 && intent.side === 'sell' ? 'sell' : 'buy';
  previews.set(id, { account, side, legs });
  const quantity = Number(intent.quantity) || 1;
  return { success: true, preview: { preview_id: id, symbol: contracts[0].underlying, instrument: 'option', side, quantity, entry: { price_strategy: 'midpoint', limit_price: 0 }, bracket: {}, est_total_cost: 0 } };
};

/** Marks which leg is short, so the pair makes the spread the ticket named. */
function sideLegs(legs: Leg[], name: string): void {
  const [low, high] = [...legs].sort((a, b) => a.contract.strike - b.contract.strike);
  const longIsLow = name === 'bull_call' || name === 'bull_put';
  (longIsLow ? high : low).side = 'short';
  if (spreadOf(legs)?.name !== name) throw new BookError('These two contracts do not make that spread');
}

const place: Handler = ({ book, body }) => {
  const order = previews.get(text(body.preview_id));
  if (!order) throw new BookError('This preview expired. Try the order again.');
  previews.delete(text(body.preview_id));
  const o = (body.overrides ?? {}) as Body;
  const quantity = Math.trunc(Number(o.quantity));
  const limit = Number(o.limit_price);
  if (!(quantity > 0) || !(limit > 0)) throw new BookError('Enter a quantity and a limit price');
  const done = { ok: true, notification_id: book.nextId(), job_id: `job-${book.nextId()}` };
  if (order.side === 'sell') {
    const held = book.positions.find((p) => p.account === order.account && p.legs.length === 1 && p.legs[0].contract.symbol === order.legs[0].contract.symbol);
    if (!held) throw new BookError('Sell closes a contract you own, and this account does not own this one.');
    if (quantity > held.quantity) throw new BookError(`This account owns ${held.quantity}. Lower the quantity.`);
    book.close(held.id, quantity);
    return done;
  }
  book.place({ account: order.account, legs: order.legs, quantity, stop: optionalPrice(o.stop_loss_price), target: optionalPrice(o.take_profit_price) }, limit);
  return done;
};

const transactions: Handler = ({ book, query }) => {
  const from = Date.parse(query.get('start-at') ?? '') || 0;
  const to = Date.parse(query.get('end-at') ?? '') || Infinity;
  const accounts = accountsInView(book);
  const items = book.transactions
    .filter((t) => accounts.includes(t['account-number']) && query.get('mode') !== 'live')
    .filter((t) => Date.parse(t['executed-at']) >= from && Date.parse(t['executed-at']) <= to)
    .sort((a, b) => b['executed-at'].localeCompare(a['executed-at']));
  return { data: { items }, context: `/accounts/${book.scope}/transactions`, sync: { pending: [], accounts } };
};

const accountRow = (book: Book, number: string) => {
  const a = book.account(number);
  return {
    account_number: a.number, nickname: a.nickname, is_default: a.isDefault, horizon: a.horizon, description: a.description,
    show_on_dashboard: a.showOnDashboard, buying_power: (book.cash(number) - book.reserved(number)).toFixed(2),
    account_kind: 'paper', is_sandbox: true, open_positions: book.positions.filter((p) => p.account === number).length,
    linked_at: '2026-01-05T15:00:00Z', last_trade_at: book.transactions.filter((t) => t['account-number'] === number).at(-1)?.['executed-at'] ?? null,
  };
};

const createAccount: Handler = ({ book, body }) => {
  const number = `PAPER-DEMO-${String(book.accounts.length + 1).padStart(2, '0')}`;
  const balance = Number(body.startingBalance);
  if (!text(body.name).trim() || !(balance > 0) || balance > 100_000) throw new BookError('Enter a name and a starting balance up to $100,000');
  book.accounts.push({
    number, nickname: text(body.name).trim(), startingBalance: balance, horizon: body.horizon === 'swing' ? 'swing' : 'intraday',
    description: text(body.description) || null, showOnDashboard: body.showOnDashboard === true, isDefault: false,
  });
  book.move(number, 'deposit', balance);
  window.dispatchEvent(new Event(ACCOUNTS_CHANGED));
  return { success: true, account: accountRow(book, number) };
};

/** Fired when an account is added, so the account switcher lists it. */
export const ACCOUNTS_CHANGED = 'uikit:accounts-changed';

const changeAccount: Handler = ({ book, body, parts }) => {
  const a = book.account(parts[0]);
  if ((body.horizon === 'swing' || body.horizon === 'intraday') && body.horizon !== a.horizon) {
    if ([...book.positions, ...book.orders].some((t) => t.account === a.number)) throw new BookError('Close the open positions and orders in this account first');
    a.horizon = body.horizon;
  }
  if ('description' in body) a.description = text(body.description) || null;
  const shown = body.showOnDashboard ?? body.show_on_dashboard;
  if (typeof shown === 'boolean') a.showOnDashboard = shown;
  return { success: true, account: accountRow(book, a.number) };
};

const accountHistory: Handler = ({ book, parts }) => ({
  success: true,
  account: accountRow(book, parts[0]),
  transactions: book.ledger.filter((r) => r.account === parts[0]).slice(-100).reverse().map((r) => ({
    id: r.id, transaction_type: r.type, amount: r.amount, balance_after: r.balance, position_id: r.positionId,
    description: r.description, created_at: new Date(r.at).toISOString(),
  })),
});

const holdings: Handler = ({ book, query }) => {
  const only = query.get('account');
  const accounts = book.accounts.filter((a) => !only || a.number === only);
  return {
    success: true,
    accounts: accounts.map((a) => ({ accountNumber: a.number, nickname: a.nickname, horizon: a.horizon, buyingPower: book.cash(a.number) - book.reserved(a.number) })),
    holdings: book.positions.filter((p) => !only || p.account === only).map((p) => holdingRow(book, p)),
  };
};

const allOrders: Handler = ({ book, query }) => {
  const only = query.get('account');
  const byAccount: Record<string, unknown[]> = {};
  for (const o of book.orders) if (!only || o.account === only) (byAccount[o.account] ??= []).push(orderRow(o));
  return { success: true, ordersByAccount: byAccount };
};

const closeUnderlying: Handler = ({ book, body }) => {
  const matches = (t: Order | Position) => t.account === body.accountNumber && t.legs[0].contract.underlying === body.symbol;
  const canceled = book.orders.filter(matches);
  canceled.forEach((o) => book.cancelOrder(o.id));
  const open = book.positions.filter(matches);
  open.forEach((p) => book.close(p.id));
  return { status: open.length > 0 ? 'liquidated' : 'noop', liquidated: true, remainingPositions: 0, cancelledWorkingOrders: canceled.map((o) => o.id) };
};

const saveStrategy: Handler = ({ book, body, parts }) => {
  const now = new Date().toISOString();
  const existing = parts[0] ? book.strategies.find((s) => s.id === Number(parts[0])) : undefined;
  if (parts[0] && !existing) throw new NotFound('Strategy not found');
  const id = existing?.id ?? book.nextId();
  const row = { active: true, priority: book.strategies.length + 1, created_at: now, ...existing, ...body, id, updated_at: now } as StrategyRow;
  book.strategies = existing ? book.strategies.map((s) => (s.id === id ? row : s)) : [...book.strategies, row];
  return { success: true, strategy: row };
};

const toggleStrategy: Handler = ({ book, body, parts }) => {
  const row = book.strategies.find((s) => s.id === Number(parts[0]));
  if (!row) throw new NotFound('Strategy not found');
  row.active = typeof body.active === 'boolean' ? body.active : !row.active;
  return { success: true, strategy: row };
};

const changeNote: Handler = ({ book, body }) => {
  const note = book.notes.find((n) => n.id === Number(body.id));
  if (!note) throw new NotFound('Note not found');
  const { notes, impact_level, highlight_color, archived } = body as Partial<typeof note>;
  Object.assign(note, JSON.parse(JSON.stringify({ notes, impact_level, highlight_color, archived })));
  return note;
};

/** The minutes in a chart interval such as "10m". */
const intervalMinutes = (raw: string | null): number => Number.parseInt(raw ?? '10', 10) || 10;

const chartBars: Handler = ({ query }) => {
  const symbol = listed(query.get('symbol'));
  const since = Number(query.get('since')) * 1000;
  const endDate = query.get('endDate');
  const to = Math.min(Date.now(), endDate ? etTime(endDate, '20:00') - 1 : Infinity);
  const from = since > 0 ? since : to - (Number(query.get('days')) || 2) * DAY;
  return { candles: candles(symbol, intervalMinutes(query.get('interval')), from, to), source: 'sample', stale: false, queued: false, queuedSince: null, upstreamDegraded: false };
};

const optionChart: Handler = ({ book, query }) => {
  const id = Number(query.get('positionId'));
  const position = book.positions.find((p) => p.id === id);
  const symbol = position ? position.legs[0].contract.symbol : query.get('symbol') ?? '';
  const quoteAt = position ? (ms: number) => optionQuote(position.legs[0].contract, ms) : book.quoteHistory(symbol);
  const to = Math.min(Number(query.get('to')) || Date.now(), Date.now());
  const from = position?.openedAt ?? (Number(query.get('from')) || to - 390 * MINUTE);
  const entry = position ? { t: Math.floor(position.openedAt / 1000), price: position.openPrice } : null;
  return { occSymbol: symbol, source: 'sample', points: optionHistory(quoteAt, from, to), entry, exit: null, isOpen: true };
};

const ladder: Handler = ({ query }) => optionLadder(listed(query.get('symbol')), {
  strikes: Number(query.get('strikes')) || 9, expiration: query.get('expiration'), offset: Number(query.get('offset')) || 0,
});

const channelList: Handler = ({ book }) => {
  const channel = (code: string, name: string, number: string, kind: 'webhook' | 'account') => {
    const a = book.account(number);
    return { code, name, kind, account_number: number, is_active: true, account_nickname: a.nickname, account_kind: 'paper', account_horizon: a.horizon };
  };
  return {
    success: true,
    channels: [
      ...CHANNELS.map((c) => channel(c.code, c.name, c.account_number, 'webhook')),
      ...book.accounts.map((a) => channel(`account:${a.number}`, a.nickname, a.number, 'account')),
    ],
    accounts: book.accounts.map((a) => ({
      account_number: a.number, nickname: a.nickname, account_kind: 'paper', horizon: a.horizon, is_default: a.isDefault,
      channel_codes: CHANNELS.filter((c) => c.account_number === a.number).map((c) => c.code),
    })),
  };
};

const totals = (book: Book, read: (account: string) => number): number => sum(accountsInView(book).map(read));

const sendLink: Handler = ({ body }) => {
  const sent = requestLink(text(body.email));
  if (!sent) throw new BookError('Enter an email address, like you@example.com.');
  return sent;
};

const openLink: Handler = ({ body }) => {
  const session = redeemLink(text(body.token));
  if (!session) throw new BookError('That link was already used or is too old. Get a new one.');
  return session;
};

const ROUTES: Array<[method: string, path: RegExp, handler: Handler]> = [
  // A real server would email the link and never return it here.
  ['POST', /^auth\/magic-link$/, sendLink],
  ['POST', /^auth\/verify$/, openLink],
  ['GET', /^auth\/session$/, () => ({ session: readSession() })],
  ['POST', /^auth\/sign-out$/, () => { signOut(); return { success: true }; }],
  ['GET', /^transactions$/, transactions],
  ['GET', /^liquidity$/, ({ book }) => balanceHistory(book)],
  ['GET', /^balances$/, ({ book }) => ({
    'net-liquidating-value': String(totals(book, (a) => book.equity(a))),
    'derivative-buying-power': String(totals(book, (a) => book.cash(a) - book.reserved(a))),
  })],
  ['GET', /^balances\/all$/, ({ book }) => ({
    balances: book.accounts.map((a) => ({ accountNumber: a.number, netLiquidatingValue: book.equity(a.number), kind: 'paper', nickname: a.nickname, horizon: a.horizon, showOnDashboard: a.showOnDashboard })),
  })],
  ['GET', /^positions$/, ({ book, query }) => ({
    positions: query.get('is_live') === 'true' ? [] : book.positions.filter((p) => accountsInView(book).includes(p.account)).map(openRow),
  })],
  ['GET', /^positions\/buying-power$/, ({ book }) => ({ peak: totals(book, (a) => book.peakToday[a] ?? 0), inUse: totals(book, (a) => book.inUse(a)), isLowerBound: false })],
  ['POST', /^positions\/close$/, closeUnderlying],
  ['POST', /^positions\/structures\/(\d+)\/close$/, ({ book, parts }) => {
    const open = book.positions.some((p) => p.id === Number(parts[0]));
    if (open) book.close(Number(parts[0]));
    return { success: true, status: open ? 'closed' : 'already_closed' };
  }],
  ['GET', /^market-hours$/, () => ({ holidays: getAllMarketHolidays(), today: sessionToday() })],
  ['GET', /^economic-calendar$/, () => ({ data: publishedReports() })],
  ['GET', /^earnings-calendar$/, ({ book }) => ({ data: earningsCalendar(new Set(book.positions.map((p) => p.legs[0].contract.underlying))) })],
  ['GET', /^research\/watchlist$/, () => dailyBriefing()],
  ['GET', /^trading-journal\/days$/, ({ book }) => ({ days: Object.fromEntries(book.notes.filter((n) => !n.archived).map((n) => [n.trade_date, n.highlight_color])) })],
  ['GET', /^trading-journal$/, ({ book, query }) => book.notes.filter((n) => !n.archived && n.trade_date === query.get('date')).reverse()],
  ['POST', /^trading-journal$/, ({ book, body }) => book.addNote(text(body.trade_date), { text: text(body.notes), impact: Number(body.impact_level) || 2, color: text(body.highlight_color) }, Date.now())],
  ['PUT', /^trading-journal$/, changeNote],
  ['GET', /^paper-accounts$/, ({ book }) => ({ success: true, accounts: book.accounts.map((a) => accountRow(book, a.number)) })],
  ['POST', /^paper-accounts$/, createAccount],
  ['GET', /^paper-accounts\/holdings$/, holdings],
  ['GET', /^paper-accounts\/working-orders$/, allOrders],
  ['PATCH', /^paper-accounts\/([^/]+)$/, changeAccount],
  ['GET', /^paper-accounts\/([^/]+)\/transactions$/, accountHistory],
  ['POST', /^paper-accounts\/([^/]+)\/transactions$/, ({ book, body, parts }) => ({ success: true, balanceAfter: book.move(parts[0], body.type === 'withdrawal' ? 'withdrawal' : 'deposit', Number(body.amount)) })],
  ['GET', /^paper-accounts\/([^/]+)\/working-orders$/, ({ book, parts }) => ({ success: true, orders: book.orders.filter((o) => o.account === parts[0]).map(orderRow) })],
  ['DELETE', /^paper-accounts\/[^/]+\/working-orders$/, ({ book, query }) => { book.cancelOrder(Number(query.get('id'))); return { success: true }; }],
  ['POST', /^paper-accounts\/[^/]+\/working-orders$/, ({ book, query }) => ({ success: true, fill_price: book.fillAtMarket(Number(query.get('id'))) })],
  ['PATCH', /^paper-accounts\/[^/]+\/working-orders$/, ({ book, body, query }) => {
    book.changeOrder(Number(query.get('id')), { limit: optionalPrice(body.limit_price) ?? undefined, quantity: optionalPrice(body.quantity) ?? undefined });
    return { success: true };
  }],
  ['GET', /^settings\/account$/, ({ book }) => ({ accounts: book.accounts.map((a) => accountRow(book, a.number)) })],
  ['PATCH', /^settings\/account$/, ({ book, body }) => { book.accounts.forEach((a) => { a.isDefault = a.number === body.accountNumber; }); return { success: true }; }],
  ['GET', /^channels$/, channelList],
  ['POST', /^channels\/account$/, ({ book, body }) => ({ channel: { code: `account:${text(body.account_number)}`, name: book.account(text(body.account_number)).nickname } })],
  ['GET', /^strategies$/, ({ book }) => ({ success: true, strategies: book.strategies })],
  ['POST', /^strategies$/, saveStrategy],
  ['PATCH', /^strategies\/(\d+)$/, saveStrategy],
  ['PUT', /^strategies\/(\d+)$/, saveStrategy],
  ['GET', /^strategies\/(\d+)$/, ({ book, parts }) => ({ success: true, strategy: book.strategies.find((s) => s.id === Number(parts[0])) })],
  ['DELETE', /^strategies\/(\d+)$/, ({ book, parts }) => { book.strategies = book.strategies.filter((s) => s.id !== Number(parts[0])); return { success: true }; }],
  ['POST', /^strategies\/(\d+)\/toggle$/, toggleStrategy],
  ['GET', /^quotes$/, () => ({ status: { enabled: true, feedConnected: true, subscribedSymbols: Object.keys(LISTINGS), lastBarTimeBySymbol: {} } })],
  ['GET', /^quotes\/levels$/, ({ query }) => priceLevels(listed(query.get('symbol')))],
  ['GET', /^price$/, ({ query }) => ({ mark: stockPrice(listed(query.get('symbol')), Date.now()) })],
  ['GET', /^candles$/, chartBars],
  ['GET', /^option-ladder$/, ladder],
  ['GET', /^option-quote$/, ({ query }) => { const c = contractOf(query.get('symbol') ?? ''); return quoteRow(c.symbol, c); }],
  ['GET', /^option-price-history$/, optionChart],
  ['POST', /^ai\/orders\/preview$/, preview],
  ['POST', /^ai\/orders\/place$/, place],
  ['GET', /^jobs\/[^/]+$/, () => ({ status: 'completed', error: null })],
];

const reply = (body: unknown, status = 200): Response => (
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
);

/** One request in, one answer out. Nothing here touches the network. */
export function answer(book: Book, method: string, url: URL, body: Body = {}): Response {
  const path = decodeURIComponent(url.pathname.replace(/^\/api\//, '').replace(/\/$/, ''));
  for (const [routeMethod, pattern, handler] of ROUTES) {
    const match = routeMethod === method ? pattern.exec(path) : null;
    if (!match) continue;
    try {
      book.tick();
      return reply(handler({ book, query: url.searchParams, body, parts: match.slice(1) }));
    } catch (err) {
      if (!(err instanceof BookError)) throw err;
      return reply({ success: false, error: err.message }, err instanceof NotFound ? 404 : 400);
    }
  }
  return reply({ success: false, error: `The sample data has no answer for ${method} ${path}` }, 404);
}

