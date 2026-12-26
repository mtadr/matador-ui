"use client"

import React from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useMotivationQuote } from '@/lib/motivationQuotes';

// Tints follow the real KPI card accent order (Current Balance → Avg P&L) so
// the skeleton dissolves into the loaded dashboard without a color jump.
// Inline gradients (not the card-tint-* utility classes) keep the skeleton
// self-contained — it renders the same regardless of which globals.css
// design tokens are deployed.
const KPI_TINT_RGB = [
  '217, 70, 239', // fuchsia — Current Balance
  '62, 215, 140', // green — Daily Change
  '244, 114, 182', // pink — Win Rate
  '34, 211, 238', // cyan — Transaction Volume
  '62, 215, 140', // green — Total P&L
  '251, 113, 133', // red — Total Trades
  '62, 215, 140', // green — Open Positions
  '129, 140, 248', // indigo — Avg P&L per Trade
];

const kpiTintStyle = (rgb: string): React.CSSProperties => ({
  background: `linear-gradient(135deg, rgba(${rgb}, 0.16), rgba(${rgb}, 0.03) 70%), #191a24`,
});

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CALENDAR_CELLS = 35;

interface DashboardSkeletonProps {
  // e.g. "Aggregating 3 accounts…" — defaults to a generic loading line.
  statusText?: string;
  showQuote?: boolean;
}

/**
 * Layout-matched placeholder for the dashboard while account data is being
 * fetched/aggregated. Mirrors the header, KPI grid, and P&L calendar of
 * UnifiedDashboard; calendar cells pulse in a diagonal wave (staggered
 * animation delays) so the page reads as actively working, not stalled.
 */
export function DashboardSkeleton({ statusText = 'Loading account data…', showQuote = true }: DashboardSkeletonProps) {
  const quote = useMotivationQuote();

  // role="status" + aria-live announce the status line once; the blocks and
  // the quote are decoration and stay out of the accessibility tree.
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="space-y-4 animate-slide-up"
      data-testid="dashboard-skeleton"
    >
      {/* Header row: month title + toolbar pills */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4" aria-hidden="true">
        <div className="flex items-center gap-4">
          <Skeleton className="h-9 w-56 rounded-xl" />
          <div className="flex items-center gap-2">
            <Skeleton className="w-9 h-9 rounded-full" />
            <Skeleton className="w-9 h-9 rounded-full" />
          </div>
        </div>
        <div className="flex items-center gap-4">
          <Skeleton className="h-[38px] w-40 rounded-xl" />
          <Skeleton className="h-[38px] w-40 rounded-xl" />
        </div>
      </div>

      {/* Status line: spinner + what we're waiting on, plus a motivational
        quote carried over from the old full-screen LoadingQuote page. */}
      <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
        <div className="w-3.5 h-3.5 border-2 border-primary/30 border-t-primary rounded-full animate-spin shrink-0" aria-hidden="true" />
        <span>{statusText}</span>
        {showQuote && <span className="hidden sm:inline text-[#5c666f] truncate" aria-hidden="true">· {quote}</span>}
      </div>

      {/* KPI cards */}
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4 lg:grid-cols-8" aria-hidden="true">
        {KPI_TINT_RGB.map((rgb, i) => (
          <Card key={i} className="rounded-2xl" style={kpiTintStyle(rgb)}>
            <CardHeader className="p-4 pb-0 space-y-0">
              <Skeleton className="h-3 w-20 bg-white/10" />
            </CardHeader>
            <CardContent className="p-4 pt-2 pb-3.5 space-y-2">
              <Skeleton className="h-6 w-16 bg-white/10" />
              <Skeleton className="h-3 w-24 bg-white/[0.06]" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* P&L calendar */}
      <div className="w-full min-w-0 max-w-full overflow-hidden" aria-hidden="true">
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}
        >
          {WEEKDAYS.map(day => (
            <div key={day} className="text-center font-semibold text-primary/60 text-[12.5px] py-2">
              <span className="sm:hidden">{day.slice(0, 1)}</span>
              <span className="hidden sm:inline">{day}</span>
            </div>
          ))}
          {Array.from({ length: CALENDAR_CELLS }, (_, i) => (
            <div
              key={i}
              className="aspect-square min-w-0 rounded-[14px] bg-[#191a24] animate-pulse"
              // Diagonal wave: delay grows with row + column so the pulse
              // sweeps across the grid instead of blinking in unison.
              style={{ animationDelay: `${(Math.floor(i / 7) + (i % 7)) * 90}ms` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
