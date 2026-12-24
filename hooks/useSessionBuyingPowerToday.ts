'use client';

import { useEffect, useState } from 'react';
import { useAbortableFetch } from '@/hooks/useAbortableFetch';

export type TransactionLens = 'all' | 'live' | 'paper';

/** Today's capital use from /api/positions/buying-power. */
export interface BuyingPowerUsage {
  /** Most capital deployed at once today (ET). */
  peak: number;
  /** Deployed right now. */
  inUse: number;
  /** An opening leg predates the replayed window, so `peak` is a floor. */
  isLowerBound: boolean;
}

const LENS_PARAM: Record<TransactionLens, string | null> = { all: null, live: 'true', paper: 'false' };

function usageUrl(lens: TransactionLens): string {
  const params = new URLSearchParams({ view: 'dashboard' });
  const isLive = LENS_PARAM[lens];
  if (isLive) params.set('is_live', isLive);
  return `/api/positions/buying-power?${params.toString()}`;
}

/**
 * Today's peak and current capital deployed for the session's account scope,
 * filtered to the lens. `undefined` while loading or when the fetch fails —
 * the tile then shows the free figure alone.
 */
export function useSessionBuyingPowerToday(
  lens: TransactionLens,
  scopeKey: string | undefined,
): BuyingPowerUsage | undefined {
  // Tagged with the request it answers, so a lens or account switch reads as
  // loading until its own answer lands instead of showing the old scope's.
  const [result, setResult] = useState<{ key: string; usage: BuyingPowerUsage } | null>(null);
  const { abortableFetch } = useAbortableFetch();
  const key = scopeKey ? `${scopeKey}:${lens}` : null;

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await abortableFetch(usageUrl(lens), { credentials: 'include' });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;
        const usage = { peak: Number(data.peak) || 0, inUse: Number(data.inUse) || 0, isLowerBound: !!data.isLowerBound };
        setResult({ key, usage });
      } catch {
        // Best-effort like the balances fetch: the tile falls back to the free figure.
      }
    };
    load();
    return () => { cancelled = true; };
  }, [key, lens, abortableFetch]);

  return result && result.key === key ? result.usage : undefined;
}
