export type ActionCode = 'BTO' | 'STO' | 'BTC' | 'STC';

export const ACTION_CODE_LABEL: Record<ActionCode, string> = {
  BTO: 'Buy to Open',
  STO: 'Sell to Open',
  BTC: 'Buy to Close',
  STC: 'Sell to Close',
};

interface DirectionalRow {
  'cost-effect'?: string | null;
  cost_effect?: string | null;
  costEffect?: string | null;
  action?: string | null;
}

export function isShortPosition(position: DirectionalRow): boolean {
  const costEffect = String(
    position['cost-effect'] ?? position.cost_effect ?? position.costEffect ?? ''
  ).toLowerCase();
  // A recognized cost-effect settles it. `action` is consulted only when the
  // row carries no cost-effect at all — an OR would let a mistagged action
  // override a known-good 'Debit'.
  if (costEffect === 'credit') return true;
  if (costEffect === 'debit') return false;
  return String(position.action ?? '').toLowerCase().includes('sell to open');
}

/** The action that opened the position. */
export function openActionCode(isShort: boolean): ActionCode {
  return isShort ? 'STO' : 'BTO';
}

/** The action that closes (or closed) the position — the inverse of the open. */
export function closeActionCode(isShort: boolean): ActionCode {
  return isShort ? 'BTC' : 'STC';
}

export function isBuyAction(code: ActionCode): boolean {
  return code === 'BTO' || code === 'BTC';
}

/** +1 for longs, -1 for shorts. Multiply a (close - open) price move by this. */
export function directionSign(isShort: boolean): 1 | -1 {
  return isShort ? -1 : 1;
}
