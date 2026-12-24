/**
 * Formatting for the Strategies table: each spec gets its own column so a
 * reader can scan down one value across every strategy, instead of a
 * dot-joined string per row.
 */
import { mergeWindows } from '@/lib/entryWindows';

export interface StrategyTimeSegment {
  startTime: string;
  endTime: string;
  closeAtEnd?: boolean;
}

/** The editor's camelCase strategy shape (see trading-strategies-section). */
export interface StrategyView {
  id: string;
  name: string;
  symbols: string[];
  symbolType: 'single' | 'multiple' | 'all';
  mode: 'live' | 'paper';
  instrument: 'stock' | 'option';
  quantity: number;
  expirationDays?: number;
  delta?: number;
  stopLoss: number | string;
  dynamicStopLoss: boolean;
  takeProfit: number | string;
  trail?: { mode: 'atr' | 'pct'; distance: number } | null;
  timeSegments?: StrategyTimeSegment[] | null;
  entryMode?: 'single' | 'multiple';
  entryGroups?: { quantity?: number }[];
  channelMatch?: string[];
  accountNumber?: string | null;
  structure?: 'single' | 'vertical';
  spreadWidth?: number | null;
  spreadEffect?: 'debit' | 'credit';
  strikeByGreeks?: boolean;
  tradeSizeUsd?: number | null;
  maxLossUsd?: number | null;
  expirationWeekday?: 'friday' | null;
  active: boolean;
}

const SESSION_OPEN = '09:30';
const SESSION_CLOSE = '15:59';
const MAX_SYMBOLS_SHOWN = 3;

/** "20.00" → "20", 2.5 → "2.5". */
const num = (v: number | string | undefined | null) => String(Number(v ?? 0));

export function symbolsCell(s: StrategyView): string {
  if (s.symbolType === 'all') return 'All symbols';
  const shown = s.symbols.slice(0, MAX_SYMBOLS_SHOWN).join(', ');
  const rest = s.symbols.length - MAX_SYMBOLS_SHOWN;
  return rest > 0 ? `${shown} +${rest}` : shown;
}

export function contractCell(s: StrategyView): string {
  if (s.instrument === 'stock') return 'Stock';
  const dte = s.expirationDays != null ? ` ${s.expirationDays}d${s.expirationWeekday === 'friday' ? ' Fri' : ''}` : '';
  if (s.structure === 'vertical') return `$${num(s.spreadWidth)} ${s.spreadEffect === 'credit' ? 'credit' : 'debit'}${dte}`;
  // "~Δ30" = picked by real delta; "Δ30" = strike steps from ATM.
  return `Option${dte}${s.delta != null ? ` ${s.strikeByGreeks ? '~' : ''}Δ${s.delta}` : ''}`;
}

export function sizeCell(s: StrategyView): string {
  const groups = s.entryGroups ?? [];
  if (s.entryMode === 'multiple' && groups.length > 1) {
    return `${groups[0].quantity ?? s.quantity}× +${groups.length - 1} later`;
  }
  if (s.tradeSizeUsd) return `$${num(s.tradeSizeUsd)} ≤${s.quantity}×`;
  return `${s.quantity}×`;
}

export function stopCell(s: StrategyView): string {
  if (s.maxLossUsd) return `R $${num(s.maxLossUsd)}`;
  return s.dynamicStopLoss ? 'ATR' : `−${num(s.stopLoss)}%`;
}

export function targetCell(s: StrategyView): string {
  return `+${num(s.takeProfit)}%`;
}

export function trailCell(s: StrategyView): string {
  if (!s.trail) return '—';
  return s.trail.mode === 'atr' ? `ATR ${num(s.trail.distance)}×` : `${num(s.trail.distance)}%`;
}

/**
 * Merge contiguous windows (one block's end is the next's start). A single
 * block spanning the session reads "All day"; several blocks read "N windows".
 */
export function windowCell(s: StrategyView): { label: string; hardClose: boolean } {
  const segments = s.timeSegments ?? [];
  const hardClose = segments.some((seg) => seg.closeAtEnd === true);
  if (segments.length === 0) return { label: 'All day', hardClose };
  const merged = mergeWindows(segments);
  if (merged.length > 1) return { label: `${merged.length} windows`, hardClose };
  const [only] = merged;
  const label = only.start <= SESSION_OPEN && only.end >= SESSION_CLOSE ? 'All day' : `${only.start}–${only.end}`;
  return { label, hardClose };
}

export interface StrategyGroup {
  key: string;
  /** Channel names joined, or "No channel". */
  label: string;
  codes: string[];
  strategies: StrategyView[];
}

/**
 * Group strategies by the exact set of channels they listen to, in channel
 * order. A strategy naming no channel can never trade — that group goes last.
 */
export function groupByChannels(
  strategies: StrategyView[],
  channels: { code: string; name: string }[]
): StrategyGroup[] {
  const order = new Map(channels.map((c, i) => [c.code, i]));
  const names = new Map(channels.map((c) => [c.code, c.name]));
  const groups = new Map<string, StrategyGroup>();
  for (const s of strategies) {
    const codes = [...(s.channelMatch ?? [])].sort((a, b) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9));
    const key = codes.join('|');
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        label: codes.length === 0 ? 'No channel' : codes.map((c) => names.get(c) ?? c).join(' + '),
        codes,
        strategies: [],
      });
    }
    groups.get(key)!.strategies.push(s);
  }
  const rank = (g: StrategyGroup) => (g.codes.length === 0 ? Infinity : Math.min(...g.codes.map((c) => order.get(c) ?? 1e9)) + g.codes.length / 100);
  return [...groups.values()]
    .map((g) => ({ ...g, strategies: [...g.strategies].sort((a, b) => Number(b.active) - Number(a.active)) }))
    .sort((a, b) => rank(a) - rank(b));
}
