"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Clock,
  X,
} from "lucide-react";
import type { OrderPreviewWidgetData } from "@/contexts/AIChatContext";
import { cn } from "@/lib/utils";
import { SpreadLegsSummary } from "@/components/spread-legs-summary";

interface OrderPreviewCardProps {
  preview: OrderPreviewWidgetData | null;
  error?: string;
  onReviewAndPlace?: (preview: OrderPreviewWidgetData) => void;
}

function formatPrice(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `$${n.toFixed(2)}`;
}

export function OrderPreviewCard({
  preview,
  error,
  onReviewAndPlace,
}: OrderPreviewCardProps) {
  const [cancelled, setCancelled] = useState(false);

  if (error || !preview) {
    return (
      <div className="w-full max-w-[420px] rounded-[18px] bg-[rgba(251,113,133,0.08)] px-4 py-3 text-xs text-destructive">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>{error || "Preview failed"}</span>
        </div>
      </div>
    );
  }

  const isLong = preview.side === "buy";
  const isOption = preview.instrument === "option";
  const spread = preview.spread && preview.legs ? preview.spread : null;
  const headline = spread
    ? `${preview.quantity} × ${preview.legs?.map((l) => l.strike).join("/")} ${spread.label.replace(" spread", "")}`
    : isOption && preview.contract
      ? `${preview.quantity} ${preview.symbol} ${
          preview.contract.option_type === "call" ? "Call" : "Put"
        } $${preview.contract.strike}`
      : `${preview.quantity} ${preview.symbol}`;
  const expiry = spread?.expiration_date ?? preview.contract?.expiration_date;
  const dte = spread?.dte ?? preview.contract?.dte;
  // A spread's side is its idea (bull / bear); the debit/credit badge is in the legs block.
  const sideLabel = spread ? (isLong ? "BULL" : "BEAR") : isLong ? "LONG" : "SHORT";
  const quotePrefix = spread ? "Net " : "";
  // Bracket direction: a credit spread's TP is a cheaper buy-back, its stop a dearer one.
  const gainsUp = spread ? spread.net_effect === "debit" : isLong;
  const SideIcon = isLong ? ArrowUpRight : ArrowDownRight;

  return (
    <div className="w-full max-w-[420px] overflow-hidden rounded-[18px] bg-elevated p-4 space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <SideIcon
            className={cn(
              "h-3.5 w-3.5 shrink-0",
              isLong ? "text-primary" : "text-destructive",
            )}
            strokeWidth={2.4}
          />
          <span
            className={cn(
              "text-[11px] font-bold uppercase tracking-[0.1em]",
              isLong ? "text-primary" : "text-destructive",
            )}
          >
            {sideLabel} {preview.symbol}
          </span>
        </div>
        <span className="font-mono text-xs text-muted-foreground truncate">
          {headline}
        </span>
      </div>

      {/* Quote */}
      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="flex flex-col gap-0.5">
          <div className="text-micro uppercase tracking-[0.1em] text-card-sub">
            {quotePrefix}Bid
          </div>
          <div className="font-mono text-sm font-semibold">
            {formatPrice(preview.quote.bid)}
          </div>
        </div>
        <div className="flex flex-col gap-0.5">
          <div className="text-micro uppercase tracking-[0.1em] text-card-sub">
            {quotePrefix}Mark
          </div>
          <div className="font-mono text-sm font-semibold">
            {formatPrice(preview.quote.mark)}
          </div>
        </div>
        <div className="flex flex-col gap-0.5">
          <div className="text-micro uppercase tracking-[0.1em] text-card-sub">
            {quotePrefix}Ask
          </div>
          <div className="font-mono text-sm font-semibold">
            {formatPrice(preview.quote.ask)}
          </div>
        </div>
      </div>

      {spread && preview.legs && (
        <SpreadLegsSummary
          legs={preview.legs}
          spread={spread}
          quantity={preview.quantity}
          netLimit={preview.entry.limit_price}
        />
      )}

      {/* Limit */}
      <div className="flex items-center justify-between gap-3 font-mono text-[11.5px] text-muted-foreground">
        <div className="flex items-baseline gap-2 min-w-0">
          <span>{spread ? "NET LIMIT" : "LIMIT"}</span>
          <span className="font-semibold text-foreground">
            {formatPrice(preview.entry.limit_price)}
          </span>
          <span className="text-card-sub">
            · {preview.entry.price_strategy}
          </span>
        </div>
      </div>

      {/* Brackets */}
      {(preview.bracket.take_profit_price != null ||
        preview.bracket.stop_loss_price != null) && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="flex flex-col gap-0.5">
            <div className="text-micro uppercase tracking-[0.1em] text-card-sub">
              Take profit
            </div>
            <div className="font-mono text-primary">
              {formatPrice(preview.bracket.take_profit_price)}
              {preview.bracket.take_profit_pct != null && (
                <span className="ml-1 text-micro text-muted-foreground">
                  ({gainsUp ? "+" : "-"}
                  {preview.bracket.take_profit_pct}%)
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-0.5">
            <div className="text-micro uppercase tracking-[0.1em] text-card-sub">
              Stop loss
            </div>
            <div className="font-mono text-destructive">
              {formatPrice(preview.bracket.stop_loss_price)}
              {preview.bracket.stop_loss_pct != null && (
                <span className="ml-1 text-micro text-muted-foreground">
                  ({gainsUp ? "-" : "+"}
                  {preview.bracket.stop_loss_pct}%)
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Channel + cost */}
      <div className="flex items-center justify-between gap-3 font-mono text-[11.5px] text-muted-foreground">
        <div className="min-w-0 flex-1 truncate">
          {expiry ? (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {expiry}
              {dte != null && <span>· {dte}DTE</span>}
            </span>
          ) : (
            <span className="text-card-sub">
              {preview.channel.name} · {preview.channel.account_number}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {expiry && (
            <span className="text-card-sub truncate">
              {preview.channel.name} · {preview.channel.account_number}
            </span>
          )}
          <span className="font-semibold text-foreground">
            {spread && <span className="mr-1 font-normal text-card-sub">BP</span>}
            {formatPrice(preview.est_total_cost)}
          </span>
        </div>
      </div>

      {/* Warnings */}
      {preview.warnings.length > 0 && (
        <div className="space-y-1 rounded-xl bg-[rgba(234,179,8,0.07)] px-3 py-2">
          {preview.warnings.map((w, i) => (
            <div
              key={i}
              className="flex items-start gap-1.5 text-[11px] text-accent-amber"
            >
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Footer */}
      <div className="pt-0.5">
        {cancelled ? (
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <X className="h-3 w-3" /> Cancelled
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                "rounded-[7px] px-2 py-0.5 text-micro font-bold uppercase tracking-[0.06em]",
                preview.channel.mode === "live"
                  ? "bg-[rgba(62,215,140,0.12)] text-primary"
                  : "bg-[rgba(96,165,250,0.12)] text-accent-blue",
              )}
            >
              {preview.channel.mode}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCancelled(true)}
                className={cn(
                  "inline-flex min-h-[34px] items-center gap-1 rounded-[11px] bg-chip px-3.5",
                  "text-xs font-semibold text-foreground hover:bg-hover transition-colors",
                )}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onReviewAndPlace?.(preview)}
                disabled={!onReviewAndPlace}
                className={cn(
                  "inline-flex min-h-[34px] items-center gap-1.5 rounded-[11px] px-3.5",
                  "text-xs font-bold transition-colors",
                  isLong
                    ? "bg-[rgba(62,215,140,0.12)] text-primary hover:bg-[rgba(62,215,140,0.18)]"
                    : "bg-[rgba(251,113,133,0.12)] text-destructive hover:bg-[rgba(251,113,133,0.18)]",
                  !onReviewAndPlace && "opacity-50 cursor-not-allowed",
                )}
              >
                <Check className="h-3 w-3" strokeWidth={2.4} /> Review &amp; place
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
