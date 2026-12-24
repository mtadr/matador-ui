"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { isAbortError, useAbortableFetch } from "@/hooks/useAbortableFetch";
import type { TicketBookQuote } from "@/lib/spreadTicket";

const QUOTE_POLL_MS = 5_000;

export interface LegQuoteState {
  /** occ → its book; missing while unquoted. */
  quotes: Record<string, TicketBookQuote>;
  /** Some leg's quote is 15-min delayed — show it, never price an order off it silently. */
  delayed: boolean;
  error: string | null;
  loading: boolean;
}

/**
 * Live books for a spread's legs, each polled on /api/option-quote every 5s
 * — the same source and cadence as the single-contract panel — so the combo
 * ticket's net follows the market whether or not the legs are on screen.
 */
export function useSpreadLegQuotes(occSymbols: string[]): LegQuoteState {
  const key = occSymbols.join("|");
  const symbols = useMemo(() => (key ? key.split("|") : []), [key]);
  const [state, setState] = useState<{ key: string; quotes: Record<string, TicketBookQuote>; delayed: boolean; error: string | null }>(
    { key: "", quotes: {}, delayed: false, error: null },
  );
  const { abortableFetch } = useAbortableFetch();

  const fetchAll = useCallback(async () => {
    if (symbols.length === 0) return;
    try {
      const rows = await Promise.all(symbols.map(async (occ, i) => {
        const res = await abortableFetch(`/api/option-quote?symbol=${encodeURIComponent(occ)}`, { key: `spread-leg-${i}` });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || `Quote failed (HTTP ${res.status})`);
        return { occ, body: body as { bid?: number; ask?: number; delayed?: boolean } };
      }));
      const quotes: Record<string, TicketBookQuote> = {};
      for (const { occ, body } of rows) {
        if (typeof body.bid === "number" && typeof body.ask === "number" && body.ask > 0 && body.ask >= body.bid) {
          quotes[occ] = { bid: body.bid, ask: body.ask };
        }
      }
      setState({ key, quotes, delayed: rows.some((r) => r.body.delayed === true), error: null });
    } catch (err) {
      if (isAbortError(err)) return;
      // Keep the last books for these legs; say why they stopped moving.
      setState((prev) => ({ ...(prev.key === key ? prev : { quotes: {}, delayed: false }), key, error: (err as Error).message }));
    }
  }, [symbols, key, abortableFetch]);

  useEffect(() => {
    fetchAll();
    const timer = setInterval(fetchAll, QUOTE_POLL_MS);
    return () => clearInterval(timer);
  }, [fetchAll]);

  const current = state.key === key;
  return {
    quotes: current ? state.quotes : {},
    delayed: current && state.delayed,
    error: current ? state.error : null,
    loading: symbols.length > 0 && !current,
  };
}
