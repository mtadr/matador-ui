"use client";

import { useContext, useMemo } from 'react';
import { Loader2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { AppContext } from '@/contexts/context';
import type { UnderlyingPosition } from '@/hooks/useOpenPositions';
import { parseOptionSymbol } from '@/utils/option-utils';
import { generateAccountColor } from '@/utils/account-utils';
import { sameContract } from '@/utils/position-links';
import { dteFromOcc, fmtMoney, fmtSignedMoney, fmtSignedPct, positionMetrics } from '@/utils/position-metrics';
import { structureStrikes } from '@/lib/spreadDisplay';
import { cn } from '@/lib/utils';

/**
 * Left drawer on /trade: every open position (paper and live) grouped by
 * account, Portfolio-style but one line per position. Clicking a row opens
 * its underlying and, for an option, the contract with the account
 * preselected in the ticket.
 */

export interface DrawerPick {
  underlying: string;
  occSymbol: string | null;
  accountNumber: string;
}

interface TradePositionsDrawerProps {
  positions: UnderlyingPosition[];
  loaded: boolean;
  error: string | null;
  openOcc: string | null;
  onPick: (pick: DrawerPick) => void;
  onClose: () => void;
}

/** "769C" plus days to expiry — the drawer is too narrow for the date. */
function ContractShort({ p }: { p: UnderlyingPosition }) {
  if (!p.isOption) return <>stock</>;
  if (p.structure) {
    return (
      <>
        {structureStrikes(p.structure)} spread
        {p.dte !== null && <span className={cn('ml-1.5', p.dte <= 7 ? 'text-destructive' : '')}>{p.dte} DTE</span>}
      </>
    );
  }
  const parsed = parseOptionSymbol(p.symbol);
  const dte = p.dte ?? dteFromOcc(p.symbol);
  return (
    <>
      {parsed ? `${Number(parsed.strike)}${parsed.typeCode}` : p.symbol}
      {dte !== null && (
        <span className={cn('ml-1.5', dte <= 7 ? 'text-destructive' : '')} title="Calendar days to expiration">
          {dte} DTE
        </span>
      )}
    </>
  );
}

const pnlClass = (n: number) => (n > 0 ? 'text-primary' : n < 0 ? 'text-destructive' : 'text-muted-foreground');

export function TradePositionsDrawer({ positions, loaded, error, openOcc, onPick, onClose }: TradePositionsDrawerProps) {
  const context = useContext(AppContext);
  const byAccount = useMemo(() => {
    const map = new Map<string, UnderlyingPosition[]>();
    for (const p of positions) {
      if (!map.has(p.accountNumber)) map.set(p.accountNumber, []);
      map.get(p.accountNumber)!.push(p);
    }
    return map;
  }, [positions]);
  // P&L and its % of cost over positions with a mark, so both describe the
  // same set. No total value: a short's value moves against its P&L, so a
  // summed cost → value would not add up across longs and shorts.
  const total = positions.reduce(
    (acc, p) => {
      const m = positionMetrics(p, p.mark);
      if (m.pnl === null) return acc;
      return { cost: acc.cost + m.cost, pnl: acc.pnl + m.pnl };
    },
    { cost: 0, pnl: 0 },
  );
  const totalPct = total.cost > 0 ? (total.pnl / total.cost) * 100 : null;

  return (
    <div className="flex h-full flex-col" aria-label="Open positions">
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pb-2 pt-1">
        <div>
          <div className="text-sm font-bold">Positions</div>
          <div className="font-mono text-meta text-muted-foreground">
            {positions.length} open
            {positions.length > 0 && (
              <>
                {' · '}
                <span className={pnlClass(total.pnl)}>
                  {fmtSignedMoney(total.pnl)}{totalPct !== null && ` (${fmtSignedPct(totalPct)})`}
                </span>
                {' on '}{fmtMoney(total.cost)}
              </>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close positions drawer"
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-3">
        {!loaded && (
          <div className="flex items-center gap-2 px-1 py-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading positions…
          </div>
        )}
        {error && <p className="px-1 text-xs text-destructive">{error}</p>}
        {loaded && positions.length === 0 && !error && (
          <p className="px-1 py-2 text-xs text-muted-foreground">No open positions.</p>
        )}
        {Array.from(byAccount.entries()).map(([accountNumber, rows]) => {
          const head = rows[0];
          const idx = (context?.accountNumbers ?? []).indexOf(accountNumber);
          const color = generateAccountColor(accountNumber, idx >= 0 ? idx : 0);
          return (
            <div key={accountNumber} className="rounded-xl bg-elevated px-1.5 py-1.5">
              <div className="flex items-center gap-1.5 px-1.5 pb-1 text-[11px]">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
                <span className="min-w-0 truncate font-semibold">{head.nickname ?? accountNumber}</span>
                {head.nickname && <span className="truncate font-mono text-muted-foreground">{accountNumber}</span>}
                <Badge variant={head.kind === 'live' ? 'default' : 'blue'} className="ml-auto px-1 py-0 text-micro tracking-[0.06em]">
                  {head.kind === 'live' ? 'LIVE' : 'PAPER'}
                </Badge>
              </div>
              {rows.map((p) => {
                const { cost, value, pnl, pnlPct } = positionMetrics(p, p.mark);
                const isOpen = sameContract(p.symbol, openOcc);
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => onPick({ underlying: p.underlying, occSymbol: p.isOption && !p.structure ? p.symbol : null, accountNumber })}
                    className={cn(
                      'block w-full rounded-lg px-1.5 py-1 text-left font-mono text-meta transition-colors hover:bg-hover',
                      isOpen && 'bg-[rgba(62,215,140,0.08)]',
                    )}
                  >
                    <span className="flex items-baseline gap-2">
                      <span className="w-12 shrink-0 truncate font-sans text-xs font-bold text-foreground">{p.underlying}</span>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">
                        {p.isShort ? '−' : ''}{p.quantity}{p.isOption ? 'x' : 'sh'} <ContractShort p={p} />
                      </span>
                      {pnl !== null && (
                        <span className={cn('shrink-0 font-semibold', pnlClass(pnl))}>{fmtSignedMoney(pnl)}</span>
                      )}
                    </span>
                    <span className="flex items-baseline gap-2 text-micro text-muted-foreground">
                      <span className="w-12 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate" title="Original value → current value">
                        {fmtMoney(cost)} → {value === null ? '—' : fmtMoney(value)}
                      </span>
                      {pnlPct !== null && pnl !== null && (
                        <span className={cn('shrink-0', pnlClass(pnl))}>{fmtSignedPct(pnlPct)}</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
