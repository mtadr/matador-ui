import { useEffect, useState } from 'react';

interface AccountBalanceSummary {
  accountNumber: string;
  netLiquidatingValue: number | null;
  kind?: 'live' | 'paper';
  nickname?: string | null;
  horizon?: 'intraday' | 'swing';
  showOnDashboard?: boolean;
}

export interface AccountBalanceEntry {
  value: number | null;
  kind: 'live' | 'paper';
  /** Member-set nickname (paper accounts only). */
  nickname?: string | null;
  /** 'swing' accounts hold positions overnight (paper only today). */
  horizon?: 'intraday' | 'swing';
  /** Paper only: false = hidden from the dashboard's aggregates (true when absent). */
  showOnDashboard: boolean;
}

type BalanceMap = Record<string, AccountBalanceEntry>;

const CACHE_TTL_MS = 60 * 1000;
let cachedBalances: BalanceMap | null = null;
let cachedAt = 0;
let inflight: Promise<BalanceMap> | null = null;

async function fetchBalances(): Promise<BalanceMap> {
  const res = await fetch('/api/balances/all');
  if (!res.ok) {
    throw new Error(`Failed to fetch balances: ${res.status}`);
  }
  const data = await res.json();
  const map: BalanceMap = {};
  for (const b of (data?.balances ?? []) as AccountBalanceSummary[]) {
    map[b.accountNumber] = {
      value: b.netLiquidatingValue,
      kind: b.kind === 'paper' ? 'paper' : 'live',
      nickname: b.nickname ?? null,
      horizon: b.horizon === 'swing' ? 'swing' : 'intraday',
      showOnDashboard: b.showOnDashboard !== false,
    };
  }
  return map;
}

export function useAccountBalances(enabled: boolean = true): {
  balances: BalanceMap | null;
  isLoading: boolean;
} {
  const [balances, setBalances] = useState<BalanceMap | null>(cachedBalances);
  const [isLoading, setIsLoading] = useState(enabled && cachedBalances == null);

  useEffect(() => {
    if (!enabled) {
      setIsLoading(false);
      return;
    }
    if (cachedBalances && Date.now() - cachedAt < CACHE_TTL_MS) {
      setBalances(cachedBalances);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    // Enabled after mount (e.g. a lens switched to Paper) with nothing cached:
    // report loading for the request about to start.
    if (cachedBalances == null) setIsLoading(true);
    if (!inflight) {
      inflight = fetchBalances()
        .then((map) => {
          cachedBalances = map;
          cachedAt = Date.now();
          return map;
        })
        .finally(() => {
          inflight = null;
        });
    }
    inflight
      .then((map) => {
        if (!cancelled) setBalances(map);
      })
      .catch(() => {
        // Best-effort: rows without a balance fall back to an em dash.
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { balances, isLoading };
}
