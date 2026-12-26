'use client';

import { useState } from 'react';
import { Maximize2, PlayCircle } from 'lucide-react';
import { contractTitle } from '@/components/kit/day-view-controls';
import TradeReplay from '@/components/trade-replay';
import type { SignalPosition } from '@/lib/kit/signals';
import type { ReplayPositionLike } from '@/lib/tradeReplay';

const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });
const CLOCK = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit' });

/** Minutes after midnight in New York. */
function minutesOf(iso: string): number {
  const [hours, minutes] = CLOCK.format(new Date(iso)).split(':').map(Number);
  return hours * 60 + minutes;
}

const rowOf = (p: SignalPosition): ReplayPositionLike => ({
  // Zero marks the row closed, even at a price of $0.
  id: 0, symbol: p.symbol, quantity: p.quantity, multiplier: p.kind === 'stock' ? 1 : 100,
  'average-open-price': p.openPrice, 'close-price': p.closePrice, 'cost-effect': p.long ? 'Debit' : 'Credit',
  'open-date': p.openAt, 'close-date': p.closeAt,
});

interface Props {
  ticker: string;
  position: SignalPosition;
}

/** The player on one trade. Inside a page it starts just after the close, so the whole trade shows. */
export function PositionReplay({ ticker, position, embedded, onClose = () => undefined }: Props & { embedded?: boolean; onClose?: () => void }) {
  return (
    <TradeReplay
      symbol={ticker}
      date={DAY.format(new Date(position.closeAt))}
      positions={[rowOf(position)]}
      contractLabel={position.kind === 'stock' ? undefined : contractTitle(position.symbol)}
      initialAtMinutes={embedded ? minutesOf(position.closeAt) + 4 : undefined}
      embedded={embedded}
      onClose={onClose}
    />
  );
}

/** Opens the player over the whole page. */
export function ReplayTradeButton({ ticker, position, fullScreen }: Props & { fullScreen?: boolean }) {
  const [open, setOpen] = useState(false);
  const Icon = fullScreen ? Maximize2 : PlayCircle;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={fullScreen ? 'Open the replay full screen' : 'Replay this trade'}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-chip px-2.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-hover hover:text-foreground max-sm:tap-target"
      >
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />{fullScreen ? 'Full screen' : 'Replay'}
      </button>
      {open && <PositionReplay ticker={ticker} position={position} onClose={() => setOpen(false)} />}
    </>
  );
}
