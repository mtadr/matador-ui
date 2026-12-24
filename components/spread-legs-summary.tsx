"use client";

import { previewLegsToSpreadLegs, spreadEconomics, type PreviewSpread, type PreviewSpreadLeg } from "@/lib/spreadPreview";
import { cn } from "@/lib/utils";

interface SpreadLegsSummaryProps {
  legs: PreviewSpreadLeg[];
  spread: PreviewSpread;
  quantity: number;
  /** The net limit the economics are computed at (the preview's, or the modal's edit). */
  netLimit: number;
}

function fmt(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `$${n.toFixed(2)}`;
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "profit" | "loss" }) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="text-micro uppercase tracking-[0.1em] text-card-sub">{label}</div>
      <div
        className={cn(
          "font-mono text-xs font-semibold",
          tone === "profit" && "text-primary",
          tone === "loss" && "text-destructive",
        )}
      >
        {value}
      </div>
    </div>
  );
}

/**
 * The legs and payoff of a vertical spread preview: each leg's side, strike
 * and book, then width, net (natural / mid), max profit / max loss,
 * breakeven and buying power at `netLimit`. Shared by the chat preview card
 * and the modify modal so the two never disagree.
 */
export function SpreadLegsSummary({ legs, spread, quantity, netLimit }: SpreadLegsSummaryProps) {
  const econ = spreadEconomics(previewLegsToSpreadLegs(legs), netLimit, quantity);
  const debit = spread.net_effect === "debit";
  return (
    <div className="space-y-2 rounded-xl bg-hover px-3 py-2">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold">{spread.label}</span>
        <span
          className={cn(
            "rounded-[7px] px-1.5 py-0.5 text-micro font-bold uppercase tracking-[0.06em]",
            debit ? "bg-[rgba(96,165,250,0.12)] text-accent-blue" : "bg-[rgba(234,179,8,0.10)] text-accent-amber",
          )}
        >
          {debit ? "Debit" : "Credit"}
        </span>
      </div>
      <div className="space-y-0.5 font-mono text-meta">
        {legs.map((leg) => (
          <div key={leg.occ_symbol} className="flex items-center justify-between gap-2">
            <span className={leg.side === "long" ? "text-primary" : "text-destructive"}>
              {leg.side === "long" ? "Buy" : "Sell"} {quantity} {leg.option_type === "call" ? "C" : "P"} ${leg.strike}
            </span>
            <span className="text-muted-foreground">
              {fmt(leg.bid)} / {fmt(leg.ask)}
            </span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Width" value={fmt(spread.width)} />
        <Stat label="Net natural" value={fmt(spread.net.natural)} />
        <Stat label="Net mid" value={fmt(spread.net.mid)} />
        <Stat label="Max profit" value={fmt(econ?.maxProfitDollars)} tone="profit" />
        <Stat label="Max loss" value={fmt(econ?.maxLossDollars)} tone="loss" />
        <Stat label="Breakeven" value={fmt(econ?.breakeven)} />
      </div>
      {!econ && (
        <div className="text-[11px] text-destructive">
          The net must be above $0 and below the {fmt(spread.width)} width.
        </div>
      )}
    </div>
  );
}
