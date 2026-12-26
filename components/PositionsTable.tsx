import React, { useCallback, useContext, useEffect, useState, forwardRef, useImperativeHandle } from 'react';
import { useRouter } from 'next/navigation';
import { observer } from 'mobx-react-lite';
import { Badge } from "./ui/badge";
import { Card, CardContent, CardTitle } from "./ui/card";
import { ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Calendar, Radio, PlayCircle, Play } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { cn } from "@/lib/utils";
import { AppContext } from "@/contexts/context";
import { generateAccountColor } from "@/utils/account-utils";
import { formatKpiDollars } from "@/utils/format-utils";
import OptionPriceChart, { type ExecutionMarker } from "@/components/option-price-chart";
import TradeDetailDialog, { type TradeRowLike } from "@/components/trade-detail-dialog";
import TradeReplay from "@/components/trade-replay";
import { useReplayPermalink } from "@/hooks/useReplayPermalink";
import {
  ACTION_CODE_LABEL,
  closeActionCode,
  isShortPosition,
  openActionCode,
} from "@/lib/positionDirection";
import { EmptyState } from "@/components/empty-state";
import { TransactionModeToggle } from "@/components/transaction-mode-toggle";
import { LineChart } from "lucide-react";
import { useAbortableFetch } from "@/hooks/useAbortableFetch";
import { useDayPositions } from "@/hooks/useDayPositions";
import { useFocusTrade } from "@/hooks/useFocusTrade";
import { localDayKey } from "@/lib/activityPermalink";
import { DAY_LATEST } from "@/lib/positionsDayScope";
import { PageSkeleton } from "@/components/page-skeleton";
import {
  type ActivityPosition as Position,
  baseSymbolOf,
  formatExecutionDate,
  formatTimeOnly,
  isOpenPosition,
  parseOptionsSymbol,
  positionContract,
  positionCost,
  positionPnL as calculatePnL,
  positionPnLPercent as calculatePercentageGain,
} from "@/lib/activityPositions";
import { activityChannelOptions, type ActivityChannel } from "@/lib/activityChannels";
import { ACTIVITY_LAYOUT_OPTIONS, ActivityTimeline, type ActivityLayout } from "@/components/activity/activity-timeline";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { isMarketOpen } from "@/utils/date-utils";
import { SpreadBadge, SpreadDetail } from "@/components/spread-structure";
import { BigDateHeading } from "@/components/big-date-heading";
import { isTradingDay, lastSessionOnOrBefore } from "@/lib/trading-session";

function positionDateOf(p: Position): string {
  return localDayKey(p['execution-date']);
}

// Sentinel filter value for the channel dropdown.
const CHANNEL_ALL = 'all';

interface ContractGroup {
  contract: string;
  /** The row whose window/id drives the contract's chart. */
  representative: Position;
  /** Every round-trip of this contract on the day. */
  rows: Position[];
}

function contractGroupsOf(positions: Position[]): ContractGroup[] {
  const groups = new Map<string, ContractGroup>();
  for (const p of positions) {
    const group = groups.get(p.symbol);
    if (!group) {
      groups.set(p.symbol, { contract: p.symbol, representative: p, rows: [p] });
      continue;
    }
    group.rows.push(p);
    const current = group.representative;
    const currentOpen = isOpenPosition(current);
    const candidateOpen = isOpenPosition(p);
    if (!currentOpen && candidateOpen) group.representative = p;
    else if (currentOpen === candidateOpen && current.id <= 0 && p.id > 0) {
      group.representative = p;
    }
  }
  return Array.from(groups.values());
}

/**
 * Trade rows shown under a contract before the list collapses. A day can put
 * 40 round-trips on one contract, and an uncollapsed wall of them is the
 * complaint the per-contract grouping exists to answer.
 */
const MAX_ROWS_BEFORE_COLLAPSE = 5;

const CHART_PAD_MS = 5 * 60_000;

/** Height of a contract card's price chart. Double the chart component's own
 *  140px default — a day's worth of round-trips on one contract needs the
 *  vertical room for the markers to separate. */
const CONTRACT_CHART_HEIGHT = 280;

/** Granularity of "now" for an open contract's chart window. Matches the
 *  chart's AUTO_REFRESH_MS, so the window advances exactly as often as the
 *  chart already refetches — and is byte-identical in between. */
const CHART_NOW_QUANTUM_MS = 60_000;

interface PositionsTableProps {
  accountId?: string; // Optional, API uses user context
  refreshInterval?: number;
  // Deep-linkable day view: when dateBasePath is set (e.g. '/activity'), the date
  // nav pushes `${dateBasePath}?date=${date}` URLs (bare dateBasePath = today) and
  // initialDate seeds the selected day from the route segment. Without it the
  // date stays purely local state (paper-trading page).
  initialDate?: string;
  dateBasePath?: string;
  /** A permalinked trade (lib/activityPermalink) to open once the day loads. */
  focusTradeId?: number | null;
  /** The permalinked trade's detail closed — drop the permalink. */
  onFocusClose?: () => void;
}

// Define the ref type
export interface PositionsTableRef {
  fetchPositions: () => void;
}

/**
 * Component for displaying trading positions
 */
const PositionsTable = forwardRef<PositionsTableRef, PositionsTableProps>((props, ref) => {
  const {
    accountId,
    refreshInterval = 30000, // Default refresh every 30 seconds
    initialDate,
    dateBasePath,
    focusTradeId = null,
    onFocusClose
  } = props;

  const router = useRouter();
  const context = useContext(AppContext);
  const filter = context.transactionMode;
  const setFilter = (mode: 'all' | 'live' | 'paper') => context.setTransactionMode(mode);
  const isAllAccounts = context.isAllAccounts;

  // In the All-Accounts aggregate view, tag each row with its account's
  // selector color so rows from different accounts stay distinguishable.
  const accountDotColor = (accountNumber: string): string | undefined => {
    if (!isAllAccounts) return undefined;
    const accounts = context.accountNumbers ?? [];
    const idx = accounts.indexOf(accountNumber);
    return idx >= 0 ? generateAccountColor(accountNumber, idx) : undefined;
  };
  // Reads abort on unmount — leaving /trade mid-load frees the connection.
  const { abortableFetch } = useAbortableFetch();
  const [selectedChannel, setSelectedChannel] = useState<ActivityChannel | null>(null);
  // Use local date instead of UTC to match displayed execution dates
  const getLocalDateString = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };
  const todayKey = getLocalDateString();

  // A day picked by route segment or arrow; null follows defaultDateKey.
  const [pickedDate, setPickedDate] = useState<string | null>(initialDate ?? null);

  const lastSessionKey = lastSessionOnOrBefore(todayKey);
  const todayIsSession = isTradingDay(todayKey);
  const requestDay = pickedDate ?? (todayIsSession ? todayKey : DAY_LATEST);
  const { positions, isCurrent, latestDay, error, refetch: fetchPositions } = useDayPositions({
    filter,
    requestDay,
    refreshInterval,
    scopeKey: `${accountId ?? ''}|${isAllAccounts ? 'all' : 'one'}`,
    dateOf: positionDateOf,
  });
  const defaultDateKey = todayIsSession ? todayKey : (latestDay ?? lastSessionKey);
  const selectedDate = pickedDate ?? defaultDateKey;

  // Route segment changed (back/forward, direct link) — follow it.
  useEffect(() => {
    setPickedDate(initialDate ?? null);
  }, [initialDate]);

  // Layout the member picked, or null to follow the session: the timeline
  // while today's market is open, by-symbol otherwise. Re-evaluated on every
  // render (the 30s refresh included), so an open page flips at the bell.
  // A manual pick holds until the day changes.
  const [layoutOverride, setLayoutOverride] = useState<ActivityLayout | null>(null);
  useEffect(() => {
    setLayoutOverride(null);
  }, [selectedDate]);

  // Select a day: push a shareable URL when this table is route-driven,
  // otherwise plain local state. The bare path means the default session
  // (today on a trading day), so any other day — a weekend "today" included —
  // gets its own segment.
  const navigateToDate = (date: string) => {
    if (dateBasePath) {
      router.push(date === defaultDateKey ? dateBasePath : `${dateBasePath}?date=${date}`);
    } else {
      setPickedDate(date);
    }
  };
  const [expandedSymbols, setExpandedSymbols] = useState<Set<string>>(new Set());
  const [expandedContractIds, setExpandedContractIds] = useState<Set<number>>(new Set());
  const [detailPosition, setDetailPosition] = useState<Position | null>(null);
  // What the full-screen player is replaying, or null. `contract` narrows the
  // tape to one option contract; without it the whole underlying replays.
  // On /activity it lives in the URL (lib/replayPermalink), so a replay view
  // is a shareable link that survives a refresh.
  const replay = useReplayPermalink(Boolean(dateBasePath));
  const replayScope = replay.scope;

  // Contracts whose trade rows are expanded. Keyed by contract symbol, separate
  // from `expandedContractIds` — that one toggles a single row's contract
  // readout, this one reveals a contract's whole list of trades.
  const [expandedContractRows, setExpandedContractRows] = useState<Set<string>>(new Set());

  // A permalinked trade opens its detail and unfolds its symbol behind it —
  // unless the link also carries its replay, which is then the view.
  const replayLinked = replayScope !== null;
  const openFocusedTrade = useCallback((row: Position) => {
    if (!replayLinked) setDetailPosition(row);
    setExpandedSymbols(prev => new Set(prev).add(baseSymbolOf(row)));
  }, [replayLinked]);
  useFocusTrade({ tradeId: focusTradeId, positions, isCurrent, filter, setFilter, onFound: openFocusedTrade });
  const closeDetail = () => {
    if (focusTradeId !== null && detailPosition && Number(detailPosition.id) === focusTradeId) onFocusClose?.();
    setDetailPosition(null);
  };

  const toggleContractRows = (contract: string) => {
    setExpandedContractRows(prev => {
      const next = new Set(prev);
      if (next.has(contract)) next.delete(contract);
      else next.add(contract);
      return next;
    });
  };

  const toggleContract = (id: number) => {
    setExpandedContractIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Toggle symbol expansion
  const toggleSymbol = (symbol: string) => {
    const newExpanded = new Set(expandedSymbols);
    if (newExpanded.has(symbol)) {
      newExpanded.delete(symbol);
    } else {
      newExpanded.add(symbol);
    }
    setExpandedSymbols(newExpanded);
  };

  const chartPropsFor = (position: Position) => {
    if (position.id > 0) return { positionId: position.id };
    // Synthetic round-trips are always closed — use their close timestamp
    // even when the close price is $0 (expired worthless), so the window
    // doesn't stretch to "now" and the out-marker still renders.
    const PAD_MS = 5 * 60_000;
    const openMs = Date.parse(
      String(position['open-date'] ?? position['created-at'] ?? position['execution-date'] ?? '')
    );
    const closePx = Number(position['close-price']);
    const closeMs = Date.parse(String(position['close-date'] ?? position['updated-at'] ?? ''));
    return {
      symbol: position.symbol,
      fromMs: Number.isFinite(openMs) ? openMs - PAD_MS : undefined,
      toMs: Number.isFinite(closeMs) ? closeMs + PAD_MS : undefined,
      entryPrice: Number(position['average-open-price']) || null,
      entryTimeMs: Number.isFinite(openMs) ? openMs : null,
      exitPrice: Number.isFinite(closePx) ? closePx : null,
      exitTimeMs: Number.isFinite(closeMs) ? closeMs : null,
    };
  };

  const contractChartPropsFor = (rows: Position[]) => {
    const opens: number[] = [];
    const closes: number[] = [];
    const executions: ExecutionMarker[] = [];
    let anyOpen = false;

    for (const row of rows) {
      const openMs = Date.parse(
        String(row['open-date'] ?? row['created-at'] ?? row['execution-date'] ?? ''),
      );
      if (Number.isFinite(openMs)) {
        opens.push(openMs);
        const openPx = Number(row['average-open-price']);
        if (Number.isFinite(openPx)) {
          executions.push({ t: Math.floor(openMs / 1000), price: openPx, leg: 'open' });
        }
      }

      // An open row's close-price is the live mark — no exit marker for it.
      const closePx = Number(row['close-price']) || 0;
      const isClosed = !isOpenPosition(row);
      const closeMs = Date.parse(String(row['close-date'] ?? row['updated-at'] ?? ''));
      if (!isClosed) {
        anyOpen = true;
      } else if (Number.isFinite(closeMs)) {
        closes.push(closeMs);
        executions.push({ t: Math.floor(closeMs / 1000), price: closePx, leg: 'close' });
      }
    }

    if (opens.length === 0) return null;
    return {
      symbol: rows[0].symbol,
      fromMs: Math.min(...opens) - CHART_PAD_MS,
      // A still-open contract runs to now; a fully closed one stops at its last
      // exit, so the window doesn't stretch across dead afternoon.
      //
      // "Now" is quantised to the chart's own refresh cadence. A raw Date.now()
      // is a different number on every render, which would remint the request
      // URL each time and put the chart in a refetch loop.
      toMs: anyOpen
        ? Math.ceil(Date.now() / CHART_NOW_QUANTUM_MS) * CHART_NOW_QUANTUM_MS
        : Math.max(...opens, ...closes) + CHART_PAD_MS,
      executions,
    };
  };

  // Date navigation functions
  const goToPreviousDay = () => {
    const date = new Date(selectedDate + 'T00:00:00');
    date.setDate(date.getDate() - 1);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    navigateToDate(`${year}-${month}-${day}`);
  };

  const goToNextDay = () => {
    const date = new Date(selectedDate + 'T00:00:00');
    date.setDate(date.getDate() + 1);
    const today = getLocalDateString();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const nextDate = `${year}-${month}-${day}`;
    if (nextDate <= today) {
      navigateToDate(nextDate);
    }
  };

  const goToToday = () => {
    navigateToDate(todayKey);
  };

  const isToday = selectedDate === todayKey;

  // Beside the date when the market is shut today and the page shows the last
  // session (or, if that session had no trades, the last day that did). The
  // arrows and the today button still step through every calendar day.
  const sessionNote = isToday
    ? null
    : selectedDate === lastSessionKey
      ? { label: 'Last session', title: 'The market is closed today; this is the most recent trading session.' }
      : selectedDate === defaultDateKey
        ? { label: 'Last trades', title: 'The market is closed today and the last session had no trades; this is the most recent day that did.' }
        : null;

  // Expose fetchPositions method via ref
  useImperativeHandle(ref, () => ({
    fetchPositions
  }));

  const [buyingPower, setBuyingPower] = useState<{
    peak: number;
    peakAt: string | null;
    isLowerBound: boolean;
  } | null>(null);
  useEffect(() => {
    let cancelled = false;
    setBuyingPower(null);
    void (async () => {
      try {
        const params = new URLSearchParams({ date: selectedDate });
        if (filter === 'live') params.append('is_live', 'true');
        else if (filter === 'paper') params.append('is_live', 'false');
        const res = await abortableFetch(`/api/positions/buying-power?${params.toString()}`, {
          key: 'buying-power',
        });
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled) {
          setBuyingPower({
            peak: Number(json.peak) || 0,
            peakAt: json.peakAt ?? null,
            isLowerBound: Boolean(json.isLowerBound),
          });
        }
      } catch {
        // Card falls back to a dash — the table itself is unaffected.
      }
    })();
    return () => {
      cancelled = true;
    };
    // The route scopes to the caller's accounts, not the selected one: an
    // account switch would re-ask the same URL (and run it twice on mount).
  }, [abortableFetch, selectedDate, filter]);

  // Calculate total position value
  const calculateTotalValue = (positions: Position[] = []): number => {
    return positions.reduce((total, position) => {
      const value = Number(position['close-price']) * position.quantity * position.multiplier;
      return total + value;
    }, 0);
  };

  // The weekend default is still resolving its day: the heading has no date
  // to show yet, so the page's own skeleton stands in for all of it.
  if (!isCurrent && !error && requestDay === DAY_LATEST && latestDay === undefined) {
    return <PageSkeleton statusText="Loading positions…" />;
  }

  if (error) {
    return (
      <div className="text-sm rounded-xl bg-[rgba(251,113,133,0.10)] text-destructive px-3 py-2">
        Error loading positions: {error}
      </div>
    );
  }

  const matchesChannel = (position: Position) =>
    selectedChannel === null || position['channel-code'] === selectedChannel.code;

  // Filter positions by date + channel (API already handles live/paper filtering)
  const dayPositions = positions.filter((position) => positionDateOf(position) === selectedDate);
  const filteredPositions = dayPositions.filter(matchesChannel);

  const layout: ActivityLayout = layoutOverride ?? (isToday && isMarketOpen() ? 'timeline' : 'grouped');

  // Still-open positions entered on an earlier day. Only today's timeline
  // shows them — "what is on right now" is incomplete without carry-ins.
  const carriedIn = isToday
    ? positions.filter((p) => isOpenPosition(p) && positionDateOf(p) < selectedDate)
    : [];
  const carriedOpen = carriedIn.filter(matchesChannel);

  const channelOptions = activityChannelOptions(
    layout === 'timeline' ? [...dayPositions, ...carriedIn] : dayPositions,
    selectedChannel,
  );
  const pickChannel = (code: string) =>
    setSelectedChannel(channelOptions.find((c) => c.code === code) ?? null);

  // Group positions by underlying symbol
  const groupedPositions = filteredPositions.reduce((groups, position) => {
    const symbol = baseSymbolOf(position);
    if (!groups[symbol]) {
      groups[symbol] = [];
    }
    groups[symbol].push(position);
    return groups;
  }, {} as Record<string, Position[]>);

  const symbolSummaries = Object.entries(groupedPositions).map(([symbol, symbolPositions]) => {
    const totalPnL = symbolPositions.reduce((sum, pos) => {
      return sum + calculatePnL(pos);
    }, 0);

    const totalValue = symbolPositions.reduce((sum, pos) => {
      return sum + (Number(pos['close-price']) * Math.abs(pos.quantity) * pos.multiplier);
    }, 0);

    const totalVolume = symbolPositions.reduce((sum, pos) => {
      return sum + Math.abs(pos.quantity);
    }, 0);

    const totalCost = symbolPositions.reduce((sum, pos) => sum + positionCost(pos), 0);

    const percentageGain = totalCost > 0 ? (totalPnL / totalCost) * 100 : 0;

    const positionCount = symbolPositions.length;

    return {
      symbol,
      positions: symbolPositions,
      totalPnL,
      totalValue,
      totalVolume,
      totalCost,
      percentageGain,
      positionCount
    };
  }).sort((a, b) => Math.abs(b.totalPnL) - Math.abs(a.totalPnL)); // Sort by largest P&L

  const totalValue = calculateTotalValue(filteredPositions);
  const totalPnL = filteredPositions.reduce((sum, pos) => sum + calculatePnL(pos), 0);
  // An open row's P&L is marked to the live quote, so the total mixes booked
  // and paper gains while anything is on. The card says which is which.
  const unrealizedPnL = filteredPositions
    .filter(isOpenPosition)
    .reduce((sum, pos) => sum + calculatePnL(pos), 0);
  const hasOpenToday = filteredPositions.some(isOpenPosition);
  const signedKpi = (value: number) => `${value >= 0 ? '+' : ''}${formatKpiDollars(value)}`;
  const totalTrades = filteredPositions.reduce((sum, pos) => sum + Math.abs(pos.quantity), 0);
  const totalVolumeValue = filteredPositions.reduce((sum, pos) => {
    const closePrice = Number(pos['close-price']) || 0;
    return sum + (Math.abs(pos.quantity) * closePrice * pos.multiplier);
  }, 0);

  const totalCostValue = filteredPositions.reduce((sum, pos) => sum + positionCost(pos), 0);

  // Helper function to format expiration date (date only, no time)
  const formatExpirationDate = (expiresAt?: string): string => {
    if (!expiresAt) return '-';
    try {
      const date = new Date(expiresAt);
      return date.toISOString().split('T')[0]; // Returns YYYY-MM-DD format
    } catch {
      return '-';
    }
  };

  // Helper function to extract just the underlying symbol
  const getUnderlyingSymbol = (underlyingSymbol: string): string => {
    // For options like 'SOXL  250822P00029000', extract just 'SOXL'
    return underlyingSymbol.trim().split(/\s+/)[0];
  };

  // One single-line round-trip row (desktop). The contract card above
  // carries the symbol/type/totals, so a row is just qty, prices, time and
  // P&L. Same-day trades drop the date from times — just HH:MM → HH:MM.
  const renderTradeRow = (position: Position, key: React.Key) => {
    const pnl = calculatePnL(position);
    const percentGain = calculatePercentageGain(position);
    const pnlColor = pnl > 0
      ? 'text-primary'
      : pnl < 0
        ? 'text-destructive'
        : 'text-muted-foreground';
    const openPx = Number(position['average-open-price']);
    const closePx = Number(position['close-price']);
    const isClosed = !isOpenPosition(position);
    const openIso =
      position['open-date'] ?? position['created-at'] ?? position['execution-date'];
    const closeIso = isClosed
      ? position['close-date'] ?? position['updated-at']
      : null;
    const sameDay =
      !!closeIso &&
      new Date(openIso).toDateString() === new Date(closeIso).toDateString();
    const openLabel = sameDay
      ? formatTimeOnly(openIso)
      : formatExecutionDate(openIso);
    const closeLabel = closeIso
      ? sameDay
        ? formatTimeOnly(closeIso)
        : formatExecutionDate(closeIso)
      : null;

    const contractInfo = positionContract(position);
    const isContractVisible = expandedContractIds.has(position.id);
    const structure = position.structure;
    const dotColor = accountDotColor(position['account-number']);

    return (
      <div
        key={key}
        className="text-xs bg-elevated px-3 py-1.5 rounded-xl hover:bg-hover transition-colors"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:flex-nowrap">
          {dotColor && (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: dotColor }}
              title={position['account-number']}
            />
          )}
          {(() => {
            const isShort = isShortPosition(position);
            const code = openActionCode(isShort);
            return (
              <span
                className={cn(
                  'text-micro font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md shrink-0 w-14 text-center',
                  isShort
                    ? 'bg-[rgba(251,113,133,0.12)] text-destructive'
                    : 'bg-[rgba(62,215,140,0.12)] text-primary'
                )}
                title={
                  isClosed
                    ? `${ACTION_CODE_LABEL[code]} → ${ACTION_CODE_LABEL[closeActionCode(isShort)]}`
                    : ACTION_CODE_LABEL[code]
                }
              >
                {code}
              </span>
            );
          })()}
          {structure && <SpreadBadge view={structure} />}
          <div className="font-mono text-foreground min-w-0 flex-1 sm:w-40 sm:flex-none sm:shrink-0">
            {Math.abs(position.quantity)}×{' '}
            <button
              type="button"
              onClick={() => toggleContract(position.id)}
              className="text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              title={structure ? 'Show legs' : 'Show contract'}
            >
              @
            </button>{' '}
            <span className="text-foreground">${openPx.toFixed(2)}</span>
            {isClosed && (
              <>
                {' → '}
                <span className="text-foreground">${closePx.toFixed(2)}</span>
              </>
            )}
          </div>
          <div
            className="hidden font-mono text-meta text-muted-foreground shrink-0 w-28 sm:block"
            title="Cost in → proceeds out"
          >
            ${(openPx * Math.abs(position.quantity) * position.multiplier).toFixed(0)}
            {isClosed && (
              <>
                {' → '}
                <span className="text-foreground">
                  ${(closePx * Math.abs(position.quantity) * position.multiplier).toFixed(0)}
                </span>
              </>
            )}
          </div>
          <span aria-hidden="true" className="h-0 basis-full sm:hidden" />
          <div className="text-meta text-muted-foreground font-mono flex-1">
            {openLabel}
            {closeLabel && ` → ${closeLabel}`}
          </div>
          <button
            type="button"
            aria-label="Open trade chart"
            title="Trade chart"
            onClick={() => setDetailPosition(position)}
            className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors"
          >
            <LineChart className="h-3.5 w-3.5" />
          </button>
          {isClosed ? (
            <div className={cn('font-mono font-semibold text-right shrink-0', pnlColor)}>
              {pnl >= 0 ? '+' : '-'}${Math.abs(pnl).toFixed(2)}
              <span className="ml-2 text-micro font-normal opacity-80">
                {percentGain >= 0 ? '+' : ''}{percentGain.toFixed(2)}%
              </span>
            </div>
          ) : (
            <span className="text-micro font-semibold bg-[rgba(34,211,238,0.12)] text-accent-cyan px-1.5 py-0.5 rounded-md shrink-0">
              OPEN
            </span>
          )}
        </div>
        {isContractVisible && structure && (
          <>
            <SpreadDetail view={structure} onClosed={fetchPositions} className="mt-1.5" />
            {renderSignalDetails(position)}
          </>
        )}
        {isContractVisible && !structure && (
          <>
            <div className="mt-1 pl-1 text-meta text-muted-foreground font-mono">
              <span className="text-foreground">{contractInfo.parsed}</span>
              {contractInfo.original !== contractInfo.parsed && (
                <span className="ml-2 opacity-70">{contractInfo.original}</span>
              )}
            </div>
            {renderSignalDetails(position)}
          </>
        )}
      </div>
    );
  };

  const renderSignalDetails = (position: Position) => {
    const notif = position['notification'];
    const channelName = position['channel-name'];
    if (!notif && !channelName) return null;

    const receivedIso = notif?.['created-at'] || notif?.['timenow'] || '';

    return (
      <div className="mt-2 rounded-xl bg-panel/60 px-2.5 py-2 space-y-1.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-micro font-semibold uppercase tracking-[0.1em] text-card-sub">
            Signal
          </span>
          {position['is-live'] ? (
            <Badge variant="default" className="text-micro tracking-[0.06em]">LIVE</Badge>
          ) : (
            <Badge variant="blue" className="text-micro tracking-[0.06em]">PAPER</Badge>
          )}
          {channelName && (
            <span className="inline-flex items-center gap-1 rounded-md bg-elevated px-1.5 py-0.5 text-micro text-muted-foreground">
              <Radio className="h-2.5 w-2.5" />
              {channelName}
            </span>
          )}
        </div>
        {notif ? (
          <>
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-meta text-muted-foreground">
              <span>
                <span className="text-card-sub">Action </span>
                <span className="text-foreground">{notif['action'] || '-'}</span>
              </span>
              {notif['price'] != null && notif['price'] !== '' && (
                <span>
                  <span className="text-card-sub">Signal px </span>
                  <span className="text-foreground">${Number(notif['price']).toFixed(2)}</span>
                </span>
              )}
              {notif['strategy-name'] && (
                <span>
                  <span className="text-card-sub">Strategy </span>
                  <span className="text-foreground">{notif['strategy-name']}</span>
                </span>
              )}
              {notif['event'] && (
                <span>
                  <span className="text-card-sub">Event </span>
                  <span className="text-foreground">{notif['event']}</span>
                </span>
              )}
              {notif['market-position'] && (
                <span>
                  <span className="text-card-sub">Pos </span>
                  <span className="text-foreground">{notif['market-position']}</span>
                </span>
              )}
              {receivedIso && (
                <span>
                  <span className="text-card-sub">Received </span>
                  <span className="text-foreground">{formatExecutionDate(receivedIso)}</span>
                </span>
              )}
            </div>
            {notif['comment'] && (
              <div className="text-micro italic text-muted-foreground/80 truncate">
                &ldquo;{notif['comment']}&rdquo;
              </div>
            )}
          </>
        ) : (
          <div className="text-micro text-card-sub">
            No originating signal recorded for this trade.
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full space-y-4">
      {/* Unified Header with Big Date Title and Nav */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-4">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <BigDateHeading
            dateKey={selectedDate}
            aside={
              sessionNote ? (
                <Badge
                  variant="purple"
                  className="shrink-0 text-micro tracking-[0.06em] uppercase"
                  title={sessionNote.title}
                >
                  {sessionNote.label}
                </Badge>
              ) : null
            }
          />

          <div className="flex shrink-0 items-center gap-2">
            <button
              className="flex items-center justify-center w-10 h-10 rounded-xl bg-elevated text-muted-foreground hover:bg-hover hover:text-foreground transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              onClick={goToPreviousDay}
              type="button"
              title="Previous Day" aria-label="Previous Day"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              className="flex items-center justify-center w-10 h-10 rounded-xl bg-elevated text-muted-foreground hover:bg-hover hover:text-foreground transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              onClick={goToToday}
              disabled={isToday}
              type="button"
              title="Jump to today" aria-label="Jump to today"
            >
              <Calendar className="h-4 w-4" />
            </button>
            <button
              className="flex items-center justify-center w-10 h-10 rounded-xl bg-elevated text-muted-foreground hover:bg-hover hover:text-foreground transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              onClick={goToNextDay}
              disabled={isToday}
              type="button"
              title="Next Day" aria-label="Next Day"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-4">
          {/* Always rendered, so the header holds still from day to day. */}
          <Select
            value={selectedChannel?.code ?? CHANNEL_ALL}
            onValueChange={pickChannel}
            disabled={channelOptions.length === 0}
          >
            <SelectTrigger
              className="h-[36px] w-[190px] rounded-xl bg-panel text-[12.5px] font-semibold"
              aria-label="Filter by channel"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <Radio className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <SelectValue placeholder="All channels" />
              </span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={CHANNEL_ALL}>All channels</SelectItem>
              {channelOptions.map((c) => (
                <SelectItem key={c.code} value={c.code}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <SegmentedToggle
            options={ACTIVITY_LAYOUT_OPTIONS}
            value={layout}
            onChange={setLayoutOverride}
            ariaLabel="Activity layout"
          />

          <TransactionModeToggle value={filter} onChange={setFilter} />
        </div>
      </div>

      {/* Nothing read yet for this filter/day/scope: the header stays, the
          body is the page skeleton — never a false "Nothing on <day>" drawn
          from the previous day's rows. */}
      {!isCurrent ? <PageSkeleton header={false} statusText="Loading positions…" /> : <>
      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {/* Number of Trades */}
        <div className="rounded-2xl p-4 card-tint-indigo flex flex-col gap-1.5">
          <span className="text-[12.5px] font-semibold text-[#a9aed6]">Number of Trades</span>
          <span className="text-lg font-bold font-mono tracking-tight text-[#a5b4fc]">
            {totalTrades.toLocaleString()} trades / ${filteredPositions.length > 0 ? (totalCostValue / filteredPositions.length).toFixed(0) : '0'} avg
          </span>
          <span className="text-[11.5px] text-[#7b8494]">
            Total trades & average cost
          </span>
        </div>

        {/* Volume */}
        <div className="rounded-2xl p-4 card-tint-cyan flex flex-col gap-1.5">
          <span className="text-[12.5px] font-semibold text-[#93cfd9]">Volume</span>
          <span className="text-lg font-bold font-mono tracking-tight text-accent-cyan">
            Open {formatKpiDollars(totalCostValue)} / Close {formatKpiDollars(totalVolumeValue)}
          </span>
          <span className="text-[11.5px] text-[#7b8494]">
            Total trading volume
          </span>
        </div>

        {/* Buying Power Used */}
        <div className="rounded-2xl p-4 card-tint-amber flex flex-col gap-1.5">
          <span className="text-[12.5px] font-semibold text-[#d9c493]">Buying Power</span>
          <span className="text-lg font-bold font-mono tracking-tight text-accent-amber">
            {buyingPower
              ? `${buyingPower.isLowerBound ? '≥' : ''}${formatKpiDollars(buyingPower.peak)}`
              : '—'}
          </span>
          <span className="text-[11.5px] text-[#7b8494]">
            {buyingPower?.peakAt
              ? `Peak in use at ${formatTimeOnly(buyingPower.peakAt)}`
              : 'Peak capital in use'}
          </span>
        </div>

        {/* Total Positions */}
        <div className="rounded-2xl p-4 card-tint-pink flex flex-col gap-1.5">
          <span className="text-[12.5px] font-semibold text-[#e3a3c0]">Total Positions</span>
          <span className="text-[23px] font-bold font-mono tracking-tight text-accent-pink">
            {filteredPositions.length}
          </span>
          <span className="text-[11.5px] text-[#7b8494]">
            Positions opened
          </span>
        </div>

        {/* Total P&L */}
        <div className="rounded-2xl p-4 card-tint-green flex flex-col gap-1.5">
          <span className="text-[12.5px] font-semibold text-[#8fd4b4]">Total P&L</span>
          <span className={cn(
            "text-[23px] font-bold font-mono tracking-tight",
            totalPnL >= 0 ? 'text-primary' : 'text-destructive'
          )}>
            {signedKpi(totalPnL)}
          </span>
          <span className="text-[11.5px] text-[#7b8494]">
            {hasOpenToday
              ? `Realized ${signedKpi(totalPnL - unrealizedPnL)} · Open ${signedKpi(unrealizedPnL)}`
              : 'Realized P&L'}
          </span>
        </div>
      </div>

      {/* Grouped by symbol, or the execution-order timeline */}
      {filteredPositions.length + (layout === 'timeline' ? carriedOpen.length : 0) === 0 ? (
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={LineChart}
              size="lg"
              variant="tape"
              title={`Nothing on ${new Date(selectedDate + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`}
              description={
                selectedChannel !== null
                  ? `No trades match the selected channel on this date. Choose "All channels" to see every trade, or pick another date.`
                  : "Your daily trade log lives here — pick a date with the arrows to see what fired, the chart in context, and execution markers per contract."
              }
            />
          </CardContent>
        </Card>
      ) : layout === 'timeline' ? (
        <ActivityTimeline
          positions={filteredPositions}
          carriedOpen={carriedOpen}
          accountDotColor={accountDotColor}
          onOpenChart={setDetailPosition}
          renderDetails={renderSignalDetails}
          onChanged={fetchPositions}
        />
      ) : (
        <div className="space-y-3">
          {symbolSummaries.map(({ symbol, positions, totalPnL, totalValue, totalVolume, totalCost, percentageGain, positionCount }) => {
            const isExpanded = expandedSymbols.has(symbol);
            const pnlColor = totalPnL > 0 ? "text-primary" : totalPnL < 0 ? "text-destructive" : "text-muted-foreground";
            const percentColor = percentageGain > 0 ? "text-primary" : percentageGain < 0 ? "text-destructive" : "text-muted-foreground";

            return (
              <div key={symbol} className="bg-panel rounded-[18px] p-4">
                <div
                  className="cursor-pointer rounded-xl hover:bg-hover transition-colors py-2 -mx-2 px-2"
                  onClick={() => toggleSymbol(symbol)}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        {isExpanded ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
                        <CardTitle className="text-lg truncate">{symbol}</CardTitle>
                      </div>
                      <Badge variant="secondary" className="text-xs shrink-0">
                        {positionCount} position{positionCount !== 1 ? 's' : ''}
                      </Badge>
                      {/* Opens the full-screen replay for this symbol's day.
                          stopPropagation keeps the click off the row's
                          expand/collapse handler. */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          replay.open({ symbol });
                        }}
                        title={`Replay ${symbol} on ${selectedDate}`}
                        className="flex items-center gap-1.5 rounded-lg bg-chip px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:bg-hover hover:text-foreground transition-colors shrink-0"
                      >
                        <PlayCircle className="h-3.5 w-3.5" />
                        Replay
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-3 sm:flex sm:items-center sm:gap-6">
                      <div className="text-left sm:text-right">
                        <div className="text-micro sm:text-[11px] uppercase tracking-[0.08em] text-muted-foreground/80">Volume</div>
                        <div className="text-xs sm:text-sm font-semibold font-mono">${totalValue.toFixed(2)}</div>
                      </div>
                      <div className="text-left sm:text-right">
                        <div className="text-micro sm:text-[11px] uppercase tracking-[0.08em] text-muted-foreground/80">Cost</div>
                        <div className="text-xs sm:text-sm font-semibold font-mono">${totalCost.toFixed(2)}</div>
                      </div>
                      <div className="text-left sm:text-right">
                        <div className="text-micro sm:text-[11px] uppercase tracking-[0.08em] text-muted-foreground/80">P&L</div>
                        <div className={cn("text-sm sm:text-lg font-bold font-mono", pnlColor)}>
                          {totalPnL > 0 ? '+' : totalPnL < 0 ? '-' : ''}${Math.abs(totalPnL).toFixed(2)}
                        </div>
                      </div>
                      <div className="text-left sm:text-right">
                        <div className="text-micro sm:text-[11px] uppercase tracking-[0.08em] text-muted-foreground/80">Gain %</div>
                        <div className={cn("text-sm sm:text-lg font-bold font-mono", percentColor)}>
                          {percentageGain > 0 ? '+' : ''}{percentageGain.toFixed(2)}%
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-3 space-y-4">
                    {/* The underlying chart used to live here with every fill
                        drawn on it — 142 executions in a day stacked into an
                        unreadable wall of arrows. The underlying now appears
                        inside the replay player instead, where markers are
                        grouped per bar and revealed over time. What's left here
                        is the per-contract breakdown, each with its own
                        replay. */}

                    <div className="space-y-2 md:mt-4">
                      {contractGroupsOf(positions).map(({ contract, representative, rows }) => {
                        // Open if any round-trip on the contract is still on —
                        // the card spans the whole day, not one row.
                        const isPositionOpen = rows.some(isOpenPosition);
                        const parsedSymbol = positionContract(representative);
                        const isSpread = !!representative.structure;
                        // Aggregate the contract's whole day, not just the row
                        // that happens to carry its chart.
                        const pnl = rows.reduce((sum, r) => sum + calculatePnL(r), 0);
                        const cost = rows.reduce((sum, r) => sum + positionCost(r), 0);
                        const percentGain = cost > 0 ? (pnl / cost) * 100 : 0;
                        const contracts = rows.reduce((sum, r) => sum + Math.abs(r.quantity), 0);
                        const pnlClass = pnl > 0 ? 'text-primary' : pnl < 0 ? 'text-destructive' : '';
                        // The contract's day, with every fill marked. Falls back
                        // to the representative's own window only when no row
                        // carries a usable open timestamp.
                        const chartProps = contractChartPropsFor(rows) ?? chartPropsFor(representative);
                        const collapsible = rows.length > MAX_ROWS_BEFORE_COLLAPSE;
                        const rowsExpanded = expandedContractRows.has(contract);
                        const visibleRows = collapsible && !rowsExpanded ? [] : rows;
                        return (
                          <div
                            key={`timeline-${contract}`}
                            className="space-y-2 overflow-hidden rounded-2xl bg-elevated/40 p-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 flex-1 items-start gap-2">
                                {!isSpread && <button
                                  type="button"
                                  onClick={() => replay.open({ symbol, contract })}
                                  title={`Replay ${parsedSymbol.parsed}`}
                                  aria-label={`Replay ${parsedSymbol.parsed}`}
                                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[rgba(62,215,140,0.12)] text-primary transition-colors hover:bg-[rgba(62,215,140,0.2)]"
                                >
                                  <Play className="h-3.5 w-3.5" />
                                </button>}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 text-sm font-medium">
                                    <span className="truncate">{parsedSymbol.parsed}</span>
                                    {representative.structure && <SpreadBadge view={representative.structure} />}
                                  </div>
                                  <div className="text-meta text-muted-foreground font-mono truncate">
                                    {rows.length} trade{rows.length === 1 ? '' : 's'} · {contracts} contract
                                    {contracts === 1 ? '' : 's'}
                                    {parsedSymbol.parsed !== parsedSymbol.original && ` · ${parsedSymbol.original}`}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right text-xs shrink-0">
                                <div className={cn("font-semibold font-mono", pnlClass)}>
                                  {pnl > 0 ? '+' : pnl < 0 ? '-' : ''}${Math.abs(pnl).toFixed(2)}
                                </div>
                                <div className="text-meta text-muted-foreground font-mono">
                                  {percentGain > 0 ? '+' : ''}{percentGain.toFixed(1)}%
                                </div>
                              </div>
                            </div>
                            {/* This contract's round-trips, beneath the header
                                that summarises them and above the chart that
                                draws them. */}
                            {visibleRows.length > 0 && (
                              <div className="space-y-1">
                                {visibleRows.map((row, rowIdx) =>
                                  renderTradeRow(row, `${contract}-${row.id}-${rowIdx}`),
                                )}
                              </div>
                            )}
                            {collapsible && (
                              <button
                                type="button"
                                onClick={() => toggleContractRows(contract)}
                                aria-expanded={rowsExpanded}
                                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-elevated/60 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
                              >
                                {rowsExpanded ? (
                                  <ChevronUp className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                )}
                                {rowsExpanded ? 'Hide trades' : `Show all ${rows.length} trades`}
                              </button>
                            )}
                            {/* A spread has no one contract to chart — its rows
                                open onto its net facts and legs ("@"). */}
                            {!isSpread && <OptionPriceChart
                              {...chartProps}
                              height={CONTRACT_CHART_HEIGHT}
                              // Stops and targets belong to one round-trip. On a
                              // multi-trade day they'd be forty lines, so they
                              // only draw when the card is a single trade.
                              stopPrice={
                                rows.length === 1 && representative['stop-price']
                                  ? Number(representative['stop-price'])
                                  : null
                              }
                              takeProfitPrice={
                                rows.length === 1 && representative['take-profit-price']
                                  ? Number(representative['take-profit-price'])
                                  : null
                              }
                              isOpen={isPositionOpen}
                            />}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      </>}

      <TradeDetailDialog
        position={detailPosition as TradeRowLike | null}
        onClose={closeDetail}
        onChanged={fetchPositions}
      />

      {replayScope && (
        <TradeReplay
          symbol={replayScope.symbol}
          date={selectedDate}
          // A contract-scoped replay keeps the underlying's candles but narrows
          // the tape to that contract's own fills.
          positions={(groupedPositions[replayScope.symbol] ?? []).filter(
            (p) => !replayScope.contract || p.symbol === replayScope.contract,
          )}
          contractLabel={
            replayScope.contract
              ? parseOptionsSymbol(replayScope.contract, 'Equity Option').parsed
              : undefined
          }
          initialInterval={replay.initialInterval ?? undefined}
          initialAtMinutes={replay.initialAtMinutes ?? undefined}
          onViewChange={replay.onViewChange}
          onClose={replay.close}
        />
      )}
    </div>
  );
});

PositionsTable.displayName = 'PositionsTable';
export default observer(PositionsTable);
