"use client";

import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

export interface QuotePayload {
  symbol?: string;
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mark?: number | null;
  price?: number | null;
}

interface QuoteCardProps {
  symbol: string;
  data?: QuotePayload | null;
  loading?: boolean;
  error?: string;
}

function fmt(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `$${n.toFixed(2)}`;
}

export function QuoteCard({ symbol, data, loading, error }: QuoteCardProps) {
  return (
    <div
      className={cn(
        "rounded-[18px] bg-elevated px-4 py-3",
        loading && "opacity-80",
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-sm font-bold tracking-wide">{symbol}</div>
        <div className="text-2xl font-bold font-mono tracking-tight text-foreground/95">
          {loading ? (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          ) : error ? (
            <span className="text-base text-muted-foreground">—</span>
          ) : (
            fmt(data?.mark ?? data?.last ?? data?.price)
          )}
        </div>
      </div>
      {!loading && !error && data && (
        <div className="mt-1.5 flex gap-4 text-xs text-muted-foreground">
          {data.bid != null && (
            <span>
              Bid{" "}
              <span className="font-mono text-foreground/80">
                {fmt(data.bid)}
              </span>
            </span>
          )}
          {data.ask != null && (
            <span>
              Ask{" "}
              <span className="font-mono text-foreground/80">
                {fmt(data.ask)}
              </span>
            </span>
          )}
          {data.last != null && (
            <span>
              Last{" "}
              <span className="font-mono text-foreground/80">
                {fmt(data.last)}
              </span>
            </span>
          )}
        </div>
      )}
      {error && (
        <div className="mt-1 text-xs text-muted-foreground">
          Quote unavailable.
        </div>
      )}
    </div>
  );
}
