/** OCC symbols arrive padded ("SPY   261016P00773000") or packed; compare packed. */
export function sameContract(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return a.replace(/\s+/g, '') === b.replace(/\s+/g, '');
}

/**
 * /trade deep link for a position: the underlying's chain, the contract
 * opened (options only) and the holding account preselected in the ticket.
 */
export function tradeHref(params: { underlying: string; symbol: string; isOption: boolean; accountNumber?: string }): string {
  const query = new URLSearchParams({ symbol: params.underlying });
  if (params.isOption) query.set('occ', params.symbol);
  if (params.accountNumber) query.set('account', params.accountNumber);
  return `/trade?${query.toString()}`;
}

export interface UnderlyingCloseResult {
  ok: boolean;
  message: string;
}

/**
 * POST /api/positions/close for one underlying in one account — the
 * Portfolio emergency brake: cancels resting orders on the name, then closes
 * EVERY open position on that underlying in the account (not one contract).
 */
export async function closeUnderlyingPositions(accountNumber: string, underlying: string): Promise<UnderlyingCloseResult> {
  try {
    const res = await fetch('/api/positions/close', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ accountNumber, symbol: underlying }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, message: `Couldn't close ${underlying}: ${data?.details || data?.error || `HTTP ${res.status}`}` };
    }
    if (data.status === 'noop') return { ok: true, message: `${underlying}: no open positions in ${accountNumber}` };
    const cancelledNote = Array.isArray(data.cancelledWorkingOrders) && data.cancelledWorkingOrders.length > 0
      ? ` · ${data.cancelledWorkingOrders.length} resting order(s) cancelled`
      : '';
    return data.liquidated
      ? { ok: true, message: `${underlying} closed in ${accountNumber}${cancelledNote}` }
      : { ok: false, message: `${underlying}: ${data.remainingPositions} position(s) still open in ${accountNumber}${cancelledNote}` };
  } catch (err) {
    return { ok: false, message: `Couldn't close ${underlying}: ${(err as Error).message}` };
  }
}

/**
 * POST /api/positions/structures/[id]/close — "Close spread": closes ONE
 * paper spread rung as a unit (both legs, one combo), nothing else on the name.
 */
export async function closeSpread(structureId: number, label: string): Promise<UnderlyingCloseResult> {
  try {
    const res = await fetch(`/api/positions/structures/${structureId}/close`, {
      method: 'POST',
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      return { ok: false, message: `Couldn't close ${label}: ${data?.error || `HTTP ${res.status}`}` };
    }
    return { ok: true, message: data.status === 'already_closed' ? `${label} was already closed` : `${label} closed` };
  } catch (err) {
    return { ok: false, message: `Couldn't close ${label}: ${(err as Error).message}` };
  }
}
