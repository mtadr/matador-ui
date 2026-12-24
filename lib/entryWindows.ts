export interface EntryWindow {
  startTime: string;
  endTime: string;
  closeAtEnd?: boolean;
}

/** A stretch of the day, after touching windows are joined. */
export interface EntryRange {
  start: string;
  end: string;
}

const SESSION_CLOSE = '16:00';

/**
 * Fibonacci-style intraday blocks: the sequential ET sessions the user thinks
 * in (open rush, mid-morning, lunch grind, power hour).
 */
export const ENTRY_BLOCKS: readonly EntryWindow[] = [
  { startTime: '09:30', endTime: '10:00' },
  { startTime: '10:00', endTime: '10:30' },
  { startTime: '10:30', endTime: '11:00' },
  { startTime: '11:00', endTime: '12:00' },
  { startTime: '12:00', endTime: '13:30' },
  { startTime: '13:30', endTime: '15:59' },
];

export const windowLabel = (w: EntryWindow): string => `${w.startTime}–${w.endTime}`;

export const sameWindow = (a: EntryWindow, b: EntryWindow): boolean =>
  a.startTime === b.startTime && a.endTime === b.endTime;

export const hasWindow = (windows: readonly EntryWindow[], w: EntryWindow): boolean =>
  windows.some((other) => sameWindow(other, w));

const byStart = (a: EntryWindow, b: EntryWindow): number => a.startTime.localeCompare(b.startTime);

/** The windows that are not one of the form's blocks, in time order. */
export function customWindows(windows: readonly EntryWindow[]): EntryWindow[] {
  return windows.filter((w) => !hasWindow(ENTRY_BLOCKS, w)).sort(byStart);
}

/** Turn a window on or off. */
export function toggleWindow(windows: readonly EntryWindow[], w: EntryWindow): EntryWindow[] {
  return hasWindow(windows, w) ? windows.filter((other) => !sameWindow(other, w)) : [...windows, w];
}

/** Every pair of windows that overlaps, earlier one first. Saving is refused while there is one. */
export function overlappingPairs(windows: readonly EntryWindow[]): [EntryWindow, EntryWindow][] {
  const sorted = windows.filter((w) => w.endTime > w.startTime).sort(byStart);
  return sorted.flatMap((a, i) =>
    sorted
      .slice(i + 1)
      .filter((b) => b.startTime < a.endTime)
      .map((b): [EntryWindow, EntryWindow] => [a, b]),
  );
}

/** Windows in time order, joined where one ends as the next starts. */
export function mergeWindows(windows: readonly EntryWindow[]): EntryRange[] {
  const merged: EntryRange[] = [];
  for (const w of [...windows].sort(byStart)) {
    const last = merged[merged.length - 1];
    if (last && last.end === w.startTime) last.end = w.endTime;
    else merged.push({ start: w.startTime, end: w.endTime });
  }
  return merged;
}

/** The stretches between windows, where an entry is skipped. */
export function blockedRanges(windows: readonly EntryWindow[]): EntryRange[] {
  const merged = mergeWindows(windows);
  return merged
    .slice(1)
    .map((range, i) => ({ start: merged[i].end, end: range.start }))
    .filter((gap) => gap.start < gap.end);
}

/**
 * What happens to open positions when a window ends (`closeAtEnd`): every
 * window soft, every window hard, or each its own way. A mix comes from the API
 * or a script (09:52 soft, 15:47 hard); the form can keep one, not build one.
 */
export type WindowEndPolicy = 'soft' | 'hard' | 'mixed';

const isHard = (w: EntryWindow): boolean => w.closeAtEnd === true;

export function windowEndPolicy(windows: readonly EntryWindow[]): WindowEndPolicy {
  if (!windows.some(isHard)) return 'soft';
  return windows.every(isHard) ? 'hard' : 'mixed';
}

/**
 * A window's flag under a policy. Under a mix it is the one the strategy was
 * loaded with, and a window it wasn't loaded with is soft, so no tap adds a hard
 * close nobody chose.
 */
const flagUnder = (policy: WindowEndPolicy, w: EntryWindow, loaded: readonly EntryWindow[]): boolean =>
  policy === 'mixed' ? loaded.some((other) => sameWindow(other, w) && isHard(other)) : policy === 'hard';

/** The person picked a policy: every window gets it, or with mixed its loaded flag back. */
export const applyWindowEndPolicy = (
  windows: readonly EntryWindow[],
  policy: WindowEndPolicy,
  loaded: readonly EntryWindow[],
): EntryWindow[] => windows.map((w) => ({ ...w, closeAtEnd: flagUnder(policy, w, loaded) }));

/** Turn a window on or off in the form. One turned on follows the policy; the others are untouched. */
export function toggleFormWindow(
  windows: readonly EntryWindow[],
  w: EntryWindow,
  policy: WindowEndPolicy,
  loaded: readonly EntryWindow[],
): EntryWindow[] {
  return toggleWindow(windows, { ...w, closeAtEnd: flagUnder(policy, w, loaded) });
}

/**
 * A strategy's stored windows as the form holds them. A new strategy starts
 * with every block on and soft; a stored null or [] means "no restriction",
 * which is not the same as every block on.
 */
export function windowsForForm(strategy?: { timeSegments?: EntryWindow[] | null }): EntryWindow[] {
  return strategy ? (strategy.timeSegments ?? []) : ENTRY_BLOCKS.map((b) => ({ ...b, closeAtEnd: false }));
}

export const windowsForSave = (windows: EntryWindow[]): EntryWindow[] | null => (windows.length > 0 ? windows : null);

/** When the hard windows flatten: each one's end, or just before the bell when it ends at or past it. */
export function hardCloseTimes(windows: readonly EntryWindow[]): string[] {
  const ends = [...new Set(windows.filter(isHard).map((w) => w.endTime))].sort();
  const intraday = ends.filter((end) => end < SESSION_CLOSE);
  return ends.length > intraday.length ? [...intraday, 'just before the bell'] : intraday;
}

/** "Hard close at 15:47", "Hard close at 09:52 and 15:47", or "" when no window closes hard. */
export function hardCloseLabel(windows: readonly EntryWindow[]): string {
  const times = hardCloseTimes(windows);
  if (times.length === 0) return '';
  const list = [times.slice(0, -1).join(', '), ...times.slice(-1)].filter(Boolean).join(' and ');
  return /^\d/.test(list) ? `Hard close at ${list}` : `Hard close ${list}`;
}

/** The ends positions ride past, in time order. */
export const softWindowEnds = (windows: readonly EntryWindow[]): string[] =>
  [...new Set(windows.filter((w) => !isHard(w)).map((w) => w.endTime))].sort();

export const rangesLabel = (ranges: readonly EntryRange[]): string =>
  ranges.map((r) => `${r.start}–${r.end}`).join(', ');
