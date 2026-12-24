import {
  VERTICAL_LABELS,
  classifyVertical,
  verticalCapital,
  verticalPnlPct,
  verticalPnlPerShare,
  type NetEffect,
  type VerticalName,
} from '@/lib/spreadMath';

export interface StructureLegView {
  positionId: number;
  legIndex: number;
  symbol: string;
  side: 'long' | 'short';
  optionType: 'call' | 'put';
  strike: number;
  quantity: number;
  openPrice: number;
  /** The leg's booked exit, null while open. */
  closePrice: number | null;
}

export interface StructureView {
  id: number;
  name: VerticalName;
  /** "Bull call spread". */
  label: string;
  /** One display key for the whole rung, e.g. "SPY 11/21 500/505C". */
  symbol: string;
  underlying: string;
  netEffect: NetEffect;
  quantity: number;
  multiplier: number;
  width: number;
  /** Per share, positive (debit paid / credit received). */
  netOpen: number;
  /** Booked net exit; null while open. */
  netClose: number | null;
  /** Live net exit price (bid on longs, ask on shorts); null while closed or unquoted. */
  netMark: number | null;
  maxProfit: number;
  maxLoss: number;
  breakeven: number;
  stopPrice: number | null;
  takeProfitPrice: number | null;
  isOpen: boolean;
  isLive: boolean;
  legs: StructureLegView[];
}

const OCC = /^([A-Z.]+)\s+(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/;

/** Side, type and strike of one leg from its OCC symbol and opening action. */
export function legShapeOf(symbol: string, action: string | null | undefined): Pick<StructureLegView, 'side' | 'optionType' | 'strike'> | null {
  const m = OCC.exec(symbol.trim());
  if (!m) return null;
  return {
    side: /sell/i.test(action ?? '') ? 'short' : 'long',
    optionType: m[5] === 'C' ? 'call' : 'put',
    strike: parseInt(m[6], 10) / 1000,
  };
}

/** The vertical a set of legs makes, or null when they are not one. */
export function verticalNameOf(legs: Array<Pick<StructureLegView, 'side' | 'optionType' | 'strike'>>): VerticalName | null {
  const c = classifyVertical(legs);
  return c.ok ? c.shape.name : null;
}

function strikeText(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

/**
 * One display key for a rung: underlying, expiry (M/D), strikes low/high and
 * the option type — "SPY 11/21 500/505C". Stable for the same contracts, so
 * two rungs on the same strikes pair the way two lots of one contract do.
 */
export function structureSymbol(underlying: string, legSymbols: string[]): string {
  const parsed = legSymbols.map((s) => OCC.exec(s.trim())).filter((m): m is RegExpExecArray => !!m);
  if (parsed.length === 0) return `${underlying} spread`;
  const [, , , mm, dd, cp] = parsed[0];
  const strikes = parsed.map((m) => parseInt(m[6], 10) / 1000).sort((a, b) => a - b);
  return `${underlying} ${Number(mm)}/${Number(dd)} ${strikes.map(strikeText).join('/')}${cp}`;
}

export function structureLabel(name: VerticalName): string {
  return VERTICAL_LABELS[name];
}

/** Net exit of legs that each booked their own close: |Σ long − Σ short|, per share. */
export function netFromLegCloses(legs: Array<Pick<StructureLegView, 'side' | 'closePrice'>>): number | null {
  if (legs.length === 0 || legs.some((l) => l.closePrice == null)) return null;
  const signed = legs.reduce((sum, l) => sum + (l.side === 'long' ? 1 : -1) * Number(l.closePrice), 0);
  return Math.round(Math.abs(signed) * 100) / 100;
}

/** The net exit a row is valued at: the booked close when closed, else the live mark. */
export function structureExitNet(view: Pick<StructureView, 'isOpen' | 'netClose' | 'netMark'>): number | null {
  return view.isOpen ? view.netMark : view.netClose;
}

/** Capital the rung ties up — max loss × quantity × multiplier. The cost basis of a spread. */
export function structureCapital(view: Pick<StructureView, 'maxLoss' | 'quantity' | 'multiplier'>): number {
  return verticalCapital(view.maxLoss, view.quantity, view.multiplier);
}

export interface StructurePnl {
  dollars: number;
  /** Percent of max loss — the honest base for a spread. */
  pctOfMaxLoss: number | null;
}

/** P&L of a rung at an exit net (booked or live). Null exit → null. */
export function structurePnl(view: StructureView, exitNet: number | null = structureExitNet(view)): StructurePnl | null {
  if (exitNet == null) return null;
  const perShare = verticalPnlPerShare(view.netEffect, view.netOpen, exitNet);
  return {
    dollars: Math.round(perShare * view.quantity * view.multiplier * 100) / 100,
    pctOfMaxLoss: verticalPnlPct(perShare, view.maxLoss),
  };
}

/** "500/505C" — the strikes, low to high, and the option type. */
export function structureStrikes(view: Pick<StructureView, 'legs'>): string {
  const strikes = view.legs.map((l) => l.strike).sort((a, b) => a - b).map(strikeText).join('/');
  return `${strikes}${view.legs[0]?.optionType === 'put' ? 'P' : 'C'}`;
}

/** "Bull call 500/505C" — the short name a row title uses. */
export function structureTitle(view: Pick<StructureView, 'name' | 'legs'>): string {
  return `${structureLabel(view.name).replace(/ spread$/, '')} ${structureStrikes(view)}`;
}
