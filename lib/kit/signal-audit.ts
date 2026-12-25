/**
 * The audit log of a sample signal: one row for each step, with the data that
 * step worked on. The steps, names and data are made up for this kit.
 */
import type { SignalChain, SignalOrder, SignalPosition } from '@/lib/kit/signals';
import type { Notification } from '@/types/notification';

export interface AuditRow {
  id: number;
  event_name: string;
  is_error: boolean;
  /** An object opens in the JSON viewer; text shows as it is. */
  data: unknown;
  created_at: string;
}

type Step = [msAfterSignal: number, name: string, data: unknown, isError?: boolean];

const rowsOf = (signal: Notification, steps: Step[]): AuditRow[] => steps.map(([ms, name, data, isError = false], i) => ({
  id: signal.id * 10 + i, event_name: name, is_error: isError, data, created_at: new Date(Date.parse(signal.created_at) + ms).toISOString(),
}));

const received = (signal: Notification): Step => [0, 'signal.received', {
  signalId: signal.id, source: signal.channel_name, ticker: signal.ticker, side: signal.action, event: signal.event,
  price: signal.price, barMinutes: signal.interval, comment: signal.comment, sample: true,
}];

const orderData = (order: SignalOrder) => ({
  account: order.account, mode: order.mode, action: order.action, symbol: order.symbol, quantity: order.quantity, limit: order.price,
});

const orderNumber = (signal: Notification): string => `demo-order-${signal.id}`;

const CHECKS = [
  { check: 'Market is open', passed: true },
  { check: 'Option spread is narrow enough', passed: true },
  { check: 'Room for another trade', passed: true },
];

const strategyPicked = (signal: Notification, account: string): Step => [140, 'strategy.picked', {
  strategy: signal.strategy_name, account, matchedOn: ['channel', 'ticker', 'side'],
}];

const contractChosen = (signal: Notification, order: SignalOrder, chain: SignalChain | null): Step => {
  const picked = chain?.options.filter((o) => chain.picked.includes(o.symbol)) ?? [];
  return [420, 'contract.chosen', picked.length === 0
    ? { type: 'shares', ticker: signal.ticker, quantity: order.quantity }
    : { type: picked.length > 1 ? 'spread' : 'single option', legs: picked.map((o) => ({ symbol: o.symbol, type: o.option_type, strike: o.strike_price, bid: o.bid_price, ask: o.ask_price })) }];
};

export function openedLog(signal: Notification, order: SignalOrder, position: SignalPosition, chain: SignalChain | null, stop: number, reason: string): AuditRow[] {
  return rowsOf(signal, [
    received(signal),
    [60, 'signal.read', { reason, direction: signal.market_position, stop }],
    strategyPicked(signal, order.account),
    [260, 'checks.passed', { checks: CHECKS }],
    contractChosen(signal, order, chain),
    [610, 'order.sent', { orderId: orderNumber(signal), ...orderData(order) }],
    [1480, 'order.filled', { orderId: orderNumber(signal), filled: order.quantity, price: order.price }],
    [1530, 'trade.opened', { symbol: position.symbol, quantity: position.quantity, openPrice: position.openPrice, stops: { stock: stop, option: position.optionStop } }],
  ]);
}

export function closedLog(signal: Notification, order: SignalOrder, position: SignalPosition, atBell: boolean): AuditRow[] {
  const start: Step = atBell
    ? [0, 'close.started', { why: 'Market close', minutesBeforeBell: 2, ticker: signal.ticker, sample: true }]
    : received(signal);
  return rowsOf(signal, [
    start,
    [90, 'trade.found', { symbol: position.symbol, quantity: position.quantity, openPrice: position.openPrice, openedAt: position.openAt }],
    [310, 'order.sent', { orderId: orderNumber(signal), ...orderData(order) }],
    [1190, 'order.filled', { orderId: orderNumber(signal), filled: order.quantity, price: order.price }],
    [1240, 'trade.closed', { symbol: position.symbol, closePrice: position.closePrice, result: { dollars: position.pnl, percent: Number(position.pnlPct.toFixed(2)) } }],
  ]);
}

export function skippedLog(signal: Notification, rule: string | null, reason: string): AuditRow[] {
  return rowsOf(signal, [received(signal), [180, 'signal.skipped', { reason, rule, orderPlaced: false }]]);
}

export function rejectedLog(signal: Notification, order: SignalOrder, money: { needed: number; free: number }): AuditRow[] {
  return rowsOf(signal, [
    received(signal),
    strategyPicked(signal, order.account),
    [260, 'checks.passed', { checks: CHECKS }],
    [610, 'order.sent', { orderId: orderNumber(signal), ...orderData(order) }],
    [1350, 'order.rejected', {
      orderId: orderNumber(signal), status: 422,
      error: { code: 'NOT_ENOUGH_BUYING_POWER', message: order.note, details: { ...money, short: Number((money.needed - money.free).toFixed(2)) } },
      request: orderData(order), willRetry: false,
    }, true],
    [1400, 'signal.stopped', `OrderError: ${order.note}\n    at sendOrder (sample/orders.ts:42)\n    at runSignal (sample/signals.ts:18)`, true],
  ]);
}
