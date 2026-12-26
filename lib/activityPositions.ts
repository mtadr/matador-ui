import { isShortPosition } from '@/lib/positionDirection';
import { structureCapital, structurePnl, structureTitle, type StructureView } from '@/lib/spreadDisplay';

/**
 * Row shape of GET /api/positions as the Activity page consumes it, and the
 * pure helpers both of its views (by-symbol and timeline) share.
 */

export type CostEffect = 'Credit' | 'Debit' | 'None';

export interface OriginatingNotification {
  'id': number;
  'ticker': string;
  'action': string;
  'price': string | null;
  'market-position': string | null;
  'comment': string | null;
  'strategy-name': string | null;
  'event': string | null;
  'interval': number | null;
  'timenow': string | null;
  'created-at': string | null;
}

export interface ActivityPosition {
  'id': number;
  'account-number': string;
  'instrument-type': string;
  'symbol': string;
  'underlying-symbol': string;
  'quantity': number;
  'average-open-price': string;
  // On an open row the API overwrites this with the live mark — read
  // `is-open` (via isOpenPosition), never `close-price > 0`, for openness.
  'close-price': string;
  'cost-effect': CostEffect;
  'multiplier': number;
  'expires-at'?: string;
  'created-at': string;
  'updated-at': string;
  'action': string;
  'is-live': boolean;
  'is-open'?: boolean;
  'execution-date': string;
  'open-date'?: string;
  'close-date'?: string;
  'is-closed-round-trip'?: boolean;
  'stop-price'?: string;
  'take-profit-price'?: string;
  'channel-code'?: string | null;
  'channel-name'?: string | null;
  // Snapshot of the notification (signal) that opened this trade.
  'notification'?: OriginatingNotification | null;
  'structure'?: StructureView;
  // Calculated fields (not stored in DB)
  'realized-day-gain': string;
  'realized-day-gain-effect': CostEffect;
  'realized-today': string;
  'realized-today-effect': CostEffect;
}

/**
 * Whether the row is a still-open position. The API stamps `is-open`; rows
 * that skip its enrichment (live round-trips) fall back to the old rule —
 * synthetic round-trips (id <= 0) are closed by definition, including the
 * expired-worthless ones whose close price is $0.
 */
export function isOpenPosition(p: ActivityPosition): boolean {
  if (typeof p['is-open'] === 'boolean') return p['is-open'];
  if (p['is-closed-round-trip'] || p.id <= 0) return false;
  return !(Number(p['close-price']) > 0);
}

/** Entry timestamp (ms) — what "execution order" sorts by. NaN when absent. */
export function openTimeMs(p: ActivityPosition): number {
  return Date.parse(String(p['open-date'] ?? p['created-at'] ?? p['execution-date'] ?? ''));
}

/** Exit timestamp (ms) of a closed row. NaN when absent. */
export function closeTimeMs(p: ActivityPosition): number {
  return Date.parse(String(p['close-date'] ?? p['updated-at'] ?? ''));
}

export function positionPnL(p: ActivityPosition): number {
  if (p.structure) return structurePnl(p.structure)?.dollars ?? 0;
  const openPrice = Number(p['average-open-price']) || 0;
  const closePrice = Number(p['close-price']) || 0;
  const quantity = Math.abs(p.quantity || 0);
  const multiplier = p.multiplier || 1;
  const priceDiff = isShortPosition(p) ? (openPrice - closePrice) : (closePrice - openPrice);
  return quantity * priceDiff * multiplier;
}

/** Percentage gain on the open price (direction-aware); a spread's is on its max loss. */
export function positionPnLPercent(p: ActivityPosition): number {
  if (p.structure) return structurePnl(p.structure)?.pctOfMaxLoss ?? 0;
  const openPrice = Number(p['average-open-price']) || 0;
  const closePrice = Number(p['close-price']) || 0;
  if (openPrice === 0) return 0;
  const priceDiff = isShortPosition(p) ? (openPrice - closePrice) : (closePrice - openPrice);
  return (priceDiff / openPrice) * 100;
}

/** Cost basis: |qty| × open price × multiplier — a spread's is its max loss. */
export function positionCost(p: ActivityPosition): number {
  if (p.structure) return structureCapital(p.structure);
  return Math.abs(p.quantity) * (Number(p['average-open-price']) || 0) * (p.multiplier || 1);
}

/** Base ticker of an underlying — 'SOXL  250822P00029000' → 'SOXL'. */
export function baseSymbolOf(p: ActivityPosition): string {
  return p['underlying-symbol'].trim().split(/\s+/)[0];
}

/** HH:MM in NYC time, so times line up with the charts' NYC x-axis. */
export function formatTimeOnly(iso: string | number): string {
  try {
    return new Date(iso).toLocaleString('en-US', {
      timeZone: 'America/New_York',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '-';
  }
}

/** "Oct 16, 09:41 AM" in NYC time. */
export function formatExecutionDate(iso: string | number): string {
  try {
    return new Date(iso).toLocaleString('en-US', {
      timeZone: 'America/New_York',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '-';
  }
}

/** What a row is, for its title: the contract, or a spread's name and strikes. */
export function positionContract(p: ActivityPosition): { parsed: string; original: string } {
  if (p.structure) return { parsed: `${baseSymbolOf(p)} ${structureTitle(p.structure)}`, original: p.symbol };
  return parseOptionsSymbol(p.symbol, p['instrument-type']);
}

/** Parse an OCC option symbol like "SOXL  250822P00029000" into "SOXL Aug 22 $29.00 Put". */
export function parseOptionsSymbol(
  symbol: string,
  instrumentType: string,
): { parsed: string; original: string } {
  if (instrumentType !== 'Equity Option') {
    return { parsed: symbol, original: symbol };
  }

  const parts = symbol.trim().match(/^([A-Z]+)\s+(\d{6})([CP])(\d{8})$/);
  if (!parts) return { parsed: symbol, original: symbol };

  const [, ticker, dateStr, callPut, strikeStr] = parts;
  // Date is YYMMDD; strike is the price × 1000, zero-padded.
  const year = 2000 + parseInt(dateStr.substring(0, 2));
  const month = parseInt(dateStr.substring(2, 4));
  const day = parseInt(dateStr.substring(4, 6));
  const strike = (parseInt(strikeStr) / 1000).toFixed(2);
  const formattedDate = new Date(year, month - 1, day)
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const optionType = callPut === 'C' ? 'Call' : 'Put';

  return {
    parsed: `${ticker} ${formattedDate} $${strike} ${optionType}`,
    original: symbol
  };
}
