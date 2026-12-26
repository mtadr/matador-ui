/**
 * Signals that were retired, why, and how to bring them back. The names, the
 * reasons and every number are made up.
 */
import { BookError, type Book } from '@/lib/kit/book';
import { addDays, etTime, todayKey } from '@/lib/kit/clock';
import { DEV, LIVE, MAIN } from '@/lib/kit/seed';
import { signalResults, type LegMode, type SampleSignal } from '@/lib/kit/signals';

export type RetireKind = 'newer' | 'forward' | 'costs' | 'quiet' | 'manual';

export interface RetireReason {
  kind: RetireKind;
  label: string;
  detail: string;
  /** What the experiment promised next to what happened, when that was the reason. */
  compare?: Array<{ label: string; value: string; good: boolean }>;
}

export interface LegRecord {
  closed: number;
  wins: number;
  pnl: number;
}

export interface ArchivedSignal extends SampleSignal {
  reason: RetireReason;
  record: Partial<Record<LegMode, LegRecord>>;
  /** Days before today; turned into dates when the page asks. */
  ranFrom: number;
  archivedAgo: number;
  /** True while it is back in the main list. */
  restored: boolean;
}

const off = (account: string) => ({ account, enabled: false });

export const ARCHIVED: ArchivedSignal[] = [
  {
    id: 901, name: 'Opening range v1', style: 'Range breakout', symbols: ['SPY', 'QQQ'], bars: 5, legs: { paper: off(MAIN), live: off(LIVE) },
    reason: { kind: 'newer', label: 'Newer version', detail: 'Opening range took its place. It trades one more symbol and waits for the first bar to close.' },
    record: { paper: { closed: 48, wins: 23, pnl: 610 }, live: { closed: 11, wins: 5, pnl: -85 } }, ranFrom: 96, archivedAgo: 41, restored: false,
  },
  {
    id: 902, name: 'Lunch reversal', style: 'Pullback', symbols: ['NVDA', 'AMD', 'TSLA'], bars: 10, legs: { paper: off(DEV) },
    reason: {
      kind: 'forward', label: 'Forward test fell short',
      detail: 'The experiment assumed every order fills at the midpoint. In the forward test the fills were worse, and the profit was gone.',
      compare: [{ label: 'Experiment, midpoint fills', value: '+14.2%', good: true }, { label: 'Forward test, real fills', value: '−3.8%', good: false }],
    },
    record: { paper: { closed: 37, wins: 15, pnl: -940 } }, ranFrom: 74, archivedAgo: 30, restored: false,
  },
  {
    id: 903, name: 'Trend rider v2', style: 'Trend', symbols: ['NVDA', 'MSFT', 'META'], bars: 15, legs: { paper: off(MAIN) },
    reason: { kind: 'newer', label: 'Newer version', detail: 'Trend rider took its place. It gives each trade more room before the stop.' },
    record: { paper: { closed: 29, wins: 12, pnl: 275 } }, ranFrom: 118, archivedAgo: 63, restored: false,
  },
  {
    id: 904, name: 'Power hour', style: 'Range breakout', symbols: ['AAPL', 'META'], bars: 5, legs: { paper: off(DEV) },
    reason: {
      kind: 'costs', label: 'Spread too wide', detail: 'Its options had a wide gap between the buy and sell price. The gap cost more than the average win.',
      compare: [{ label: 'Average win', value: '$21', good: true }, { label: 'Average cost of the gap', value: '$34', good: false }],
    },
    record: { paper: { closed: 52, wins: 27, pnl: -680 } }, ranFrom: 140, archivedAgo: 88, restored: false,
  },
  {
    id: 905, name: 'Quiet morning', style: 'Pullback', symbols: ['MSFT'], bars: 15, legs: { paper: off(DEV) },
    reason: { kind: 'quiet', label: 'Too few trades', detail: 'It traded four times in seven weeks. That is not enough to judge it.' },
    record: { paper: { closed: 4, wins: 2, pnl: 38 } }, ranFrom: 160, archivedAgo: 111, restored: false,
  },
];

const dayAt = (daysAgo: number, now: number) => new Date(etTime(addDays(todayKey(now), -daysAgo), '16:05')).toISOString();

/** The retired signals, newest first. */
export function archivedSignals(book: Book, now = Date.now()) {
  return book.archivedSignals.filter((s) => !s.restored).sort((a, b) => a.archivedAgo - b.archivedAgo)
    .map((s) => ({ ...s, ranFromAt: dayAt(s.ranFrom, now), archivedAt: dayAt(s.archivedAgo, now) }));
}

export type ArchivedSignalRow = ReturnType<typeof archivedSignals>[number];

/** Puts a retired signal back in the list. It comes back switched off. */
export function restoreSignal(book: Book, id: number) {
  const row = book.archivedSignals.find((s) => s.id === id && !s.restored);
  if (!row) throw new BookError('That signal is not archived');
  row.restored = true;
  const { name, style, symbols, bars } = row;
  const legs = Object.fromEntries(Object.entries(row.legs).map(([mode, leg]) => [mode, off(leg.account)]));
  book.signals.push({ id, name, style, symbols, bars, legs });
  return { success: true };
}

/** Retires a running signal, with both sides switched off. */
export function archiveSignal(book: Book, id: number) {
  const signal = signalResults(book, 'ytd').find((s) => s.id === id);
  if (!signal) throw new BookError('Signal not found');
  const { results, ...row } = signal;
  const before = book.archivedSignals.find((s) => s.id === id);
  book.signals = book.signals.filter((s) => s.id !== id);
  book.archivedSignals = book.archivedSignals.filter((s) => s.id !== id);
  book.archivedSignals.push({
    ...row, legs: Object.fromEntries(Object.entries(row.legs).map(([mode, leg]) => [mode, off(leg.account)])),
    reason: { kind: 'manual', label: 'Archived by you', detail: 'You archived it. Restore it to use it again.' },
    record: before?.record ?? results, ranFrom: before?.ranFrom ?? 100, archivedAgo: 0, restored: false,
  });
  return { success: true };
}
