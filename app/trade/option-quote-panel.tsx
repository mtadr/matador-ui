"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import OptionPriceChart from "@/components/option-price-chart";
import { isAbortError, useAbortableFetch } from "@/hooks/useAbortableFetch";
import { parseOptionSymbol } from "@/utils/option-utils";
import { cn } from "@/lib/utils";

interface OptionQuote {
  symbol: string;
  bid: number;
  ask: number;
  mark: number;
  last: number;
  delayed: boolean;
  quoteAt: string | null;
}

interface OptionQuotePanelProps {
  /** OCC contract symbol from the watchlist row, e.g. "SPY   250801C00630000" */
  occSymbol: string;
  /** Renders a dismiss control in the chart header when provided. */
  onClear?: () => void;
  /** Reports each polled NBBO so the page can seed the order ticket without
   *  a second quote request. */
  onQuote?: (quote: { bid: number; ask: number; mark: number } | null) => void;
}

const QUOTE_POLL_MS = 5_000;

/**
 * Epoch ms of the most recent trading session's 09:30 ET open — the chart
 * window start for the /trade option detail pane. Weekends and pre-open
 * mornings fall back to the prior weekday's session.
 */
function lastSessionStartMs(): number {
  const now = new Date();
  const etNow = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
  const sessionStart = new Date(etNow);
  sessionStart.setHours(9, 30, 0, 0);
  if (etNow.getTime() < sessionStart.getTime()) sessionStart.setDate(sessionStart.getDate() - 1);
  while (sessionStart.getDay() === 0 || sessionStart.getDay() === 6) {
    sessionStart.setDate(sessionStart.getDate() - 1);
  }
  // sessionStart is in ET wall-clock space; shift back to real epoch time.
  // Two passes: the first applies the CURRENT local↔ET skew, the second
  // corrects by however far that guess lands from the intended ET wall
  // clock — handles a DST transition between the session date and now.
  const guess = sessionStart.getTime() + (now.getTime() - etNow.getTime());
  const guessEt = new Date(new Date(guess).toLocaleString("en-US", { timeZone: "America/New_York" }));
  return guess + (sessionStart.getTime() - guessEt.getTime());
}

export function OptionQuotePanel({ occSymbol, onClear, onQuote }: OptionQuotePanelProps) {
  const [quote, setQuote] = useState<OptionQuote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { abortableFetch } = useAbortableFetch();

  const fromMs = useMemo(() => lastSessionStartMs(), []);

  const fetchQuote = useCallback(async () => {
    try {
      const res = await abortableFetch(
        `/api/option-quote?symbol=${encodeURIComponent(occSymbol)}`,
        { key: "option-quote" },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error || "Failed to fetch quote");
        return;
      }
      setQuote(body);
      onQuote?.(body && body.bid > 0 && body.ask > 0 ? { bid: body.bid, ask: body.ask, mark: body.mark } : null);
      setError(null);
    } catch (err) {
      if (isAbortError(err)) return;
      setError((err as Error).message);
    }
  }, [occSymbol, abortableFetch, onQuote]);

  // No state reset on symbol change — the page remounts this panel per
  // contract (key={occSymbol}), which resets quote/error naturally.
  useEffect(() => {
    fetchQuote();
    const timer = setInterval(fetchQuote, QUOTE_POLL_MS);
    return () => clearInterval(timer);
  }, [fetchQuote]);

  const { title, expiry } = useMemo(() => {
    const parsed = parseOptionSymbol(occSymbol);
    // The title already carries underlying/strike/type, so the only thing
    // worth repeating alongside it is the expiry — spelling out the whole
    // contract again pushed the quote onto a second line.
    return parsed
      ? { title: `${parsed.main} ${Number(parsed.strike)} ${parsed.optionType}`, expiry: parsed.expiration }
      : { title: occSymbol, expiry: null };
  }, [occSymbol]);

  const cell = (label: string, value: number | undefined, emphasize = false) => (
    <span className="flex items-baseline gap-1.5">
      <span className="text-micro uppercase tracking-[0.08em] text-muted-foreground/80">{label}</span>
      <span className={cn("font-mono text-sm", emphasize ? "font-semibold text-primary" : "text-foreground")}>
        {value && value > 0 ? `$${value.toFixed(2)}` : "—"}
      </span>
    </span>
  );

  // Contract identity + live quote + provenance, all in the chart's header.
  const header = (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-3 pt-2.5">
      <span className="flex items-baseline gap-2">
        <span className="font-mono text-sm font-bold text-foreground">{title}</span>
        {expiry && <span className="font-mono text-meta text-muted-foreground">{expiry}</span>}
      </span>

      {cell("Bid", quote?.bid)}
      {cell("Mark", quote?.mark, true)}
      {cell("Ask", quote?.ask)}
      {cell("Last", quote?.last)}

      <span className="ml-auto flex items-center gap-2 font-mono text-meta text-muted-foreground">
        {quote?.delayed && <Badge variant="outline" className="text-micro">15-min delayed</Badge>}
        {quote?.quoteAt && (
          <span>
            {new Date(quote.quoteAt).toLocaleTimeString([], {
              hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/New_York",
            })}
          </span>
        )}
        <span className="opacity-70">sample quotes · 5s</span>
        {error && <span className="text-destructive">{error}</span>}
        {/* Inside the right-aligned group so it lands hard right on the same
            line, rather than wrapping to the start of the next one. */}
        {onClear && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear the selected contract"
            title="Clear selection"
            className="-mr-1 rounded-md p-1 text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </span>
    </div>
  );

  return (
    <OptionPriceChart
      symbol={occSymbol}
      fromMs={fromMs}
      isOpen
      height={220}
      hideOnError={false}
      showLegend
      header={header}
      fill
    />
  );
}
