"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronDown, PlayCircle } from 'lucide-react';
import { dayContractReplayHref } from '@/lib/activityPermalink';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import TradeReplay from '@/components/trade-replay';
import {
  ACTIVITY_LAYOUT_OPTIONS,
  SortOrderToggle,
  type ActivityLayout,
  type SortOrder,
} from '@/components/activity/activity-timeline';
import { parseOptionsSymbol } from '@/lib/activityPositions';
import { ACTION_CODE_LABEL, closeActionCode, openActionCode } from '@/lib/positionDirection';
import { pairsForDay, type TradePair } from '@/lib/tradePairs';
import { replayRowFromPair, type ReplayPositionLike } from '@/lib/tradeReplay';
import { parseOptionSymbol } from '@/utils/option-utils';
import type { DailyTradingResult } from '@/lib/tradingData';

type TradesBySymbol = DailyTradingResult['tradesBySymbol'];
type SymbolData = TradesBySymbol[string];

interface DayTradesListProps {
  /** The viewed day ('YYYY-MM-DD') — round-trips from other days are dropped. */
  date: string;
  tradesBySymbol: TradesBySymbol;
  /** Contract symbols still open right now. */
  openSymbols: Set<string>;
  /** Layout before the member picks one — remount (key) to reset per day. */
  defaultLayout: ActivityLayout;
}

/** Opens the replay player on one contract's round-trips. */
type ReplayHandler = (symbol: string, pairs: TradePair[]) => void;

type ReplayScope = { underlying: string; contract: string; positions: ReplayPositionLike[] };

/**
 * The calendar day view's trade list, with the Activity page's two lenses:
 * "By symbol" ranks underlyings by P&L with their contracts nested; "Timeline"
 * lists every round-trip in entry order, open ones first. Every round-trip
 * opens the /trade replay player on its own fills.
 */
export function DayTradesList({ date, tradesBySymbol, openSymbols, defaultLayout }: DayTradesListProps) {
  const [layout, setLayout] = useState<ActivityLayout>(defaultLayout);
  const [order, setOrder] = useState<SortOrder>('newest');
  const [replay, setReplay] = useState<ReplayScope | null>(null);
  const onReplay: ReplayHandler = (symbol, pairs) => {
    const mult = isOptionSymbol(symbol) ? 100 : 1;
    setReplay({
      underlying: underlyingOf(symbol),
      contract: symbol,
      // Synthetic ids (<= 0) mark the rows closed even at a $0 close.
      positions: pairs.map((p, i) => replayRowFromPair(symbol, p, mult, -i)),
    });
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <SegmentedToggle
          options={ACTIVITY_LAYOUT_OPTIONS}
          value={layout}
          onChange={setLayout}
          ariaLabel="Day trades layout"
        />
        {layout === 'timeline' && <SortOrderToggle order={order} onChange={setOrder} />}
      </div>
      {layout === 'timeline' ? (
        <TimelineView date={date} tradesBySymbol={tradesBySymbol} openSymbols={openSymbols} order={order} onReplay={onReplay} />
      ) : (
        <GroupedView date={date} tradesBySymbol={tradesBySymbol} openSymbols={openSymbols} onReplay={onReplay} />
      )}
      {replay && (
        <TradeReplay
          symbol={replay.underlying}
          date={date}
          positions={replay.positions}
          contractLabel={isOptionSymbol(replay.contract) ? parseOptionsSymbol(replay.contract, 'Equity Option').parsed : undefined}
          onClose={() => setReplay(null)}
        />
      )}
    </div>
  );
}

/** Small "▶ Replay" chip; stops the click so it never toggles a parent row. */
function ReplayButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={label}
      aria-label={label}
      className="inline-flex items-center gap-1 rounded-md bg-chip px-1.5 py-0.5 text-micro font-semibold uppercase tracking-wider text-muted-foreground hover:bg-hover hover:text-foreground transition-colors shrink-0"
    >
      <PlayCircle className="h-3 w-3" />
      Replay
    </button>
  );
}

function ActivityLink({ href }: { href: string | null }) {
  if (!href) return null;
  return (
    <Link
      href={href}
      onClick={(e) => e.stopPropagation()}
      title="Open this trade on Activity"
      aria-label="Open this trade on Activity"
      className="inline-flex items-center gap-1 rounded-md bg-chip px-1.5 py-0.5 text-micro font-semibold uppercase tracking-wider text-muted-foreground hover:bg-hover hover:text-foreground transition-colors shrink-0"
    >
      <ArrowUpRight className="h-3 w-3" />
      Activity
    </Link>
  );
}

/** The one account a contract's rows are in, or null when they span several. */
function accountOf(data: SymbolData): string | null {
  const accounts = new Set(data.trades.map((t) => t['account-number']).filter((a): a is string => !!a));
  return accounts.size === 1 ? [...accounts][0] : null;
}

const activityHref = (symbol: string, data: SymbolData, date: string, openedAt: string | null): string | null =>
  dayContractReplayHref({ day: date, accountNumber: accountOf(data), underlying: underlyingOf(symbol), symbol, openedAt });

// ── helpers ────────────────────────────────────────────────────────────────

/** The ticker in a spread's name, such as "SPY 1/8 568/573P". */
const spreadTicker = (symbol: string) => /^(\S+) \d+\/\d+ [\d.]+\/[\d.]+[CP]$/.exec(symbol)?.[1];

const isOptionSymbol = (symbol: string) => parseOptionSymbol(symbol) !== null || spreadTicker(symbol) !== undefined;

const underlyingOf = (symbol: string) => parseOptionSymbol(symbol)?.main ?? spreadTicker(symbol) ?? symbol;

const byPnlMagnitude = (a: { pnl: number }, b: { pnl: number }) => Math.abs(b.pnl) - Math.abs(a.pnl);

const whenMs = (iso?: string) => (iso ? new Date(iso).getTime() || 0 : 0);

function fmtTime(iso?: string): string {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' });
}

function pnlTone(pnl: number): string {
  if (pnl > 0) return 'text-primary';
  if (pnl < 0) return 'text-destructive';
  return 'text-muted-foreground';
}

function roundedDollars(pnl: number): string {
  return `${pnl >= 0 ? '+' : '-'}$${Math.round(Math.abs(pnl))}`;
}

function OpenChip() {
  return (
    <span className="text-micro font-semibold uppercase tracking-wider text-accent-blue bg-[rgba(96,165,250,0.12)] px-1.5 py-0.5 rounded-md">
      Open
    </span>
  );
}

/** "SNDK  10/16/26  1370.00 Call" — the ticker column is optional when a group header already names it. */
function ContractLabel({ symbol, showTicker = true }: { symbol: string; showTicker?: boolean }) {
  const parsed = parseOptionSymbol(symbol);
  const ticker = spreadTicker(symbol);
  if (ticker && !showTicker) return <span className="text-foreground font-mono text-sm">{symbol.slice(ticker.length + 1)}</span>;
  if (!parsed) {
    return showTicker
      ? <span className="text-foreground font-bold">{symbol}</span>
      : <span className="text-foreground text-sm">Shares</span>;
  }
  const expShort = parsed.expirationDate.toLocaleDateString('en-US', {
    year: '2-digit',
    month: 'numeric',
    day: 'numeric',
    timeZone: 'America/New_York',
  });
  return (
    <span className="font-medium break-words tracking-tight">
      {showTicker && <span className="text-foreground font-bold inline-block w-14">{parsed.main}</span>}
      <span className="text-card-sub font-mono text-sm inline-block w-20 whitespace-nowrap">{expShort}</span>
      <span className="text-foreground font-mono text-sm">{parsed.strike} {parsed.optionType}</span>
    </span>
  );
}

// ── round-trip card ────────────────────────────────────────────────────────

function RoundTripCard({
  pair,
  isOption,
  isOpenNow,
  header,
  onReplay,
  href,
}: {
  pair: TradePair;
  isOption: boolean;
  isOpenNow: boolean;
  header?: React.ReactNode;
  onReplay: () => void;
  /** The trade on Activity, or null when there is no link to make. */
  href: string | null;
}) {
  const hasClose = pair.closeCost !== undefined;
  const mult = isOption ? 100 : 1;
  const openPrice = pair.qty > 0 ? pair.openCost / pair.qty / mult : 0;
  const closePrice = hasClose && pair.qty > 0 ? (pair.closeCost ?? 0) / pair.qty / mult : 0;
  const pnl = pair.pnl ?? 0;
  const pct = pair.pctGain ?? 0;
  const code = openActionCode(!pair.isLong);
  return (
    <div className="text-xs bg-elevated p-2 rounded-[10px] space-y-1">
      {header}
      <div className="flex items-center justify-between gap-2">
        <div className="font-mono text-foreground">
          <span
            className={`text-micro font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md mr-1.5 align-middle ${pair.isLong ? 'text-accent-blue bg-[rgba(96,165,250,0.12)]' : 'text-accent-amber bg-[rgba(234,179,8,0.12)]'}`}
            title={hasClose ? `${ACTION_CODE_LABEL[code]} → ${ACTION_CODE_LABEL[closeActionCode(!pair.isLong)]}` : ACTION_CODE_LABEL[code]}
          >
            {code}
          </span>
          {pair.qty}× @ <span className="text-card-sub">${openPrice.toFixed(2)}</span>
          {hasClose && (
            <>
              <span className="text-muted-foreground/40 mx-1">→</span>
              <span className="text-foreground/80">${closePrice.toFixed(2)}</span>
            </>
          )}
        </div>
        {hasClose ? (
          <div className={`font-mono font-semibold ${pnlTone(pnl)} text-right`}>
            {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
            <div className="text-micro opacity-75">{pct >= 0 ? '+' : ''}{pct.toFixed(2)}%</div>
          </div>
        ) : isOpenNow ? (
          <OpenChip />
        ) : (
          <span className="text-micro uppercase tracking-wider text-card-sub">Closed</span>
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <div className="text-meta text-card-sub font-mono">
          {fmtTime(pair.openWhen)}
          {hasClose && pair.closeWhen && (
            <>
              <span className="text-muted-foreground/30 mx-1">→</span>
              {fmtTime(pair.closeWhen)}
            </>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <ActivityLink href={href} />
          <ReplayButton label="Replay this trade" onClick={onReplay} />
        </div>
      </div>
    </div>
  );
}

// ── By symbol ──────────────────────────────────────────────────────────────

type ContractEntry = { symbol: string; data: SymbolData; pnl: number };
type UnderlyingGroup = { underlying: string; pnl: number; contracts: ContractEntry[] };

function groupByUnderlying(tradesBySymbol: TradesBySymbol): UnderlyingGroup[] {
  const groups = new Map<string, UnderlyingGroup>();
  for (const [symbol, data] of Object.entries(tradesBySymbol)) {
    const underlying = underlyingOf(symbol);
    const group = groups.get(underlying) ?? { underlying, pnl: 0, contracts: [] };
    group.pnl += data.pnl;
    group.contracts.push({ symbol, data, pnl: data.pnl });
    groups.set(underlying, group);
  }
  const ranked = [...groups.values()].sort(byPnlMagnitude);
  for (const g of ranked) g.contracts.sort(byPnlMagnitude);
  return ranked;
}

/** "2 contracts · shares" — options and stock counted apart. */
function groupMeta(group: UnderlyingGroup): string {
  const options = group.contracts.filter((c) => isOptionSymbol(c.symbol)).length;
  const hasShares = options < group.contracts.length;
  const parts = options > 0 ? [`${options} contract${options !== 1 ? 's' : ''}`] : [];
  if (hasShares) parts.push('shares');
  return parts.join(' · ');
}

function GroupedView({
  date,
  tradesBySymbol,
  openSymbols,
  onReplay,
}: {
  date: string;
  tradesBySymbol: TradesBySymbol;
  openSymbols: Set<string>;
  onReplay: ReplayHandler;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (symbol: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(symbol)) next.delete(symbol);
      else next.add(symbol);
      return next;
    });
  return (
    <div className="space-y-2">
      {groupByUnderlying(tradesBySymbol).map((group) => (
        <div key={group.underlying} className="bg-panel rounded-[18px] p-1.5 space-y-0.5 overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-3 pt-1.5 pb-0.5">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="text-foreground font-bold tracking-tight">{group.underlying}</span>
              <span className="text-[11px] text-card-sub">{groupMeta(group)}</span>
            </div>
            <span className={`text-sm font-bold font-mono ${pnlTone(group.pnl)}`}>{roundedDollars(group.pnl)}</span>
          </div>
          {group.contracts.map(({ symbol, data }) => (
            <ContractRow
              key={symbol}
              symbol={symbol}
              data={data}
              date={date}
              isOpenNow={openSymbols.has(symbol)}
              isExpanded={expanded.has(symbol)}
              onToggle={() => toggle(symbol)}
              onReplay={onReplay}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function ContractRow({
  symbol,
  data,
  date,
  isOpenNow,
  isExpanded,
  onToggle,
  onReplay,
}: {
  symbol: string;
  data: SymbolData;
  date: string;
  isOpenNow: boolean;
  isExpanded: boolean;
  onToggle: () => void;
  onReplay: ReplayHandler;
}) {
  const isOption = isOptionSymbol(symbol);
  // Pair up front so the header count matches the expanded body.
  const pairs = pairsForDay(data.trades, date);
  const closedCount = pairs.filter((p) => p.closeCost !== undefined).length;
  const dayLegs = data.trades.filter((t) => t['transaction-date']?.slice(0, 10) === date).length;
  const tradeCount = closedCount > 0 && closedCount === pairs.length ? closedCount : dayLegs;
  const headerLabel = `${tradeCount} trade${tradeCount !== 1 ? 's' : ''}`;
  return (
    <div className="transition-colors">
      <div
        className="py-2 px-3 rounded-xl hover:bg-hover cursor-pointer transition-colors"
        onClick={onToggle}
        role="button"
        aria-expanded={isExpanded}
      >
        <div className="flex justify-between items-center gap-2">
          <div className="flex-1 min-w-0 flex items-center gap-2 flex-wrap">
            <ContractLabel symbol={symbol} showTicker={false} />
            {isOpenNow && <OpenChip />}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className={`text-sm font-semibold font-mono ${data.pnl >= 0 ? 'text-primary' : 'text-destructive'}`}>
              {roundedDollars(data.pnl)}
            </div>
            <ChevronDown className={`w-4 h-4 text-muted-foreground/60 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
          </div>
        </div>
      </div>
      {isExpanded && (
        <div className="px-3 pb-3 pt-2 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            {isOption ? <span className="font-mono truncate text-card-sub" title={symbol}>{symbol}</span> : <span />}
            <div className="flex items-center gap-2 shrink-0">
              <span className="uppercase tracking-wider font-semibold text-primary/90">
                {pairs.length > 0 ? `Round-trips · ${pairs.length}` : headerLabel}
              </span>
              {pairs.length > 1 && <ReplayButton label="Replay every trade on this contract" onClick={() => onReplay(symbol, pairs)} />}
            </div>
          </div>
          {pairs.length > 0 ? (
            pairs.map((p, idx) => (
              <RoundTripCard
                key={idx}
                pair={p}
                isOption={isOption}
                isOpenNow={isOpenNow}
                onReplay={() => onReplay(symbol, [p])}
                href={activityHref(symbol, data, date, p.openWhen)}
              />
            ))
          ) : (
            <div className="text-xs text-muted-foreground italic">No transactions on this day (P&L from multi-day position)</div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Timeline ───────────────────────────────────────────────────────────────

type TimelineEntry = { symbol: string; pair: TradePair };

function buildTimeline(tradesBySymbol: TradesBySymbol, date: string, order: SortOrder) {
  const entries: TimelineEntry[] = [];
  const carriedPnl: ContractEntry[] = [];
  for (const [symbol, data] of Object.entries(tradesBySymbol)) {
    const pairs = pairsForDay(data.trades, date);
    if (pairs.length === 0) carriedPnl.push({ symbol, data, pnl: data.pnl });
    for (const pair of pairs) entries.push({ symbol, pair });
  }
  const sign = order === 'newest' ? -1 : 1;
  entries.sort((a, b) => sign * (whenMs(a.pair.openWhen) - whenMs(b.pair.openWhen)));
  return {
    open: entries.filter((e) => e.pair.closeCost === undefined),
    closed: entries.filter((e) => e.pair.closeCost !== undefined),
    carriedPnl: carriedPnl.sort(byPnlMagnitude),
  };
}

function TimelineView({
  date,
  tradesBySymbol,
  openSymbols,
  order,
  onReplay,
}: {
  date: string;
  tradesBySymbol: TradesBySymbol;
  openSymbols: Set<string>;
  order: SortOrder;
  onReplay: ReplayHandler;
}) {
  const { open, closed, carriedPnl } = buildTimeline(tradesBySymbol, date, order);
  const realized = closed.reduce((sum, e) => sum + (e.pair.pnl ?? 0), 0) + carriedPnl.reduce((s, c) => s + c.pnl, 0);
  const renderEntry = (e: TimelineEntry, idx: number) => (
    <RoundTripCard
      key={`${e.symbol}-${idx}`}
      pair={e.pair}
      isOption={isOptionSymbol(e.symbol)}
      isOpenNow={openSymbols.has(e.symbol)}
      header={<ContractLabel symbol={e.symbol} />}
      onReplay={() => onReplay(e.symbol, [e.pair])}
      href={activityHref(e.symbol, tradesBySymbol[e.symbol], date, e.pair.openWhen)}
    />
  );
  return (
    <div className="space-y-2">
      {open.length > 0 && (
        <TimelineSection title="Open" count={open.length}>
          {open.map(renderEntry)}
        </TimelineSection>
      )}
      {closed.length + carriedPnl.length > 0 && (
        <TimelineSection title="Closed" count={closed.length + carriedPnl.length} realized={realized}>
          {closed.map(renderEntry)}
          {carriedPnl.map(({ symbol, pnl }) => (
            <div key={symbol} className="text-xs bg-elevated p-2 rounded-[10px] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <ContractLabel symbol={symbol} />
                <span className={`font-mono font-semibold ${pnlTone(pnl)}`}>{roundedDollars(pnl)}</span>
              </div>
              <div className="text-micro text-muted-foreground italic">P&L from multi-day position</div>
            </div>
          ))}
        </TimelineSection>
      )}
    </div>
  );
}

function TimelineSection({
  title,
  count,
  realized,
  children,
}: {
  title: string;
  count: number;
  realized?: number;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-panel rounded-[18px] p-1.5 space-y-1">
      <div className="flex items-center justify-between gap-2 px-3 pt-1.5 pb-0.5">
        <div className="flex items-baseline gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-[0.1em] text-foreground">{title}</h3>
          <span className="text-[11px] text-card-sub">{count}</span>
        </div>
        {realized !== undefined && (
          <span className={`text-sm font-bold font-mono ${pnlTone(realized)}`}>{roundedDollars(realized)}</span>
        )}
      </div>
      {children}
    </section>
  );
}
