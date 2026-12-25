/**
 * Sample rules for the Entry checks and Watchdog tabs. They fill the screens:
 * turning one on or off changes nothing else in the kit.
 */
import type { Book } from '@/lib/kit/book';
import { todayKey } from '@/lib/kit/clock';
import { economicCalendar } from '@/lib/kit/events';
import { latestFlowDay, moveSinceClose } from '@/lib/kit/flow';
import { LISTINGS } from '@/lib/kit/market';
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
    daily: { label: 'Daily loss', unit: 'dollars', start: 500, line: '$# lost in a day', about: 'Closes everything once the day has lost this much.' },
    order: { label: 'Unfilled order', unit: 'minutes', start: 10, line: 'canceled after # minutes', about: 'Cancels an order that has waited this long.' },
  },
  checks: {
    spread: { label: 'Option spread', unit: '% wide', start: 12, line: 'spread is over #%', about: 'Compares the gap between the buy and sell price with the option price.' },
    opening: { label: 'Time after the open', unit: 'minutes', start: 5, line: 'market opened under # minutes ago', about: 'Prices jump around in the first minutes of the day.' },
    trades: { label: 'Open trades', unit: 'trades', start: 4, line: 'account has # open trades', about: 'Keeps an account from holding too much at once.' },
    mood: { label: 'Market mood', unit: 'out of 100', start: 40, line: 'market mood is under #', about: 'Reads the gauge at the top of this tab.' },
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

export const ruleLine = (r: Pick<SampleRule, 'area' | 'kind' | 'value'>): string => RULE_KINDS[r.area][r.kind].line.replace('#', String(r.value));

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

export function rulesView(book: Book, area: RuleArea) {
  return {
    rules: book.rules.filter((r) => r.area === area),
    history: area === 'watchdog' ? watchdogHistory(book) : checkHistory(book),
    mood: area === 'checks' ? marketMood() : null,
  };
}

export type RulesView = ReturnType<typeof rulesView>;
