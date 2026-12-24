import { coarsestTick, parseTickSchedule, type TickSchedule } from '@/lib/optionTickSizes';

/** Tick schedules change with penny-pilot reviews (semi-annual) — a day is plenty. */
const TTL_MS = 12 * 60 * 60 * 1000;

interface Entry {
  schedules: TickSchedule[];
  expiresAt: number;
}

export type TickMissReason = 'not_loaded' | 'expired';
export type TickMissHandler = (symbol: string, reason: TickMissReason) => void;

const registry = new Map<string, Entry>();
let missHandler: TickMissHandler | null = null;

function keyOf(symbol: string): string {
  return symbol.trim().toUpperCase();
}

/**
 * Record the tick schedules carried by a nested chain payload. Returns how
 * many schedules were accepted. Any malformed root discards the whole payload
 * so a half-parsed chain can never look authoritative.
 */
export function recordChainTickSizes(symbol: string, chain: unknown, nowMs = Date.now()): number {
  if (!Array.isArray(chain) || chain.length === 0) return 0;
  const schedules: TickSchedule[] = [];
  for (const root of chain) {
    const parsed = parseTickSchedule((root as Record<string, unknown> | null)?.['tick-sizes']);
    if (!parsed) return 0;
    schedules.push(parsed);
  }
  registry.set(keyOf(symbol), { schedules, expiresAt: nowMs + TTL_MS });
  return schedules.length;
}

export function brokerTickFor(symbol: string, price: number, nowMs = Date.now()): number | null {
  const entry = registry.get(keyOf(symbol));
  if (!entry || entry.expiresAt <= nowMs) {
    missHandler?.(keyOf(symbol), entry ? 'expired' : 'not_loaded');
    return null;
  }
  return coarsestTick(price, entry.schedules);
}

export function setTickMissHandler(handler: TickMissHandler | null): void {
  missHandler = handler;
}

/** Test hook. */
export function clearTickRegistry(): void {
  registry.clear();
}
