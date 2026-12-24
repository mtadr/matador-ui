'use client';

import React, { useMemo } from 'react';
import { LineChart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import OptionPriceChart from '@/components/option-price-chart';
import { cn } from '@/lib/utils';

/** Start the chart a few minutes before the order went in, so the line it rested against is visible. */
const LEAD_MS = 5 * 60_000;

export function RestingOrderChart({ symbol, createdAt, limitPrice }: { symbol: string; createdAt: string; limitPrice: number }) {
  const fromMs = useMemo(() => Date.parse(createdAt) - LEAD_MS, [createdAt]);
  if (!Number.isFinite(fromMs)) return null;
  return (
    <OptionPriceChart
      symbol={symbol}
      fromMs={fromMs}
      limitPrice={limitPrice > 0 ? limitPrice : null}
      isOpen
      height={140}
      hideOnError={false}
      showLegend={false}
    />
  );
}

/** The row's chart toggle. */
export function RestingOrderChartToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn('h-7 w-7 shrink-0', open ? 'text-foreground' : 'text-muted-foreground')}
      aria-label={open ? 'Hide the premium chart' : 'Show the premium since this order rested'}
      aria-pressed={open}
      title="Premium since the order rested"
      onClick={onToggle}
    >
      <LineChart className="h-3.5 w-3.5" />
    </Button>
  );
}
