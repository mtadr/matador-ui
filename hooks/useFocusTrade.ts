"use client";

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { ActivityPosition } from '@/lib/activityPositions';

type Mode = 'all' | 'live' | 'paper';

interface FocusTradeOptions<P extends ActivityPosition> {
  /** The permalink's trade (hooks/useTradePermalink), or null. */
  tradeId: number | null;
  positions: P[];
  /** The rows were read for the current day and scope. */
  isCurrent: boolean;
  filter: Mode;
  setFilter: (mode: Mode) => void;
  onFound: (row: P) => void;
}

/**
 * Opens a permalinked trade once the day's rows land. A Live/Paper filter
 * that hides it widens to All once — a paper trade linked from a signal
 * should open whatever the toggle was left on. A trade that is still not
 * there (another day, removed) says so instead of opening nothing silently.
 */
export function useFocusTrade<P extends ActivityPosition>(opts: FocusTradeOptions<P>): void {
  const { tradeId, positions, isCurrent, filter, setFilter, onFound } = opts;
  const handled = useRef<number | null>(null);
  const widened = useRef<number | null>(null);

  useEffect(() => {
    if (tradeId === null || !isCurrent || handled.current === tradeId) return;
    const row = positions.find((p) => Number(p.id) === tradeId);
    if (row) {
      handled.current = tradeId;
      onFound(row);
      return;
    }
    if (filter !== 'all' && widened.current !== tradeId) {
      widened.current = tradeId;
      setFilter('all');
      return;
    }
    handled.current = tradeId;
    toast.error('That trade is not on this day’s activity');
  }, [tradeId, positions, isCurrent, filter, setFilter, onFound]);
}
