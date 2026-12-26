/**
 * Sample rules for the Entry checks and Watchdog tabs. They fill the screens:
 * turning one on or off changes nothing else in the kit.
 */
import type { Book } from '@/lib/kit/book';
import { todayKey } from '@/lib/kit/clock';
import { economicCalendar } from '@/lib/kit/events';
import { latestFlowDay, moveSinceClose } from '@/lib/kit/flow';
import { LISTINGS } from '@/lib/kit/market';
import type { AccountActivity } from '@/lib/kit/order-types';
import type { Advice } from '@/lib/kit/rule-templates';
import { SKIP_REASONS, flowSignals, sampleTrades } from '@/lib/kit/signals';
import { tradingDaysBefore } from '@/lib/kit/clock';

export type RuleArea = 'watchdog' | 'checks';

export interface RuleKind {
  label: string;
  /** What the number means, such as "% loss". */
  unit: string;
  start: number;
  /** One line for the row; `#` is the number. */
  line: string;
  about: string;
}

export const RULE_KINDS: Record<RuleArea, Record<string, RuleKind>> = {
  watchdog: {
    stop: { label: 'Stop loss', unit: '% loss', start: 30, line: '−#% from the entry price', about: 'Closes a trade once it is down this much.' },
    target: { label: 'Take profit', unit: '% gain', start: 60, line: '+#% from the entry price', about: 'Closes a trade once it is up this much.' },
    time: { label: 'Time limit', unit: 'minutes', start: 90, line: '# minutes after the entry', about: 'Closes a trade that has been open this long.' },
    daily: { label: 'Daily loss', unit: 'dollars', start: 500, line: '$# lost in a day', about: 'Stops new trades for the rest of the day once it has lost this much.' },
    order: { label: 'Unfilled order', unit: 'minutes', start: 10, line: 'canceled after # minutes', about: 'Cancels an order that has waited this long.' },
    alert: { label: 'Loss alert', unit: '% loss', start: 20, line: 'alert at −#%', about: 'Tells you when a trade is down this much. Closes nothing.' },
    giveback: { label: 'Give-back alert', unit: '% of the best gain', start: 50, line: 'alert after giving back #% of the best gain', about: 'Tells you when a winner has given back this much of its gain.' },
    cap: { label: 'Position cap', unit: 'positions', start: 8, line: 'no new trades at # open positions', about: 'Stops new trades while an account holds this many.' },
    size: { label: 'Size per symbol', unit: 'dollars', start: 5000, line: 'at most $# in one symbol', about: 'Stops an entry that would put more than this into one symbol.' },
    trail: { label: 'Percent trail', unit: '% behind', start: 15, line: 'stop #% behind the best price', about: 'Follows the best price at this distance.' },
    atr: { label: 'ATR trail', unit: 'ATR behind', start: 3, line: 'stop # ATR behind the best price', about: 'Follows the best price by this many normal moves.' },
    even: { label: 'Break-even stop', unit: '% gain', start: 20, line: 'stop at the entry price after +#%', about: 'Moves the stop to the entry price once a trade is up this much.' },
    missing: { label: 'Missing stop', unit: '% loss', start: 25, line: 'adds a −#% stop when there is none', about: 'Adds a stop to any trade that came without one.' },
    tighten: { label: 'Tighten', unit: '% gain', start: 30, line: 'stop 10% under the price after +#%', about: 'Moves the stop close to the price once a trade has been up this much.' },
    peak: { label: 'Off-peak exit', unit: '% drop', start: 20, line: '−#% from the best price', about: 'Closes a trade once its price falls this far from its best.' },
    chandelier: { label: 'Chandelier exit', unit: 'ATR', start: 3, line: '# ATR under the high of the stock', about: 'Closes a trade when the stock falls this far from its recent high.' },
    bell: { label: 'Before the bell', unit: 'minutes', start: 10, line: '# minutes before the close', about: 'Closes what is still open this long before the market closes.' },
  },
  checks: {
    spread: { label: 'Option spread', unit: '% wide', start: 12, line: 'spread is over #%', about: 'Compares the gap between the buy and sell price with the option price.' },
    opening: { label: 'Time after the open', unit: 'minutes', start: 5, line: 'market opened under # minutes ago', about: 'Prices jump around in the first minutes of the day.' },
    trades: { label: 'Open trades', unit: 'trades', start: 4, line: 'account has # open trades', about: 'Keeps an account from holding too much at once.' },
    mood: { label: 'Market mood', unit: 'out of 100', start: 40, line: 'market mood is under #', about: 'Reads the gauge at the top of this tab.' },
    chop: { label: 'Trend score', unit: 'out of 100', start: 20, line: 'trend score is under #', about: 'Tells a trend from a price that goes sideways.' },
    vix: { label: 'VIX', unit: 'points', start: 20, line: 'VIX is over #', about: 'A high VIX means bigger swings and more expensive options.' },
    event: { label: 'Report coming', unit: 'minutes', start: 30, line: 'big report in under # minutes', about: 'Reads the economic calendar.' },
    same: { label: 'Same symbol', unit: 'trades', start: 2, line: 'already # trades in this symbol', about: 'Counts the open trades in the symbol.' },
    cash: { label: 'Buying power', unit: 'dollars', start: 1500, line: 'under $# is free', about: 'Reads the buying power of the account.' },
    green: { label: 'Up on the day', unit: 'dollars', start: 400, line: 'up $# today', about: 'Reads the closed trades of the day.' },
    loss: { label: 'Down on the day', unit: 'dollars', start: 500, line: 'down $# today', about: 'Reads the closed trades of the day.' },
    high: { label: "Yesterday's high", unit: '% away', start: 0.5, line: "under #% below yesterday's high", about: 'Prices often stall right under a recent high.' },
    range: { label: 'Opening range', unit: 'minutes', start: 15, line: 'over the high of the first # minutes', about: 'Compares the price with the start of the day.' },
    late: { label: 'Time before the close', unit: 'minutes', start: 60, line: 'market closes in under # minutes', about: 'A late trade has little time to work.' },
  },
};

export interface SampleRule {
  id: number;
  area: RuleArea;
  name: string;
  kind: string;
  value: number;
  mode: 'paper' | 'live' | 'both';
  scope: string;
  enabled: boolean;
  /** Entry checks only: true skips the trade, false just says so. */
  blocks: boolean;
  /** Entry checks only: what it says when it does not block. */
  advice?: Advice;
}

const rule = (id: number, area: RuleArea, name: string, kind: string, value: number, more: Partial<SampleRule> = {}): SampleRule => (
  { id, area, name, kind, value, mode: 'paper', scope: 'All accounts', enabled: true, blocks: false, ...more }
);

export const RULES: SampleRule[] = [
  rule(1, 'watchdog', 'Hard stop', 'stop', 30, { mode: 'live', scope: 'LIVE-DEMO-01' }),
  rule(2, 'watchdog', 'Daily brake', 'daily', 400, { mode: 'live', scope: 'LIVE-DEMO-01' }),
  rule(3, 'watchdog', 'Paper stop', 'stop', 35),
  rule(4, 'watchdog', 'Take the win', 'target', 70),
  rule(5, 'watchdog', 'Cancel stale orders', 'order', 10),
  rule(6, 'watchdog', 'Out by lunch', 'time', 120, { scope: 'PAPER-DEMO-02', enabled: false }),
  rule(11, 'checks', 'Wide spread', 'spread', 12, { blocks: true, mode: 'both' }),
  rule(12, 'checks', 'First minutes', 'opening', 5, { blocks: true, mode: 'both' }),
  rule(13, 'checks', 'Enough open trades', 'trades', 4, { blocks: true }),
  rule(14, 'checks', 'Market against you', 'mood', 40, { enabled: false }),
];

/** The kind's name, for the chip on a watchdog template. */
export const kindLabel = (kind: string): string => RULE_KINDS.watchdog[kind]?.label ?? kind;

export const ruleLine = (r: Pick<SampleRule, 'area' | 'kind' | 'value'>): string => RULE_KINDS[r.area][r.kind].line.replace('#', r.value.toLocaleString('en-US'));

export interface RuleEvent {
  id: string;
  title: string;
  detail: string;
  at: string;
}

const HISTORY_DAYS = 8;

/** Losing sample trades, told as closes by the stop rules. */
function watchdogHistory(book: Book): RuleEvent[] {
  return sampleTrades(book).filter((t) => t.pnl < 0).sort((a, b) => b.close.at - a.close.at).slice(0, 12).map((t) => ({
    id: String(t.id), title: `${t.open.mode === 'live' ? 'Hard stop' : 'Paper stop'} closed ${t.open.underlying}`,
    detail: `−$${Math.abs(t.pnl).toLocaleString('en-US')} on ${t.open.account}`, at: new Date(t.close.at).toISOString(),
  }));
}

/** Skipped sample signals, told as what the checks said. */
function checkHistory(book: Book): RuleEvent[] {
  const latest = latestFlowDay();
  return [...tradingDaysBefore(latest, HISTORY_DAYS), latest].reverse().flatMap((day) => flowSignals(book, day).flatMap((s) => {
    const reason = SKIP_REASONS.find((r) => r.rule && s.outcome.detail.endsWith(r.text));
    return s.skip && reason ? [{ id: String(s.id), title: `${reason.rule} skipped ${s.ticker}`, detail: reason.text, at: s.created_at }] : [];
  })).slice(0, 12);
}

const clamp = (n: number): number => Math.round(Math.min(96, Math.max(4, n)));

/** A simple made-up gauge from the sample prices: 0 is weak, 100 is strong. */
function marketMood() {
  const day = latestFlowDay();
  const index = (moveSinceClose('SPY', day) + moveSinceClose('QQQ', day)) / 2;
  const names = Object.keys(LISTINGS);
  const rising = names.filter((s) => moveSinceClose(s, day) > 0).length;
  const reports = economicCalendar(Date.now()).find((d) => d.date === todayKey())?.data.length ?? 0;
  const parts = [
    { label: 'Index move', score: clamp(50 + index * 22), reading: `SPY and QQQ ${index < 0 ? '−' : '+'}${Math.abs(index).toFixed(1)}% on average` },
    { label: 'Rising stocks', score: clamp((rising / names.length) * 100), reading: `${rising} of ${names.length} are up` },
    { label: 'Calm', score: clamp(82 - Math.abs(index) * 24), reading: Math.abs(index) < 0.7 ? 'Small swings today' : 'Bigger swings than usual' },
    { label: 'Reports today', score: clamp(70 - reports * 9), reading: reports ? `${reports} on the calendar` : 'None on the calendar' },
  ];
  return { day, score: Math.round(parts.reduce((sum, p) => sum + p.score, 0) / parts.length), parts };
}

/** The accounts a rule can cover, as the account picker lists them. */
const ruleAccounts = (book: Book): AccountActivity[] => book.accounts.map((a) => ({
  account_number: a.number, nickname: a.nickname, account_kind: a.kind,
  open_positions: book.positions.filter((p) => p.account === a.number).length,
  last_trade_at: book.transactions.filter((t) => t['account-number'] === a.number).at(-1)?.['executed-at'] ?? null,
}));

export function rulesView(book: Book, area: RuleArea) {
  return {
    accounts: ruleAccounts(book),
    rules: book.rules.filter((r) => r.area === area),
    history: area === 'watchdog' ? watchdogHistory(book) : checkHistory(book),
    mood: area === 'checks' ? marketMood() : null,
  };
}

export type RulesView = ReturnType<typeof rulesView>;
