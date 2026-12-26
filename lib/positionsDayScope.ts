export const DAY_LATEST = 'latest';

/** Fallback zone when the client sends none or an unknown one. */
export const DEFAULT_DAY_TIME_ZONE = 'America/New_York';

export const UPDATED_SINCE_OVERLAP_SECONDS = 120;

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** A row as the day scope reads it — the subset of the route's response row. */
export interface DayScopeRow {
  id: number;
  'execution-date'?: string | Date | null;
  'updated-at'?: string | null;
  'is-live'?: boolean;
}

export interface DayRequest {
  /** 'YYYY-MM-DD', or DAY_LATEST for "latest day with trades on or before today". */
  day: string;
  timeZone: string;
  /** ISO instant: only paper rows changed after it (plus every open row) come back. */
  updatedSince: string | null;
}

/** The table's live/paper toggle, as the route's `is_live` reads it. */
export type PositionsFilter = 'all' | 'live' | 'paper';

/** GET /api/positions URL of a day-scoped read. */
export function dayPositionsUrl(q: {
  filter: PositionsFilter;
  day: string;
  timeZone: string;
  updatedSince: string | null;
}): string {
  const params = new URLSearchParams();
  if (q.filter === 'live') params.append('is_live', 'true');
  else if (q.filter === 'paper') params.append('is_live', 'false');
  params.append('day', q.day);
  params.append('tz', q.timeZone);
  if (q.updatedSince) params.append('updatedSince', q.updatedSince);
  return `/api/positions?${params.toString()}`;
}

export function isDayKey(value: string | null | undefined): value is string {
  if (!value || !DAY_KEY.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function parseDayRequest(params: URLSearchParams): DayRequest | null {
  const day = params.get('day');
  if (day !== DAY_LATEST && !isDayKey(day)) return null;
  const tz = params.get('tz');
  const since = params.get('updatedSince');
  const sinceMs = since ? Date.parse(since) : NaN;
  return {
    day,
    timeZone: isValidTimeZone(tz) ? tz : DEFAULT_DAY_TIME_ZONE,
    updatedSince: Number.isFinite(sinceMs) ? new Date(sinceMs).toISOString() : null,
  };
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    formatters.set(timeZone, f);
  }
  return f;
}

/** 'YYYY-MM-DD' of an instant in `timeZone`; '' when unparseable. */
export function dateKeyIn(value: string | Date | null | undefined, timeZone: string): string {
  if (value == null || value === '') return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const parts = formatterFor(timeZone).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function inDayScope<T>(
  row: T,
  day: string,
  dateOf: (row: T) => string,
  isOpen: (row: T) => boolean,
): boolean {
  const dated = dateOf(row);
  if (dated === day) return true;
  return dated !== '' && dated < day && isOpen(row);
}

export function isOpenResponseRow(p: Record<string, unknown>): boolean {
  if (typeof p['is-open'] === 'boolean') return p['is-open'];
  if (p['is-closed-round-trip']) return false;
  return p['close-price'] == null || p['close-price'] === '';
}

export function changedAfterFor(updatedSince: string | null): string | null {
  if (!updatedSince) return null;
  const ms = Date.parse(updatedSince);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms - UPDATED_SINCE_OVERLAP_SECONDS * 1000).toISOString();
}

export function roundTripWindow(endDay: string | null, now: Date): { startAt: string; endAt: string } | null {
  const utcToday = now.toISOString().slice(0, 10);
  const start = new Date(`${utcToday}T00:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() - 3);
  const startKey = start.toISOString().slice(0, 10);
  let end = utcToday;
  if (endDay) {
    const next = new Date(`${endDay}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const nextKey = next.toISOString().slice(0, 10);
    if (nextKey < utcToday) end = nextKey;
  }
  if (end < startKey) return null;
  return { startAt: `${startKey}T00:00:00Z`, endAt: `${end}T23:59:59Z` };
}

/** Latest date key on or before `onOrBefore` among `keys`, or null. */
export function latestDayOnOrBefore(keys: Iterable<string>, onOrBefore: string): string | null {
  let best: string | null = null;
  for (const k of keys) {
    if (k !== '' && k <= onOrBefore && (best === null || k > best)) best = k;
  }
  return best;
}

export function updatedSinceCursor(rows: DayScopeRow[]): string | null {
  let best = NaN;
  for (const r of rows) {
    if (r['is-live']) continue;
    const t = Date.parse(String(r['updated-at'] ?? ''));
    if (Number.isFinite(t) && (Number.isNaN(best) || t > best)) best = t;
  }
  return Number.isFinite(best) ? new Date(best).toISOString() : null;
}

export function mergeDayPositions<T extends DayScopeRow>(
  held: T[],
  incoming: T[],
  keep: (row: T) => boolean,
): T[] {
  const incomingPaper = new Map<number, T>();
  const incomingLive: T[] = [];
  for (const row of incoming) {
    if (row['is-live']) incomingLive.push(row);
    else incomingPaper.set(row.id, row);
  }
  const heldPaper = held.filter((r) => !r['is-live']);
  const heldIds = new Set(heldPaper.map((r) => r.id));
  const added = Array.from(incomingPaper.values()).filter((r) => !heldIds.has(r.id));
  const updated = heldPaper.map((r) => incomingPaper.get(r.id) ?? r);
  return [...incomingLive, ...added, ...updated].filter(keep);
}
