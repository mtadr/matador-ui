export type ClassifiableTransaction = {
  action?: string;
  'transaction-type'?: string;
  'transaction-sub-type'?: string;
};

export type PositionEvent = {
  role: 'open' | 'close';
  /**
   * `'either'` marks a lifecycle release, where the row carries no usable
   * direction and the matched open lot has to decide. `'long'` / `'short'`
   * describe the side of the position the leg belongs to — a `Sell to Close`
   * closes a LONG lot, so its side is `'long'`.
   */
  side: 'long' | 'short' | 'either';
  /**
   * True for expiration / assignment / exercise rows. Their `net-value` is
   * always `"0.0"` with `net-value-effect: "None"`, so the whole cost basis
   * of the matched lot is realized: a full loss on a long, a full gain on a
   * short. Never read a price off one of these rows.
   */
  isRelease: boolean;
};

/** Sub-types that remove a position without a fill. `Cash Settled Expiration`
 *  matches on `expir`; `Removal of option due to assignment` on `assign`. */
const RELEASE_SUB_TYPE = /expir|assign|exerc|settle|removal/;

export function classifyPositionEvent(t: ClassifiableTransaction): PositionEvent | null {
  const type = t['transaction-type'] ?? '';
  const action = (t.action ?? '').toLowerCase();

  if (type === 'Trade') {
    if (action.includes('buy to open')) return { role: 'open', side: 'long', isRelease: false };
    if (action.includes('sell to open')) return { role: 'open', side: 'short', isRelease: false };
    if (action.includes('sell to close')) return { role: 'close', side: 'long', isRelease: false };
    if (action.includes('buy to close')) return { role: 'close', side: 'short', isRelease: false };
    return null;
  }

  if (type !== 'Receive Deliver') return null;

  const sub = (t['transaction-sub-type'] ?? '').toLowerCase();
  if (RELEASE_SUB_TYPE.test(sub)) return { role: 'close', side: 'either', isRelease: true };

  // Remaining Receive Deliver rows are real positions with a real cost basis —
  // an assigned short put posts the resulting stock as `Receive Deliver` /
  // `Buy to Open` with the full notional. Dropping it leaves the eventual sale
  // unmatched, which books the entire proceeds as phantom profit.
  const both = `${sub} ${action}`;
  if (both.includes('to open')) {
    return { role: 'open', side: both.includes('sell') ? 'short' : 'long', isRelease: false };
  }
  if (both.includes('to close')) {
    return { role: 'close', side: both.includes('buy') ? 'short' : 'long', isRelease: false };
  }
  return null;
}

/** True when the row opens or closes a position — the replacement for the
 *  `transaction-type === 'Trade'` filters that dropped lifecycle rows. */
export function isPositionRow(t: ClassifiableTransaction): boolean {
  return classifyPositionEvent(t) !== null;
}

export type CloseKind = 'fill' | 'expiration' | 'exercise' | 'assignment' | 'cash_settled' | 'other_release';

/** The close kind of a closing row; null when the row does not close anything. */
export function closeKindOf(t: ClassifiableTransaction): CloseKind | null {
  const event = classifyPositionEvent(t);
  if (!event || event.role !== 'close') return null;
  if (!event.isRelease) return 'fill';
  const sub = (t['transaction-sub-type'] ?? '').toLowerCase();
  if (sub.includes('assign')) return 'assignment';
  if (sub.includes('exerc')) return 'exercise';
  if (sub.includes('cash') || sub.includes('settle')) return 'cash_settled';
  if (sub.includes('expir')) return 'expiration';
  return 'other_release';
}

/** True for expiration / assignment / exercise rows specifically. */
export function isReleaseRow(t: ClassifiableTransaction): boolean {
  return classifyPositionEvent(t)?.isRelease === true;
}

/**
 * Per-unit realized P&L for one FIFO-matched slice.
 *
 * Shared by the three pairing routines so they cannot drift. A release close
 * takes its direction from the OPEN lot, because the release row's own
 * `action` is either absent (Assignment) or always `'Sell to Close'`
 * (Expiration) no matter which way the lot was opened.
 */
export function realizedPerUnit(
  openAction: string,
  closeAction: string,
  openPrice: number,
  closePrice: number,
  isRelease: boolean
): number {
  const shortLot = openAction.includes('sell to open');
  if (shortLot && (isRelease || closeAction.includes('buy to close'))) {
    return openPrice - closePrice;
  }
  return closePrice - openPrice;
}
