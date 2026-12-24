"use client";

import { useEffect, useRef } from "react";

export interface TailBar {
  time: number; // epoch seconds, bucket start
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TailUpdate {
  candles: TailBar[];
  stale: boolean;
}

const POLL_MS = 5_000;

export function useLiveCandleTail(opts: {
  ticker: string;
  interval: string;
  enabled: boolean;
  /** Bucket start (epoch s) of the newest bar on screen, or null for none. */
  getSince: () => number | null;
  onUpdate: (update: TailUpdate) => void;
}): void {
  const { ticker, interval, enabled } = opts;
  // Latest callbacks without re-arming the poll on every render.
  const getSinceRef = useRef(opts.getSince);
  const onUpdateRef = useRef(opts.onUpdate);
  useEffect(() => {
    getSinceRef.current = opts.getSince;
    onUpdateRef.current = opts.onUpdate;
  });

  useEffect(() => {
    if (!enabled || !ticker) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | null = null;
    let stopped = false;
    let inFlight = false;

    const schedule = () => {
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    };

    const poll = async () => {
      const since = getSinceRef.current();
      if (document.hidden || since === null) return schedule();
      controller = new AbortController();
      inFlight = true;
      try {
        const params = new URLSearchParams({ symbol: ticker, interval, since: String(since) });
        const res = await fetch(`/api/candles?${params.toString()}`, { signal: controller.signal });
        if (res.ok) {
          const data = (await res.json()) as { candles?: TailBar[]; stale?: boolean };
          if (!stopped) onUpdateRef.current({ candles: data.candles ?? [], stale: Boolean(data.stale) });
        }
      } catch {
        // Aborted or a transient failure — the next poll tries again.
      }
      inFlight = false;
      schedule();
    };

    // Catch up at once when the tab comes back rather than waiting a cycle.
    const onVisible = () => {
      if (document.hidden || stopped || inFlight) return;
      if (timer) clearTimeout(timer);
      void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    schedule();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ticker, interval, enabled]);
}
