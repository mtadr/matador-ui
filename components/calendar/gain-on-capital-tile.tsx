"use client";

import { returnOnPeakCapital, type DayCapital } from '@/lib/capitalDeployed';
import { formatKpiDollars } from '@/utils/format-utils';

/**
 * Gain/Loss % tile for the calendar's day and range modals — P&L over peak
 * capital deployed. Shows "—" when no capital figure exists (nothing held, or
 * a range reaching outside the replayed window).
 */
export function GainOnCapitalTile({ pnl, capital }: { pnl: number; capital?: DayCapital | null }) {
  const pct = returnOnPeakCapital(pnl, capital);
  const tone = pct === null ? 'text-muted-foreground' : pct >= 0 ? 'text-primary' : 'text-destructive';
  const title = pct === null || !capital
    ? 'No peak capital figure for this period'
    : `P&L over peak capital deployed (${capital.isLowerBound ? 'at least ' : ''}${formatKpiDollars(capital.peak)})${
        capital.isLowerBound ? ' — the peak is a floor, so this % may read high' : ''
      }`;
  return (
    <div className="text-center" title={title}>
      <div className={`text-lg font-semibold font-mono ${tone}`}>
        {pct === null ? '—' : `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`}
      </div>
      <div className="text-[11px] uppercase tracking-wider text-card-sub mt-0.5">Gain/Loss %</div>
    </div>
  );
}
