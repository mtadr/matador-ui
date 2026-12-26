"use client";

import { cn } from "@/lib/utils";
import { useActiveSymbol } from "@/contexts/AIChatContext";
import { useStreamQuote } from "@/hooks/useStreamQuote";

function fmt(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `$${n.toFixed(2)}`;
}

/** Sticky header at the top of the chat: the ticker last talked about, with its price. */
export function ActiveTickerBar() {
  const symbol = useActiveSymbol();
  const quote = useStreamQuote(symbol);
  const live = quote !== null;

  if (!symbol) return null;

  const headline = quote?.mark ?? quote?.last ?? null;

  return (
    <div
      className={cn(
        "sticky top-0 z-10 flex items-center gap-3",
        "bg-panel/95 backdrop-blur px-4 py-2 text-sm",
      )}
    >
      <span className="font-bold tracking-wide">{symbol}</span>
      <span className="font-mono text-foreground/95 text-base">
        {fmt(headline)}
      </span>
      {quote?.bid != null && quote?.ask != null && (
        <span className="text-xs text-muted-foreground font-mono">
          <span className="text-foreground/70">{fmt(quote.bid)}</span>
          {" × "}
          <span className="text-foreground/70">{fmt(quote.ask)}</span>
        </span>
      )}
      <span
        className={cn(
          "ml-auto flex items-center gap-1.5 text-[11px] uppercase tracking-wider",
          live ? "text-primary/80" : "text-muted-foreground",
        )}
      >
        <span
          className={cn(
            "h-1.5 w-1.5 rounded-full",
            live ? "bg-primary/80 animate-pulse" : "bg-muted-foreground/50",
          )}
        />
        {live ? "sample price" : "connecting"}
      </span>
    </div>
  );
}
