import { useEffect, useState } from 'react';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';

export interface SessionToday {
  date: string;
  status: 'weekend' | 'holiday' | 'early-close' | 'regular';
  /** 'HH:MM' ET; null when there is no session today. */
  closeTime: string | null;
  holiday: { name: string } | null;
}

interface SessionTodayState {
  today: SessionToday | null;
  isLoading: boolean;
  error: string | null;
}

/**
 * Today's ET session from the NYSE calendar (`/api/market-hours` → `today`) —
 * the same calendar the time-segment gate, the window-end poller and the EOD
 * sweep read, so the editor can say when a half day moves the close.
 */
export function useSessionToday(): SessionTodayState {
  const [today, setToday] = useState<SessionToday | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { abortableFetch } = useAbortableFetch();

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await abortableFetch('/api/market-hours');
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !json?.today) setError('Could not load the market calendar');
        else setToday(json.today as SessionToday);
      } catch (err) {
        if (isAbortError(err)) return;
        if (!cancelled) setError((err as Error).message);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [abortableFetch]);

  return { today, isLoading, error };
}
