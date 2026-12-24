import { isPaperAccountNumber } from '@/lib/isPaperAccount';

/** A mark younger than this reads as live; older ones show their age next to the price. */
export const MARK_AGE_SHOW_SECONDS = 60;

export function paperHoldingsScope(
  accountNumbers: readonly string[],
  selectedAccountIndex: number | undefined,
  isAllAccounts: boolean
): string | null {
  if (isAllAccounts) return null;
  const selected = accountNumbers[selectedAccountIndex ?? 0];
  return selected && isPaperAccountNumber(selected) ? selected : null;
}

/** `?account=` for a scoped read, nothing for the full list. */
export function withAccountScope(path: string, account: string | null): string {
  return account ? `${path}?account=${encodeURIComponent(account)}` : path;
}

/**
 * Narrow the member's paper accounts to the requested one. Returns null when
 * the request names an account the member does not own as paper — the route
 * answers 404 rather than silently showing every account.
 */
export function resolveHoldingsScope<T extends { account_number: string }>(
  owned: readonly T[],
  requested: string | null
): T[] | null {
  if (!requested) return [...owned];
  const hit = owned.filter((a) => a.account_number === requested);
  return hit.length > 0 ? hit : null;
}

/** Whole seconds between a mark's timestamp and `nowMs`; null when there is no valid timestamp. */
export function markAgeSeconds(markAt: Date | string | null | undefined, nowMs: number): number | null {
  if (markAt == null) return null;
  const at = markAt instanceof Date ? markAt.getTime() : Date.parse(String(markAt));
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.floor((nowMs - at) / 1000));
}

/** "4m", "1h 05m" for a mark old enough to say so; null while it is fresh or unknown. */
export function formatMarkAge(seconds: number | null | undefined): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds < MARK_AGE_SHOW_SECONDS) return null;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${String(minutes % 60).padStart(2, '0')}m`;
}

/**
 * Single-flight gate for a poll. A timer tick that lands while a request is
 * in flight is skipped (never aborts it); a forced refresh (after a close or
 * an order action) is queued and runs once the current one finishes.
 */
export interface PollGate {
  /** True when the caller may start a request now. */
  begin(force?: boolean): boolean;
  /** Mark the request done; true when a forced refresh was queued meanwhile. */
  end(): boolean;
  readonly busy: boolean;
}

export function createPollGate(): PollGate {
  let busy = false;
  let queued = false;
  return {
    begin(force = false) {
      if (busy) {
        if (force) queued = true;
        return false;
      }
      busy = true;
      return true;
    },
    end() {
      busy = false;
      const again = queued;
      queued = false;
      return again;
    },
    get busy() {
      return busy;
    },
  };
}
