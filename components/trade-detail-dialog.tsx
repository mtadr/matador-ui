"use client";

import React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import OptionPriceChart from "@/components/option-price-chart";
import { parseOptionSymbol } from "@/utils/option-utils";
import { isShortPosition } from "@/lib/positionDirection";
import { cn } from "@/lib/utils";
import { structurePnl, structureTitle, type StructureView } from "@/lib/spreadDisplay";
import { SpreadBadge, SpreadDetail } from "@/components/spread-structure";

export interface TradeRowLike {
  id: number;
  symbol: string;
  "instrument-type": string;
  quantity: number;
  multiplier: number;
  "average-open-price": string | number;
  "close-price": string | number;
  "is-live": boolean;
  "execution-date"?: Date | string | null;
  "created-at"?: string | null;
  "updated-at"?: string | null;
  "open-date"?: string | null;
  "close-date"?: string | null;
  "stop-price"?: string | number | null;
  "take-profit-price"?: string | number | null;
  "channel-name"?: string | null;
  action?: string;
  "cost-effect"?: string;
  structure?: StructureView;
}

interface TradeDetailDialogProps {
  position: TradeRowLike | null;
  onClose: () => void;
  /** After Close spread changed what is open. */
  onChanged?: () => void;
}

const WINDOW_PAD_MS = 5 * 60_000;

const ET_STAMP = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
  hour12: false,
});

/** "BE 197.5P 07/24"-style contract label; falls back to the raw symbol for stocks. */
function contractLabel(symbol: string): string {
  const parsed = parseOptionSymbol(symbol);
  if (!parsed) return symbol;
  const strike = String(Number(parsed.strike));
  // Format in ET — getMonth()/getDate() would read the browser's local zone
  // and shift the expiry a day for viewers west of the (DST-shifting) offset
  // parseOptionSymbol builds the Date with.
  const mmdd = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", month: "2-digit", day: "2-digit",
  }).format(parsed.expirationDate);
  return `${parsed.main} ${strike}${parsed.typeCode} ${mmdd}`;
}

const TradeDetailDialog: React.FC<TradeDetailDialogProps> = ({ position, onClose, onChanged }) => {
  if (!position) return null;
  if (position.structure) {
    return <SpreadTradeDialog position={position} structure={position.structure} onClose={onClose} onChanged={onChanged} />;
  }

  const openPx = Number(position["average-open-price"]) || 0;
  const closePx = Number(position["close-price"]) || 0;
  const isClosed = position.id <= 0 || closePx > 0;
  const qty = Math.abs(Number(position.quantity) || 0);
  const multiplier = Number(position.multiplier) || 1;
  const short = isShortPosition(position as Parameters<typeof isShortPosition>[0]);

  const openIso = position["open-date"] ?? position["created-at"] ?? position["execution-date"];
  const openMs = Date.parse(String(openIso ?? ""));
  const closeIso = isClosed ? position["close-date"] ?? position["updated-at"] : null;
  const closeMs = closeIso ? Date.parse(String(closeIso)) : NaN;

  const rawPnl = (closePx - openPx) * qty * multiplier;
  const pnl = isClosed ? (short ? -rawPnl : rawPnl) : 0;
  const pnlPct = openPx > 0 ? (pnl / (openPx * qty * multiplier)) * 100 : 0;

  const usePositionMode = position.id > 0;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl bg-elevated border-none">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-baseline gap-x-2 gap-y-1 pr-8">
            <span className="text-xl font-bold font-mono tracking-tight">
              {contractLabel(position.symbol)}
            </span>
            <span className="text-sm font-normal text-muted-foreground font-mono">
              {position["channel-name"] ? `by ${position["channel-name"]} · ` : ""}
              {Number.isFinite(openMs) ? `${ET_STAMP.format(openMs)} · ` : ""}
              {isClosed ? "closed" : "open"}
            </span>
            {position["is-live"] ? (
              <Badge variant="default" className="text-micro tracking-[0.06em]">LIVE</Badge>
            ) : (
              <Badge variant="blue" className="text-micro tracking-[0.06em]">PAPER</Badge>
            )}
          </DialogTitle>
        </DialogHeader>

        <OptionPriceChart
          positionId={usePositionMode ? position.id : undefined}
          symbol={usePositionMode ? undefined : position.symbol}
          fromMs={
            usePositionMode || !Number.isFinite(openMs) ? undefined : openMs - WINDOW_PAD_MS
          }
          toMs={
            usePositionMode
              ? undefined
              : Number.isFinite(closeMs)
                ? closeMs + WINDOW_PAD_MS
                : undefined
          }
          entryPrice={openPx}
          entryTimeMs={Number.isFinite(openMs) ? openMs : null}
          exitPrice={isClosed ? closePx : null}
          exitTimeMs={Number.isFinite(closeMs) ? closeMs : null}
          stopPrice={position["stop-price"] ? Number(position["stop-price"]) : null}
          takeProfitPrice={
            position["take-profit-price"] ? Number(position["take-profit-price"]) : null
          }
          isOpen={!isClosed}
          height={340}
          hideOnError={false}
          showLegend
        />

        <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
          <span>
            {qty}× @ ${openPx.toFixed(2)}
            {isClosed && ` → $${closePx.toFixed(2)}`}
          </span>
          {isClosed && (
            <span
              className={cn(
                "font-semibold",
                pnl > 0 ? "text-primary" : pnl < 0 ? "text-destructive" : "",
              )}
            >
              {pnl >= 0 ? "+" : "-"}${Math.abs(pnl).toFixed(2)}
              <span className="ml-1 font-normal opacity-80">
                ({pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(1)}%)
              </span>
            </span>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

/**
 * A spread rung has no one contract to chart: the dialog shows its net
 * prices, P&L on max loss, payoff and legs — and Close spread while open.
 */
function SpreadTradeDialog({ position, structure, onClose, onChanged }: {
  position: TradeRowLike;
  structure: StructureView;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const pnl = structurePnl(structure);
  const openMs = Date.parse(String(position["created-at"] ?? position["execution-date"] ?? ""));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl bg-elevated border-none">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-baseline gap-x-2 gap-y-1 pr-8">
            <span className="text-xl font-bold font-mono tracking-tight">
              {structure.underlying} {structureTitle(structure)}
            </span>
            <span className="text-sm font-normal text-muted-foreground font-mono">
              {position["channel-name"] ? `by ${position["channel-name"]} · ` : ""}
              {Number.isFinite(openMs) ? `${ET_STAMP.format(openMs)} · ` : ""}
              {structure.isOpen ? "open" : "closed"}
            </span>
            <SpreadBadge view={structure} />
            {position["is-live"] ? (
              <Badge variant="default" className="text-micro tracking-[0.06em]">LIVE</Badge>
            ) : (
              <Badge variant="blue" className="text-micro tracking-[0.06em]">PAPER</Badge>
            )}
          </DialogTitle>
        </DialogHeader>
        <SpreadDetail
          view={structure}
          onClosed={() => {
            onChanged?.();
            onClose();
          }}
        />
        <div className="flex items-center justify-between text-xs font-mono text-muted-foreground">
          <span>{structure.quantity}× {structure.symbol}</span>
          {pnl && (
            <span className={cn("font-semibold", pnl.dollars > 0 ? "text-primary" : pnl.dollars < 0 ? "text-destructive" : "")}>
              {pnl.dollars >= 0 ? "+" : "-"}${Math.abs(pnl.dollars).toFixed(2)}
              {pnl.pctOfMaxLoss !== null && (
                <span className="ml-1 font-normal opacity-80" title="Percent of max loss">
                  ({pnl.pctOfMaxLoss >= 0 ? "+" : ""}{pnl.pctOfMaxLoss.toFixed(1)}% of max loss)
                </span>
              )}
            </span>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default TradeDetailDialog;
