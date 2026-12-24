import { getEasternDateString } from '@/utils/date-utils';
import { structureCapital, structurePnl, type StructureView } from '@/lib/spreadDisplay';

/**
 * Money figures for one open position, shared by the /trade strip and drawer:
 * what it cost to open, what it is worth at the mark, and the gain or loss
 * between them (signed for the side — a short gains as the mark falls).
 */

export interface PositionMetricsInput {
  quantity: number;
  avgOpen: number;
  multiplier: number;
  isShort: boolean;
  /** A spread rung: cost is its max loss, the mark its exit-side net. */
  structure?: StructureView;
}

export interface PositionMetrics {
  /** Original value: average open × quantity × multiplier. */
  cost: number;
  /** Current value at the mark; null with no mark. */
  value: number | null;
  pnl: number | null;
  /** pnl as a percentage of cost; null with no mark or zero cost. */
  pnlPct: number | null;
}

export function positionMetrics(p: PositionMetricsInput, mark: number | null): PositionMetrics {
  if (p.structure) {
    const pnl = structurePnl(p.structure, mark);
    return {
      cost: structureCapital(p.structure),
      value: mark === null ? null : mark * p.quantity * p.multiplier,
      pnl: pnl?.dollars ?? null,
      pnlPct: pnl?.pctOfMaxLoss ?? null,
    };
  }
  const cost = p.avgOpen * p.quantity * p.multiplier;
  if (mark === null) return { cost, value: null, pnl: null, pnlPct: null };
  const value = mark * p.quantity * p.multiplier;
  const pnl = (p.isShort ? -1 : 1) * (value - cost);
  return { cost, value, pnl, pnlPct: cost > 0 ? (pnl / cost) * 100 : null };
}

export const fmtMoney = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;
export const fmtSignedMoney = (n: number) => `${n >= 0 ? '+' : ''}${fmtMoney(n)}`;
export const fmtSignedPct = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`;

/**
 * Calendar days from today (America/New_York) to an OCC symbol's expiration,
 * 0 on expiration day; null for a non-option symbol. Both dates are compared
 * as ET calendar days — never parse the expiry as UTC midnight, which reads a
 * day early in the US.
 */
export function dteFromOcc(symbol: string, now: Date = new Date()): number | null {
  const m = symbol.replace(/\s+/g, '').match(/^[A-Z]+(\d{2})(\d{2})(\d{2})[CP]\d{8}$/);
  if (!m) return null;
  const [y, mo, d] = getEasternDateString(now).split('-').map(Number);
  const expiry = Date.UTC(2000 + Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.round((expiry - Date.UTC(y, mo - 1, d)) / 86_400_000);
}
