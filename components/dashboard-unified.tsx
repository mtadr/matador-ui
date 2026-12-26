"use client"

import React, { useState, useMemo, useEffect, useContext } from 'react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, isToday, startOfDay, addDays } from 'date-fns';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';
import { Calendar, Eye, EyeOff, ChevronLeft, ChevronRight, Highlighter, Signal, SignalHigh, SignalMedium, SignalLow, Palette, Archive } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FullPageView } from '@/components/full-page-view';
import { DayTradesList } from '@/components/calendar/day-trades-list';
import { GainOnCapitalTile } from '@/components/calendar/gain-on-capital-tile';
import { KPI_CAPTION, KPI_ROW_GRID, KpiScrollRow } from '@/components/kpi-scroll-row';
import type { BuyingPowerUsage } from '@/hooks/useSessionBuyingPowerToday';
import { JournalDot, useJournalDays } from '@/components/calendar/journal-days';
import { DashboardPnlSummary } from '@/components/dashboard-pnl-summary';
import { EconomicCalendar } from '@/components/economic-calendar';
import { EarningsCalendar } from '@/components/earnings-calendar';
import { ResearchUpcomingEvents } from '@/components/research-upcoming-events';
import { TransactionModeToggle } from '@/components/transaction-mode-toggle';
import { getOptionDescription, parseOptionSymbol } from '@/utils/option-utils';
import { formatKpiDollars, formatSignedDollars } from '@/utils/format-utils';
import { AppContext } from '@/contexts/context';
import {
  TradingDataService,
  DateRangeConfig,
  TransactionData,
  DailyTradingResult,
  TradingDataSummary
} from '@/lib/tradingData';
import {
  buildCapitalTimeline,
  capitalForDay,
  peakCapitalOverRange,
  type CapitalTxn,
  type DayCapital,
} from '@/lib/capitalDeployed';
import { getMarketHoliday, type MarketHoliday } from '@/lib/marketHours';
import { classifyPositionEvent, isPositionRow } from '@/lib/transactionLifecycle';
import { pairsInRange } from '@/lib/tradePairs';
import { isMarketOpen } from '@/utils/date-utils';
import { lastSessionOnOrBefore } from '@/lib/trading-session';
import { BigDateHeading } from '@/components/big-date-heading';
import {
  directionSign,
  isShortPosition,
} from '@/lib/positionDirection';
import { toast } from 'sonner';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import { useDashboardMonthData } from '@/hooks/useDashboardMonthData';
import { capitalWindowFor } from '@/lib/dashboardMonthCache';
import dynamic from 'next/dynamic';

// Dynamically import NetLiquidityChart
const NetLiquidityChart = dynamic(() => import('@/components/net-liquidity-chart'), {ssr: false});

/**
 * The ET session the Dashboard opens on: today when the market trades today,
 * else the last trading day (Friday on a weekend, the day before a holiday).
 * Returned the way `calendarMonth` is kept — a Date whose local fields spell
 * the ET day — so the month grid and the header read it the same way.
 */
function sessionAnchorDate(): Date {
  const nowET = toZonedTime(new Date(), 'America/New_York');
  const key = lastSessionOnOrBefore(format(nowET, 'yyyy-MM-dd'));
  return new Date(`${key}T12:00:00`);
}

/** Days covered by a list of inclusive spans. */
const countWindowDays = (spans: DaySpan[]): number =>
  spans.reduce((sum, s) => sum + Math.round((Date.parse(s.end) - Date.parse(s.start)) / 86_400_000) + 1, 0);

/** An inclusive span of calendar day keys ('YYYY-MM-DD'). */
type DaySpan = { start: string; end: string };

/**
 * The day keys a date range covers, by the same rule
 * `generateTradingDataSummary` uses to keep a day: its local midnight must
 * fall inside [startDate, endDate]. Rolling ranges ("Last 7 days") start at
 * the current time of day, so their first calendar day is excluded there and
 * must be excluded here too.
 */
function daySpanOf(range: DateRangeConfig): DaySpan {
  const firstMidnight = startOfDay(range.startDate);
  const first = firstMidnight < range.startDate ? addDays(firstMidnight, 1) : firstMidnight;
  return { start: format(first, 'yyyy-MM-dd'), end: format(range.endDate, 'yyyy-MM-dd') };
}

/**
 * Roll a per-symbol trades map up to a single "round-trips · total trades"
 * summary so the day modal, the range KPI tile, and the MTD modal all show
 * the same number for the same data — they used to disagree because each
 * counted a different thing (FIFO pairs vs sum of close quantities vs sum of
 * both legs).
 *
 * The trades map carries every loaded trade for a symbol (FIFO needs the
 * lookback opens), so only round-trips and legs dated inside `span` count —
 * which makes a range's total the sum of its days' totals.
 */
function summarizeRoundTrips(
  bySymbol: Record<string, { trades: TransactionData[] }>,
  span: DaySpan,
): { closedCount: number; pairCount: number; legCount: number; allClosed: boolean } {
  let pairCount = 0;
  let closedCount = 0;
  let legCount = 0;
  for (const { trades } of Object.values(bySymbol)) {
    const pairs = pairsInRange(trades, span.start, span.end);
    pairCount += pairs.length;
    closedCount += pairs.filter(p => p.closeCost !== undefined).length;
    legCount += trades.filter(t => inDaySpan(t, span)).length;
  }
  const allClosed = closedCount > 0 && closedCount === pairCount;
  return { closedCount, pairCount, legCount, allClosed };
}

/** True when the trade's transaction-date falls inside `span`. */
function inDaySpan(t: TransactionData, span: DaySpan): boolean {
  const d = t['transaction-date']?.slice(0, 10);
  return d !== undefined && d >= span.start && d <= span.end;
}

/**
 * The "Closed Value" tile: the absolute net value of every closing leg dated
 * inside `span`. Like `summarizeRoundTrips`, it must skip the lookback trades
 * the map carries for FIFO, or one day reports two months of closes. Closes
 * are classified the way pairing classifies them; a release (expiration,
 * assignment) has a zero net value and adds nothing.
 */
function closedValueInSpan(
  bySymbol: Record<string, { trades: TransactionData[] }>,
  span: DaySpan,
): number {
  let total = 0;
  for (const { trades } of Object.values(bySymbol)) {
    for (const t of trades) {
      if (!inDaySpan(t, span) || classifyPositionEvent(t)?.role !== 'close') continue;
      total += Math.abs(parseFloat(t['net-value'] || '0'));
    }
  }
  return total;
}

const etTime = (ms: number) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));

function capitalTooltip(c: DayCapital, subject: string): string {
  const parts: string[] = [];
  if (c.isLowerBound) {
    parts.push(
      `At least ${formatKpiDollars(c.peak)} — some positions were opened before the loaded window, so the true peak is higher.`,
    );
  }
  const units = [
    c.peakContracts > 0 ? `${c.peakContracts} contract${c.peakContracts === 1 ? '' : 's'}` : '',
    c.peakShares > 0 ? `${c.peakShares} share${c.peakShares === 1 ? '' : 's'}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  parts.push(
    `${formatKpiDollars(c.peak)} was the most capital deployed at once ${subject}, across ${c.peakPositions} position${c.peakPositions === 1 ? '' : 's'}${units ? ` (${units})` : ''}. ${formatKpiDollars(c.carryIn)} carried in from prior days; ${formatKpiDollars(c.carryOut)} still open at the close.`,
  );
  parts.push(
    'Measured at cost basis — each opening leg reserves its own notional, the same convention the paper ledger uses. This is not the broker\'s margin requirement.',
  );
  if (c.shortOpenNotional > 0) {
    parts.push(
      'Includes short legs at the credit received. Multi-leg spreads count each leg separately, so defined-risk spreads read high and naked shorts read low.',
    );
  }
  return parts.join(' ');
}

/**
 * How much capital was tied up at once, and across how many positions.
 *
 * The tiles beside this one answer "what did this day trade?" — ten $5k
 * positions opened and closed one at a time total the same as ten held
 * simultaneously, but only the second day needed $50k of buying power.
 */
function CapitalStrip({ capital, subject }: { capital?: DayCapital; subject: string }) {
  if (!capital) return null;
  const { peak, peakAtMs, peakPositions, peakContracts, peakShares, isLowerBound, shortOpenNotional } = capital;
  const hasCapital = peak > 0;
  const advisory = shortOpenNotional > 0;
  const units = [
    peakContracts > 0 ? `${peakContracts} contract${peakContracts === 1 ? '' : 's'}` : '',
    peakShares > 0 ? `${peakShares} share${peakShares === 1 ? '' : 's'}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="grid grid-cols-2 gap-3" title={capitalTooltip(capital, subject)}>
      <div className={`${advisory ? 'card-tint-amber' : 'card-tint-purple'} rounded-2xl p-4`}>
        <h4 className={`text-[12.5px] font-semibold ${advisory ? 'text-accent-amber' : 'text-accent-purple'}`}>
          Peak Capital Deployed
        </h4>
        <p className="text-[23px] font-bold font-mono tracking-tight text-foreground mt-1.5">
          {hasCapital ? `${isLowerBound ? '≥ ' : ''}${formatKpiDollars(peak)}` : '—'}
        </p>
        <p className="text-[11.5px] text-[#7b8494] mt-0.5">
          {!hasCapital
            ? 'nothing held'
            : peakAtMs === null
              ? 'held from prior days'
              : `at ${etTime(peakAtMs)} ET`}
          {advisory ? ' · includes short legs' : ''}
        </p>
      </div>
      <div className="card-tint-cyan rounded-2xl p-4">
        <h4 className="text-[12.5px] font-semibold text-accent-cyan">Positions at Peak</h4>
        <p className="text-[23px] font-bold font-mono tracking-tight text-foreground mt-1.5">
          {hasCapital ? peakPositions : '—'}
        </p>
        <p className="text-[11.5px] text-[#7b8494] mt-0.5">
          {hasCapital && units ? units : 'concurrent'}
        </p>
      </div>
    </div>
  );
}

type CalendarDay = {
  date: Date;
  trades: number;
  profit: number;
  winRate: number;
  hasData: boolean;
  isWeekend: boolean;
  isCurrentMonth?: boolean;
  transactions: TransactionData[];
  tradesBySymbol: Record<string, {
    pnl: number;
    trades: TransactionData[];
    win: number;
    loss: number;
    isOpen: boolean;
  }>;
  openCount?: number;
  pnl?: number | null;
  capital?: DayCapital;
};

type DashboardLiquidityData = {
  // `close` = settled net-liq (matches /api/balances and the chart). The
  // dashboard used to read `total-close`, which folds in pending-cash and
  // disagreed with the Current Balance tile whenever a deposit was still
  // settling — making Daily Change report a sub-dollar drift instead of the
  // actual move.
  close: string;
  "total-close": string;
  "pending-cash-close": string;
  time: string;
};

export interface DashboardBalances {
  live?: number | null;
  liveBuyingPower?: number | null;
  paper?: number | null;
  /** Paper accounts summed into `paper` (1 for a single paper account). */
  paperAccounts?: number;
  /** Today's peak / in-use capital for the lens; undefined while loading. */
  buyingPowerUsage?: BuyingPowerUsage;
}

type BalanceTileSpec = {
  title: string;
  value: string;
  subtitle: React.ReactNode;
  cardClass: string;
  titleClass: string;
  opensNetLiq: boolean;
};

/** Always square. The cell is a container, so its chips shrink with it. */
const DAY_CELL_WIDE = '@container aspect-square p-2 text-sm';

const MONTH_NAV_CHIP = 'pointer-events-none absolute inset-0 flex items-center justify-center sm:pointer-events-auto sm:static sm:ml-2 sm:justify-start';
const MONTH_NAV_SPINNER = 'h-10 w-10 rounded-full border-2 border-primary/30 border-t-primary animate-spin sm:h-4 sm:w-4';

const LIVE_BALANCE_TILE = { cardClass: 'card-tint-fuchsia', titleClass: 'text-[#d8a5e8]' };
// Paper is blue everywhere (PAPER badge, Paper lens) — the tile follows.
const PAPER_BALANCE_TILE = { cardClass: 'card-tint-blue', titleClass: 'text-[#9fc6f7]' };

const kpiOrDash = (value: number | null | undefined): string => (value == null ? '—' : formatKpiDollars(value));

function paperBalanceTile(paper: number | null | undefined, paperAccounts: number): BalanceTileSpec {
  const subtitle = paper === null
    ? 'No paper ledger in view'
    : paper === undefined
      ? 'Loading paper ledger…'
      : paperAccounts > 1 ? `Across ${paperAccounts} paper accounts` : 'Simulated ledger balance';
  return { ...PAPER_BALANCE_TILE, title: 'Paper balance', value: kpiOrDash(paper), subtitle, opensNetLiq: paper != null };
}

function liveBalanceTile(live: number | null): BalanceTileSpec {
  return {
    ...LIVE_BALANCE_TILE,
    title: 'Live balance',
    value: kpiOrDash(live),
    subtitle: live === null ? 'Paper account selected' : 'Account value',
    opensNetLiq: live !== null,
  };
}

/** "$452 live · $410k paper" — the paper half in paper blue. */
function BalanceSplit({ live, paper }: { live: number | null; paper: number | null | undefined }) {
  if (paper == null) return <>Total account value</>;
  return (
    <span className="font-mono tabular-nums">
      {live !== null && <>{formatKpiDollars(live)} live · </>}
      <span className="text-accent-blue">{formatKpiDollars(paper)} paper</span>
    </span>
  );
}

function describeBalanceTile(
  mode: 'all' | 'live' | 'paper',
  balances: DashboardBalances | undefined,
  historicalLive: number,
): BalanceTileSpec {
  const live = balances?.live === null ? null : (balances?.live ?? historicalLive);
  const paper = balances?.paper;
  if (mode === 'paper') return paperBalanceTile(paper, balances?.paperAccounts ?? 0);
  if (mode === 'live') return liveBalanceTile(live);
  return {
    ...LIVE_BALANCE_TILE,
    title: 'Current Balance',
    value: kpiOrDash(live ?? paper),
    subtitle: <BalanceSplit live={live} paper={paper} />,
    opensNetLiq: live !== null || paper != null,
  };
}

type BuyingPowerTileSpec = { value: React.ReactNode; subtitle: React.ReactNode };

function freeBuyingPower(mode: 'all' | 'live' | 'paper', balances: DashboardBalances | undefined): number | null | undefined {
  const live = balances?.liveBuyingPower;
  const paper = balances?.paper;
  if (mode === 'paper') return paper;
  if (mode === 'live') return live;
  if (live === undefined && paper === undefined) return undefined;
  if (live == null && paper == null) return null;
  return (live ?? 0) + (paper ?? 0);
}

function describeBuyingPowerTile(
  mode: 'all' | 'live' | 'paper',
  balances: DashboardBalances | undefined,
): BuyingPowerTileSpec {
  const free = freeBuyingPower(mode, balances);
  const usage = balances?.buyingPowerUsage;
  if (free == null) {
    const why = free === undefined ? 'Loading buying power…' : mode === 'paper' ? 'No paper ledger in view' : 'Paper account selected';
    return { value: kpiOrDash(free), subtitle: why };
  }
  if (!usage) return { value: kpiOrDash(free), subtitle: 'Free to trade now' };
  const used = `${usage.isLowerBound ? '≥' : ''}${formatKpiDollars(usage.peak)}`;
  return {
    value: (
      <>
        {used}
        <span className="text-xs font-semibold text-[#7b8494]">{' /\u00a0'}{formatKpiDollars(free + usage.inUse)}</span>
      </>
    ),
    subtitle: `Peak today · ${formatKpiDollars(free)} free`,
  };
}

interface UnifiedDashboardProps {
  transactions: TransactionData[];
  liquidity: DashboardLiquidityData[];
  transactionMode: 'all' | 'live' | 'paper';
  onTransactionModeChange: (mode: 'all' | 'live' | 'paper') => void;
  // What the balance tile may show for the active lens (see
  // DashboardBalances). The live side overrides the historical-close KPI
  // value — useful for first-run users whose liquidity history is empty or
  // whose latest close is stale.
  balances?: DashboardBalances;
  // Lets the parent tell us "we're still fetching"; otherwise an empty
  // transactions array gets read as "loading" forever for first-run users.
  isLoading?: boolean;
  syncPending?: DaySpan[];
}

export function UnifiedDashboard({ transactions, liquidity, transactionMode, onTransactionModeChange, balances, isLoading, syncPending }: UnifiedDashboardProps) {
  // Get context for account management
  const context = useContext(AppContext);

  // Unified date range state
  const [dateRange, setDateRange] = useState<DateRangeConfig>(() =>
    TradingDataService.createDateRange('mtd')
  );

  // Calendar month navigation state. Opens on the month of the last session,
  // not of today: on the first weekend of a month that is the month before,
  // whose calendar has the data.
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => sessionAnchorDate());

  // Calendar month navigation state — declared early because the month
  // fetch below is skipped for the current month.
  const isViewingCurrentMonth = useMemo(() => {
    const nowUTC = new Date();
    const nowEST = toZonedTime(nowUTC, 'America/New_York');
    return format(calendarMonth, 'yyyy-MM') === format(nowEST, 'yyyy-MM');
  }, [calendarMonth]);

  // Range-specific transactions are derived from the parent-loaded `transactions`
  // prop (layout fetches the last 90 days, mode=all). Using a single source
  // of truth here is critical: the bottom-row KPIs and the calendar must
  // agree when their windows overlap (e.g. for a new account whose only data is
  // in the current month, YTD must equal "This Month"). A separate fetch with
  // its own pagination/cache state can drift, so we filter the prop instead.
  // (isLoadingRangeData is defined below, next to the effective-range logic.)
  //
  // Exception: YTD reaches beyond the 90-day prop window, so it's fetched
  // lazily the first time the user selects that range.
  const [ytdTransactions, setYtdTransactions] = useState<TransactionData[] | null>(null);
  const [isLoadingYtdData, setIsLoadingYtdData] = useState(false);

  const [openPositionsKPI, setOpenPositionsKPI] = useState<{ count: number; unrealizedPnL: number }>({ count: 0, unrealizedPnL: 0 });
  const [isLoadingOpenPositions, setIsLoadingOpenPositions] = useState(false);

  // Modal and UI states
  const [modalDay, setModalDay] = useState<CalendarDay | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [showWidgets, setShowWidgets] = useState(true);
  const [showProfitModal, setShowProfitModal] = useState(false);
  const [showLossModal, setShowLossModal] = useState(false);
  const [showTradesByDateModal, setShowTradesByDateModal] = useState(false);
  const [showTodayTransactionsModal, setShowTodayTransactionsModal] = useState(false);
  const [showNetLiqModal, setShowNetLiqModal] = useState(false);
  const setTransactionMode = onTransactionModeChange;
  const [marketHolidays, setMarketHolidays] = useState<MarketHoliday[]>([]);

  // Journal note state
  const [journalNotes, setJournalNotes] = useState<any[]>([]);
  const [newJournalNote, setNewJournalNote] = useState<string>('');
  const [newJournalImpact, setNewJournalImpact] = useState<1 | 2 | 3 | 4>(2);
  const [newJournalColor, setNewJournalColor] = useState<string>('lime-300');
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [isSavingJournal, setIsSavingJournal] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showImpactPicker, setShowImpactPicker] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);

  // Available highlight colors from shadcn palette
  const highlightColors = [
    { name: 'Lime', values: ['lime-200', 'lime-300', 'lime-400', 'lime-500'] },
    { name: 'Green', values: ['green-200', 'green-300', 'green-400', 'green-500'] },
    { name: 'Emerald', values: ['emerald-200', 'emerald-300', 'emerald-400', 'emerald-500'] },
    { name: 'Teal', values: ['teal-200', 'teal-300', 'teal-400', 'teal-500'] },
    { name: 'Cyan', values: ['cyan-200', 'cyan-300', 'cyan-400', 'cyan-500'] },
    { name: 'Sky', values: ['sky-200', 'sky-300', 'sky-400', 'sky-500'] },
    { name: 'Blue', values: ['blue-200', 'blue-300', 'blue-400', 'blue-500'] },
    { name: 'Indigo', values: ['indigo-200', 'indigo-300', 'indigo-400', 'indigo-500'] },
    { name: 'Violet', values: ['violet-200', 'violet-300', 'violet-400', 'violet-500'] },
    { name: 'Purple', values: ['purple-200', 'purple-300', 'purple-400', 'purple-500'] },
    { name: 'Fuchsia', values: ['fuchsia-200', 'fuchsia-300', 'fuchsia-400', 'fuchsia-500'] },
    { name: 'Pink', values: ['pink-200', 'pink-300', 'pink-400', 'pink-500'] },
    { name: 'Rose', values: ['rose-200', 'rose-300', 'rose-400', 'rose-500'] },
    { name: 'Red', values: ['red-200', 'red-300', 'red-400', 'red-500'] },
    { name: 'Orange', values: ['orange-200', 'orange-300', 'orange-400', 'orange-500'] },
    { name: 'Amber', values: ['amber-200', 'amber-300', 'amber-400', 'amber-500'] },
    { name: 'Yellow', values: ['yellow-200', 'yellow-300', 'yellow-400', 'yellow-500'] },
  ];

  // Calendar navigation functions. Navigating months snaps the range picker
  // back to M so every range-scoped KPI follows the month being viewed.
  const navigateMonth = (direction: number) => {
    setCalendarMonth(prevMonth => {
      const newMonth = new Date(prevMonth);
      newMonth.setMonth(prevMonth.getMonth() + direction);
      return newMonth;
    });
    setDateRange(TradingDataService.createDateRange('mtd'));
  };

  const navigateToPreviousMonth = () => navigateMonth(-1);
  const navigateToNextMonth = () => navigateMonth(1);
  const navigateToCurrentMonth = () => {
    setCalendarMonth(sessionAnchorDate());
    setDateRange(TradingDataService.createDateRange('mtd'));
  };

  // Every read below is bound to the component's lifetime: leaving the
  // dashboard aborts them so the next route's requests aren't queued behind
  // this page's (slow) transaction pulls.
  const { abortableFetch } = useAbortableFetch();

  // Fetch market holidays on component mount
  useEffect(() => {
    async function fetchMarketHolidays() {
      try {
        const response = await abortableFetch('/api/market-hours');
        if (response.ok) {
          const data = await response.json();
          setMarketHolidays(data.holidays || []);
        }
      } catch (error) {
        if (isAbortError(error)) return;
        console.error('Error fetching market holidays:', error);
      }
    }
    fetchMarketHolidays();
  }, [abortableFetch]);

  useEffect(() => {
    async function fetchJournalNotes() {
      if (!modalDay) return;
      const tradeDate = format(modalDay.date, 'yyyy-MM-dd');
      try {
        const response = await abortableFetch(`/api/trading-journal?date=${tradeDate}`, {
          key: 'journal-notes',
        });
        if (response.ok) {
          const data = await response.json();
          setJournalNotes(Array.isArray(data) ? data : []);
        }
      } catch (error) {
        if (isAbortError(error)) return;
        console.error('Error fetching journal notes:', error);
      }
    }

    if (modalDay) {
      fetchJournalNotes();
      setIsAddingNote(false);
      setNewJournalNote('');
      setNewJournalImpact(2);
      setNewJournalColor('lime-300');
      setEditingNoteId(null);
    }
  }, [modalDay, context.selectedAccountIndex, abortableFetch]);

  const journalDays = useJournalDays(journalNotes, context.selectedAccountIndex);

  const addJournalNote = async () => {
    if (!modalDay || !newJournalNote.trim()) return;

    const tradeDate = format(modalDay.date, 'yyyy-MM-dd');

    setIsSavingJournal(true);
    try {
      const response = await fetch('/api/trading-journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trade_date: tradeDate,
          notes: newJournalNote,
          impact_level: newJournalImpact,
          highlight_color: newJournalColor
        })
      });

      if (response.ok) {
        const newEntry = await response.json();
        setJournalNotes([newEntry, ...journalNotes]);
        setIsAddingNote(false);
        setNewJournalNote('');
        setNewJournalImpact(2);
        setNewJournalColor('lime-300');
      }
    } catch (error) {
      console.error('Error adding journal note:', error);
    } finally {
      setIsSavingJournal(false);
    }
  };

  // Update existing journal note
  const updateJournalNote = async (id: number, updates: any) => {
    setIsSavingJournal(true);
    try {
      const response = await fetch('/api/trading-journal', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...updates })
      });

      if (response.ok) {
        const updatedEntry = await response.json();
        setJournalNotes(journalNotes.map(note => note.id === id ? updatedEntry : note));
        setEditingNoteId(null);
      }
    } catch (error) {
      console.error('Error updating journal note:', error);
    } finally {
      setIsSavingJournal(false);
    }
  };

  // Archive journal note
  const archiveJournalNote = async (id: number) => {
    try {
      const response = await fetch('/api/trading-journal', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, archived: true })
      });

      if (response.ok) {
        setJournalNotes(journalNotes.filter(note => note.id !== id));
      }
    } catch (error) {
      console.error('Error archiving journal note:', error);
    }
  };

  const {
    rows: fetchedMonthTransactions,
    isFetching: isFetchingMonthData,
    syncingWindows: fetchedSyncingWindows,
  } = useDashboardMonthData({
    month: calendarMonth,
    enabled: !isViewingCurrentMonth,
    isLoggedIn: context.isLoggedIn,
    mode: transactionMode,
    isAllAccounts: context.isAllAccounts,
    accountNumbers: context.accountNumbers,
    selectedAccountIndex: context.selectedAccountIndex,
    fallback: transactions,
  });

  // Drop the previous account's data the instant the user switches accounts
  // (or toggles the All-Accounts aggregate), otherwise the KPIs keep
  // rendering stale figures until the new fetch returns. The month cache
  // needs no reset: its key names the account scope.
  useEffect(() => {
    setOpenPositionsKPI({ count: 0, unrealizedPnL: 0 });
    setYtdTransactions(null);
  }, [context.selectedAccountIndex, context.isAllAccounts]);

  // Lazy YTD fetch: the parent only loads the last 90 days, so the first
  // time the YTD range is selected (per account view) we fetch Jan 1 → now,
  // mode=all — the same client-side mode filter used for the prop applies.
  useEffect(() => {
    if (dateRange.type !== 'ytd' || ytdTransactions || isLoadingYtdData) return;
    if (!context.isLoggedIn) return;
    let cancelled = false;
    async function fetchYtdTransactions() {
      setIsLoadingYtdData(true);
      try {
        const now = new Date();
        const startAt = `${now.getFullYear()}-01-01T00:00:00Z`;
        // Tomorrow UTC end-of-day, same convention as the layout fetch.
        const endAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 23, 59, 59)).toISOString();
        const url = `/api/transactions?start-at=${encodeURIComponent(startAt)}&end-at=${encodeURIComponent(endAt)}&per-page=2000&mode=all&view=dashboard`;
        const res = await abortableFetch(url, { key: 'ytd-transactions' }).then(r => r.json());
        const items = res?.data?.items || res || [];
        if (!cancelled) setYtdTransactions(Array.isArray(items) ? items : transactions);
      } catch (error) {
        if (isAbortError(error)) return;
        console.error('Error fetching YTD transactions:', error);
        // Fall back to the 90-day prop data so the range isn't stuck loading.
        if (!cancelled) setYtdTransactions(transactions);
      } finally {
        if (!cancelled) setIsLoadingYtdData(false);
      }
    }
    fetchYtdTransactions();
    return () => { cancelled = true; };
  }, [dateRange.type, ytdTransactions, isLoadingYtdData, context.isLoggedIn, transactions, abortableFetch]);

  useEffect(() => {
    if (!context.isLoggedIn) return;
    let cancelled = false;
    async function fetchOpenPositions() {
      setIsLoadingOpenPositions(true);
      try {
        const params = new URLSearchParams();
        if (transactionMode === 'live') params.append('is_live', 'true');
        else if (transactionMode === 'paper') params.append('is_live', 'false');
        params.append('onlyOpen', 'true');
        params.append('view', 'dashboard');
        const url = `/api/positions?${params.toString()}`;
        const res = await abortableFetch(url, { key: 'open-positions-kpi' });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        const list = Array.isArray(data?.positions) ? data.positions : [];
        const openPositions = list.filter((p: any) => !p?.['is-closed-round-trip'] && Number(p?.quantity ?? 0) !== 0);
        let unrealized = 0;
        for (const p of openPositions) {
          const direction = directionSign(isShortPosition(p));
          const qty = Math.abs(Number(p.quantity ?? 0));
          const openPrice = Number(p['average-open-price'] ?? 0);
          const mark = Number(p['close-price'] ?? 0);
          const mult = Number(p.multiplier ?? 1);
          if (!qty || !mark) continue;
          unrealized += direction * (mark - openPrice) * qty * mult;
        }
        setOpenPositionsKPI({ count: openPositions.length, unrealizedPnL: unrealized });
      } catch (err) {
        if (isAbortError(err)) return;
        console.error('Error fetching open positions for KPI:', err);
      } finally {
        if (!cancelled) setIsLoadingOpenPositions(false);
      }
    }
    fetchOpenPositions();
    return () => { cancelled = true; };
  }, [context.isLoggedIn, context.selectedAccountIndex, transactionMode, abortableFetch]);

  // Range data derives from the `transactions` prop (last 90 days), filtered
  // by the active mode (parent loads them as mode=all so the same dataset can
  // serve every mode). YTD swaps to the lazily-fetched dataset once loaded —
  // until then the 90-day window shows with the range spinner active.
  const rangeSourceTransactions = dateRange.type === 'ytd' && ytdTransactions ? ytdTransactions : transactions;
  const rangeTransactions = useMemo<TransactionData[]>(() => {
    if (!rangeSourceTransactions.length) return [];
    if (transactionMode === 'all') return rangeSourceTransactions;
    return rangeSourceTransactions.filter((t: any) => t?.mode === transactionMode);
  }, [rangeSourceTransactions, transactionMode]);

  const propByMode = useMemo<TransactionData[]>(() => {
    if (transactionMode === 'all') return transactions;
    return transactions.filter((t: any) => t?.mode === transactionMode);
  }, [transactions, transactionMode]);
  const monthTransactions = isViewingCurrentMonth ? propByMode : fetchedMonthTransactions;
  const isLoadingMonthData = isViewingCurrentMonth ? isLoading === true : isFetchingMonthData;
  const syncingWindows = isViewingCurrentMonth ? (syncPending ?? []) : fetchedSyncingWindows;

  // The M range follows the viewed calendar month: month-to-date on the
  // current month (unchanged), the full viewed month after navigating. On a
  // non-current month the KPI data source also swaps to the month fetch —
  // the `transactions` prop only covers the last 90 days, and the calendar
  // grid and the KPIs must agree on the same dataset.
  // monthTransactions carry the 2-month FIFO lookback; results are filtered
  // to the month window below, same pattern as tradingDataSummary.
  const isMonthRangeOnPastMonth = dateRange.type === 'mtd' && !isViewingCurrentMonth;

  const effectiveDateRange = useMemo<DateRangeConfig>(() => {
    if (!isMonthRangeOnPastMonth) return dateRange;
    return {
      type: 'custom',
      startDate: startOfMonth(calendarMonth),
      endDate: endOfMonth(calendarMonth),
      customStart: startOfMonth(calendarMonth),
      customEnd: endOfMonth(calendarMonth),
    };
  }, [dateRange, isMonthRangeOnPastMonth, calendarMonth]);

  const effectiveRangeTransactions = isMonthRangeOnPastMonth ? monthTransactions : rangeTransactions;
  const isLoadingRangeData =
    (isLoading ?? !transactions.length) ||
    (isMonthRangeOnPastMonth && isLoadingMonthData) ||
    (dateRange.type === 'ytd' && isLoadingYtdData);

  // Generate unified trading data using the service
  const tradingDataSummary: TradingDataSummary = useMemo(() => {
    if (!monthTransactions.length) {
      return {
        dailyResults: {},
        openTrades: [],
        totalPnL: 0,
        totalTrades: 0,
        totalWins: 0,
        totalLosses: 0,
        winRate: 0,
        tradingDays: 0,
        avgPnLPerTrade: 0,
        largestWin: 0,
        largestLoss: 0,
        profitableDays: 0,
        unprofitableDays: 0,
      };
    }

    // Create a date range specific to the calendar month being viewed
    // This ensures win rate and other stats are calculated correctly for historical months
    const monthDateRange: DateRangeConfig = {
      type: 'custom',
      startDate: startOfMonth(calendarMonth),
      endDate: endOfMonth(calendarMonth),
      customStart: startOfMonth(calendarMonth),
      customEnd: endOfMonth(calendarMonth),
    };

    return TradingDataService.generateTradingDataSummary(monthTransactions, monthDateRange);
  }, [monthTransactions, calendarMonth]);

  // Peak capital deployed per ET day. Replayed over the WHOLE fetched window
  // rather than the viewed month, because a position opened in the lookback
  // months is still tying up capital on the days being rendered. Keyed
  // independently of dailyResults, which only has entries for days that closed
  // something — a day that only opened positions, or only held them, has no
  // dailyResults row but very much has capital deployed.
  // The window must mirror the month fetch's (both use capitalWindowFor).
  const capitalTimeline = useMemo(() => {
    const { start, end } = capitalWindowFor(calendarMonth);
    return buildCapitalTimeline(
      monthTransactions as CapitalTxn[],
      format(start, 'yyyy-MM-dd'),
      format(end, 'yyyy-MM-dd'),
    );
  }, [monthTransactions, calendarMonth]);

  // Null whenever the selected range reaches outside the replayed window, so
  // the range modal shows nothing rather than a peak measured over part of it.
  const rangePeakCapital = useMemo(
    () =>
      peakCapitalOverRange(
        capitalTimeline,
        format(effectiveDateRange.startDate, 'yyyy-MM-dd'),
        format(effectiveDateRange.endDate, 'yyyy-MM-dd'),
      ),
    [capitalTimeline, effectiveDateRange],
  );

  // Range-scoped summary drives the bottom KPIs and their drill-down modals.
  // FIFO matching uses the effective source (which includes lookback data),
  // while results are filtered to the effective range — same pattern as monthly.
  const rangeSummary: TradingDataSummary = useMemo(() => {
    if (!effectiveRangeTransactions.length) {
      return {
        dailyResults: {},
        openTrades: [],
        totalPnL: 0,
        totalTrades: 0,
        totalWins: 0,
        totalLosses: 0,
        winRate: 0,
        tradingDays: 0,
        avgPnLPerTrade: 0,
        largestWin: 0,
        largestLoss: 0,
        profitableDays: 0,
        unprofitableDays: 0,
      };
    }
    return TradingDataService.generateTradingDataSummary(effectiveRangeTransactions, effectiveDateRange);
  }, [effectiveRangeTransactions, effectiveDateRange]);

  // Round-trip stats over the same range as the bottom KPIs and the MTD
  // modal, so the "Total Trades" KPI matches the FIFO round-trip count those
  // views show (instead of summing close-side contract quantities, which
  // didn't line up with either).
  const rangeRoundTripStats = useMemo(() => {
    const bySymbol: Record<string, { trades: TransactionData[] }> = {};
    // One persistent dedup Set per symbol — rebuilding it from the
    // accumulated trades on every day iteration was quadratic in active
    // symbols' trade counts.
    const seenBySymbol: Record<string, Set<number>> = {};
    for (const dayResult of Object.values(rangeSummary.dailyResults)) {
      for (const [symbol, data] of Object.entries(dayResult.tradesBySymbol)) {
        if (!bySymbol[symbol]) {
          bySymbol[symbol] = { trades: [] };
          seenBySymbol[symbol] = new Set();
        }
        const seen = seenBySymbol[symbol];
        for (const t of data.trades) {
          if (!seen.has(t.id)) {
            bySymbol[symbol].trades.push(t);
            seen.add(t.id);
          }
        }
      }
    }
    return summarizeRoundTrips(bySymbol, daySpanOf(effectiveDateRange));
  }, [rangeSummary, effectiveDateRange]);

  // Friendly label for the picker-selected range, used in KPI subtitles.
  const rangeLabel = useMemo(() => {
    if (isMonthRangeOnPastMonth) return format(calendarMonth, 'MMMM yyyy');
    switch (dateRange.type) {
      case 'today': return 'Today';
      case 'yesterday': return 'Yesterday';
      case '7-days': return 'Last 7 days';
      case '14-days': return 'Last 14 days';
      case '30-days': return 'Last 30 days';
      case '60-days': return 'Last 60 days';
      case '90-days': return 'Last 90 days';
      case '120-days': return 'Last 120 days';
      case 'mtd': return 'Month to date';
      case 'ytd': return 'YTD';
      case 'custom': return `${format(dateRange.startDate, 'MMM d')} – ${format(dateRange.endDate, 'MMM d')}`;
      default: return '';
    }
  }, [dateRange, isMonthRangeOnPastMonth, calendarMonth]);

  // Get today's actual data
  const todayData = useMemo(() => {
    if (!transactions.length) {
      return { todayTrades: 0, todayPnL: 0, todayTransactions: [] };
    }
    return TradingDataService.getTodayData(transactions);
  }, [transactions]);

  // Liquidity calculations
  const liquidityMetrics = useMemo(() => {
    if (!liquidity.length) {
      return {
        currentBalance: 0,
        previousBalance: 0,
        balanceChange: 0,
        balanceChangePercent: "0.00"
      };
    }

    // Group liquidity data by day and get the latest entry for each day
    const dailyBalances = liquidity.reduce((acc, item) => {
      const date = item.time.split(" ")[0]; // Extract date part (YYYY-MM-DD)
      const time = item.time.split(" ")[1]; // Extract time part

      if (!acc[date] || time > acc[date].time.split(" ")[1]) {
        acc[date] = item;
      }
      return acc;
    }, {} as Record<string, DashboardLiquidityData>);

    const sortedDates = Object.keys(dailyBalances).sort();
    const currentBalance = parseFloat(dailyBalances[sortedDates[sortedDates.length - 1]]?.close || "0");
    const previousBalance = parseFloat(dailyBalances[sortedDates[sortedDates.length - 2]]?.close || currentBalance.toString());

    const balanceChange = currentBalance - previousBalance;
    const balanceChangePercent = previousBalance !== 0 ? ((balanceChange / previousBalance) * 100).toFixed(2) : "0.00";

    return {
      currentBalance,
      previousBalance,
      balanceChange,
      balanceChangePercent
    };
  }, [liquidity]);

  // Calculate transaction volume for today
  const transactionVolume = useMemo(() => {
    return todayData.todayTransactions.reduce((total, tx) => {
      const netValue = parseFloat(tx["net-value"] || "0");
      return total + Math.abs(netValue);
    }, 0);
  }, [todayData.todayTransactions]);

  // Helper function to check if a date is today in EST timezone (NYC trading time)
  const isTodayEST = (date: Date) => {
    const nowUTC = new Date();
    const nowEST = toZonedTime(nowUTC, 'America/New_York');
    const dateEST = toZonedTime(date, 'America/New_York');

    return format(nowEST, 'yyyy-MM-dd') === format(dateEST, 'yyyy-MM-dd');
  };

  // Calendar data generation
  const calendarData = useMemo(() => {
    // Use selected calendar month instead of current month
    const firstDay = startOfMonth(calendarMonth);
    const lastDay = endOfMonth(calendarMonth);

    // Generate proper calendar grid starting from first Sunday before the month
    // This ensures proper week layout where each row represents a week
    const startCalendar = new Date(firstDay);
    startCalendar.setDate(firstDay.getDate() - firstDay.getDay()); // Go back to Sunday

    const endCalendar = new Date(lastDay);
    endCalendar.setDate(lastDay.getDate() + (6 - lastDay.getDay())); // Go forward to Saturday

    const allDays = eachDayOfInterval({ start: startCalendar, end: endCalendar });

    const txByDate = monthTransactions.reduce((acc, tx) => {
      const dateStr = tx["transaction-date"];
      if (dateStr && !acc[dateStr]) acc[dateStr] = [];
      if (dateStr) acc[dateStr].push(tx);
      return acc;
    }, {} as Record<string, TransactionData[]>);

    return allDays.map(day => {
      const dateStr = format(day, 'yyyy-MM-dd');
      // Check if day is within the calendar month being viewed
      const isCurrentMonth = day >= firstDay && day <= lastDay;

      const result = tradingDataSummary.dailyResults[dateStr];
      const trades = txByDate[dateStr] || [];

      // Filter out incomplete trades that might cause display issues.
      // `action` is deliberately not required: an Assignment row carries none,
      // and dropping it would hide the leg that actually closed the position.
      const validTrades = trades.filter(trade =>
        trade.symbol &&
        trade.quantity &&
        trade["net-value"] !== undefined &&
        isPositionRow(trade)
      );

      // Use the enhanced tradesBySymbol from the trading data summary if available,
      // otherwise fall back to grouping just the day's trades
      const tradesBySymbol = result?.tradesBySymbol || TradingDataService.groupTradesBySymbol(validTrades);

      // If day is outside the calendar month, show it as empty/grayed out
      if (!isCurrentMonth) {
        return {
          date: day,
          trades: 0,
          profit: 0,
          winRate: -1,
          hasData: false,
          isWeekend: false,
          isCurrentMonth: isCurrentMonth, // Gray out days outside current month
          transactions: [],
          tradesBySymbol: {},
        } as CalendarDay;
      }

      // Count unique symbols that were opened on this day and are still open
      // Group by symbol to show "1 open position" instead of "9 open contracts"
      const openSymbolsOnThisDay = new Set();

      tradingDataSummary.openTrades.forEach(openTrade => {
        if (openTrade.date === dateStr) {
          openSymbolsOnThisDay.add(openTrade.symbol);
        }
      });

      const openCountValue = openSymbolsOnThisDay.size;
      const openCount = openCountValue > 0 ? openCountValue : undefined;

      let winRate = 0;
      let hasClosedTrades = false;
      if (result && (result.wins + result.losses) > 0) {
        winRate = Math.round((result.wins / (result.wins + result.losses)) * 100);
        hasClosedTrades = true;
      }

      const profit = result ? result.pnl : 0;
      const totalTrades = validTrades.length;

      // Determine if we should show data - show if there are valid trades or results
      const hasValidData = !!result || totalTrades > 0;

      return {
        date: day,
        isWeekend: false,
        isCurrentMonth: true, // All days in the range are highlighted
        pnl: result ? result.pnl : null,
        trades: result ? result.trades : totalTrades,
        winRate: hasClosedTrades ? winRate : -1, // -1 indicates no closed trades (open-only / no data)
        openCount,
        hasData: hasValidData,
        transactions: validTrades,
        tradesBySymbol,
        profit,
        capital: capitalForDay(capitalTimeline, dateStr) ?? undefined,
      } as CalendarDay;
    });
  }, [tradingDataSummary, monthTransactions, calendarMonth, capitalTimeline]);

  const anchorDateKey = useMemo(() => {
    const sessionKey = format(sessionAnchorDate(), 'yyyy-MM-dd');
    const inMonth = calendarData.filter((d) => d.isCurrentMonth);
    const sessionCell = inMonth.find((d) => format(d.date, 'yyyy-MM-dd') === sessionKey);
    if (!sessionCell || sessionCell.hasData) return sessionKey;
    const latestWithData = inMonth
      .map((d) => format(d.date, 'yyyy-MM-dd'))
      .filter((key) => key < sessionKey && inMonth.some((d) => d.hasData && format(d.date, 'yyyy-MM-dd') === key))
      .sort()
      .pop();
    return latestWithData ?? sessionKey;
  }, [calendarData]);
  const isAnchorDay = (date: Date) => format(date, 'yyyy-MM-dd') === anchorDateKey;
  const headerDateKey =
    format(calendarMonth, 'yyyy-MM') === anchorDateKey.slice(0, 7)
      ? anchorDateKey
      : format(calendarMonth, 'yyyy-MM-dd');

  // Get month-specific transaction data for KPIs
  // Range-scoped KPI data for the top tiles ("Transactions" and "Volume").
  // Both follow the date range picker so labels and values stay consistent
  // with the bottom-row range KPIs. Daily Change is intentionally left alone
  // — it remains a today-vs-yesterday pulse from net-liquidity history.
  const rangeKPIData = useMemo(() => {
    const inRange = effectiveRangeTransactions.filter(t => {
      const dateStr = t["transaction-date"];
      if (!dateStr) return false;
      const d = new Date(dateStr.slice(0, 10) + 'T00:00:00');
      return d >= effectiveDateRange.startDate && d <= effectiveDateRange.endDate;
    });
    // Lifecycle rows count as transactions: a day where 100 contracts expired
    // shows real P&L, so reporting "0 transactions" for it reads as a bug.
    const trades = inRange.filter(t => isPositionRow(t));
    let openedVolume = 0;
    let closedVolume = 0;
    for (const tx of inRange) {
      const action = tx.action?.toLowerCase() ?? "";
      const abs = Math.abs(parseFloat(tx["net-value"] || "0"));
      if (action.includes("to open")) openedVolume += abs;
      else if (action.includes("to close")) closedVolume += abs;
    }
    return {
      transactions: trades,
      transactionCount: trades.length,
      volume: openedVolume + closedVolume,
      openedVolume,
      closedVolume,
    };
  }, [effectiveRangeTransactions, effectiveDateRange]);

  const isDaySyncing = (day: CalendarDay) => {
    if (!syncingWindows.length) return false;
    const iso = format(day.date, 'yyyy-MM-dd');
    return syncingWindows.some(w => iso >= w.start && iso <= w.end);
  };
  // On a navigated month the parent's sync still feeds the range KPIs, so
  // the chip shows for either.
  const isSyncing = syncingWindows.length > 0 || (syncPending?.length ?? 0) > 0;
  const syncingDays = countWindowDays(syncingWindows);
  const onlyTodayPending =
    syncingWindows.length === 1 && syncingWindows[0].start === syncingWindows[0].end && isTodayEST(new Date(syncingWindows[0].start + 'T12:00:00Z'));
  const syncingLabel = onlyTodayPending ? 'Syncing today…' : syncingDays > 0 ? `Syncing ${syncingDays} day${syncingDays === 1 ? '' : 's'}…` : 'Syncing…';

  // Borderless day cells: the anchor session = subtle purple tint, days in
  // the viewed month = elevated tone, out-of-month days = transparent.
  const getDayBoxClasses = (day: CalendarDay) => {
    if (isAnchorDay(day.date)) {
      return "bg-[rgba(192,132,252,0.10)]";
    }
    if (day.isCurrentMonth) {
      return "bg-elevated";
    }
    return "bg-transparent";
  };

  const getLabelClasses = (pnl: number) => {
    return pnl >= 0
      ? "bg-[rgba(62,215,140,0.9)] text-[#0a231a] px-0.5 sm:px-1 @min-[100px]:px-3 py-0.5 @min-[100px]:py-1 rounded-[9px] text-meta sm:text-[12.5px] font-bold font-mono"
      : "bg-[rgba(244,63,94,0.9)] text-white px-0.5 sm:px-1 @min-[100px]:px-3 py-0.5 @min-[100px]:py-1 rounded-[9px] text-meta sm:text-[12.5px] font-bold font-mono";
  };

  const getWinRateLabelClasses = (pnl: number) => {
    return pnl >= 0
      ? "bg-[rgba(62,215,140,0.14)] text-primary px-0.5 sm:px-1 @min-[100px]:px-2 py-0.5 rounded-[7px] text-meta font-semibold font-mono"
      : "bg-[rgba(244,63,94,0.14)] text-destructive px-0.5 sm:px-1 @min-[100px]:px-2 py-0.5 rounded-[7px] text-meta font-semibold font-mono";
  };

  // Responsive mobile detection
  const [isMobile, setIsMobile] = React.useState(false);
  React.useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 640);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  const balanceTile = describeBalanceTile(transactionMode, balances, liquidityMetrics.currentBalance);
  const buyingPowerTile = describeBuyingPowerTile(transactionMode, balances);

  return (
    <div
      className="space-y-4"
      style={isMobile ? { paddingBottom: 'calc(5rem + env(safe-area-inset-bottom))' } : undefined}
    >
      {/* Unified Header with Big Title and Date Picker */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <BigDateHeading dateKey={headerDateKey} />

          {/* Month Navigation Controls */}
          <div className="relative flex shrink-0 items-center gap-2">
            <button
              className="flex items-center justify-center w-10 h-10 rounded-full bg-hover text-muted-foreground hover:bg-[#262837] hover:text-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={navigateToPreviousMonth}
              disabled={isLoadingMonthData}
              type="button"
              title="Previous Month" aria-label="Previous Month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <button
              className="flex items-center justify-center w-10 h-10 rounded-full bg-hover text-muted-foreground hover:bg-[#262837] hover:text-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={navigateToCurrentMonth}
              disabled={isLoadingMonthData}
              type="button"
              title="Current Month" aria-label="Current Month"
            >
              <Calendar className="h-4 w-4" />
            </button>

            <button
              className="flex items-center justify-center w-10 h-10 rounded-full bg-hover text-muted-foreground hover:bg-[#262837] hover:text-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={navigateToNextMonth}
              disabled={isLoadingMonthData}
              type="button"
              title="Next Month" aria-label="Next Month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            {isLoadingMonthData ? (
              <div className={MONTH_NAV_CHIP}>
                <div role="img" aria-label="Loading" className={MONTH_NAV_SPINNER}></div>
                <span aria-hidden="true" className="hidden text-xs text-muted-foreground ml-2 sm:inline">Loading...</span>
              </div>
            ) : isSyncing ? (
              <div className={MONTH_NAV_CHIP} title="Newer days are still loading.">
                <div role="img" aria-label={syncingLabel} className={MONTH_NAV_SPINNER}></div>
                <span aria-hidden="true" className="hidden text-xs text-muted-foreground ml-2 sm:inline">{syncingLabel}</span>
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap sm:gap-4">
          {/* Date Range Switcher — drives every range-scoped KPI on the page.
            Same segmented-control pattern as All/Live/Paper for consistency. */}
          <div className="flex items-center gap-1 sm:gap-2">
            {/* Reserved-width slot on the left so the layout does not shift when
              the spinner appears/disappears. */}
            <div className="w-3 h-3 flex items-center justify-center shrink-0">
              {isLoadingRangeData && (
                <div className="w-3 h-3 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
              )}
            </div>
            <div className="inline-flex items-center bg-panel rounded-xl p-1">
              {([
                { value: 'mtd', label: 'M' },
                { value: '30-days', label: '30D' },
                { value: '90-days', label: '90D' },
                { value: 'ytd', label: 'YTD' },
              ] as const).map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setDateRange(TradingDataService.createDateRange(opt.value))}
                  className={`px-2 sm:px-3.5 py-1.5 max-sm:tap-target sm:min-h-[34px] text-xs sm:text-[12.5px] font-semibold rounded-[10px] transition-colors ${
                    dateRange.type === opt.value
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                  type="button"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Transaction Mode Slider Switcher */}
          <TransactionModeToggle value={transactionMode} onChange={setTransactionMode} />

          <button
            className={`flex items-center gap-1 sm:gap-1.5 min-h-[34px] max-sm:tap-target sm:min-h-[38px] px-2.5 sm:px-3.5 rounded-xl text-xs sm:text-[12.5px] font-semibold transition-colors shrink-0 ${
              showWidgets
                ? 'text-primary bg-[rgba(62,215,140,0.10)]'
                : 'text-muted-foreground bg-panel hover:bg-hover hover:text-foreground'
            }`}
            onClick={() => setShowWidgets(!showWidgets)}
            type="button"
            title="Toggle Events Widgets"
            aria-label="Toggle events widgets"
          >
            {showWidgets ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">Events</span>
          </button>
        </div>
      </div>

      {/* KPI Cards — two wrapped columns on a phone so every tile shows; from
        sm up one row of equal tiles that scrolls sideways behind an edge
        fade when narrow. Pulses while the parent refetches over stale data
        (nav back to Dashboard) so refreshes are visible. */}
      <KpiScrollRow className={`${KPI_ROW_GRID} transition-opacity duration-300 ${isLoading ? 'animate-pulse opacity-60' : ''}`}>
        {/* Current Balance — obeys the lens: live net-liq, paper ledger, or both */}
        <Card
          className={`${balanceTile.cardClass} rounded-2xl ${balanceTile.opensNetLiq ? 'cursor-pointer' : ''}`}
          onClick={balanceTile.opensNetLiq ? () => setShowNetLiqModal(true) : undefined}
        >
          <CardHeader className="px-3 pt-2.5 pb-0 space-y-0">
            <CardTitle className={`text-xs font-semibold whitespace-nowrap ${balanceTile.titleClass}`}>{balanceTile.title}</CardTitle>
          </CardHeader>
          <CardContent className="px-3 pt-0.5 pb-2.5">
            <div className={`text-lg leading-tight whitespace-nowrap font-bold font-mono tracking-tight text-foreground`}>
              {balanceTile.value}
            </div>
            <p className={`${KPI_CAPTION} text-micro text-[#7b8494]`}>{balanceTile.subtitle}</p>
          </CardContent>
        </Card>

        {/* Buying Power — what can be opened right now, per the lens. */}
        <Card className="card-tint-amber rounded-2xl">
          <CardHeader className="px-3 pt-2.5 pb-0 space-y-0">
            <CardTitle className="text-xs font-semibold whitespace-nowrap text-[#e3c38f]">Buying Power</CardTitle>
          </CardHeader>
          <CardContent className="px-3 pt-0.5 pb-2.5">
            {/* "used / total" can outgrow a phone's half-width tile; there it
              may wrap at the slash. */}
            <div className={`text-lg leading-tight sm:whitespace-nowrap font-bold font-mono tracking-tight text-foreground`}>
              {buyingPowerTile.value}
            </div>
            <p className={`${KPI_CAPTION} text-micro text-[#7b8494]`}>{buyingPowerTile.subtitle}</p>
          </CardContent>
        </Card>

        {/* Daily Change */}
        <Card className={`${liquidityMetrics.balanceChange >= 0 ? "card-tint-green" : "card-tint-red"} rounded-2xl`}>
          <CardHeader className="px-3 pt-2.5 pb-0 space-y-0">
            <CardTitle className={`text-xs font-semibold whitespace-nowrap ${liquidityMetrics.balanceChange >= 0 ? "text-[#8fd4b4]" : "text-[#dfa0ab]"}`}>Daily Change</CardTitle>
          </CardHeader>
          <CardContent className="px-3 pt-0.5 pb-2.5">
            <div className={`text-lg leading-tight whitespace-nowrap font-bold font-mono tracking-tight ${liquidityMetrics.balanceChange >= 0 ? "text-primary" : "text-destructive"}`}>
              {liquidityMetrics.balanceChange > 0 ? "+" : ""}{formatKpiDollars(liquidityMetrics.balanceChange)}
            </div>
            <p className={`${KPI_CAPTION} text-meta text-[#7b8494] font-mono`}>
              {liquidityMetrics.balanceChange >= 0 ? "+" : ""}{liquidityMetrics.balanceChangePercent}%
            </p>
          </CardContent>
        </Card>

        {/* Win Rate */}
        <Card className="card-tint-pink rounded-2xl">
          <CardHeader className="px-3 pt-2.5 pb-0 space-y-0">
            <CardTitle className="text-xs font-semibold whitespace-nowrap text-[#e3a3c0]">Win Rate</CardTitle>
          </CardHeader>
          <CardContent className="px-3 pt-0.5 pb-2.5">
            <div className={`text-lg leading-tight whitespace-nowrap font-bold font-mono tracking-tight text-accent-pink`}>
              {rangeSummary.winRate.toFixed(1)}%
            </div>
            <p className={`${KPI_CAPTION} text-micro text-[#7b8494]`}>
              {rangeSummary.profitableDays} up · {rangeSummary.unprofitableDays} down days
            </p>
          </CardContent>
        </Card>

        {/* Total P&L */}
        <Card
          className="card-tint-green rounded-2xl cursor-pointer"
          onClick={() => setShowProfitModal(true)}
        >
          <CardHeader className="px-3 pt-2.5 pb-0 space-y-0">
            <CardTitle className="text-xs font-semibold whitespace-nowrap text-[#8fd4b4]">Total P&L</CardTitle>
          </CardHeader>
          <CardContent className="px-3 pt-0.5 pb-2.5">
            <div className={`text-lg leading-tight whitespace-nowrap font-bold font-mono tracking-tight ${rangeSummary.totalPnL >= 0 ? 'text-primary' : 'text-destructive'}`}>
              {rangeSummary.totalPnL > 0 ? '+' : ''}{formatKpiDollars(rangeSummary.totalPnL)}
            </div>
            <p className={`${KPI_CAPTION} text-micro text-[#7b8494]`}>{rangeLabel}</p>
          </CardContent>
        </Card>

        {/* Total Trades — combined with transactions count for compact view.
          Clicking opens the full transactions list (formerly the Transactions
          tile's drill-down). */}
        <Card
          className="card-tint-cyan rounded-2xl cursor-pointer"
          onClick={() => setShowTodayTransactionsModal(true)}
        >
          <CardHeader className="px-3 pt-2.5 pb-0 space-y-0">
            <CardTitle className="text-xs font-semibold whitespace-nowrap text-[#93cfd9]">
              {rangeRoundTripStats.allClosed ? 'Round-Trips' : 'Total Trades'}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-3 pt-0.5 pb-2.5">
            <div className={`text-lg leading-tight whitespace-nowrap font-bold font-mono tracking-tight text-accent-cyan`}>
              {rangeRoundTripStats.allClosed ? rangeRoundTripStats.closedCount : rangeRoundTripStats.legCount}
            </div>
            <p className={`${KPI_CAPTION} text-micro text-[#7b8494]`}>{rangeSummary.tradingDays} days · {rangeKPIData.transactionCount} txns</p>
          </CardContent>
        </Card>

        <Card className="card-tint-green rounded-2xl">
          <CardHeader className="px-3 pt-2.5 pb-0 space-y-0">
            <CardTitle className="text-xs font-semibold whitespace-nowrap text-[#8fd4b4]">Open Positions</CardTitle>
          </CardHeader>
          <CardContent className="px-3 pt-0.5 pb-2.5">
            <div className={`text-lg leading-tight whitespace-nowrap font-bold font-mono tracking-tight text-foreground`}>
              {openPositionsKPI.count}
            </div>
            <p className={`${KPI_CAPTION} text-meta font-mono ${openPositionsKPI.unrealizedPnL >= 0 ? 'text-primary' : 'text-destructive'}`}>
              {formatSignedDollars(openPositionsKPI.unrealizedPnL)} unrealized
              {isLoadingOpenPositions && <span className="ml-1 text-[#7b8494]">…</span>}
            </p>
          </CardContent>
        </Card>

        {/* Avg P&L per Trade */}
        <Card className="card-tint-indigo rounded-2xl">
          <CardHeader className="px-3 pt-2.5 pb-0 space-y-0">
            <CardTitle className="text-xs font-semibold whitespace-nowrap text-[#a9aed6]">Avg P&L / Trade</CardTitle>
          </CardHeader>
          <CardContent className="px-3 pt-0.5 pb-2.5">
            <div className={`text-lg leading-tight whitespace-nowrap font-bold font-mono tracking-tight ${rangeSummary.avgPnLPerTrade >= 0 ? 'text-primary' : 'text-destructive'}`}>
              {formatSignedDollars(rangeSummary.avgPnLPerTrade)}
            </div>
            <p className={`${KPI_CAPTION} text-meta text-[#7b8494] font-mono`}>
              Max: {formatKpiDollars(rangeSummary.largestWin)}
            </p>
          </CardContent>
        </Card>
      </KpiScrollRow>

      {/* Slide-down P&L Summary */}
      <div
        className={`transition-all duration-300 overflow-hidden`}
        style={{
          maxHeight: showSummary ? '2000px' : 0,
          opacity: showSummary ? 1 : 0,
        }}
      >
        {showSummary && (
          <div className="max-h-[80vh] overflow-y-auto">
            <DashboardPnlSummary
              key={`summary-${effectiveDateRange.type}-${format(effectiveDateRange.startDate, 'yyyy-MM-dd')}-${format(effectiveDateRange.endDate, 'yyyy-MM-dd')}`}
              dailyPnLResults={Object.fromEntries(
                Object.entries(tradingDataSummary.dailyResults).map(([date, result]) => [
                  date,
                  {
                    pnl: result.pnl,
                    trades: result.trades,
                    wins: result.wins,
                    losses: result.losses,
                  }
                ])
              )}
              dailyOpenTrades={tradingDataSummary.openTrades}
            />
          </div>
        )}
      </div>

      {/* Bottom Section - Calendar and Widgets */}
      <div className={`grid gap-6 grid-cols-1 ${showWidgets ? 'lg:grid-cols-3' : 'lg:grid-cols-1'}`}>
        {/* Calendar Section - Full width when no widgets, 2/3 width when widgets shown */}
        <div className={`w-full min-w-0 ${showWidgets ? 'lg:col-span-2' : 'lg:col-span-1'}`}>
          <div className={`w-full min-w-0 max-w-full overflow-hidden transition-opacity duration-300 ${isLoading ? 'animate-pulse opacity-60' : ''}`}>
            <div
              className={isMobile ? "grid gap-1" : "grid gap-2"}
              style={{
                gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                width: isMobile ? 'calc(100vw - 2rem)' : '100%',
                maxWidth: '100%',
              }}
            >
              {/* Weekday headers */}
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div key={day} className={`text-center font-semibold text-primary ${isMobile ? 'text-[11px] py-1' : 'text-[12.5px] py-2'}`}>
                  {isMobile ? day.slice(0, 1) : day}
                </div>
              ))}

              {/* Calendar days */}
              {calendarData.map((day, index) => {
                const dayHoliday = getMarketHoliday(format(day.date, 'yyyy-MM-dd'));
                const holidayStatus = dayHoliday
                  ? dayHoliday.type === 'early-close'
                    ? `Early close ${dayHoliday.closeTime}`
                    : 'Market closed'
                  : null;

                const isClosedDay = dayHoliday?.type === 'closed' && !day.hasData;

                return (
                  <div
                    key={index}
                    className={`
                      ${getDayBoxClasses(day)}
                      ${isMobile ? 'min-h-[68px] p-1 text-xs' : DAY_CELL_WIDE}
                      min-w-0 overflow-hidden
                      rounded-[14px] cursor-pointer transition-colors
                      ${day.hasData ? 'hover:bg-hover' : ''}
                      ${isDaySyncing(day) ? 'animate-pulse' : ''}
                    `}
                    // Cells clip their content (overflow-hidden) so the cramped
                    // mobile label can't spell out the holiday — surface the full
                    // name via a toast on tap instead. Days with trades still open
                    // the detail modal.
                    title={dayHoliday ? `${dayHoliday.name} — ${holidayStatus}` : undefined}
                    onClick={() => {
                      if (isMobile && dayHoliday) {
                        toast(`🏖️ ${dayHoliday.name}`, { description: holidayStatus ?? undefined });
                      }
                      if (day.isCurrentMonth) setModalDay(day);
                    }}
                  >
                    <div className="h-full min-w-0 flex flex-col justify-between">
                      <div className="flex items-start justify-between">
                        <span className="flex items-center gap-0.5 sm:gap-1">
                          <JournalDot color={journalDays[format(day.date, 'yyyy-MM-dd')]} />
                          {dayHoliday && !isClosedDay && (
                            <span className="text-[10px] leading-none sm:text-sm sm:leading-none" role="img" aria-label={`${dayHoliday.name}, ${holidayStatus}`}>🏖️</span>
                          )}
                        </span>
                        {/* Show month abbreviation and day together on the first day of the month */}
                        {format(day.date, 'd') === '1' && day.isCurrentMonth ? (
                          <span className={`text-xs font-semibold ${isAnchorDay(day.date) ? 'text-accent-purple' : 'text-muted-foreground'}`}>
                            {format(day.date, 'MMM d').toUpperCase()}
                          </span>
                        ) : (
                          <span className={`text-xs font-semibold ${isAnchorDay(day.date) ? 'text-accent-purple' : day.isCurrentMonth ? 'text-[#c6ccd4]' : 'text-[#3a3f4d]'}`}>
                            {format(day.date, 'd')}
                          </span>
                        )}
                      </div>

                      {/* The holiday's name, on days without chips. A full closure has a bigger icon, sized to the cell. */}
                      {dayHoliday && !day.hasData && (
                        <div className="flex flex-1 flex-col items-center justify-center gap-0.5 text-center text-micro leading-tight">
                          {isClosedDay && (
                            <span className="text-xl leading-none @min-[100px]:text-3xl @min-[100px]:leading-none" role="img" aria-label={`${dayHoliday.name}, ${holidayStatus}`}>🏖️</span>
                          )}
                          {!isMobile && (
                            <span className="line-clamp-2 max-w-full font-semibold text-muted-foreground" aria-hidden="true">{dayHoliday.name}</span>
                          )}
                          <span className={`max-w-full truncate font-medium text-card-sub ${isClosedDay ? 'sm:hidden sm:@min-[100px]:block' : ''}`} aria-hidden="true">
                            {isClosedDay ? 'Closed' : `${isMobile ? '' : 'Closes '}${(dayHoliday.closeTime ?? '').replace(':00', '').replace(' ET', '')}`}
                          </span>
                        </div>
                      )}

                      {day.hasData && (
                        <div className="flex flex-col items-center gap-0.5 @min-[100px]:gap-1">
                          <div className={getLabelClasses(day.pnl ?? 0)}>
                            {TradingDataService.formatNumber(day.pnl ?? 0)}
                          </div>
                          {/* Side by side in a small cell, stacked in a big one. */}
                          <div className="flex flex-wrap items-center justify-center gap-0.5 @min-[100px]:flex-col @min-[100px]:gap-1">
                            {day.winRate >= 0 && (
                              <div className={getWinRateLabelClasses(day.pnl ?? 0)}>
                                {day.winRate}%
                              </div>
                            )}
                            {(day.openCount ?? 0) > 0 && (
                              <div
                                className="bg-[rgba(34,211,238,0.14)] text-accent-cyan px-0.5 sm:px-1 @min-[100px]:px-1.5 py-0.5 rounded-[7px] text-meta font-semibold font-mono"
                                title={`${day.openCount} open`}
                              >
                                {day.openCount}<span className="sr-only @min-[100px]:not-sr-only"> open</span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Side Widgets - 1/3 Width - Only show when widgets enabled */}
        {showWidgets && (
          <div className="lg:col-span-1 w-full">
            <div className="space-y-3">
              {/* Research briefing: upcoming events + tonight's earnings risk */}
              <ResearchUpcomingEvents />

              {/* Economic Calendar */}
              <EconomicCalendar />

              {/* Earnings Calendar */}
              <EarningsCalendar />
            </div>
          </div>
        )}
      </div>

      {/* Net Liquidity */}
      <FullPageView
        open={showNetLiqModal}
        onClose={() => setShowNetLiqModal(false)}
        title="Net Liquidity Chart"
        side="right"
      >
        <div className="max-w-5xl mx-auto p-4 md:p-6">
          <div className="w-full h-[400px]">
            <NetLiquidityChart data={liquidity as any} />
          </div>
        </div>
      </FullPageView>

      {/* Transactions drill-down — symbol-grouped, mirrors the calendar's day
        modal so realized P&L per symbol uses the same FIFO logic. */}
      <FullPageView
        open={showTodayTransactionsModal}
        onClose={() => setShowTodayTransactionsModal(false)}
        title={`Transactions — ${rangeLabel}`}
        side="right"
      >
        {(() => {
          // Aggregate per-symbol across every day in the range. P&L comes from
          // FIFO results that the day-level summary already computed; we just
          // sum across days. Trades are deduped by id (a trade can appear
          // under multiple days if its open/close span them).
          type SymbolAgg = { trades: TransactionData[]; pnl: number };
          const bySymbol: Record<string, SymbolAgg> = {};
          for (const dayResult of Object.values(rangeSummary.dailyResults)) {
            for (const [symbol, data] of Object.entries(dayResult.tradesBySymbol)) {
              if (!bySymbol[symbol]) bySymbol[symbol] = { trades: [], pnl: 0 };
              bySymbol[symbol].pnl += data.pnl;
              const seen = new Set(bySymbol[symbol].trades.map(x => x.id));
              for (const t of data.trades) {
                if (!seen.has(t.id)) {
                  bySymbol[symbol].trades.push(t);
                  seen.add(t.id);
                }
              }
            }
          }
          // Open positions in the range — show them even if no closes occurred.
          const openSymbols = new Set(rangeSummary.openTrades.map(o => o.symbol));
          for (const s of openSymbols) {
            if (!bySymbol[s]) bySymbol[s] = { trades: [], pnl: 0 };
          }

          if (Object.keys(bySymbol).length === 0) {
            return (
              <div className="max-w-4xl mx-auto p-4 md:p-6">
                <div className="text-muted-foreground">No trades in this range.</div>
              </div>
            );
          }

          // Header summary stats — match the calendar day modal's tile set so
          // both views answer the same questions in the same shapes.
          const symbolCount = Object.keys(bySymbol).length;
          const span = daySpanOf(effectiveDateRange);
          const rtStats = summarizeRoundTrips(bySymbol, span);
          const closedValue = closedValueInSpan(bySymbol, span);
          const totalPnL = rangeSummary.totalPnL;
          const openCount = openSymbols.size;

          const fmtMoney = (n: number) => {
            const abs = Math.abs(n);
            if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
            if (abs >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
            return n.toFixed(2);
          };

          // Sort by P&L magnitude — biggest movers first, just like the day
          // modal, so users see the most-impactful symbols at a glance.
          const ordered = Object.entries(bySymbol).sort(
            ([, a], [, b]) => Math.abs(b.pnl) - Math.abs(a.pnl),
          );

          return (
            <div className="max-w-4xl mx-auto p-4 md:p-6 space-y-4">
              {/* Summary tiles */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 bg-panel rounded-[18px]">
                <div className="text-center">
                  <div className="text-foreground text-lg font-semibold font-mono">{symbolCount}</div>
                  <div className="text-[11px] uppercase tracking-wider text-card-sub mt-0.5">Symbols</div>
                </div>
                <div className="text-center">
                  <div className="text-foreground text-lg font-semibold font-mono">
                    {rtStats.allClosed ? rtStats.closedCount : rtStats.legCount}
                  </div>
                  <div className="text-[11px] uppercase tracking-wider text-card-sub mt-0.5">
                    {rtStats.allClosed ? 'Round-Trips' : 'Total Trades'}
                  </div>
                </div>
                <div className="text-center">
                  <div className="text-foreground text-lg font-semibold font-mono">${fmtMoney(closedValue)}</div>
                  <div className="text-[11px] uppercase tracking-wider text-card-sub mt-0.5">Closed Value</div>
                </div>
                <div className="text-center">
                  <div className={`text-lg font-semibold font-mono ${totalPnL >= 0 ? 'text-primary' : 'text-destructive'}`}>
                    {totalPnL >= 0 ? '+' : '-'}${Math.abs(totalPnL).toFixed(2)}
                  </div>
                  <div className="text-[11px] uppercase tracking-wider text-card-sub mt-0.5">Total P&L</div>
                </div>
                <GainOnCapitalTile pnl={totalPnL} capital={rangePeakCapital} />
                <div className="text-center">
                  <div className="text-accent-cyan text-lg font-semibold font-mono">{openCount}</div>
                  <div className="text-[11px] uppercase tracking-wider text-card-sub mt-0.5">Open Positions</div>
                </div>
              </div>

              {/* Largest single-day peak in the range, not a sum. Renders
                nothing when the range reaches outside the replayed window —
                capitalTimeline only covers the viewed month plus its two-month
                lookback, and a peak measured over part of a range would
                understate without saying so. */}
              <CapitalStrip capital={rangePeakCapital ?? undefined} subject="on any single day in this range" />

              {/* Symbol cards */}
              <div className="bg-panel rounded-[18px] p-1.5 space-y-0.5 overflow-hidden">
                {ordered.map(([symbol, { pnl }]) => {
                  const description = getOptionDescription(symbol);
                  const isOptionContract = description !== symbol;
                  const parsed = isOptionContract ? parseOptionSymbol(symbol) : null;
                  const expShort = parsed?.expirationDate.toLocaleDateString("en-US", { year: "2-digit", month: "numeric", day: "numeric", timeZone: "America/New_York" }) ?? "";
                  const isOpen = openSymbols.has(symbol);
                  return (
                    <div key={symbol} className="py-2 px-3 rounded-xl hover:bg-hover transition-colors">
                      <div className="flex justify-between items-center gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium break-words tracking-tight">
                              {parsed ? (
                                <>
                                  <span className="text-foreground font-bold inline-block w-14">{parsed.main}</span>
                                  <span className="text-card-sub font-mono text-sm inline-block w-20 whitespace-nowrap">{expShort}</span>
                                  <span className="text-foreground font-mono text-sm">{parsed.strike} {parsed.optionType}</span>
                                </>
                              ) : (
                                <span className="text-foreground font-bold">{symbol}</span>
                              )}
                            </span>
                            {isOpen && (
                              <span className="text-micro font-semibold uppercase tracking-wider text-accent-blue bg-[rgba(96,165,250,0.12)] px-1.5 py-0.5 rounded-md">
                                Open
                              </span>
                            )}
                          </div>
                        </div>
                        <div className={`text-sm font-semibold font-mono shrink-0 ${pnl >= 0 ? 'text-primary' : 'text-destructive'}`}>
                          {pnl >= 0 ? '+' : '-'}${Math.round(Math.abs(pnl))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </FullPageView>

      {/* Profit */}
      <FullPageView
        open={showProfitModal}
        onClose={() => setShowProfitModal(false)}
        title={`P&L Details — ${rangeLabel}`}
        side="right"
      >
        <div className="max-w-4xl mx-auto p-4 md:p-6 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="card-tint-green rounded-2xl p-4">
                <h4 className="text-[12.5px] font-semibold text-[#8fd4b4]">Profitable Days</h4>
                <p className="text-[23px] font-bold font-mono tracking-tight text-primary mt-1.5">{rangeSummary.profitableDays}</p>
              </div>
              <div className="card-tint-red rounded-2xl p-4">
                <h4 className="text-[12.5px] font-semibold text-[#dfa0ab]">Unprofitable Days</h4>
                <p className="text-[23px] font-bold font-mono tracking-tight text-destructive mt-1.5">{rangeSummary.unprofitableDays}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="card-tint-green rounded-2xl p-4">
                <h4 className="text-[12.5px] font-semibold text-[#8fd4b4]">Largest Win</h4>
                <p className="text-[23px] font-bold font-mono tracking-tight text-primary mt-1.5">${rangeSummary.largestWin.toFixed(2)}</p>
              </div>
              <div className="card-tint-red rounded-2xl p-4">
                <h4 className="text-[12.5px] font-semibold text-[#dfa0ab]">Largest Loss</h4>
                <p className="text-[23px] font-bold font-mono tracking-tight text-destructive mt-1.5">-${Math.abs(rangeSummary.largestLoss).toFixed(2)}</p>
              </div>
            </div>
        </div>
      </FullPageView>

      {/* Day details */}
      <FullPageView
        open={!!modalDay}
        onClose={() => setModalDay(null)}
        side="right"
        title={
          <div className="flex items-center gap-2">
            <span className="text-base font-semibold tracking-tight text-foreground">
              {modalDay ? format(modalDay.date, "EEE d MMMM yyyy").toUpperCase() : ""}
            </span>
            <button
              onClick={() => setIsAddingNote(!isAddingNote)}
              className="p-1 hover:bg-hover rounded-md transition-colors"
              title="Add journal note"
            >
              <Highlighter className={`w-4 h-4 ${isAddingNote ? 'text-primary' : 'text-muted-foreground/60'}`} />
            </button>
          </div>
        }
      >
        <div className="max-w-4xl mx-auto p-4 md:p-6">
          {modalDay && (
            <div className="space-y-4">
              {/* Outside the no-trades guard on purpose: a day that opened
                nothing can still be carrying capital from earlier days, and
                that is exactly the day worth knowing about. */}
              <CapitalStrip capital={modalDay.capital} subject="on this day" />
              {Object.keys(modalDay?.tradesBySymbol || {}).length === 0 && (
                <div className="text-muted-foreground">No trades for this day.</div>
              )}
              {Object.keys(modalDay?.tradesBySymbol || {}).length > 0 && (
                <>
                  {/* Summary Statistics */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 bg-panel rounded-[18px]">
                    <div className="text-center">
                      <div className="text-foreground text-lg font-semibold font-mono">
                        {Object.keys(modalDay?.tradesBySymbol || {}).length}
                      </div>
                      <div className="text-[11px] uppercase tracking-wider text-card-sub mt-0.5">Symbols</div>
                    </div>
                    <div className="text-center">
                      {(() => {
                        const day = format(modalDay.date, 'yyyy-MM-dd');
                        const { allClosed, closedCount, legCount } = summarizeRoundTrips(modalDay?.tradesBySymbol || {}, { start: day, end: day });
                        return (
                          <>
                            <div className="text-foreground text-lg font-semibold font-mono">
                              {allClosed ? closedCount : legCount}
                            </div>
                            <div className="text-[11px] uppercase tracking-wider text-card-sub mt-0.5">
                              {allClosed ? 'Round-trips' : 'Total Trades'}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                    <div className="text-center">
                      <div className="text-foreground text-lg font-semibold font-mono">
                        {(() => {
                          const day = format(modalDay.date, 'yyyy-MM-dd');
                          return formatKpiDollars(closedValueInSpan(modalDay?.tradesBySymbol || {}, { start: day, end: day }));
                        })()}
                      </div>
                      <div className="text-[11px] uppercase tracking-wider text-card-sub mt-0.5">Closed Value</div>
                    </div>
                    <div className="text-center">
                      <div className={`text-lg font-semibold font-mono ${(modalDay?.pnl ?? 0) >= 0 ? 'text-primary' : 'text-destructive'}`}>
                        ${(modalDay?.pnl ?? 0).toFixed(2)}
                      </div>
                      <div className="text-[11px] uppercase tracking-wider text-card-sub mt-0.5">Total P&L</div>
                    </div>
                    <GainOnCapitalTile pnl={modalDay?.pnl ?? 0} capital={modalDay.capital} />
                    <div className="text-center">
                      <div className="text-accent-cyan text-lg font-semibold font-mono">
                        {(() => {
                          // Calculate actual open positions by checking if symbols are still open today
                          let actualOpenCount = 0;
                          Object.keys(modalDay?.tradesBySymbol || {}).forEach(symbol => {
                            // Check if this symbol is still open by looking at the openTrades array
                            const isStillOpen = tradingDataSummary.openTrades.some(openTrade => openTrade.symbol === symbol);
                            if (isStillOpen) actualOpenCount++;
                          });
                          return actualOpenCount;
                        })()}
                      </div>
                      <div className="text-[11px] uppercase tracking-wider text-card-sub mt-0.5">Open Positions</div>
                    </div>
                  </div>
                </>
              )}

                  {/* Journal Notes Section */}
                  {(journalNotes.length > 0 || isAddingNote) && (
                    <div className="space-y-3">
                      {/* Existing Notes */}
                      {journalNotes.map((note) => {
                        const [colorName, shade] = note.highlight_color.split('-');
                        const tailwindColorMap: Record<string, Record<string, string>> = {
                          'lime': { '200': '#d9f99d', '300': '#bef264', '400': '#a3e635', '500': '#84cc16' },
                          'green': { '200': '#bbf7d0', '300': '#86efac', '400': '#4ade80', '500': '#22c55e' },
                          'emerald': { '200': '#a7f3d0', '300': '#6ee7b7', '400': '#34d399', '500': '#10b981' },
                          'teal': { '200': '#99f6e4', '300': '#5eead4', '400': '#2dd4bf', '500': '#14b8a6' },
                          'cyan': { '200': '#a5f3fc', '300': '#67e8f9', '400': '#22d3ee', '500': '#06b6d4' },
                          'sky': { '200': '#bae6fd', '300': '#7dd3fc', '400': '#38bdf8', '500': '#0ea5e9' },
                          'blue': { '200': '#bfdbfe', '300': '#93c5fd', '400': '#60a5fa', '500': '#3b82f6' },
                          'indigo': { '200': '#c7d2fe', '300': '#a5b4fc', '400': '#818cf8', '500': '#6366f1' },
                          'violet': { '200': '#ddd6fe', '300': '#c4b5fd', '400': '#a78bfa', '500': '#8b5cf6' },
                          'purple': { '200': '#e9d5ff', '300': '#d8b4fe', '400': '#c084fc', '500': '#a855f7' },
                          'fuchsia': { '200': '#f5d0fe', '300': '#f0abfc', '400': '#e879f9', '500': '#d946ef' },
                          'pink': { '200': '#fbcfe8', '300': '#f9a8d4', '400': '#f472b6', '500': '#ec4899' },
                          'rose': { '200': '#fecdd3', '300': '#fda4af', '400': '#fb7185', '500': '#f43f5e' },
                          'red': { '200': '#fecaca', '300': '#fca5a5', '400': '#f87171', '500': '#ef4444' },
                          'orange': { '200': '#fed7aa', '300': '#fdba74', '400': '#fb923c', '500': '#f97316' },
                          'amber': { '200': '#fde68a', '300': '#fcd34d', '400': '#fbbf24', '500': '#f59e0b' },
                          'yellow': { '200': '#fef08a', '300': '#fde047', '400': '#facc15', '500': '#eab308' }
                        };
                        const bgColor = tailwindColorMap[colorName]?.[shade] || '#bef264';

                        return (
                          <div
                            key={note.id}
                            className="p-3 rounded-xl"
                            style={{
                              backgroundColor: `${bgColor}1f`
                            }}
                          >
                            <div className="flex items-start gap-3">
                              {/* Impact Level Indicator */}
                              <div className="mt-1">
                                {note.impact_level === 4 && <Signal className="w-4 h-4 text-destructive" />}
                                {note.impact_level === 3 && <SignalHigh className="w-4 h-4 text-accent-pink" />}
                                {note.impact_level === 2 && <SignalMedium className="w-4 h-4 text-accent-cyan" />}
                                {note.impact_level === 1 && <SignalLow className="w-4 h-4 text-muted-foreground" />}
                              </div>

                              {/* Note Content */}
                              <div className="flex-1">
                                <div className="text-sm text-foreground whitespace-pre-wrap">{note.notes}</div>
                                <div className="text-xs text-card-sub font-mono mt-1">
                                  {new Date(note.created_at).toLocaleTimeString([], { timeZone: "America/New_York" })}
                                </div>
                              </div>

                              {/* Archive Button */}
                              <button
                                onClick={() => archiveJournalNote(note.id)}
                                className="p-1 hover:bg-hover rounded-md transition-colors"
                                title="Archive note"
                              >
                                <Archive className="w-3 h-3 text-accent-amber" />
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      {/* Add New Note Form */}
                      {isAddingNote && (() => {
                        const [colorName, shade] = newJournalColor.split('-');
                        const tailwindColorMap: Record<string, Record<string, string>> = {
                          'lime': { '200': '#d9f99d', '300': '#bef264', '400': '#a3e635', '500': '#84cc16', '900': '#365314' },
                          'green': { '200': '#bbf7d0', '300': '#86efac', '400': '#4ade80', '500': '#22c55e', '900': '#14532d' },
                          'emerald': { '200': '#a7f3d0', '300': '#6ee7b7', '400': '#34d399', '500': '#10b981', '900': '#064e3b' },
                          'teal': { '200': '#99f6e4', '300': '#5eead4', '400': '#2dd4bf', '500': '#14b8a6', '900': '#134e4a' },
                          'cyan': { '200': '#a5f3fc', '300': '#67e8f9', '400': '#22d3ee', '500': '#06b6d4', '900': '#164e63' },
                          'sky': { '200': '#bae6fd', '300': '#7dd3fc', '400': '#38bdf8', '500': '#0ea5e9', '900': '#0c4a6e' },
                          'blue': { '200': '#bfdbfe', '300': '#93c5fd', '400': '#60a5fa', '500': '#3b82f6', '900': '#1e3a8a' },
                          'indigo': { '200': '#c7d2fe', '300': '#a5b4fc', '400': '#818cf8', '500': '#6366f1', '900': '#312e81' },
                          'violet': { '200': '#ddd6fe', '300': '#c4b5fd', '400': '#a78bfa', '500': '#8b5cf6', '900': '#4c1d95' },
                          'purple': { '200': '#e9d5ff', '300': '#d8b4fe', '400': '#c084fc', '500': '#a855f7', '900': '#581c87' },
                          'fuchsia': { '200': '#f5d0fe', '300': '#f0abfc', '400': '#e879f9', '500': '#d946ef', '900': '#701a75' },
                          'pink': { '200': '#fbcfe8', '300': '#f9a8d4', '400': '#f472b6', '500': '#ec4899', '900': '#831843' },
                          'rose': { '200': '#fecdd3', '300': '#fda4af', '400': '#fb7185', '500': '#f43f5e', '900': '#881337' },
                          'red': { '200': '#fecaca', '300': '#fca5a5', '400': '#f87171', '500': '#ef4444', '900': '#7f1d1d' },
                          'orange': { '200': '#fed7aa', '300': '#fdba74', '400': '#fb923c', '500': '#f97316', '900': '#7c2d12' },
                          'amber': { '200': '#fde68a', '300': '#fcd34d', '400': '#fbbf24', '500': '#f59e0b', '900': '#78350f' },
                          'yellow': { '200': '#fef08a', '300': '#fde047', '400': '#facc15', '500': '#eab308', '900': '#713f12' }
                        };
                        const bgColor = tailwindColorMap[colorName]?.[shade] || '#bef264';

                        return (
                          <div className="rounded-xl bg-panel p-3">
                            <textarea
                              value={newJournalNote}
                              onChange={(e) => setNewJournalNote(e.target.value)}
                              placeholder="Add a note for this day…"
                              className="w-full px-1 bg-transparent border-0 text-foreground text-sm min-h-[72px] resize-vertical focus:outline-none focus:ring-0 placeholder:text-muted-foreground/60"
                              autoFocus
                            />

                            {/* Controls Row */}
                            <div className="flex items-center justify-between gap-2 mt-2 pt-2">
                              <div className="flex items-center gap-0.5">
                                {/* Color Picker — palette icon with selected-color dot */}
                                <div className="relative">
                                  <button
                                    onClick={() => setShowColorPicker(!showColorPicker)}
                                    className="relative w-7 h-7 rounded-md hover:bg-hover transition-colors flex items-center justify-center cursor-pointer"
                                    title="Select highlight color"
                                    aria-label="Select highlight color"
                                  >
                                    <Palette className="w-4 h-4 text-muted-foreground" />
                                    <span
                                      className="absolute bottom-1 right-1 w-1.5 h-1.5 rounded-full"
                                      style={{ backgroundColor: bgColor }}
                                    />
                                  </button>

                                  {showColorPicker && (
                                    <div className="absolute top-full left-0 mt-1 p-3 menu-surface rounded-xl z-[9999] max-h-[300px] overflow-y-auto">
                                      {highlightColors.map((colorGroup) => (
                                        <div key={colorGroup.name} className="mb-3 last:mb-0">
                                          <div className="text-micro uppercase tracking-wider text-card-sub mb-1.5">{colorGroup.name}</div>
                                          <div className="flex gap-1">
                                            {colorGroup.values.map((color) => {
                                              const [cName, cShade] = color.split('-');
                                              const cBgColor = tailwindColorMap[cName]?.[cShade] || '#fff';
                                              return (
                                                <button
                                                  key={color}
                                                  onClick={() => {
                                                    setNewJournalColor(color);
                                                    setShowColorPicker(false);
                                                  }}
                                                  className={`w-6 h-6 rounded-md transition-all cursor-pointer ${
                                                    newJournalColor === color
                                                      ? 'ring-2 ring-white'
                                                      : 'hover:ring-1 hover:ring-white/40'
                                                  }`}
                                                  style={{ backgroundColor: cBgColor }}
                                                  title={color}
                                                />
                                              );
                                            })}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                {/* Impact — cycle 1-4 */}
                                <button
                                  onClick={() =>
                                    setNewJournalImpact(
                                      (((newJournalImpact ?? 1) % 4) + 1) as 1 | 2 | 3 | 4
                                    )
                                  }
                                  className="w-7 h-7 rounded-md hover:bg-hover transition-colors flex items-center justify-center cursor-pointer"
                                  title={`${['Low', 'Medium', 'High', 'Max'][(newJournalImpact ?? 1) - 1]} impact (click to cycle)`}
                                  aria-label="Impact level"
                                >
                                  {newJournalImpact === 4 && <Signal className="w-4 h-4 text-destructive" />}
                                  {newJournalImpact === 3 && <SignalHigh className="w-4 h-4 text-accent-amber" />}
                                  {newJournalImpact === 2 && <SignalMedium className="w-4 h-4 text-primary" />}
                                  {(newJournalImpact === 1 || !newJournalImpact) && <SignalLow className="w-4 h-4 text-muted-foreground/60" />}
                                </button>
                              </div>

                              {/* Actions — text cancel, accented save */}
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => {
                                    setIsAddingNote(false);
                                    setNewJournalNote('');
                                    setShowColorPicker(false);
                                  }}
                                  className="px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-hover rounded-[10px] transition-colors cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  onClick={addJournalNote}
                                  disabled={isSavingJournal || !newJournalNote.trim()}
                                  className="px-3 py-1.5 text-sm font-semibold text-primary bg-[rgba(62,215,140,0.12)] hover:bg-[rgba(62,215,140,0.2)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer rounded-[10px] transition-colors"
                                >
                                  {isSavingJournal ? 'Saving…' : 'Add Note'}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

              {Object.keys(modalDay?.tradesBySymbol || {}).length > 0 && (
                <>
                  <DayTradesList
                    key={format(modalDay.date, 'yyyy-MM-dd')}
                    date={format(modalDay.date, 'yyyy-MM-dd')}
                    tradesBySymbol={modalDay.tradesBySymbol || {}}
                    openSymbols={new Set(tradingDataSummary.openTrades.map((o) => o.symbol))}
                    defaultLayout={isToday(modalDay.date) && isMarketOpen() ? 'timeline' : 'grouped'}
                  />
                </>
              )}
            </div>
          )}
        </div>
      </FullPageView>

      {/* Other modals can be added here as needed */}
    </div>
  );
}
