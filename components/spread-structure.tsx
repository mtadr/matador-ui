"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { closeSpread } from '@/utils/position-links';
import { dteFromOcc } from '@/utils/position-metrics';
import {
  structureCapital,
  structureExitNet,
  structurePnl,
  structureStrikes,
  structureTitle,
  type StructureLegView,
  type StructureView,
} from '@/lib/spreadDisplay';

const money = (n: number) => `$${Math.abs(n).toFixed(2)}`;
const dollars = (n: number) => `$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

/** "BULL CALL" — marks a row as a whole spread rather than one contract. */
export function SpreadBadge({ view, className }: { view: StructureView; className?: string }) {
  return (
    <Badge
      variant="outline"
      className={cn('text-micro uppercase tracking-[0.06em] px-1.5 py-0', className)}
      title={`${view.label}: ${view.legs.length} legs, one position`}
    >
      {view.label.replace(/ spread$/, '')}
    </Badge>
  );
}

/** Net open → exit (mark or booked), max profit / max loss, breakeven. */
export function SpreadFacts({ view, className }: { view: StructureView; className?: string }) {
  const exit = structureExitNet(view);
  const scale = view.quantity * view.multiplier;
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-meta text-muted-foreground', className)}>
      <span title={view.netEffect === 'debit' ? 'Net debit paid → net to sell it back' : 'Net credit taken → net to buy it back'}>
        Net {view.netEffect === 'debit' ? 'debit' : 'credit'} <span className="text-foreground">{money(view.netOpen)}</span>
        {' → '}
        <span className="text-foreground">{exit === null ? '—' : money(exit)}</span>
        {view.isOpen && <span className="ml-1 opacity-70">mark</span>}
      </span>
      <span title="Max profit / max loss at expiry">
        Max <span className="text-primary">+{dollars(view.maxProfit * scale)}</span>
        {' / '}
        <span className="text-destructive">−{dollars(view.maxLoss * scale)}</span>
      </span>
      <span title="Underlying price at which the spread breaks even at expiry">
        BE <span className="text-foreground">{money(view.breakeven)}</span>
      </span>
      {(view.stopPrice !== null || view.takeProfitPrice !== null) && (
        <span title="Net stop / take-profit on the spread">
          {view.stopPrice !== null && `SL ${view.stopPrice.toFixed(2)}`}
          {view.stopPrice !== null && view.takeProfitPrice !== null && ' · '}
          {view.takeProfitPrice !== null && `TP ${view.takeProfitPrice.toFixed(2)}`}
        </span>
      )}
    </div>
  );
}

function LegLine({ leg }: { leg: StructureLegView }) {
  const isShort = leg.side === 'short';
  return (
    <div className="flex flex-wrap items-center gap-x-3 font-mono text-meta text-muted-foreground">
      <span
        className={cn(
          'w-12 shrink-0 rounded-md px-1.5 py-0.5 text-center text-micro font-semibold uppercase tracking-wider',
          isShort ? 'bg-[rgba(251,113,133,0.12)] text-destructive' : 'bg-[rgba(62,215,140,0.12)] text-primary',
        )}
      >
        {isShort ? 'Short' : 'Long'}
      </span>
      <span className="text-foreground">
        {leg.strike}{leg.optionType === 'call' ? 'C' : 'P'}
      </span>
      <span>
        {leg.quantity}× ${leg.openPrice.toFixed(2)}
        {leg.closePrice !== null && <> → <span className="text-foreground">${leg.closePrice.toFixed(2)}</span></>}
      </span>
      <span className="opacity-60">{leg.symbol}</span>
    </div>
  );
}

/** The legs under a spread row. */
export function SpreadLegs({ view, className }: { view: StructureView; className?: string }) {
  return (
    <div className={cn('space-y-1', className)} aria-label="Spread legs">
      {view.legs.map((leg) => <LegLine key={leg.positionId} leg={leg} />)}
    </div>
  );
}

export function CloseSpreadButton({ view, onClosed, className }: { view: StructureView; onClosed?: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);

  if (!view.isOpen) return null;

  const run = async () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    setBusy(true);
    const result = await closeSpread(view.id, `${view.underlying} ${structureTitle(view)}`);
    setBusy(false);
    setArmed(false);
    if (result.ok) toast.success(result.message);
    else toast.error(result.message);
    onClosed?.();
  };

  return (
    <Button
      type="button"
      size="sm"
      variant={armed ? 'destructive' : 'ghost'}
      className={cn('h-7 px-2 text-xs font-semibold', !armed && 'text-primary hover:text-primary', className)}
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation();
        run();
      }}
      title={view.isLive ? 'Close both legs as one broker order' : 'Close both legs as one order'}
    >
      {busy ? <><Loader2 className="mr-1 h-3 w-3 animate-spin" />Closing…</> : armed ? 'Confirm close' : 'Close spread'}
    </Button>
  );
}

/** Facts + legs + close — the expanded body of a spread row. */
export function SpreadDetail({ view, onClosed, className }: { view: StructureView; onClosed?: () => void; className?: string }) {
  return (
    <div className={cn('space-y-2 rounded-xl bg-panel/60 px-2.5 py-2', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SpreadFacts view={view} />
        <CloseSpreadButton view={view} onClosed={onClosed} />
      </div>
      <SpreadLegs view={view} />
    </div>
  );
}

function legExpiry(view: StructureView): string | null {
  const m = view.legs[0]?.symbol.replace(/\s+/g, '').match(/^[A-Z.]+(\d{2})(\d{2})(\d{2})[CP]\d{8}$/);
  return m ? `20${m[1]}-${m[2]}-${m[3]}` : null;
}

/**
 * A spread rung as one holding (Portfolio, paper and live): name and strikes,
 * net open → exit-side net mark, cost basis = max loss, P&L as a percent of
 * it, breakeven, legs on demand — and Close spread, which closes this rung
 * only (both legs, one combo), not the whole underlying. `tags` sits beside
 * the strikes (the LIVE badge); `extra` ends the numbers line.
 */
export function SpreadHoldingRow({ view, href, tags, extra, onClosed }: {
  view: StructureView;
  href: string;
  tags?: React.ReactNode;
  extra?: React.ReactNode;
  onClosed: () => void;
}) {
  const [showLegs, setShowLegs] = useState(false);
  const pnl = structurePnl(view);
  const expiry = legExpiry(view);
  const dte = view.legs[0] ? dteFromOcc(view.legs[0].symbol) : null;
  const pnlTone = pnl === null || pnl.dollars === 0 ? 'text-muted-foreground' : pnl.dollars > 0 ? 'text-primary' : 'text-destructive';

  return (
    <div className="space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        <Link
          href={href}
          className="-mx-2 flex-1 min-w-0 space-y-1 rounded-lg px-2 py-2 transition-colors hover:bg-hover"
          title="Open on Trade"
        >
          <div className="flex items-center gap-1.5 flex-wrap">
            <SpreadBadge view={view} />
            {tags}
            <span className="font-mono text-xs font-semibold text-foreground">{structureStrikes(view)}</span>
            {expiry && <span className="text-xs text-card-sub">{expiry}</span>}
            {dte !== null && (
              <span
                className={`text-micro font-semibold uppercase tracking-[0.06em] ${dte <= 7 ? 'text-destructive' : 'text-muted-foreground'}`}
                title="Calendar days to expiration"
              >
                {dte} DTE
              </span>
            )}
          </div>
          <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-muted-foreground">
            <span className="font-mono">
              {view.quantity}x @ <span className="text-foreground">${view.netOpen.toFixed(2)}</span> net
            </span>
            <span title="Max loss — what the spread ties up">
              Cost <span className="font-mono text-foreground">{money(structureCapital(view))}</span>
            </span>
            <span title={view.netMark === null ? 'A leg has no two-sided quote' : 'Net to close now: bid on the long, ask on the short'}>
              Mark <span className="font-mono text-foreground">{view.netMark === null ? '—' : `$${view.netMark.toFixed(2)}`}</span>
            </span>
            {pnl !== null && (
              <span className={`font-mono font-semibold ${pnlTone}`} title="P&L, and as a percent of max loss">
                {pnl.dollars >= 0 ? '+' : '-'}{money(pnl.dollars)}
                {pnl.pctOfMaxLoss !== null && ` (${pnl.pctOfMaxLoss >= 0 ? '+' : ''}${pnl.pctOfMaxLoss.toFixed(1)}%)`}
              </span>
            )}
            {extra}
          </div>
        </Link>
        <CloseSpreadButton view={view} onClosed={onClosed} className="mt-1.5 shrink-0" />
      </div>
      <SpreadFacts view={view} className="px-0" />
      <button
        type="button"
        onClick={() => setShowLegs((v) => !v)}
        aria-expanded={showLegs}
        className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
      >
        {showLegs ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        {view.legs.length} legs
      </button>
      {showLegs && <SpreadLegs view={view} className="pl-4" />}
    </div>
  );
}
