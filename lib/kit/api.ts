/**
 * Answers the screens' `/api/...` requests from the sample book and the
 * made-up market, inside the browser. To use a real backend, serve the same
 * paths and drop `installSampleApi()` from components/kit/app-root.tsx.
 */
import { channelFields, changeRule, createRule, createSignal, deleteRule, listRules, listSignals, saveChannel, switchSignal } from '@/lib/kit/automation-api';
import { closedTrades, dayActivity, peakCapital, tradeById } from '@/lib/kit/activity';
import { Book, BookError, contractOf, spreadOf, type Leg, type Order, type Position } from '@/lib/kit/book';
import { DAY, MINUTE, addDays, etTime, isTradingDay, sessionToday, todayKey, tradingDaysBefore } from '@/lib/kit/clock';
import { briefingTime, dailyBriefing } from '@/lib/kit/briefing';
import { earningsCalendar, publishedReports } from '@/lib/kit/events';
import { flowFeed } from '@/lib/kit/flow';
import { LISTINGS, candles, expirations, listingOf, nearestStrike, optionHistory, optionLadder, optionQuote, priceLevels, stockPrice } from '@/lib/kit/market';
import { readSession, redeemLink, requestLink, signOut } from '@/lib/kit/session';
import { archiveSignal, restoreSignal } from '@/lib/kit/archived-signals';
import { removeIntegration, saveIntegration } from '@/lib/kit/integrations';
import { streamChat, streamReview } from '@/lib/kit/chat';
import { previewById, previewOrder, takePreview } from '@/lib/kit/order-preview';
import { flowSignals } from '@/lib/kit/signals';
import { accountsInView, balanceHistory, holdingRow, openRow, orderRow, quoteRow, sum, type Lens } from '@/lib/kit/views';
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
const lensOf = (raw: string | null): Lens => (raw === 'live' || raw === 'paper' ? raw : 'all');
/** The dashboard asks for open trades with `is_live`: true, false, or left out for both. */
const openLens = (query: URLSearchParams): Lens => ({ true: 'live', false: 'paper' } as const)[query.get('is_live') ?? ''] ?? 'all';
const paperAccounts = (book: Book) => book.accounts.filter((a) => a.kind === 'paper');
const optionalPrice = (v: unknown): number | null => (Number(v) > 0 ? Number(v) : null);

function listed(raw: string | null): string {
  const symbol = (raw ?? '').trim().toUpperCase();
  if (!listingOf(symbol)) throw new NotFound(`The sample market has no ${symbol || 'symbol'}. Try SPY, AAPL or NVDA.`);
  return symbol;
}

const place: Handler = ({ book, body }) => {
  const order = takePreview(text(body.preview_id));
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

/** Buys one at-the-money contract at the ask: a call for a long signal, a put for a short one. */
const enterPosition: Handler = ({ book, body }) => {
  const signal = (body.notification ?? {}) as Body;
  const intent = { symbol: listed(text(signal.ticker)), option_type: signal.action === 'sell' ? 'put' : 'call', price_strategy: 'ask' };
  const order = previewOrder(book, { channel_code: body.channel_code, intent });
  const { account, legs } = takePreview(order.preview_id);
  book.place({ account, legs, quantity: 1, stop: null, target: null }, order.entry.limit_price);
  return { success: true, message: 'Order submitted' };
};

/** Closes what the chat's close card listed. */
const closeFromChat: Handler = ({ book, body }) => {
  const open = book.positions.filter((p) => p.legs[0].contract.underlying === body.symbol && book.account(p.account).kind === 'paper');
  if (open.length === 0) throw new BookError(`You have no open paper trades in ${text(body.symbol)}.`);
  open.forEach((p) => book.close(p.id));
  return { success: true, notification_id: book.nextId() };
};

const chain: Handler = ({ query }) => {
  const symbol = listed(query.get('symbol'));
  const dates = expirations();
  const wanted = Number(query.get('expiration_days')) || 4;
  const expiration = (dates.find((e) => e.dte >= wanted) ?? dates[0]).date;
  const count = (Number(query.get('strike_count')) || 7) | 1;
  const step = listingOf(symbol)!.strikeStep;
  const center = nearestStrike(symbol, stockPrice(symbol, Date.now()));
  const target = Number(query.get('target_price'));
  const offset = target > 0 ? Math.round((target - center) / step) : 0;
  const { rows } = optionLadder(symbol, { strikes: count, expiration, offset });
  return {
    options: rows.flatMap(({ strike, call, put }) => ([['call', call], ['put', put]] as const).map(([kind, side]) => ({
      symbol: side.occSymbol, option_type: kind, strike_price: strike, bid: side.bid, ask: side.ask, streamer_symbol: side.occSymbol,
    }))),
  };
};

/** Bid, ask and mark for a stock or one option contract. */
function priceNow(raw: string) {
  const symbol = raw.trim().toUpperCase();
  if (/\d/.test(symbol)) {
    const contract = contractOf(symbol);
    return quoteRow(contract.symbol, contract);
  }
  const quote = sharesQuote(listed(symbol), Date.now());
  return { symbol, ...quote, last: quote.mark };
}

const transactions: Handler = ({ book, query }) => {
  const from = Date.parse(query.get('start-at') ?? '') || 0;
  const to = Date.parse(query.get('end-at') ?? '') || Infinity;
  const accounts = accountsInView(book, lensOf(query.get('mode')));
  const items = book.transactions
    .filter((t) => accounts.includes(t['account-number']))
    .filter((t) => Date.parse(t['executed-at']) >= from && Date.parse(t['executed-at']) <= to)
    .sort((a, b) => b['executed-at'].localeCompare(a['executed-at']));
  return { data: { items }, context: `/accounts/${book.scope}/transactions`, sync: { pending: [], accounts } };
};

const accountRow = (book: Book, number: string) => {
  const a = book.account(number);
  return {
    account_number: a.number, nickname: a.nickname, is_default: a.isDefault, horizon: a.horizon, description: a.description,
    show_on_dashboard: a.showOnDashboard, buying_power: (book.cash(number) - book.reserved(number)).toFixed(2),
    account_kind: a.kind, is_sandbox: true, open_positions: book.positions.filter((p) => p.account === number).length,
    linked_at: '2026-01-05T15:00:00Z', last_trade_at: book.transactions.filter((t) => t['account-number'] === number).at(-1)?.['executed-at'] ?? null,
  };
};

const createAccount: Handler = ({ book, body }) => {
  const number = `PAPER-DEMO-${String(paperAccounts(book).length + 1).padStart(2, '0')}`;
  const balance = Number(body.startingBalance);
  if (!text(body.name).trim() || !(balance > 0) || balance > 100_000) throw new BookError('Enter a name and a starting balance up to $100,000');
  book.accounts.push({
    number, kind: 'paper', nickname: text(body.name).trim(), startingBalance: balance, horizon: body.horizon === 'swing' ? 'swing' : 'intraday',
    description: text(body.description) || null, showOnDashboard: body.showOnDashboard === true, isDefault: false,
  });
  book.move(number, 'deposit', balance);
  window.dispatchEvent(new Event(ACCOUNTS_CHANGED));
  return { success: true, account: accountRow(book, number) };
};

/** Fired when an account is added, so the account switcher lists it. */
export const ACCOUNTS_CHANGED = 'uikit:accounts-changed';

const changeAccount: Handler = ({ book, body, parts }) => {
  const a = book.paperAccount(parts[0]);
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
  const lens = query.get('kind') === 'live' ? 'live' : 'paper';
  const accounts = book.accounts.filter((a) => a.kind === lens && (!only || a.number === only));
  return {
    success: true,
    accounts: accounts.map((a) => ({ accountNumber: a.number, nickname: a.nickname, horizon: a.horizon, buyingPower: book.cash(a.number) - book.reserved(a.number) })),
    holdings: book.positions.filter((p) => accounts.some((a) => a.number === p.account)).map((p) => holdingRow(book, p)),
  };
};

const allOrders: Handler = ({ book, query }) => {
  const only = query.get('account');
  const byAccount: Record<string, unknown[]> = {};
  for (const o of book.orders) if (!only || o.account === only) (byAccount[o.account] ??= []).push(orderRow(o));
  return { success: true, ordersByAccount: byAccount };
};

const closeUnderlying: Handler = ({ book, body }) => {
  book.paperAccount(text(body.accountNumber));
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
  const from = since > 0 ? since : etTime(tradingDaysBefore(todayKey(to), Math.max(1, Math.ceil(Number(query.get('days')) || 2)))[0], '00:00');
  return { candles: candles(symbol, intervalMinutes(query.get('interval')), from, to), source: 'sample', stale: false, queued: false, queuedSince: null, upstreamDegraded: false };
};

/** The start of a chart, moved back to the last trading day when it falls on a day with no market. */
function chartStart(from: number): number {
  let day = todayKey(from);
  if (isTradingDay(day)) return from;
  while (!isTradingDay(day)) day = addDays(day, -1);
  return etTime(day, '09:30');
}

/** Prices over time for an open trade, a contract, a spread or shares. */
function quotesFor(book: Book, symbol: string, position?: Position): (ms: number) => { bid: number; ask: number } {
  if (position) return (ms) => optionQuote(position.legs[0].contract, ms);
  if (!listingOf(symbol)) return book.quoteHistory(symbol);
  return (ms) => sharesQuote(symbol, ms);
}

const sharesQuote = (symbol: string, ms: number) => {
  const mark = stockPrice(symbol, ms);
  return { bid: Math.round(mark * 100 - 1) / 100, ask: Math.round(mark * 100 + 1) / 100, mark };
};

const optionChart: Handler = ({ book, query }) => {
  const id = Number(query.get('positionId'));
  const position = book.positions.find((p) => p.id === id);
  const past = position ? undefined : closedTrades(book).find((t) => t.id === id);
  const symbol = position ? position.legs[0].contract.symbol : past?.open.symbol ?? query.get('symbol') ?? '';
  const quoteAt = quotesFor(book, symbol, position);
  const to = Math.min(past ? past.close.at + 5 * MINUTE : Number(query.get('to')) || Date.now(), Date.now());
  const from = position?.openedAt ?? (past && past.open.at - 5 * MINUTE) ?? chartStart(Number(query.get('from')) || to - 390 * MINUTE);
  const dot = (at: number, price: number) => ({ t: Math.floor(at / 1000), price });
  const entry = position ? dot(position.openedAt, position.openPrice) : past ? dot(past.open.at, past.open.price) : null;
  return { occSymbol: symbol, source: 'sample', points: optionHistory(quoteAt, from, to), entry, exit: past ? dot(past.close.at, past.close.price) : null, isOpen: !past };
};

const ladder: Handler = ({ query }) => optionLadder(listed(query.get('symbol')), {
  strikes: Number(query.get('strikes')) || 9, expiration: query.get('expiration'), offset: Number(query.get('offset')) || 0,
});

const channelList: Handler = ({ book }) => {
  const channel = (code: string, name: string, number: string, kind: 'webhook' | 'account') => {
    const a = book.account(number);
    return { code, name, kind, account_number: number, is_active: true, account_nickname: a.nickname, account_kind: a.kind, account_horizon: a.horizon };
  };
  return {
    success: true,
    channels: [
      ...book.channels.map((c) => ({ ...channel(c.code, c.name, c.account_number, 'webhook'), ...channelFields(c) })),
      ...paperAccounts(book).map((a, i) => ({ ...channel(`account:${a.number}`, a.nickname, a.number, 'account'), id: -1 - i, announce: true })),
    ],
    // Orders go to paper accounts only.
    accounts: paperAccounts(book).map((a) => ({
      account_number: a.number, nickname: a.nickname, account_kind: 'paper', horizon: a.horizon, is_default: a.isDefault,
      channel_codes: book.channels.filter((c) => c.account_number === a.number).map((c) => c.code),
    })),
  };
};

/** Adds up the accounts in view. With every account in view, live money stands apart from paper money. */
const accountValue = (book: Book, read: (account: string) => number): string => (
  String(sum(accountsInView(book, book.scope === 'all' ? 'live' : 'all').map(read)))
);

const capitalToday: Handler = ({ book, query }) => {
  const day = query.get('date');
  if (day && day !== todayKey()) return peakCapital(book, day, openLens(query));
  const accounts = accountsInView(book, openLens(query));
  return { peak: sum(accounts.map((a) => book.peakToday[a] ?? 0)), inUse: sum(accounts.map((a) => book.inUse(a))), isLowerBound: false };
};

/** The numbers on the Metrics page, counted from the sample book. */
const metrics: Handler = ({ book }) => {
  const dayAgo = Date.now() - DAY;
  const isRecent = (t: { 'executed-at': string }) => Date.parse(t['executed-at']) >= dayAgo;
  const results = new Map<number, number>();
  const closed = book.ledger.filter((r) => r.type === 'trade_close');
  const closedIds = new Set(closed.map((r) => r.positionId));
  for (const r of book.ledger) if (r.positionId !== null && closedIds.has(r.positionId)) results.set(r.positionId, (results.get(r.positionId) ?? 0) + r.amount);
  const profits = [...results.values()];
  const wins = profits.filter((p) => p > 0).length;
  const losses = profits.filter((p) => p < 0).length;
  const filled = book.transactions.length;
  const total = filled + book.orders.length;
  const live = book.transactions.filter((t) => t.mode === 'live').length;
  const realized = sum(profits);
  const filled24h = book.transactions.filter(isRecent).length;
  return {
    generatedAt: new Date().toISOString(),
    orders: {
      total, last24h: filled24h + book.orders.filter((o) => o.createdAt >= dayAgo).length, filled, filled24h, working: book.orders.length,
      live, paper: total - live, fillRate: filled / total, lastFilledAt: book.transactions.map((t) => t['executed-at']).sort().at(-1) ?? null,
    },
    positions: {
      open: book.positions.length, closed: closedIds.size, closed24h: closed.filter((r) => r.at >= dayAgo).length, wins, losses,
      winRate: wins / Math.max(1, wins + losses), estimatedRealizedPnl: realized, avgEstimatedPnl: realized / Math.max(1, profits.length),
    },
    // A real server would count its own log and its own job queue here.
    audit: { events24h: 128, errors24h: 1, errorRate: 1 / 128 },
    queue: { pending: 0, processing: 0, failed: 0 },
  };
};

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
  ['GET', /^liquidity$/, ({ book, query }) => balanceHistory(book, lensOf(query.get('mode')))],
  ['GET', /^balances$/, ({ book }) => ({
    'net-liquidating-value': accountValue(book, (a) => book.equity(a)),
    'derivative-buying-power': accountValue(book, (a) => book.cash(a) - book.reserved(a)),
  })],
  ['GET', /^balances\/all$/, ({ book }) => ({
    balances: book.accounts.map((a) => ({ accountNumber: a.number, netLiquidatingValue: book.equity(a.number), kind: a.kind, nickname: a.nickname, horizon: a.horizon, showOnDashboard: a.showOnDashboard })),
  })],
  ['GET', /^positions$/, ({ book, query }) => dayActivity(book, query, openLens(query)) ?? ({
    positions: book.positions.filter((p) => accountsInView(book, openLens(query)).includes(p.account)).map((p) => openRow(book, p)),
  })],
  ['GET', /^positions\/buying-power$/, capitalToday],
  ['GET', /^positions\/(\d+)$/, ({ book, parts }) => {
    const position = tradeById(book, Number(parts[0]));
    if (!position) throw new NotFound('Trade not found');
    return { position };
  }],
  ['GET', /^metrics$/, metrics],
  ['GET', /^flow$/, ({ query }) => flowFeed(query.get('date'))],
  ['POST', /^positions\/close$/, closeUnderlying],
  ['POST', /^positions\/structures\/(\d+)\/close$/, ({ book, parts }) => {
    const open = book.positions.some((p) => p.id === Number(parts[0]));
    if (open) {
      book.paperAccount(book.positions.find((p) => p.id === Number(parts[0]))!.account);
      book.close(Number(parts[0]));
    }
    return { success: true, status: open ? 'closed' : 'already_closed' };
  }],
  ['GET', /^market-hours$/, () => ({ holidays: getAllMarketHolidays(), today: sessionToday() })],
  ['GET', /^economic-calendar$/, () => ({ data: publishedReports() })],
  ['GET', /^earnings-calendar$/, ({ book }) => ({ data: earningsCalendar(new Set(book.positions.map((p) => p.legs[0].contract.underlying))) })],
  ['GET', /^research\/watchlist$/, ({ query }) => {
    const at = briefingTime(query.get('date'));
    if (at === null) throw new NotFound('There is no briefing to read for this day.');
    return dailyBriefing(at);
  }],
  ['GET', /^trading-journal\/days$/, ({ book }) => ({ days: Object.fromEntries(book.notes.filter((n) => !n.archived).map((n) => [n.trade_date, n.highlight_color])) })],
  ['GET', /^trading-journal$/, ({ book, query }) => book.notes.filter((n) => !n.archived && n.trade_date === query.get('date')).reverse()],
  ['POST', /^trading-journal$/, ({ book, body }) => book.addNote(text(body.trade_date), { text: text(body.notes), impact: Number(body.impact_level) || 2, color: text(body.highlight_color) }, Date.now())],
  ['PUT', /^trading-journal$/, changeNote],
  ['GET', /^paper-accounts$/, ({ book }) => ({ success: true, accounts: paperAccounts(book).map((a) => accountRow(book, a.number)) })],
  ['POST', /^paper-accounts$/, createAccount],
  ['GET', /^paper-accounts\/holdings$/, holdings],
  ['GET', /^paper-accounts\/working-orders$/, allOrders],
  ['PATCH', /^paper-accounts\/([^/]+)$/, changeAccount],
  ['GET', /^paper-accounts\/([^/]+)\/transactions$/, accountHistory],
  ['POST', /^paper-accounts\/([^/]+)\/transactions$/, ({ book, body, parts }) => ({ success: true, balanceAfter: book.move(book.paperAccount(parts[0]).number, body.type === 'withdrawal' ? 'withdrawal' : 'deposit', Number(body.amount)) })],
  ['GET', /^paper-accounts\/([^/]+)\/working-orders$/, ({ book, parts }) => ({ success: true, orders: book.orders.filter((o) => o.account === parts[0]).map(orderRow) })],
  ['DELETE', /^paper-accounts\/[^/]+\/working-orders$/, ({ book, query }) => { book.cancelOrder(Number(query.get('id'))); return { success: true }; }],
  ['POST', /^paper-accounts\/[^/]+\/working-orders$/, ({ book, query }) => ({ success: true, fill_price: book.fillAtMarket(Number(query.get('id'))) })],
  ['PATCH', /^paper-accounts\/[^/]+\/working-orders$/, ({ book, body, query }) => {
    book.changeOrder(Number(query.get('id')), { limit: optionalPrice(body.limit_price) ?? undefined, quantity: optionalPrice(body.quantity) ?? undefined });
    return { success: true };
  }],
  ['GET', /^settings\/account$/, ({ book }) => ({ accounts: paperAccounts(book).map((a) => accountRow(book, a.number)) })],
  ['PATCH', /^settings\/account$/, ({ book, body }) => { book.accounts.forEach((a) => { a.isDefault = a.number === body.accountNumber; }); return { success: true }; }],
  ['GET', /^settings\/integrations$/, ({ book }) => ({ integrations: book.integrations })],
  ['PUT', /^settings\/integrations$/, ({ book, body }) => saveIntegration(book, body)],
  ['DELETE', /^settings\/integrations$/, ({ book, query }) => removeIntegration(book, query.get('type'))],
  ['GET', /^channels$/, channelList],
  ['POST', /^channels\/account$/, ({ book, body }) => ({ channel: { code: `account:${text(body.account_number)}`, name: book.account(text(body.account_number)).nickname } })],
  ['POST', /^channels$/, ({ book, body }) => saveChannel(book, undefined, body)],
  ['PATCH', /^channels\/([^/]+)$/, ({ book, body, parts }) => saveChannel(book, parts[0], body)],
  ['GET', /^flow\/signals$/, ({ book, query }) => ({ signals: flowSignals(book, query.get('date')) })],
  ['GET', /^signals$/, ({ book, query }) => listSignals(book, query.get('range'))],
  ['POST', /^signals$/, ({ book, body }) => createSignal(book, body)],
  ['POST', /^signals\/(\d+)\/archive$/, ({ book, parts }) => archiveSignal(book, Number(parts[0]))],
  ['POST', /^signals\/(\d+)\/restore$/, ({ book, parts }) => restoreSignal(book, Number(parts[0]))],
  ['PATCH', /^signals\/(\d+)$/, ({ book, body, parts }) => switchSignal(book, Number(parts[0]), body)],
  ['GET', /^rules\/(watchdog|checks)$/, ({ book, parts }) => listRules(book, parts[0])],
  ['POST', /^rules\/(watchdog|checks)$/, ({ book, body, parts }) => createRule(book, parts[0], body)],
  ['PATCH', /^rules\/(\d+)$/, ({ book, body, parts }) => changeRule(book, Number(parts[0]), body)],
  ['DELETE', /^rules\/(\d+)$/, ({ book, parts }) => deleteRule(book, Number(parts[0]))],
  ['GET', /^strategies$/, ({ book }) => ({ success: true, strategies: book.strategies })],
  ['POST', /^strategies$/, saveStrategy],
  ['PATCH', /^strategies\/(\d+)$/, saveStrategy],
  ['PUT', /^strategies\/(\d+)$/, saveStrategy],
  ['GET', /^strategies\/(\d+)$/, ({ book, parts }) => ({ success: true, strategy: book.strategies.find((s) => s.id === Number(parts[0])) })],
  ['DELETE', /^strategies\/(\d+)$/, ({ book, parts }) => { book.strategies = book.strategies.filter((s) => s.id !== Number(parts[0])); return { success: true }; }],
  ['POST', /^strategies\/(\d+)\/toggle$/, toggleStrategy],
  ['GET', /^quotes$/, () => ({ status: { enabled: true, feedConnected: true, subscribedSymbols: Object.keys(LISTINGS), lastBarTimeBySymbol: {} } })],
  ['GET', /^quotes\/levels$/, ({ query }) => priceLevels(listed(query.get('symbol')))],
  ['GET', /^price$/, ({ query }) => priceNow(query.get('symbol') ?? '')],
  ['GET', /^candles$/, chartBars],
  ['GET', /^option-ladder$/, ladder],
  ['GET', /^option-quote$/, ({ query }) => { const c = contractOf(query.get('symbol') ?? ''); return quoteRow(c.symbol, c); }],
  ['GET', /^option-price-history$/, optionChart],
  ['POST', /^ai\/orders\/preview$/, ({ book, body }) => ({ success: true, preview: previewOrder(book, body) })],
  ['GET', /^ai\/orders\/preview\/([^/]+)\/peer-review$/, ({ parts }) => {
    const order = previewById(parts[0]);
    if (!order) throw new NotFound('This preview expired. Try the order again.');
    return streamReview(order);
  }],
  ['POST', /^ai\/chat$/, ({ book, body }) => streamChat(book, body)],
  ['POST', /^ai\/enter-position$/, enterPosition],
  ['POST', /^ai\/close-position$/, closeFromChat],
  ['GET', /^options-expirations$/, () => ({ expirations: expirations() })],
  ['GET', /^options-chain$/, chain],
  ['GET', /^notifications$/, ({ book, query }) => ({ notifications: flowSignals(book, null).filter((s) => s.ticker === query.get('searchQuery')).slice(0, Number(query.get('limit')) || 20) })],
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
      const result = handler({ book, query: url.searchParams, body, parts: match.slice(1) });
      return result instanceof Response ? result : reply(result);
    } catch (err) {
      if (!(err instanceof BookError)) throw err;
      return reply({ success: false, error: err.message }, err instanceof NotFound ? 404 : 400);
    }
  }
  return reply({ success: false, error: `The sample data has no answer for ${method} ${path}` }, 404);
}

