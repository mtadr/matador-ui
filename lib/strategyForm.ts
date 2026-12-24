import { windowEndPolicy, windowsForForm, windowsForSave, type EntryWindow } from '@/lib/entryWindows';

type PriceStrategy = 'midpoint' | 'ask' | 'bid' | 'market';
type Trail = { mode: 'atr' | 'pct'; distance: number };

export interface EntryGroup {
  label?: string;
  delay_minutes: number;
  quantity?: number;
  delta?: number;
  price_offset_pct?: number;
  take_profit?: number;
  stop_loss?: number;
  cancel_after_minutes?: number;
  cancel_fallback?: 'market' | 'skip';
}

/** A strategy as `/api/strategies` returns it. NUMERIC columns arrive as strings. */
export interface StrategyRow {
  id: number;
  name: string;
  symbols: string[];
  symbol_type: 'single' | 'multiple' | 'all';
  mode: 'live' | 'paper';
  instrument: 'stock' | 'option';
  quantity: number;
  expiration_days?: number;
  delta?: number;
  price_strategy_open: PriceStrategy;
  price_strategy_close: PriceStrategy;
  stop_loss: number;
  dynamic_stop_loss: boolean;
  take_profit: number;
  auto_close: boolean;
  discount_percentage?: number;
  discount_percentage_sell?: number;
  discount_timeout_minutes?: number;
  time_segments?: EntryWindow[] | null;
  interval_match?: number[] | null;
  event_filter?: 'entry' | 'exit' | null;
  direction_filter?: 'long' | 'short' | null;
  algo_match?: string[] | null;
  channel_match?: string[] | null;
  account_number?: string | null;
  trail?: Trail | null;
  entry_mode?: 'single' | 'multiple';
  entry_groups?: EntryGroup[] | null;
  structure?: 'single' | 'vertical';
  spread_width?: number | string | null;
  spread_effect?: 'debit' | 'credit';
  strike_by_greeks?: boolean;
  trade_size_usd?: number | string | null;
  max_loss_usd?: number | string | null;
  expiration_weekday?: 'friday' | null;
  active: boolean;
  priority: number;
  created_at: string;
  updated_at: string;
}

/** A strategy as the form takes it (camelCase). A new strategy has none. */
export interface FormStrategy {
  id?: string;
  name: string;
  symbols: string[];
  symbolType: 'single' | 'multiple' | 'all';
  mode: 'live' | 'paper';
  instrument: 'stock' | 'option';
  quantity: number;
  expirationDays?: number;
  delta?: number;
  priceStrategyOpen: PriceStrategy;
  priceStrategyClose: PriceStrategy;
  stopLoss: number;
  dynamicStopLoss: boolean;
  takeProfit: number;
  autoClose: boolean;
  discountPercentage?: number;
  discountSellPercentage?: number;
  discountTimeoutMinutes?: number;
  timeSegments?: EntryWindow[] | null;
  // Trigger gate + account override.
  intervalMatch?: number[];
  eventFilter?: 'entry' | 'exit' | null;
  directionFilter?: 'long' | 'short' | null;
  algoMatch?: string[];
  channelMatch?: string[];
  accountNumber?: string | null;
  // Trailing stop copied onto each position at open. null = none.
  trail?: Trail | null;
  // Scale-in entry.
  entryMode?: 'single' | 'multiple';
  entryGroups?: EntryGroup[];
  structure?: 'single' | 'vertical';
  spreadWidth?: number | null;
  spreadEffect?: 'debit' | 'credit';
  strikeByGreeks?: boolean;
  tradeSizeUsd?: number | null;
  maxLossUsd?: number | null;
  expirationWeekday?: 'friday' | null;
}

/** A strategy in the page's list. */
export type PageStrategy = FormStrategy & { id: string; active: boolean; priority: number };

/** What Save hands over: the form's fields as a strategy. */
export type StrategyFormValues = Omit<FormStrategy, 'id'>;

/** A stored strategy as the page holds it. */
export function toComponentFormat(row: StrategyRow): PageStrategy {
  return {
    id: row.id.toString(),
    name: row.name,
    symbols: row.symbols,
    symbolType: row.symbol_type,
    mode: row.mode,
    instrument: row.instrument,
    quantity: row.quantity,
    expirationDays: row.expiration_days,
    delta: row.delta,
    priceStrategyOpen: row.price_strategy_open,
    priceStrategyClose: row.price_strategy_close,
    stopLoss: row.stop_loss,
    dynamicStopLoss: row.dynamic_stop_loss,
    takeProfit: row.take_profit,
    autoClose: row.auto_close,
    discountPercentage: row.discount_percentage,
    discountSellPercentage: row.discount_percentage_sell,
    discountTimeoutMinutes: row.discount_timeout_minutes,
    timeSegments: row.time_segments ?? [],
    intervalMatch: row.interval_match ?? [],
    eventFilter: row.event_filter ?? null,
    directionFilter: row.direction_filter ?? null,
    algoMatch: row.algo_match ?? [],
    channelMatch: row.channel_match ?? [],
    accountNumber: row.account_number ?? null,
    trail: row.trail ?? null,
    entryMode: row.entry_mode ?? 'single',
    entryGroups: row.entry_groups ?? [],
    structure: row.structure ?? 'single',
    // NUMERIC arrives as a string.
    spreadWidth: row.spread_width != null ? Number(row.spread_width) : null,
    spreadEffect: row.spread_effect ?? 'debit',
    strikeByGreeks: row.strike_by_greeks === true,
    tradeSizeUsd: row.trade_size_usd != null ? Number(row.trade_size_usd) : null,
    maxLossUsd: row.max_loss_usd != null ? Number(row.max_loss_usd) : null,
    expirationWeekday: row.expiration_weekday ?? null,
    active: row.active,
    priority: row.priority,
  };
}

/** The form's fields when it opens: the strategy's, or a new strategy's defaults. */
export function strategyFormState(strategy?: FormStrategy) {
  // The windows the form opened with: what Mixed, and a window turned back on, go back to.
  const windows = windowsForForm(strategy);
  return {
    name: strategy?.name || '',
    symbols: strategy?.symbols?.join(', ') || '',
    symbolType: strategy?.symbolType || 'single' as 'single' | 'multiple' | 'all',
    mode: strategy?.mode || 'paper' as 'live' | 'paper',
    instrument: strategy?.instrument || 'option' as 'stock' | 'option',
    quantity: strategy?.quantity || 1,
    expirationDays: strategy?.expirationDays ?? 21,
    delta: strategy?.delta || 50,
    priceStrategyOpen: strategy?.priceStrategyOpen || 'midpoint' as PriceStrategy,
    priceStrategyClose: strategy?.priceStrategyClose || 'market' as PriceStrategy,
    stopLoss: strategy?.stopLoss || 15,
    dynamicStopLoss: strategy?.dynamicStopLoss || false,
    trail: strategy?.trail ?? null,
    takeProfit: strategy?.takeProfit || 100,
    autoClose: (strategy?.autoClose ?? true) as boolean,
    discountPercentage: strategy?.discountPercentage || 0,
    discountSellPercentage: strategy?.discountSellPercentage || 0,
    discountTimeoutMinutes: strategy?.discountTimeoutMinutes || 5,
    timeSegments: windows,
    // What a window turned on later gets. It changes only when the person picks a
    // policy, so turning windows off can't make a mixed strategy read as hard.
    windowEndPolicy: windowEndPolicy(windows),
    // Trigger gate. 'any' sentinels keep the Segmented controls non-empty; they
    // map back to null on save. Empty arrays = wildcard.
    intervalMatch: (strategy?.intervalMatch ?? []) as number[],
    event: (strategy?.eventFilter ?? 'any') as 'any' | 'entry' | 'exit',
    direction: (strategy?.directionFilter ?? 'any') as 'any' | 'long' | 'short',
    algo: strategy?.algoMatch?.join(', ') || '',
    // Required: a strategy serves only the channels it names.
    channelCodes: (strategy?.channelMatch ?? []) as string[],
    // '' = inherit the channel's account.
    accountNumber: strategy?.accountNumber ?? '',
    // Scale-in entry. 'single' = one order (the fields above). 'multiple' fans
    // the entry into timed groups, each inheriting any field it leaves blank.
    entryMode: (strategy?.entryMode ?? 'single') as 'single' | 'multiple',
    entryGroups: (strategy?.entryGroups ?? []) as EntryGroup[],
    // Vertical spreads (paper only until live spreads ship).
    structure: (strategy?.structure ?? 'single') as 'single' | 'vertical',
    spreadWidth: strategy?.spreadWidth ?? 5,
    spreadEffect: (strategy?.spreadEffect ?? 'debit') as 'debit' | 'credit',
    strikeByGreeks: strategy?.strikeByGreeks === true,
    fridayExpiry: strategy?.expirationWeekday === 'friday',
    // '' = off; kept as text so the field can be cleared.
    tradeSizeUsd: strategy?.tradeSizeUsd != null ? String(strategy.tradeSizeUsd) : '',
    maxLossUsd: strategy?.maxLossUsd != null ? String(strategy.maxLossUsd) : '',
  };
}

export type StrategyFormState = ReturnType<typeof strategyFormState>;

/** A dollar field's text as a positive number, or null when blank/zero. */
export const positiveOrNull = (v: string): number | null => {
  const n = Number(v);
  return v.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
};

/** A stepper's number, held to [min, max]. */
export const clampStep = (v: number, min: number, max?: number): number =>
  Math.min(Math.max(v, min), max ?? Number.POSITIVE_INFINITY);

export const typedStep = (text: string, min: number, max?: number): number | null => {
  const v = parseInt(text, 10);
  return Number.isNaN(v) ? null : clampStep(v, min, max);
};

export const expiryHint = (friday: boolean): string | undefined => (friday ? 'Friday nearest' : undefined);

const splitList = (text: string): string[] => text.split(',').map((s) => s.trim()).filter(Boolean);

type ShapeFields = Pick<StrategyFormState, 'instrument' | 'structure' | 'entryMode'>;

export const isVerticalForm = (f: Pick<ShapeFields, 'instrument' | 'structure'>): boolean =>
  f.instrument === 'option' && f.structure === 'vertical';

/** Trade size and max loss: single-leg, single-entry options only. */
export const dollarSizingAllowed = (f: ShapeFields): boolean =>
  f.instrument === 'option' && !isVerticalForm(f) && f.entryMode === 'single';

/** What Save hands over for the form's fields. */
export function strategyFormValues(f: StrategyFormState): StrategyFormValues {
  const option = f.instrument === 'option';
  const vertical = isVerticalForm(f);
  const dollars = dollarSizingAllowed(f);
  return {
    name: f.name,
    symbols: f.symbolType === 'all' ? [] : splitList(f.symbols),
    symbolType: f.symbolType,
    mode: f.mode,
    instrument: f.instrument,
    quantity: f.quantity,
    expirationDays: option ? f.expirationDays : undefined,
    delta: option ? f.delta : undefined,
    priceStrategyOpen: f.priceStrategyOpen,
    priceStrategyClose: f.priceStrategyClose,
    stopLoss: f.stopLoss,
    dynamicStopLoss: f.dynamicStopLoss,
    trail: f.trail,
    takeProfit: f.takeProfit,
    autoClose: f.autoClose,
    // Explicit numbers (0 included) so clearing a discount persists. The API
    // stores 0 as null and nulls the timeout when neither side is discounted.
    discountPercentage: f.discountPercentage,
    discountSellPercentage: f.discountSellPercentage,
    discountTimeoutMinutes: f.discountTimeoutMinutes,
    timeSegments: windowsForSave(f.timeSegments),
    intervalMatch: [...f.intervalMatch].sort((a, b) => a - b),
    eventFilter: f.event === 'any' ? null : f.event,
    directionFilter: f.direction === 'any' ? null : f.direction,
    algoMatch: splitList(f.algo),
    channelMatch: f.channelCodes,
    accountNumber: f.accountNumber || null,
    entryMode: f.entryMode,
    entryGroups: f.entryGroups,
    // A stock strategy is always single; the form keeps the width for a switch back.
    structure: vertical ? 'vertical' : 'single',
    spreadWidth: option ? f.spreadWidth : null,
    spreadEffect: f.spreadEffect,
    strikeByGreeks: option && !vertical && f.strikeByGreeks,
    expirationWeekday: option && f.fridayExpiry ? 'friday' : null,
    // Dollar sizing is single-leg, single-entry options only; anything else clears it.
    tradeSizeUsd: dollars ? positiveOrNull(f.tradeSizeUsd) : null,
    maxLossUsd: dollars ? positiveOrNull(f.maxLossUsd) : null,
  };
}

/** The API body for the form's values: all of them, as a create sends. */
export function toApiFormat(v: StrategyFormValues) {
  return {
    name: v.name,
    symbols: v.symbols,
    symbol_type: v.symbolType,
    mode: v.mode,
    instrument: v.instrument,
    quantity: v.quantity,
    expiration_days: v.expirationDays,
    delta: v.delta,
    price_strategy_open: v.priceStrategyOpen,
    price_strategy_close: v.priceStrategyClose,
    stop_loss: v.stopLoss,
    dynamic_stop_loss: v.dynamicStopLoss,
    take_profit: v.takeProfit,
    auto_close: v.autoClose,
    discount_percentage: v.discountPercentage,
    discount_percentage_sell: v.discountSellPercentage,
    discount_timeout_minutes: v.discountTimeoutMinutes,
    time_segments: v.timeSegments,
    interval_match: v.intervalMatch,
    event_filter: v.eventFilter,
    direction_filter: v.directionFilter,
    algo_match: v.algoMatch,
    channel_match: v.channelMatch,
    account_number: v.accountNumber,
    trail: v.trail ?? null,
    entry_mode: v.entryMode,
    entry_groups: v.entryGroups,
    structure: v.structure ?? 'single',
    spread_width: v.spreadWidth ?? null,
    spread_effect: v.spreadEffect ?? 'debit',
    strike_by_greeks: v.strikeByGreeks === true,
    trade_size_usd: v.tradeSizeUsd ?? null,
    max_loss_usd: v.maxLossUsd ?? null,
    expiration_weekday: v.expirationWeekday ?? null,
  };
}

export type StrategyBody = ReturnType<typeof toApiFormat>;

export const SAVED_TOGETHER: readonly (readonly (keyof StrategyBody)[])[] = [
  ['symbols', 'symbol_type'],
  ['entry_mode', 'entry_groups'],
  ['discount_percentage', 'discount_percentage_sell', 'discount_timeout_minutes'],
  ['structure', 'spread_width', 'spread_effect'],
];

/** Lists whose order means nothing: a window or a channel turned off and on again is no change. */
const ORDERLESS = new Set<string>(['time_segments', 'channel_match']);

/** A value as JSON sends it, object keys sorted: equal values give equal text. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const fields = Object.keys(o).filter((k) => o[k] !== undefined).sort();
    return `{${fields.map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'undefined';
}

const comparable = (key: string, v: unknown): string =>
  ORDERLESS.has(key) && Array.isArray(v) ? canonical(v.map(canonical).sort()) : canonical(v);

/**
 * The PATCH body for an edit: the fields that differ from what the form opened
 * with, each with the fields saved together with it. Empty when nothing changed.
 * A field that is unset (a stock strategy's delta) is never sent.
 */
export function strategyChanges(opened: StrategyFormValues, edited: StrategyFormValues): Partial<StrategyBody> {
  const before: Record<string, unknown> = toApiFormat(opened);
  const after: Record<string, unknown> = toApiFormat(edited);
  const changed = new Set(Object.keys(after).filter((k) => comparable(k, before[k]) !== comparable(k, after[k])));
  for (const group of SAVED_TOGETHER) {
    if (group.some((k) => changed.has(k))) group.forEach((k) => changed.add(k));
  }
  return Object.fromEntries(Object.entries(after).filter(([k, v]) => changed.has(k) && v !== undefined)) as Partial<StrategyBody>;
}
