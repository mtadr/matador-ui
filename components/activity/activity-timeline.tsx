"use client";

import React, { useState } from 'react';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronDown, ChevronRight, LineChart } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { formatSignedDollars } from '@/utils/format-utils';
import { ACTION_CODE_LABEL, isShortPosition, openActionCode } from '@/lib/positionDirection';
import {
  type ActivityPosition,
  closeTimeMs,
  formatExecutionDate,
  formatTimeOnly,
  isOpenPosition,
  openTimeMs,
  positionContract,
  positionPnL,
  positionPnLPercent,
} from '@/lib/activityPositions';
import { SpreadBadge, SpreadDetail } from '@/components/spread-structure';

export type SortOrder = 'newest' | 'oldest';

/** Day-view layouts: P&L-ranked by underlying, or execution order split open/closed. */
export type ActivityLayout = 'timeline' | 'grouped';

export const ACTIVITY_LAYOUT_OPTIONS: { value: ActivityLayout; label: string; title: string }[] = [
  { value: 'timeline', label: 'Timeline', title: 'Execution order, open trades first' },
  { value: 'grouped', label: 'By symbol', title: 'Grouped by underlying, ranked by P&L' },
];

/** Newest/oldest flip for entry-time ordering — shared by every timeline. */
export function SortOrderToggle({ order, onChange }: { order: SortOrder; onChange: (order: SortOrder) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(order === 'newest' ? 'oldest' : 'newest')}
      className="flex items-center gap-1.5 rounded-lg bg-chip px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:bg-hover hover:text-foreground transition-colors"
      title="Sort by entry time"
    >
      {order === 'newest' ? (
        <ArrowDownWideNarrow className="h-3.5 w-3.5" />
      ) : (
        <ArrowUpNarrowWide className="h-3.5 w-3.5" />
      )}
      {order === 'newest' ? 'Newest first' : 'Oldest first'}
    </button>
  );
}

interface ActivityTimelineProps {
  /** The selected day's trades (already date- and channel-filtered). */
  positions: ActivityPosition[];
  /** Positions opened on an earlier day and still open — today's view only. */
  carriedOpen: ActivityPosition[];
  accountDotColor: (accountNumber: string) => string | undefined;
  onOpenChart: (position: ActivityPosition) => void;
  /** Expanded-row body: the originating signal. */
  renderDetails: (position: ActivityPosition) => React.ReactNode;
  /** After a row's own action (Close spread) changed what is open. */
  onChanged?: () => void;
}

/**
 * Intraday lens on the Activity page: every trade in execution (entry) order,
 * open trades split out above closed ones. The by-symbol view ranks by P&L,
 * which answers "how did the day go" after the bell; during the session the
 * question is "what is on right now, and what just happened".
 */
export function ActivityTimeline({
  positions,
  carriedOpen,
  accountDotColor,
  onOpenChart,
  renderDetails,
  onChanged,
}: ActivityTimelineProps) {
  const [order, setOrder] = useState<SortOrder>('newest');
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  const byEntry = (a: ActivityPosition, b: ActivityPosition) => {
    const diff = (openTimeMs(a) || 0) - (openTimeMs(b) || 0);
    return order === 'newest' ? -diff : diff;
  };
  const open = [...carriedOpen, ...positions.filter(isOpenPosition)].sort(byEntry);
  const closed = positions.filter((p) => !isOpenPosition(p)).sort(byEntry);
  const carried = new Set(carriedOpen);

  const toggleRow = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const renderRows = (rows: ActivityPosition[], section: string) =>
    rows.map((p, idx) => {
      const key = `${section}-${p['account-number']}-${p.id}-${p.symbol}-${idx}`;
      return (
        <TimelineRow
          key={key}
          position={p}
          isCarried={carried.has(p)}
          isExpanded={expandedKeys.has(key)}
          onToggle={() => toggleRow(key)}
          dotColor={accountDotColor(p['account-number'])}
          onOpenChart={onOpenChart}
          renderDetails={renderDetails}
          onChanged={onChanged}
        />
      );
    });

  return (
    <div className="space-y-3">
      <TimelineSection
        title="Open"
        count={open.length}
        pnl={sumPnL(open)}
        pnlLabel="Unrealized"
        action={<SortOrderToggle order={order} onChange={setOrder} />}
      >
        {open.length > 0 ? (
          renderRows(open, 'open')
        ) : (
          <div className="px-3 py-2 text-xs text-muted-foreground">Flat — nothing open.</div>
        )}
      </TimelineSection>

      {closed.length > 0 && (
        <TimelineSection title="Closed" count={closed.length} pnl={sumPnL(closed)} pnlLabel="Realized">
          {renderRows(closed, 'closed')}
        </TimelineSection>
      )}
    </div>
  );
}

function sumPnL(rows: ActivityPosition[]): number {
  return rows.reduce((sum, p) => sum + positionPnL(p), 0);
}

function pnlClass(pnl: number): string {
  if (pnl > 0) return 'text-primary';
  if (pnl < 0) return 'text-destructive';
  return 'text-muted-foreground';
}

/** "4m", "1h 12m" — how long a closed trade was held. */
function formatHeld(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '';
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return '<1m';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

function ModeBadge({ isLive, className }: { isLive: boolean; className?: string }) {
  return isLive ? (
    <Badge variant="default" className={cn('text-micro tracking-[0.06em]', className)}>LIVE</Badge>
  ) : (
    <Badge variant="blue" className={cn('text-micro tracking-[0.06em]', className)}>PAPER</Badge>
  );
}

function TimelineSection({
  title,
  count,
  pnl,
  pnlLabel,
  action,
  children,
}: {
  title: string;
  count: number;
  pnl: number;
  pnlLabel: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-panel rounded-[18px] p-3 sm:p-4 space-y-2">
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-[0.1em] text-foreground">{title}</h2>
          <Badge variant="secondary" className="text-xs">{count}</Badge>
          {action}
        </div>
        {count > 0 && (
          <div className="text-right">
            <div className="text-micro uppercase tracking-[0.08em] text-muted-foreground/80">{pnlLabel}</div>
            <div className={cn('text-sm font-bold font-mono', pnlClass(pnl))}>{formatSignedDollars(pnl, 2)}</div>
          </div>
        )}
      </div>
      <div className="space-y-1">{children}</div>
    </section>
  );
}

function TimelineRow({
  position,
  isCarried,
  isExpanded,
  onToggle,
  dotColor,
  onOpenChart,
  renderDetails,
  onChanged,
}: {
  position: ActivityPosition;
  isCarried: boolean;
  isExpanded: boolean;
  onToggle: () => void;
  dotColor?: string;
  onOpenChart: (position: ActivityPosition) => void;
  renderDetails: (position: ActivityPosition) => React.ReactNode;
  onChanged?: () => void;
}) {
  const isOpen = isOpenPosition(position);
  const openMs = openTimeMs(position);
  const closeMs = isOpen ? NaN : closeTimeMs(position);
  const openPx = Number(position['average-open-price']) || 0;
  const closePx = Number(position['close-price']) || 0;
  // An open row's close-price is the live mark; 0 means no quote came back.
  const hasMark = !isOpen || closePx > 0;
  const pnl = positionPnL(position);
  const pct = positionPnLPercent(position);
  const isShort = isShortPosition(position);
  const code = openActionCode(isShort);
  const contract = positionContract(position);
  const structure = position.structure;

  return (
    <div className="text-xs bg-elevated rounded-xl px-3 py-1.5 hover:bg-hover transition-colors">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isExpanded}
          aria-label={`${contract.parsed} — ${isExpanded ? 'collapse' : 'expand'}`}
          className="flex min-w-0 flex-1 items-center gap-2 text-left sm:flex-none"
        >
          {isExpanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          )}
          <span
            className="font-mono text-meta text-muted-foreground shrink-0"
            title={Number.isFinite(openMs) ? `Entered ${formatExecutionDate(openMs)}` : undefined}
          >
            {Number.isFinite(openMs)
              ? isCarried ? formatExecutionDate(openMs) : formatTimeOnly(openMs)
              : '--:--'}
          </span>
          {dotColor && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: dotColor }}
              title={position['account-number']}
            />
          )}
          <ModeBadge isLive={position['is-live']} className="hidden sm:inline-flex" />
          <span
            className={cn(
              'text-micro font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md shrink-0',
              isShort
                ? 'bg-[rgba(251,113,133,0.12)] text-destructive'
                : 'bg-[rgba(62,215,140,0.12)] text-primary'
            )}
            title={ACTION_CODE_LABEL[code]}
          >
            {code}
          </span>
        </button>

        {/* Phone: the symbol gets its own line, with the mode badge — sharing
            the first line left room for one or two letters. Desktop: inline. */}
        <div
          onClick={onToggle}
          title={contract.parsed}
          className="order-1 flex min-w-0 basis-full cursor-pointer items-center gap-2 pl-[22px] sm:order-none sm:flex-1 sm:basis-auto sm:pl-0"
        >
          <ModeBadge isLive={position['is-live']} className="sm:hidden" />
          <span className="truncate font-medium text-sm text-foreground">{contract.parsed}</span>
          {structure && <SpreadBadge view={structure} />}
        </div>

        <div className="order-last min-w-0 flex-1 pl-[22px] font-mono text-meta text-muted-foreground sm:order-none sm:flex-none sm:pl-0">
          {Math.abs(position.quantity)}× <span className="text-foreground">${openPx.toFixed(2)}</span>
          {hasMark && (
            <>
              {' → '}
              <span className="text-foreground">${closePx.toFixed(2)}</span>
              {isOpen && <span className="ml-1 opacity-70">mark</span>}
            </>
          )}
          {!isOpen && Number.isFinite(closeMs) && (
            <span className="ml-2 whitespace-nowrap" title={`Exited ${formatExecutionDate(closeMs)}`}>
              out {formatTimeOnly(closeMs)} · {formatHeld(closeMs - openMs)}
            </span>
          )}
        </div>

        <button
          type="button"
          aria-label="Open trade chart"
          title="Trade chart"
          onClick={() => onOpenChart(position)}
          className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors"
        >
          <LineChart className="h-3.5 w-3.5" />
        </button>

        <div className="flex shrink-0 items-center gap-2">
          {isOpen && (
            <span className="text-micro font-semibold bg-[rgba(34,211,238,0.12)] text-accent-cyan px-1.5 py-0.5 rounded-md">
              OPEN
            </span>
          )}
          {hasMark ? (
            <span className={cn('font-mono font-semibold text-right', pnlClass(pnl))}>
              {formatSignedDollars(pnl, 2)}
              <span className="ml-1.5 text-micro font-normal opacity-80">
                {pct >= 0 ? '+' : ''}{pct.toFixed(1)}%
              </span>
            </span>
          ) : (
            <span className="font-mono text-muted-foreground" title="No quote for this contract">—</span>
          )}
        </div>
      </div>

      {isExpanded && (
        <div className="mt-1 pl-[22px]">
          {structure ? (
            <SpreadDetail view={structure} onClosed={onChanged} className="mb-1" />
          ) : contract.original !== contract.parsed && (
            <div className="text-meta text-muted-foreground font-mono">{contract.original}</div>
          )}
          {renderDetails(position)}
        </div>
      )}
    </div>
  );
}
