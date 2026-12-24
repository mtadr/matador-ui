"use client";

import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ClosePositionsDialog, type PendingUnderlyingClose } from '@/components/close-positions-dialog';
import type { TicketQuote } from '@/components/quote-order-ticket';
import type { DrawerPick } from '@/components/trade-positions-drawer';
import type { UnderlyingPosition } from '@/hooks/useOpenPositions';
import { parseOptionSymbol } from '@/utils/option-utils';
import { closeUnderlyingPositions, sameContract } from '@/utils/position-links';
import { fmtMoney, fmtSignedMoney, fmtSignedPct, positionMetrics } from '@/utils/position-metrics';
import { cn } from '@/lib/utils';
import { structureTitle } from '@/lib/spreadDisplay';
import { CloseSpreadButton, SpreadBadge } from '@/components/spread-structure';

interface TradePositionPanelProps {
  underlying: string;
  /** Every open position (useOpenPositions); filtered to the underlying here. */
  allPositions: UnderlyingPosition[];
  error: string | null;
  onClosed: () => void;
  openOcc: string | null;
  quote: TicketQuote | null;
  /** The account the page put the tickets on, when it knows it. */
  ticketAccount: string | null;
  /** The drawer's row click: this row's contract, in this row's account. */
  onPick: (pick: DrawerPick) => void;
}

export function pnlOf(p: UnderlyingPosition, mark: number | null): number | null {
  return positionMetrics(p, mark).pnl;
}

export function contractLabel(p: UnderlyingPosition): string {
  if (p.structure) return structureTitle(p.structure);
  const parsed = p.isOption ? parseOptionSymbol(p.symbol) : null;
  if (!parsed) return p.isOption ? p.symbol : 'Stock';
  return `${Number(parsed.strike)}${parsed.typeCode} ${parsed.expiration}`;
}

export function TradePositionPanel({
  underlying, allPositions, error, onClosed, openOcc, quote, ticketAccount, onPick,
}: TradePositionPanelProps) {
  const positions = useMemo(() => allPositions.filter((p) => p.underlying === underlying), [allPositions, underlying]);
  const [pending, setPending] = useState<PendingUnderlyingClose | null>(null);
  const [closing, setClosing] = useState<string[]>([]);

  const byAccount = useMemo(() => {
    const map = new Map<string, UnderlyingPosition[]>();
    for (const p of positions) {
      if (!map.has(p.accountNumber)) map.set(p.accountNumber, []);
      map.get(p.accountNumber)!.push(p);
    }
    return map;
  }, [positions]);

  const markFor = (p: UnderlyingPosition) =>
    sameContract(p.symbol, openOcc) && quote && quote.mark > 0 ? quote.mark : p.mark;

  // A single option's row picks like a drawer row. The row the tickets are
  // already on, the open contract in their account, has nothing to do.
  const pickFor = (p: UnderlyingPosition) =>
    p.isOption && !p.structure && !(sameContract(p.symbol, openOcc) && p.accountNumber === ticketAccount)
      ? () => onPick({ underlying: p.underlying, occSymbol: p.symbol, accountNumber: p.accountNumber })
      : undefined;

  const requestClose = (accountNumber: string, rows: UnderlyingPosition[]) => {
    setPending({
      accountNumber,
      nickname: rows[0]?.nickname ?? null,
      underlying,
      rows: rows.map((p) => ({ key: p.key, symbol: p.symbol, quantity: p.quantity, mark: markFor(p) })),
      restingOrders: 0,
    });
  };

  const confirmClose = async ({ accountNumber }: PendingUnderlyingClose) => {
    setPending(null);
    setClosing((prev) => [...prev, accountNumber]);
    const result = await closeUnderlyingPositions(accountNumber, underlying);
    if (result.ok) toast.success(result.message);
    else toast.error(result.message);
    setClosing((prev) => prev.filter((a) => a !== accountNumber));
    onClosed();
  };

  if (positions.length === 0 && !error) return null;

  return (
    <div className="shrink-0 space-y-1.5 rounded-xl bg-elevated px-3 py-2.5" aria-label={`Your ${underlying} positions`}>
      <div className="text-micro uppercase tracking-[0.08em] text-muted-foreground/80">
        Your positions · {underlying}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {Array.from(byAccount.entries()).map(([accountNumber, rows]) => {
        const isClosing = closing.includes(accountNumber);
        const head = rows[0];
        return (
          <div key={accountNumber} className="rounded-lg bg-background px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-mono font-semibold">{accountNumber}</span>
                {head.nickname && <span className="text-muted-foreground">{head.nickname}</span>}
                <Badge variant={head.kind === 'live' ? 'default' : 'blue'} className="px-1.5 py-0 text-micro tracking-[0.06em]">
                  {head.kind === 'live' ? 'LIVE' : 'PAPER'}
                </Badge>
                {head.horizon === 'swing' && (
                  <Badge variant="purple" className="px-1.5 py-0 text-micro tracking-[0.06em]">SWING</Badge>
                )}
              </span>
              <Button
                size="sm"
                variant="destructive"
                className="h-7 px-3 text-xs"
                disabled={isClosing}
                onClick={() => requestClose(accountNumber, rows)}
              >
                {isClosing ? (<><Loader2 className="mr-1 h-3 w-3 animate-spin" />Closing…</>) : `Close ${underlying}`}
              </Button>
            </div>
            <div className="mt-1 space-y-0.5">
              {rows.map((p) => (
                <div key={p.key}>
                  <PositionLine
                    position={p}
                    mark={markFor(p)}
                    isOpen={sameContract(p.symbol, openOcc)}
                    onOpen={pickFor(p)}
                  />
                  {/* A spread's exits are its net stop / TP, not a leg's override. */}
                  {p.structure && (
                    <div className="flex items-center gap-2 pl-1.5">
                      <SpreadBadge view={p.structure} />
                      <CloseSpreadButton view={p.structure} onClosed={onClosed} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <ClosePositionsDialog pending={pending} onCancel={() => setPending(null)} onConfirm={confirmClose} />
    </div>
  );
}

function PositionLine({ position: p, mark, isOpen, onOpen }: {
  position: UnderlyingPosition;
  mark: number | null;
  isOpen: boolean;
  onOpen?: () => void;
}) {
  const { cost, value, pnl, pnlPct } = positionMetrics(p, mark);
  const clickable = !!onOpen;
  return (
    <button
      type="button"
      disabled={!clickable}
      onClick={onOpen}
      title={clickable ? 'Open this contract in this account' : undefined}
      className={cn(
        'flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md px-1.5 py-1 text-left font-mono text-meta text-muted-foreground',
        isOpen && 'bg-[rgba(62,215,140,0.08)]',
        clickable && 'transition-colors hover:bg-hover',
      )}
    >
      <span className="font-semibold text-foreground">{contractLabel(p)}</span>
      <span>{p.isShort ? 'SHORT' : 'LONG'}</span>
      <span>{p.quantity}{p.isOption ? 'x' : ' sh'} @ <span className="text-foreground">${p.avgOpen.toFixed(2)}</span></span>
      <span>Mark <span className="text-foreground">{mark === null ? '—' : `$${mark.toFixed(2)}`}</span></span>
      <span title="Original value → current value">
        Cost <span className="text-foreground">{fmtMoney(cost)}</span>
        {' → '}Value <span className="text-foreground">{value === null ? '—' : fmtMoney(value)}</span>
      </span>
      {pnl !== null && (
        <span className={cn('font-semibold', pnl > 0 ? 'text-primary' : pnl < 0 ? 'text-destructive' : '')}>
          {fmtSignedMoney(pnl)}{pnlPct !== null && ` (${fmtSignedPct(pnlPct)})`}
        </span>
      )}
      {p.dte !== null && <span className={p.dte <= 7 ? 'text-destructive' : ''}>{p.dte} DTE</span>}
      {(p.stop !== null || p.takeProfit !== null) && (
        <span>
          {p.stop !== null && `SL ${p.stop.toFixed(2)}`}
          {p.stop !== null && p.takeProfit !== null && ' · '}
          {p.takeProfit !== null && `TP ${p.takeProfit.toFixed(2)}`}
        </span>
      )}
    </button>
  );
}
