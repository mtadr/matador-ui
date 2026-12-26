"use client";

import { useEffect, useState } from 'react';

/** Bid, ask and mark for a stock or an option symbol, read every 2 seconds. Null until the first answer. */

export interface StreamQuote {
  bid: number | null;
  ask: number | null;
  mark: number | null;
  last: number | null;
}

export function useStreamQuote(symbol: string | null): StreamQuote | null {
  // Tagged with the symbol it belongs to, so a switch never shows the
  // previous symbol's book while the new stream connects.
  const [frame, setFrame] = useState<{ symbol: string; quote: StreamQuote } | null>(null);
  const wanted = symbol?.trim().toUpperCase() ?? null;

  useEffect(() => {
    if (!wanted) return;
    let stopped = false;
    const read = async () => {
      const res = await fetch(`/api/price?symbol=${encodeURIComponent(wanted)}`);
      if (!res.ok || stopped) return;
      const quote = (await res.json()) as StreamQuote;
      if (!stopped) setFrame({ symbol: wanted, quote });
    };
    void read();
    const timer = setInterval(() => void read(), 2_000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [wanted]);

  return wanted && frame?.symbol === wanted ? frame.quote : null;
}
