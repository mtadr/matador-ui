"use client";

import { useCallback, useEffect, useState } from 'react';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import { BOOK_CHANGED } from '@/lib/kit/install';
import type { StructureView } from '@/lib/spreadDisplay';

export interface UnderlyingPosition {
  key: string;
  underlying: string;
  accountNumber: string;
  nickname: string | null;
  kind: 'paper' | 'live';
  horizon: 'intraday' | 'swing';
  symbol: string;
  isOption: boolean;
  quantity: number;
  isShort: boolean;
  avgOpen: number;
  multiplier: number;
  mark: number | null;
  stop: number | null;
  takeProfit: number | null;
  dte: number | null;
  structure?: StructureView;
}

const REFRESH_MS = 15_000;

const num = (v: unknown): number | null => {
  const n = Number(v);
  return v === null || v === undefined || v === '' || !Number.isFinite(n) ? null : n;
};

/* eslint-disable @typescript-eslint/no-explicit-any -- raw broker/holdings rows */
function fromPaper(h: any): UnderlyingPosition {
  return {
    key: `paper:${h.id}`,
    underlying: h['underlying-symbol'] || h.symbol,
    accountNumber: h['account-number'],
    nickname: h['account-nickname'] ?? null,
    kind: 'paper',
    horizon: h['account-horizon'] === 'swing' ? 'swing' : 'intraday',
    symbol: h.symbol,
    isOption: h['instrument-type'] === 'Equity Option',
    quantity: Math.abs(Number(h.quantity) || 0),
    isShort: String(h['cost-effect']).toLowerCase() === 'credit',
    avgOpen: Number(h['average-open-price']) || 0,
    multiplier: Number(h.multiplier) || 1,
    mark: num(h.mark),
    stop: num(h['stop-price']),
    takeProfit: num(h['take-profit-price']),
    dte: num(h.dte),
    ...(h.structure ? { structure: h.structure } : {}),
  };
}

/* eslint-enable @typescript-eslint/no-explicit-any */

export function useOpenPositions() {
  const [positions, setPositions] = useState<UnderlyingPosition[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { abortableFetch } = useAbortableFetch();

  const loadPaper = useCallback(async (): Promise<UnderlyingPosition[]> => {
    const res = await abortableFetch('/api/paper-accounts/holdings', { credentials: 'include', key: 'trade-positions-paper' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
    return (data.holdings ?? []).map(fromPaper);
  }, [abortableFetch]);

  const refresh = useCallback(async () => {
    try {
      setPositions(await loadPaper());
      setError(null);
    } catch (err) {
      if (isAbortError(err)) return;
      setError((err as Error).message || 'Failed to load positions');
    } finally {
      setLoaded(true);
    }
  }, [loadPaper]);

  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refresh();
    }, REFRESH_MS);
    window.addEventListener(BOOK_CHANGED, refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener(BOOK_CHANGED, refresh);
    };
  }, [refresh]);

  return { positions, loaded, error, refresh };
}
