/**
 * The sample account book: orders, positions, cash and journal notes. It lives
 * in memory, so everything a visitor does lasts until the page reloads.
 */
import type { SampleIntegration } from '@/lib/kit/integrations';
import { MINUTE, addDays, daysBetween, etTime, isTradingDay, marketCloseTime, todayKey, tradingDaysBefore, weekday } from '@/lib/kit/clock';
import { comboBook } from '@/lib/kit/combo';
import {
  contractSymbol, expirations, listingOf, nearestStrike, optionQuote, parseContract, stockPrice, type Contract, type OptionKind,
} from '@/lib/kit/market';
import { ACCOUNTS, BIG_MONTH, CHANNELS, CLOSED_SPREADS, DEV, HALF_DAY, HISTORY_MONTHS, LIVE, LIVE_SCRIPT, MAIN, OLDER_NOTES, SCRIPT, SMALL_ACCOUNTS, SPREADS, START_WITH_OPEN_TRADES, STRATEGIES, WEEK_REVIEW, WIN_RATE, type Account, type OpenTrades, type ScriptedNote, type ScriptedTrade } from '@/lib/kit/seed';
import { hash01, seedOf } from '@/lib/kit/random';
import { RULES } from '@/lib/kit/rules';
import { ARCHIVED } from '@/lib/kit/archived-signals';
import { SIGNALS } from '@/lib/kit/signals';
import { getMarketHoliday } from '@/lib/marketHours';
import { roundToTick } from '@/lib/priceTick';
import { classifyVertical, type VerticalShape } from '@/lib/spreadMath';
import { structureSymbol } from '@/lib/spreadDisplay';
import type { StrategyRow } from '@/lib/strategyForm';

export interface Leg {
  contract: Contract;
  side: 'long' | 'short';
}

interface Trade {
  account: string;
  legs: Leg[];
  quantity: number;
  stop: number | null;
  target: number | null;
}

export interface Position extends Trade {
  id: number;
  openedAt: number;
  /** Per share: what a long or debit spread paid, or a credit spread received. */
  openPrice: number;
  legPrices: number[];
}

export interface Order extends Trade {
  id: number;
  limit: number;
  createdAt: number;
}

export interface LedgerRow {
  id: number;
  account: string;
  type: 'deposit' | 'withdrawal' | 'trade_open' | 'trade_close';
  amount: number;
  balance: number;
  positionId: number | null;
  description: string;
  at: number;
}

export interface TransactionRow {
  id: string;
  action: string;
  'net-value': string;
  'transaction-date': string;
  'executed-at': string;
  'transaction-type': 'Trade';
  'transaction-sub-type': string;
  symbol: string;
  'underlying-symbol': string;
  'instrument-type': 'Equity Option' | 'Equity';
  quantity: string;
  price: string;
  'account-number': string;
  'capital-reserve'?: string;
  mode: Account['kind'];
}

export interface JournalNote {
  id: number;
  trade_date: string;
  notes: string;
  impact_level: number;
  highlight_color: string;
  created_at: string;
  archived: boolean;
}

export class BookError extends Error {}

const cents = (n: number): number => Math.round(n * 100) / 100;

export const spreadOf = (legs: Leg[]): VerticalShape | null => {
  if (legs.length !== 2) return null;
  const c = classifyVertical(legs.map((l) => ({ side: l.side, optionType: l.contract.kind, strike: l.contract.strike })));
  return c.ok ? c.shape : null;
};

/** What the trade can be bought and sold for now, per share. */
export function priceOf(legs: Leg[], ms = Date.now()): { bid: number; ask: number } {
  const quotes = legs.map((l) => optionQuote(l.contract, ms));
  if (legs.length === 1) return quotes[0];
  const book = comboBook(legs.map((l) => ({ side: l.side, optionType: l.contract.kind, strike: l.contract.strike })), quotes);
  if (!book) throw new BookError('No price for this spread right now');
  return book;
}

export const isCredit = (legs: Leg[]): boolean => spreadOf(legs)?.netEffect === 'credit';

/** What closing now would trade at: sell a long at the bid, buy a credit spread back at the ask. */
export const exitPrice = (legs: Leg[], ms = Date.now()): number => (isCredit(legs) ? priceOf(legs, ms).ask : priceOf(legs, ms).bid);

/** Money the trade ties up: its cost, or a credit spread's largest loss. */
export function capitalOf(legs: Leg[], price: number, quantity: number): number {
  const shape = spreadOf(legs);
  const perShare = shape?.netEffect === 'credit' ? shape.width - price : price;
  return cents(perShare * quantity * 100);
}

export const profitOf = (p: Position, price: number): number => (
  cents((isCredit(p.legs) ? p.openPrice - price : price - p.openPrice) * p.quantity * 100)
);

export const labelOf = (legs: Leg[]): string => (
  legs.length === 1 ? legs[0].contract.symbol : structureSymbol(legs[0].contract.underlying, legs.map((l) => l.contract.symbol))
);

export class Book {
  accounts: Account[] = ACCOUNTS.map((a) => ({ ...a }));
  positions: Position[] = [];
  orders: Order[] = [];
  ledger: LedgerRow[] = [];
  transactions: TransactionRow[] = [];
  notes: JournalNote[] = [];
  strategies: StrategyRow[] = structuredClone(STRATEGIES);
  channels = structuredClone(CHANNELS);
  /** Addresses saved under Settings → Integrations. The kit never calls them. */
  integrations: SampleIntegration[] = [];
  signals = structuredClone(SIGNALS);
  archivedSignals = structuredClone(ARCHIVED);
  rules = structuredClone(RULES);
  /** How many of the transactions came with the sample; the rest are the visitor's. */
  readonly historyLength: number;
  /** The account the screens look at, or 'all'. */
  scope = 'all';
  peakToday: Record<string, number> = {};
  /** Goes up with every order, fill, close and cash move, so screens know to read again. */
  version = 0;
  private lastId = 1000;
  /** The legs behind each name in the transaction list, so a past trade can be priced again. */
  private traded = new Map<string, Leg[]>();
  /** What each past trade made, and the past trades that still wait for a coin flip. Only used to build the history. */
  private results: Result[] = [];
  private flips: Flip[] = [];

  constructor(now = Date.now(), openTrades: OpenTrades = START_WITH_OPEN_TRADES) {
    const days = tradingDaysBefore(todayKey(now), SCRIPT.length);
    const lastMonth = lastFullMonth(todayKey(now));
    const recent = [days[0], lastMonth[0]].sort()[0];
    const older = olderDays(todayKey(now), recent);
    const start = older[0] ?? recent;
    this.accounts.forEach((a) => this.post(a.number, 'deposit', a.startingBalance, 'Starting balance', etTime(start, '09:00')));
    this.seedOlderMonths(older);
    this.seedHistory(days);
    // The days with a note keep only the trades the note is about.
    this.seedBigMonth(lastMonth.filter((d) => !SCRIPT[days.indexOf(d)]?.note));
    this.seedMixedDays(days.filter((_, i) => !SCRIPT[i].note).slice(-MIXED_DAYS));
    this.seedSmallAccounts([...older, ...days.filter((_, i) => !SCRIPT[i].note)]);
    this.flipCoins(lastMonth[0].slice(0, 7));
    this.seedToday(todayKey(now), now);
    this.sortTrades();
    if (openTrades !== 'none') {
      this.seedOpenPositions(days, now, openTrades === 'all');
      this.seedRestingOrder(now);
    }
    this.historyLength = this.transactions.length;
    this.sortLedger();
    this.trackPeak();
  }

  nextId(): number {
    this.lastId += 1;
    return this.lastId;
  }

  account(number: string): Account {
    const found = this.accounts.find((a) => a.number === number);
    if (!found) throw new BookError('Account not found');
    return found;
  }

  /** An account this kit may trade or move money in. The live one only shows its numbers. */
  paperAccount(number: string): Account {
    const found = this.account(number);
    if (found.kind !== 'paper') throw new BookError('The sample live account is only for show. Pick a paper account.');
    return found;
  }

  cash(account: string): number {
    return cents(this.ledger.reduce((sum, r) => (r.account === account ? sum + r.amount : sum), 0));
  }

  inUse(account: string): number {
    return cents(this.positions.reduce((sum, p) => (p.account === account ? sum + capitalOf(p.legs, p.openPrice, p.quantity) : sum), 0));
  }

  /** Cash plus what the open trades are worth, at a moment in the past or now. */
  equity(account: string, ms = Date.now()): number {
    const cash = this.ledger.reduce((sum, r) => (r.account === account && r.at <= ms ? sum + r.amount : sum), 0);
    const open = this.positions.filter((p) => p.account === account && p.openedAt <= ms)
      .reduce((sum, p) => sum + capitalOf(p.legs, p.openPrice, p.quantity) + profitOf(p, exitPrice(p.legs, ms)), 0);
    return cents(cash + open);
  }

  move(account: string, type: 'deposit' | 'withdrawal', amount: number): number {
    if (!(amount > 0)) throw new BookError('Enter an amount above $0');
    if (type === 'withdrawal' && amount > this.cash(account)) throw new BookError('That is more than the free balance');
    if (type === 'deposit' && this.cash(account) + amount > 100_000) throw new BookError('A paper account can hold up to $100,000');
    this.post(account, type, type === 'deposit' ? amount : -amount, type === 'deposit' ? 'Deposit' : 'Withdrawal', Date.now());
    return this.cash(account);
  }

  /** Buys now when the limit reaches the asking price; otherwise the order rests. */
  place(trade: Trade, limit: number): Order | Position {
    const cost = capitalOf(trade.legs, limit, trade.quantity);
    const free = this.cash(trade.account) - this.reserved(trade.account);
    if (cost > free) throw new BookError(`Not enough buying power: this needs $${cost.toFixed(2)} and $${free.toFixed(2)} is free`);
    const order: Order = { ...trade, id: this.nextId(), limit, createdAt: Date.now() };
    const book = priceOf(trade.legs);
    const natural = isCredit(trade.legs) ? book.bid : book.ask;
    if (isCredit(trade.legs) ? limit <= natural : limit >= natural) return this.open(order, natural);
    this.orders.push(order);
    this.version += 1;
    return order;
  }

  /** Money set aside for resting orders. */
  reserved(account: string): number {
    return cents(this.orders.reduce((sum, o) => (o.account === account ? sum + capitalOf(o.legs, o.limit, o.quantity) : sum), 0));
  }

  fillAtMarket(id: number): number {
    const order = this.takeOrder(id);
    const book = priceOf(order.legs);
    return this.open(order, isCredit(order.legs) ? book.bid : book.ask).openPrice;
  }

  changeOrder(id: number, change: { limit?: number; quantity?: number }): void {
    const order = this.orders.find((o) => o.id === id);
    if (!order) throw new BookError('This order already filled or was canceled');
    const next = { ...order, limit: change.limit ?? order.limit, quantity: change.quantity ?? order.quantity };
    const freed = capitalOf(order.legs, order.limit, order.quantity);
    if (capitalOf(next.legs, next.limit, next.quantity) > this.cash(order.account) - this.reserved(order.account) + freed) {
      throw new BookError('Not enough buying power for that change');
    }
    Object.assign(order, next);
    this.version += 1;
  }

  cancelOrder(id: number): void {
    this.takeOrder(id);
  }

  close(id: number, quantity?: number, price?: number): void {
    const p = this.positions.find((x) => x.id === id);
    if (!p) throw new BookError('This position is already closed');
    const count = Math.min(quantity ?? p.quantity, p.quantity);
    this.record({ ...p, quantity: count }, price ?? exitPrice(p.legs), Date.now(), 'close');
    if (count === p.quantity) this.positions = this.positions.filter((x) => x.id !== id);
    else p.quantity -= count;
  }

  /** Fills resting orders the market has reached and runs stops and targets. */
  tick(): void {
    for (const order of [...this.orders]) {
      const { bid, ask } = priceOf(order.legs);
      const mid = (bid + ask) / 2;
      const reached = isCredit(order.legs) ? mid >= order.limit : mid <= order.limit;
      if (reached) this.open(this.takeOrder(order.id), order.limit);
    }
    for (const p of [...this.positions]) {
      const price = exitPrice(p.legs);
      const credit = isCredit(p.legs);
      const stopped = p.stop !== null && (credit ? price >= p.stop : price <= p.stop);
      const done = p.target !== null && (credit ? price <= p.target : price >= p.target);
      if (stopped || done) this.close(p.id, undefined, price);
    }
  }

  trackPeak(): void {
    for (const a of this.accounts) this.peakToday[a.number] = Math.max(this.peakToday[a.number] ?? 0, this.inUse(a.number));
  }

  private takeOrder(id: number): Order {
    const order = this.orders.find((o) => o.id === id);
    if (!order) throw new BookError('This order already filled or was canceled');
    this.orders = this.orders.filter((o) => o.id !== id);
    this.version += 1;
    return order;
  }

  private open(order: Trade, price: number, at = Date.now()): Position {
    const { account, legs, quantity, stop, target } = order;
    const position: Position = {
      account, legs, quantity, stop, target, id: this.nextId(), openedAt: at, openPrice: price,
      legPrices: legs.map((l) => optionQuote(l.contract, at).mark),
    };
    this.positions.push(position);
    this.record(position, price, at, 'open');
    this.trackPeak();
    return position;
  }

  private post(account: string, type: LedgerRow['type'], amount: number, description: string, at: number, positionId: number | null = null): void {
    this.version += 1;
    this.ledger.push({ id: this.nextId(), account, type, amount: cents(amount), balance: cents(this.cash(account) + amount), positionId, description, at });
  }

  /** Writes a fill to the ledger and to the transaction list the dashboard reads. */
  private record(p: Position, price: number, at: number, step: 'open' | 'close'): void {
    const credit = isCredit(p.legs);
    const capital = capitalOf(p.legs, p.openPrice, p.quantity);
    const label = labelOf(p.legs);
    this.traded.set(label, p.legs);
    const amount = step === 'open' ? -capital : capital + profitOf(p, price);
    this.post(p.account, step === 'open' ? 'trade_open' : 'trade_close', amount, `${label} × ${p.quantity} @ $${price.toFixed(2)}`, at, p.id);
    const buys = (step === 'open') !== credit;
    this.transactions.push({
      id: `trade-${this.nextId()}`,
      action: `${buys ? 'Buy' : 'Sell'} to ${step === 'open' ? 'Open' : 'Close'}`,
      'net-value': (price * p.quantity * 100).toFixed(2),
      'transaction-date': todayKey(at),
      'executed-at': new Date(at).toISOString(),
      'transaction-type': 'Trade',
      'transaction-sub-type': `${buys ? 'Buy' : 'Sell'} to ${step === 'open' ? 'Open' : 'Close'}`,
      symbol: label,
      'underlying-symbol': p.legs[0].contract.underlying,
      'instrument-type': 'Equity Option',
      quantity: String(p.quantity),
      price: price.toFixed(2),
      'account-number': p.account,
      ...(p.legs.length === 2 && step === 'open' ? { 'capital-reserve': capital.toFixed(2) } : {}),
      mode: this.account(p.account).kind,
    });
  }

  /** The legs behind a name in the transaction list; empty for shares. */
  legsOf(symbol: string): Leg[] {
    return this.traded.get(symbol) ?? [];
  }

  /**
   * What a contract or spread was quoted at, for the replay. The sample closes
   * have a scripted price, so the quotes lean toward it between the open and
   * the close, and back to the market in the half hour after.
   */
  quoteHistory(symbol: string): (ms: number) => { bid: number; ask: number } {
    const legs = this.traded.get(symbol) ?? [{ contract: contractOf(symbol), side: 'long' as const }];
    const market = (ms: number) => priceOf(legs, ms);
    const lean: Array<[at: number, by: number]> = [];
    const fills = this.transactions.filter((t) => t.symbol === symbol).sort((a, b) => a['executed-at'].localeCompare(b['executed-at']));
    for (const fill of fills) {
      const at = Date.parse(fill['executed-at']);
      const closes = fill.action.endsWith('Close');
      const { bid, ask } = market(at);
      const after = lean.at(-1);
      if (after && after[0] >= at) lean.pop();
      lean.push([at, closes ? Number(fill.price) - (fill.action.startsWith('Buy') ? ask : bid) : 0]);
      if (closes) lean.push([at + 30 * MINUTE, 0]);
    }
    return (ms) => {
      const { bid, ask } = market(ms);
      const next = lean.findIndex(([at]) => at >= ms);
      if (next < 1) return { bid, ask };
      const [[from, a], [to, b]] = [lean[next - 1], lean[next]];
      const by = a + ((b - a) * (ms - from)) / Math.max(1, to - from);
      const low = Math.max(0.01, cents(bid + by));
      return { bid: low, ask: Math.max(low, cents(ask + by)) };
    };
  }

  private seedHistory(days: string[]): void {
    SCRIPT.forEach((script, i) => {
      // A day with a note keeps the results the note is about.
      script.trades.forEach((t) => (script.note ? this.replay(days[i], t) : this.flipReplay(days[i], t)));
      if (script.note) this.addNote(days[i], script.note);
    });
    for (const [i, trade] of LIVE_SCRIPT) this.flipReplay(days[i], trade);
    const free = days.filter((_, i) => !SCRIPT[i].note);
    const friday = [...free].reverse().find((d) => weekday(d) === 5) ?? free[free.length - 1];
    this.addNote(friday, WEEK_REVIEW);
    days.filter((d, i) => getMarketHoliday(d)?.type === 'early-close' && d !== friday && !SCRIPT[i].note).forEach((d) => this.addNote(d, HALF_DAY));
    for (const s of CLOSED_SPREADS) {
      const legs = verticalLegs(s.symbol, s.kind, s.effect, s.width, etTime(days[days.length - s.opened], '10:20'), 28);
      const openAt = etTime(days[days.length - s.opened], '10:20');
      const closeAt = etTime(days[days.length - s.closed], '11:10');
      this.closedTrade(SPREADS, legs, s.quantity, s.pnl, openAt, closeAt);
    }
  }

  /** A few modest trades a day for the months before the scripted ones. The same day always gets the same trades. */
  private seedOlderMonths(days: string[]): void {
    let sinceNote = 0;
    let notes = 0;
    days.forEach((day) => {
      const seed = seedOf(`older ${day}`);
      const roll = (n: number, i = 0) => hash01(seed + n, i);
      const trades = Math.floor(roll(1) * 4);
      for (let i = 0; i < trades; i++) this.flipReplay(day, olderTrade(roll, i, i === 2 ? DEV : MAIN));
      if (roll(2) < 0.4) this.flipReplay(day, { ...olderTrade(roll, 5, LIVE), quantity: 1 });
      if (roll(3) < 0.2) {
        const openAt = etTime(day, '10:05');
        const [kind, effect] = MIXED_SPREADS[Math.floor(roll(4) * MIXED_SPREADS.length)];
        this.closedAtMarket(SPREADS, verticalLegs(roll(5) < 0.5 ? 'SPY' : 'QQQ', kind, effect, 5, openAt, 21), openAt, etTime(day, '12:20'));
      }
      sinceNote += 1;
      if (getMarketHoliday(day)?.type === 'early-close') this.addNote(day, HALF_DAY);
      else if (trades > 0 && sinceNote >= 6) {
        this.addNote(day, OLDER_NOTES[notes % OLDER_NOTES.length]);
        notes += 1;
        sinceNote = 0;
      }
    });
  }

  /** Now and then one contract in each small account, sized to what it holds. */
  private seedSmallAccounts(days: string[]): void {
    for (const { number, startingBalance } of SMALL_ACCOUNTS) {
      for (const day of days) {
        const seed = seedOf(`${number} ${day}`);
        if (hash01(seed, 0) >= 0.3) continue;
        const pnl = Math.round(startingBalance * (0.008 + hash01(seed, 1) * 0.02));
        this.flipReplay(day, { ...olderTrade((n, i) => hash01(seed + n, i), 1, number), symbol: 'AMD', quantity: 1, pnl });
      }
    }
  }

  /** A trade whose size is set and whose result is a coin flip. */
  private flipReplay(day: string, t: ScriptedTrade): void {
    const size = Math.abs(t.pnl);
    this.flips.push({ day, account: t.account, symbol: t.symbol, win: size, loss: size, place: (pnl) => this.replay(day, { ...t, pnl }) });
  }

  /**
   * Flips a coin for every trade that waits for one. Each month tries many
   * sets of flips and keeps the first that lands in its WIN_RATE, counted by
   * day (as the dashboard does) and by trade. The trades that already have a
   * result count too. The same month always gets the same flips.
   */
  private flipCoins(bigMonth: string): void {
    const monthOf = (r: { day: string }) => r.day.slice(0, 7);
    const flips = this.flips;
    this.flips = [];
    for (const month of new Set(flips.map(monthOf))) {
      const mine = flips.filter((f) => monthOf(f) === month);
      const fixed = this.results.filter((r) => monthOf(r) === month);
      const [low, high] = month === bigMonth ? WIN_RATE.lastMonth : WIN_RATE.otherMonths;
      const days = [...new Set([...fixed, ...mine].map((r) => r.day))];
      const dayOf = mine.map((f) => days.indexOf(f.day));
      const fixedPnls = fixed.map((r) => r.pnl);
      const fixedTotals = days.map((d) => fixed.reduce((sum, r) => (r.day === d ? sum + r.pnl : sum), 0));
      const middle = (low + high) / 2;
      let best: { miss: number; pnls: number[] } | null = null;
      for (let set = 0; set < 600 && best?.miss !== 0; set++) {
        const seed = seedOf(`flips ${month} ${set}`);
        // A coin that leans a little makes up for trades that already have a result.
        const odds = middle + ((set % 5) - 2) * 0.05;
        const pnls = mine.map((f, i) => (hash01(seed, i) < odds ? f.win : -f.loss));
        const totals = [...fixedTotals];
        pnls.forEach((pnl, i) => { totals[dayOf[i]] += pnl; });
        const miss = missOf(totals, [...fixedPnls, ...pnls], low, high);
        if (!best || miss < best.miss) best = { miss, pnls };
      }
      mine.forEach((f, i) => f.place(best!.pnls[i]));
    }
  }

  /** Larger trades on every day given, with wins that are bigger than the losses. */
  private seedBigMonth(days: string[]): void {
    for (const day of days) {
      BIG_MONTH.forEach(({ account, tradesPerDay, dollarsPerTrade }, a) => {
        const seed = seedOf(`${account} ${day}`);
        for (let i = 0; i < tradesPerDay; i++) {
          const roll = (n: number) => hash01(seed + n, i);
          const openAt = etTime(day, '09:41') + (i * 58 + a * 4 + Math.floor(roll(1) * 12)) * MINUTE;
          const symbol = BIG_MONTH_SYMBOLS[(Math.floor(hash01(seed, 99) * 8) + i * 3) % BIG_MONTH_SYMBOLS.length];
          const legs = [shortDated(symbol, roll(2) < 0.6 ? 'call' : 'put', openAt)];
          const price = priceOf(legs, openAt).ask;
          const quantity = Math.max(1, Math.round(dollarsPerTrade / (price * 100)));
          const cost = price * quantity * 100;
          const closeAt = openAt + (21 + Math.floor(roll(5) * 34)) * MINUTE;
          this.flips.push({
            day, account, symbol, win: cost * (0.22 + roll(4) * 0.5), loss: cost * (0.12 + roll(4) * 0.18),
            place: (pnl) => this.closedTrade(account, legs, quantity, pnl, openAt, closeAt),
          });
        }
      });
    }
  }

  /**
   * One of each kind of trade on every day given: shares, a call, a put and a
   * spread. The call is always held to the market close, and the shares and the
   * spread every other day, the latest one included. They trade at the sample
   * prices, so wins and losses fall as they may.
   */
  private seedMixedDays(days: string[]): void {
    days.forEach((day, i) => {
      const taken = new Set([
        ...this.transactions.filter((t) => t['transaction-date'] === day).map((t) => t['underlying-symbol']),
        ...this.flips.filter((f) => f.day === day).map((f) => f.symbol),
      ]);
      const unused = BIG_MONTH_SYMBOLS.filter((s) => !taken.has(s));
      const from = unused.length >= 3 ? unused : BIG_MONTH_SYMBOLS;
      const symbol = (n: number) => from[(i + n) % from.length];
      const end = marketCloseTime(day);
      const held = (days.length - 1 - i) % 2 === 0;
      const until = (time: string) => (held ? end : etTime(day, time));
      const at = { call: etTime(day, '11:08'), put: etTime(day, '10:18'), spread: etTime(day, '10:05') };
      const [kind, effect] = MIXED_SPREADS[(days.length - 1 - i) % MIXED_SPREADS.length];
      this.closedShares(MAIN, symbol(0), 10, etTime(day, '09:58'), until('11:44'));
      this.closedAtMarket(MAIN, [atTheMoney(symbol(1), 'call', at.call, 10)], at.call, end);
      this.closedAtMarket(DEV, [atTheMoney(symbol(2), 'put', at.put, 10)], at.put, etTime(day, '11:26'));
      this.closedAtMarket(SPREADS, verticalLegs(held ? 'SPY' : 'QQQ', kind, effect, 5, at.spread, 21), at.spread, until('12:20'));
    });
  }

  /**
   * Today's trades, each one from the minute it closes, so the calendar fills
   * as the day goes on. They come after the coin flips, so a new one never
   * changes a past day. A month with few winning days leans today toward a
   * win, and one with many leans it toward a loss, so WIN_RATE still holds.
   */
  private seedToday(day: string, now: number): void {
    if (!isTradingDay(day)) return;
    const seed = seedOf(`today ${day}`);
    const totals = new Map<string, number>();
    for (const r of this.results) if (r.day.slice(0, 7) === day.slice(0, 7)) totals.set(r.day, (totals.get(r.day) ?? 0) + r.pnl);
    const won = [...totals.values()].filter((pnl) => pnl > 0).length;
    const [low, high] = WIN_RATE.otherMonths;
    const odds = won < totals.size * ((low + high) / 2) ? 0.8 : 0.35;
    TODAY.forEach(({ account, from, to }, i) => {
      const openAt = etTime(day, from);
      const closeAt = to === 'bell' ? marketCloseTime(day) : etTime(day, to);
      if (closeAt > now || closeAt > marketCloseTime(day)) return;
      const symbol = BIG_MONTH_SYMBOLS[(seed + i) % BIG_MONTH_SYMBOLS.length];
      const rises = stockPrice(symbol, closeAt) > stockPrice(symbol, openAt);
      const wins = hash01(seed, i) < odds;
      this.closedAtMarket(account, [atTheMoney(symbol, rises === wins ? 'call' : 'put', openAt, 10)], openAt, closeAt);
    });
  }

  private closedAtMarket(account: string, legs: Leg[], openAt: number, closeAt: number): void {
    const { bid, ask } = priceOf(legs, openAt);
    const out = exitPrice(legs, closeAt);
    this.closedTrade(account, legs, 1, (isCredit(legs) ? bid - out : out - ask) * 100, openAt, closeAt);
  }

  private closedShares(account: string, symbol: string, quantity: number, openAt: number, closeAt: number): void {
    const positionId = this.nextId();
    this.results.push({ day: todayKey(closeAt), account, pnl: cents((stockPrice(symbol, closeAt) - stockPrice(symbol, openAt)) * quantity) });
    for (const [action, at] of [['Buy to Open', openAt], ['Sell to Close', closeAt]] as const) {
      const opens = action === 'Buy to Open';
      const price = cents(stockPrice(symbol, at));
      this.post(account, opens ? 'trade_open' : 'trade_close', price * quantity * (opens ? -1 : 1), `${symbol} × ${quantity} @ $${price.toFixed(2)}`, at, positionId);
      this.transactions.push({
        id: `trade-${this.nextId()}`,
        action,
        'net-value': (price * quantity).toFixed(2),
        'transaction-date': todayKey(at),
        'executed-at': new Date(at).toISOString(),
        'transaction-type': 'Trade',
        'transaction-sub-type': action,
        symbol,
        'underlying-symbol': symbol,
        'instrument-type': 'Equity',
        quantity: String(quantity),
        price: price.toFixed(2),
        'account-number': account,
        mode: this.account(account).kind,
      });
    }
  }

  private replay(day: string, t: ScriptedTrade): void {
    const openAt = etTime(day, t.open);
    this.closedTrade(t.account, [shortDated(t.symbol, t.kind, openAt)], t.quantity, t.pnl, openAt, etTime(day, t.close));
  }

  private closedTrade(account: string, legs: Leg[], quantity: number, pnl: number, openAt: number, closeAt: number): void {
    const credit = isCredit(legs);
    const book = priceOf(legs, openAt);
    const openPrice = cents(credit ? book.bid : book.ask);
    const step = cents(pnl / quantity / 100) * (credit ? -1 : 1);
    const p: Position = { id: this.nextId(), account, legs, quantity, stop: null, target: null, openedAt: openAt, openPrice, legPrices: [] };
    this.record(p, openPrice, openAt, 'open');
    const closePrice = Math.max(0.01, cents(openPrice + step));
    this.results.push({ day: todayKey(closeAt), account, pnl: profitOf(p, closePrice) });
    this.record(p, closePrice, closeAt, 'close');
  }

  private seedOpenPositions(days: string[], now: number, live: boolean): void {
    const entry = (backs: number[], legsAt: (ms: number) => Leg[][], gain: number) => (
      closestEntry(backs.flatMap((back) => ENTRY_TIMES.map((time) => etTime(days[days.length - back], time))), legsAt, gain, now)
    );
    const open = (account: string, quantity: number, { legs, at, price }: Entry) => (
      this.open({ account, legs, quantity, stop: null, target: null }, price, at)
    );
    const single = (symbol: string, dte: number) => (ms: number) => [[atTheMoney(symbol, 'call', ms, dte)], [atTheMoney(symbol, 'put', ms, dte)]];
    // Three SPY trades in one account, so Portfolio can show "Close all".
    open(MAIN, 2, entry([1, 2, 3, 4], single('SPY', 24), 0.09));
    open(MAIN, 1, entry([1, 2, 3], single('SPY', 10), -0.06));
    open(MAIN, 3, entry([1], (ms) => [[nextDay('SPY', 'call', ms, now)], [nextDay('SPY', 'put', ms, now)]], 0.12));
    open(MAIN, 1, entry([1, 2, 3, 5], single('NVDA', 17), -0.17));
    open(MAIN, 1, entry([1, 3, 4, 5, 6], single('AAPL', 38), 0.05));
    open(SPREADS, 1, entry([1, 2, 3, 4, 5], (ms) => [verticalLegs('QQQ', 'call', 'debit', 5, ms, 28)], -0.08));
    open(SPREADS, 1, entry([2, 4, 5, 6, 7], (ms) => [verticalLegs('SPY', 'put', 'credit', 5, ms, 28)], 0.1));
    if (!live) return;
    open(LIVE, 1, entry([1, 2, 3, 4], single('MSFT', 31), 0.07));
    open(LIVE, 1, entry([1, 2, 3, 5], single('QQQ', 17), -0.06));
  }

  /** One buy order far enough under the market that it is still waiting. */
  private seedRestingOrder(now: number): void {
    const strike = nearestStrike('AMD', stockPrice('AMD', now));
    const expiration = (expirations(now).find((e) => e.dte >= 10) ?? expirations(now)[0]).date;
    const parts = { underlying: 'AMD', expiration, kind: 'call' as const, strike };
    const legs: Leg[] = [{ contract: { ...parts, symbol: contractSymbol(parts) }, side: 'long' }];
    const limit = roundToTick(priceOf(legs, now).bid * 0.86, 'AMD');
    this.orders.push({ id: this.nextId(), account: MAIN, legs, quantity: 1, stop: null, target: null, limit, createdAt: now - 47 * MINUTE });
  }

  addNote(day: string, note: Pick<ScriptedNote, 'text' | 'color'> & { impact: number }, createdAt = etTime(day, '16:20')): JournalNote {
    const row: JournalNote = {
      id: this.nextId(), trade_date: day, notes: note.text, impact_level: note.impact,
      highlight_color: note.color, created_at: new Date(createdAt).toISOString(), archived: false,
    };
    this.notes.push(row);
    return row;
  }

  /** Oldest close first, since screens read the latest trade from the end. A trade's open stays right before its close. */
  private sortTrades(): void {
    const rows = this.transactions;
    const trades = rows.flatMap((row, i) => (i % 2 === 0 ? [[row, rows[i + 1]]] : []));
    this.transactions = trades.sort((a, b) => a[1]['executed-at'].localeCompare(b[1]['executed-at'])).flat();
  }

  /** History was written out of order; put it in time order and restate the running balances. */
  private sortLedger(): void {
    this.ledger.sort((a, b) => a.at - b.at);
    const running: Record<string, number> = {};
    for (const row of this.ledger) {
      running[row.account] = cents((running[row.account] ?? 0) + row.amount);
      row.balance = running[row.account];
    }
  }
}

/** Two legs, `width` apart, near the price at `ms`. */
function verticalLegs(underlying: string, kind: OptionKind, effect: 'debit' | 'credit', width: number, ms: number, dte: number): Leg[] {
  const expiration = (expirations(ms).find((e) => e.dte >= dte) ?? expirations(ms)[0]).date;
  const sign = kind === 'call' ? 1 : -1;
  const near = nearestStrike(underlying, stockPrice(underlying, ms) * (effect === 'credit' ? 1 + sign * 0.02 : 1));
  const make = (strike: number, side: Leg['side']): Leg => {
    const parts = { underlying, expiration, kind, strike };
    return { contract: { ...parts, symbol: contractSymbol(parts) }, side };
  };
  const far = near + sign * Math.max(width, listingOf(underlying)!.strikeStep);
  return effect === 'debit' ? [make(near, 'long'), make(far, 'short')] : [make(near, 'short'), make(far, 'long')];
}

function atTheMoney(underlying: string, kind: OptionKind, ms: number, dte: number): Leg {
  const expiration = (expirations(ms).find((e) => e.dte >= dte) ?? expirations(ms)[0]).date;
  const parts = { underlying, expiration, kind, strike: nearestStrike(underlying, stockPrice(underlying, ms)) };
  return { contract: { ...parts, symbol: contractSymbol(parts) }, side: 'long' };
}

/** A contract that expires on the next trading day after `now`, on the strike nearest a 20 delta at `ms`. */
function nextDay(underlying: string, kind: OptionKind, ms: number, now: number): Leg {
  let expiration = addDays(todayKey(now), 1);
  while (!isTradingDay(expiration)) expiration = addDays(expiration, 1);
  const { strikeStep } = listingOf(underlying)!;
  const near = nearestStrike(underlying, stockPrice(underlying, ms));
  const contracts = Array.from({ length: 40 }, (_, i) => {
    const parts = { underlying, expiration, kind, strike: near + (kind === 'call' ? 1 : -1) * i * strikeStep };
    return { ...parts, symbol: contractSymbol(parts) };
  });
  const miss = (c: Contract) => Math.abs(Math.abs(optionQuote(c, ms).delta) - 0.2);
  return { contract: contracts.reduce((best, c) => (miss(c) < miss(best) ? c : best)), side: 'long' };
}

/** The contract a day trade uses: near the price, with three days or more left. */
const shortDated = (symbol: string, kind: OptionKind, ms: number): Leg => atTheMoney(symbol, kind, ms, 3);

/** How many of the last trading days get one trade of each kind. */
const MIXED_DAYS = 12;

/** When today's trades open and close, New York time. */
const TODAY: Array<{ account: string; from: string; to: string }> = [
  { account: MAIN, from: '09:36', to: '09:52' },
  { account: DEV, from: '10:04', to: '10:41' },
  { account: MAIN, from: '10:47', to: '11:33' },
  { account: MAIN, from: '12:52', to: '14:06' },
  { account: DEV, from: '13:20', to: 'bell' },
];

const MIXED_SPREADS = [['call', 'debit'], ['put', 'credit'], ['put', 'debit'], ['call', 'credit']] as const;

const BIG_MONTH_SYMBOLS = ['SPY', 'NVDA', 'QQQ', 'AAPL', 'TSLA', 'AMD', 'META', 'MSFT'];

interface Result {
  day: string;
  account: string;
  pnl: number;
}

interface Flip {
  day: string;
  account: string;
  symbol: string;
  /** Dollars made when the coin says win, and dollars lost when it does not. */
  win: number;
  loss: number;
  place: (pnl: number) => void;
}

/** How far a month's results are from the wanted win rates, by day and by trade; 0 when both are inside. */
function missOf(byDay: number[], byTrade: number[], low: number, high: number): number {
  const miss = (numbers: number[]) => {
    let up = 0;
    let down = 0;
    for (const n of numbers) {
      if (n > 0) up += 1;
      if (n < 0) down += 1;
    }
    const rate = up / Math.max(1, up + down);
    return Math.max(0, low - rate, rate - high);
  };
  return miss(byDay) * 2 + miss(byTrade);
}

/** One day trade that closes before 1:00, so it fits a half day too. */
function olderTrade(roll: (n: number, i: number) => number, i: number, account: string): ScriptedTrade {
  const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const open = 9 * 60 + 42 + (i % 3) * 52 + Math.floor(roll(10, i) * 14);
  return {
    open: clock(open),
    close: clock(open + 18 + Math.floor(roll(11, i) * 30)),
    symbol: BIG_MONTH_SYMBOLS[(Math.floor(roll(12, 0) * 8) + i * 3) % BIG_MONTH_SYMBOLS.length],
    kind: roll(14, i) < 0.55 ? 'call' : 'put',
    quantity: 1 + Math.floor(roll(15, i) * 2),
    pnl: 35 + Math.floor(roll(13, i) * 120),
    account,
  };
}

/** The trading days from HISTORY_MONTHS full months back until `recent`, oldest first. */
function olderDays(today: string, recent: string): string[] {
  let first = `${today.slice(0, 7)}-01`;
  for (let i = 0; i < HISTORY_MONTHS; i++) first = `${addDays(first, -1).slice(0, 7)}-01`;
  return tradingDaysBefore(recent, HISTORY_MONTHS * 23).filter((d) => d >= first);
}

/** The trading days of the calendar month before `day`'s. */
function lastFullMonth(day: string): string[] {
  const month = addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 7);
  return tradingDaysBefore(`${day.slice(0, 7)}-01`, 23).filter((d) => d.startsWith(month));
}

const ENTRY_TIMES = ['09:52', '10:35', '11:20', '13:08', '14:26', '15:14'];

interface Entry {
  legs: Leg[];
  at: number;
  price: number;
}

/**
 * Of the moments a trade could have opened, the one whose gain by now is
 * nearest to `gain`. Keeps the open trades a modest mix of up and down.
 */
function closestEntry(times: number[], legsAt: (ms: number) => Leg[][], gain: number, now: number): Entry {
  let best: Entry | null = null;
  let bestMiss = Infinity;
  for (const at of times) {
    for (const legs of legsAt(at)) {
      const book = priceOf(legs, at);
      const price = isCredit(legs) ? book.bid : book.ask;
      const made = (exitPrice(legs, now) - price) * (isCredit(legs) ? -1 : 1) * 100;
      const miss = Math.abs(made / capitalOf(legs, price, 1) - gain);
      if (miss < bestMiss) [best, bestMiss] = [{ legs, at, price }, miss];
    }
  }
  return best!;
}

export const contractOf = (symbol: string): Contract => {
  const c = parseContract(symbol);
  if (!c) throw new BookError('The sample market does not list this contract');
  return c;
};

export const daysHeld = (p: Position): number => daysBetween(todayKey(p.openedAt), todayKey());

