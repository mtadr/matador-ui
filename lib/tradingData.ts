import { format, startOfMonth, endOfMonth, startOfQuarter, endOfQuarter, startOfYear, eachDayOfInterval, isSameMonth, isToday, startOfWeek, endOfWeek, startOfDay, endOfDay, subDays } from 'date-fns';
import {
  classifyPositionEvent,
  isPositionRow,
  realizedPerUnit,
} from '@/lib/transactionLifecycle';

export type DateRange = 'today' | 'yesterday' | '7-days' | '14-days' | '30-days' | '60-days' | '90-days' | '120-days' | 'mtd' | 'ytd' | 'custom';

export type DateRangeConfig = {
  type: DateRange;
  startDate: Date;
  endDate: Date;
  customStart?: Date;
  customEnd?: Date;
};

export type TransactionData = {
  id: number;
  action?: string;
  description?: string;
  "net-value"?: string;
  "transaction-date"?: string;
  "executed-at"?: string;
  "transaction-type"?: string;
  // Carries `Expiration` / `Assignment` / `Exercise` on `Receive Deliver`
  // rows; the only way to tell a lifecycle close from a fill.
  "transaction-sub-type"?: string;
  symbol?: string;
  quantity?: string;
  // FIFO pairs lots within one account — a sell in one account never closes
  // a buy in another.
  "account-number"?: string;
  // A paper spread rung's max loss on its opening row — the % base for a
  // spread, whose net-value (a credit, or a debit) is not what it risks.
  "capital-reserve"?: string;
};

export type DailyTradingResult = {
  date: string;
  pnl: number;
  trades: number;
  wins: number;
  losses: number;
  openCount: number;
  transactions: TransactionData[];
  tradesBySymbol: Record<string, {
    pnl: number;
    trades: TransactionData[];
    win: number;
    loss: number;
    isOpen: boolean;
  }>;
};

type TimelineRow = { t: TransactionData; role: "open" | "close" };
type Timeline = { symbol: string; rows: TimelineRow[] };

function executedMs(t: TransactionData): number {
  const raw = t["executed-at"];
  if (!raw) return 0;
  const ms = Date.parse(raw);
  if (!Number.isNaN(ms)) return ms;
  const iso = Date.parse(raw.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
  return Number.isNaN(iso) ? 0 : iso;
}

function compareTimelineRows(a: TimelineRow, b: TimelineRow): number {
  const da = a.t["transaction-date"]?.slice(0, 10) ?? "";
  const db = b.t["transaction-date"]?.slice(0, 10) ?? "";
  if (da !== db) return da.localeCompare(db);
  const dt = executedMs(a.t) - executedMs(b.t);
  if (dt !== 0) return dt;
  if (a.role !== b.role) return a.role === "open" ? -1 : 1;
  const ia = Number(a.t.id), ib = Number(b.t.id);
  return Number.isNaN(ia) || Number.isNaN(ib) ? 0 : ia - ib;
}

function buildTimelines(transactions: TransactionData[]): Timeline[] {
  const byKey = new Map<string, Timeline>();
  for (const t of transactions) {
    const symbol = t.symbol ?? "";
    const event = classifyPositionEvent(t);
    if (!event) continue;
    const key = `${t["account-number"] ?? ""}\u0000${symbol}`;
    const timeline = byKey.get(key) ?? { symbol, rows: [] };
    timeline.rows.push({ t, role: event.role });
    byKey.set(key, timeline);
  }
  for (const timeline of byKey.values()) timeline.rows.sort(compareTimelineRows);
  return [...byKey.values()];
}

type OpenLot = { qty: number; price: number; date: string; id: number; action: string };
type ClosedSlice = {
  t: TransactionData;
  realized: number;
  closeQty: number;
  /** Units the close found no earlier lot for — realized nothing. */
  unmatchedQty: number;
};

/**
 * FIFO-walk one timeline: opens join the queue, each close consumes the
 * oldest lots opened before it and reports what it realized. Whole lots with
 * a head pointer — O(rows), not the old per-contract shift() blowup.
 * Returns the lots still open at the end.
 */
function walkTimeline(rows: TimelineRow[], onClose: (slice: ClosedSlice) => void): OpenLot[] {
  const queue: OpenLot[] = [];
  let head = 0;
  for (const { t, role } of rows) {
    const action = t.action?.toLowerCase() ?? "";
    const qty = Math.abs(Number(t.quantity ?? 1));
    // A release row always carries `net-value: "0.0"` — the whole basis of
    // the matched lot is realized, which is exactly what a zero price produces.
    const price = Number(t["net-value"] ?? 0) / qty;
    if (role === "open") {
      queue.push({ qty, price, date: t["transaction-date"]?.slice(0, 10) ?? "", id: t.id, action });
      continue;
    }
    const isRelease = classifyPositionEvent(t)?.isRelease === true;
    let remaining = qty;
    let realized = 0;
    while (remaining > 0 && head < queue.length) {
      const lot = queue[head];
      const matched = Math.min(lot.qty, remaining);
      realized += realizedPerUnit(lot.action, action, lot.price, price, isRelease) * matched;
      lot.qty -= matched;
      remaining -= matched;
      if (lot.qty <= 0) head++;
    }
    // Units with no earlier lot were opened before the loaded window. Their
    // cost is unknown, so they realize nothing: booking the close's whole
    // value as P&L (the old naked-close rule) showed a sale as pure profit.
    onClose({ t, realized, closeQty: qty, unmatchedQty: remaining });
  }
  return queue.slice(head);
}

export type OpenTrade = {
  symbol: string;
  qty: number;
  price: number;
  date: string;
  id: number;
  action: string;
};

export type TradingDataSummary = {
  dailyResults: Record<string, DailyTradingResult>;
  openTrades: OpenTrade[];
  totalPnL: number;
  totalTrades: number;
  /** Symbols closed at a gain / loss, summed over the per-day results. */
  totalWins: number;
  totalLosses: number;
  /** Day figures (the dashboard's): profitable days over decided days, percent. */
  winRate: number;
  tradingDays: number;
  avgPnLPerTrade: number;
  /** Day figures: the highest and lowest day total, not single trades. */
  largestWin: number;
  largestLoss: number;
  profitableDays: number;
  unprofitableDays: number;
};

export class TradingDataService {
  /**
   * Create date range configuration
   */
  static createDateRange(type: DateRange, customStart?: Date, customEnd?: Date): DateRangeConfig {
    const now = new Date();

    switch (type) {
      case 'today':
        return {
          type,
          startDate: startOfDay(now),
          endDate: now,
        };
      case 'yesterday':
        const yesterday = subDays(now, 1);
        return {
          type,
          startDate: startOfDay(yesterday),
          endDate: endOfDay(yesterday),
        };
      case '7-days':
        return {
          type,
          startDate: subDays(now, 7),
          endDate: now,
        };
      case '14-days':
        return {
          type,
          startDate: subDays(now, 14),
          endDate: now,
        };
      case '30-days':
        return {
          type,
          startDate: subDays(now, 30),
          endDate: now,
        };
      case '60-days':
        return {
          type,
          startDate: subDays(now, 60),
          endDate: now,
        };
      case '90-days':
        return {
          type,
          startDate: subDays(now, 90),
          endDate: now,
        };
      case '120-days':
        return {
          type,
          startDate: subDays(now, 120),
          endDate: now,
        };
      case 'mtd':
        return {
          type,
          startDate: startOfMonth(now),
          endDate: now,
        };
      case 'ytd':
        return {
          type,
          startDate: startOfYear(now),
          endDate: now,
        };
      case 'custom':
        if (!customStart || !customEnd) {
          throw new Error('Custom date range requires start and end dates');
        }
        return {
          type,
          startDate: customStart,
          endDate: customEnd,
          customStart,
          customEnd,
        };
      default:
        return TradingDataService.createDateRange('30-days');
    }
  }

  static filterTransactions(
    transactions: TransactionData[],
    dateRange: DateRangeConfig,
    transactionType?: string
  ): TransactionData[] {
    return transactions.filter(t => {
      if (transactionType
        ? t["transaction-type"] !== transactionType
        : !isPositionRow(t)) return false;

      const transactionDate = new Date(t["transaction-date"]?.slice(0, 10) + "T00:00:00");
      return transactionDate >= dateRange.startDate && transactionDate <= dateRange.endDate;
    });
  }

  /**
   * Group transactions by date (YYYY-MM-DD format)
   */
  static groupTransactionsByDate(transactions: TransactionData[]): Record<string, TransactionData[]> {
    return transactions.reduce((acc, t) => {
      const date = t["transaction-date"]?.slice(0, 10);
      if (!date) return acc;
      if (!acc[date]) acc[date] = [];
      acc[date].push(t);
      return acc;
    }, {} as Record<string, TransactionData[]>);
  }

  /**
   * Group trades by symbol and calculate P&L using FIFO logic per symbol
   */
  static groupTradesBySymbol(trades: TransactionData[]) {
    const bySymbol: Record<string, {
      pnl: number;
      trades: TransactionData[];
      win: number;
      loss: number;
      isOpen: boolean;
    }> = {};

    // First pass: group trades by symbol
    trades.forEach(t => {
      const symbol = t.symbol ?? "";
      if (!bySymbol[symbol]) {
        bySymbol[symbol] = { pnl: 0, trades: [], win: 0, loss: 0, isOpen: false };
      }
      bySymbol[symbol].trades.push(t);
    });

    // Second pass: FIFO each account's timeline. A symbol traded in several
    // accounts sums them; it is open while any account still holds a lot.
    const closedSymbols = new Set<string>();
    for (const { symbol, rows } of buildTimelines(trades)) {
      const obj = bySymbol[symbol];
      const leftover = walkTimeline(rows, (close) => {
        if (close.unmatchedQty >= close.closeQty) return;
        obj.pnl += close.realized;
        closedSymbols.add(symbol);
      });
      if (leftover.length > 0) obj.isOpen = true;
    }

    // Only count win/loss if position is closed
    for (const [symbol, obj] of Object.entries(bySymbol)) {
      const closed = !obj.isOpen && closedSymbols.has(symbol);
      obj.win = closed && obj.pnl > 0 ? 1 : 0;
      obj.loss = closed && obj.pnl < 0 ? 1 : 0;
    }

    return bySymbol;
  }

  /**
   * Advanced trade matching with FIFO logic (from calendar) - now tracks symbol-level P&L
   */
  static processTradesWithFIFO(transactions: TransactionData[], dateRange: DateRangeConfig) {
    // Use ALL transactions for FIFO matching, not just filtered ones
    // This ensures opens from previous periods are properly matched with closes in current period
    const dayResults: Record<string, { pnl: number, trades: number, symbolPnl: Record<string, number> }> = {};
    const openTrades: OpenTrade[] = [];

    for (const { symbol, rows } of buildTimelines(transactions)) {
      const leftover = walkTimeline(rows, (close) => {
        // A close that paired with nothing has its opening leg before the
        // loaded window — no trade and no trading day to book.
        if (close.unmatchedQty >= close.closeQty) return;

        // Only add day results that are within the specified date range
        const closeDate = close.t["transaction-date"]!.slice(0, 10);
        const closeDateObj = new Date(closeDate + "T00:00:00");
        if (closeDateObj < dateRange.startDate || closeDateObj > dateRange.endDate) return;
        const day = dayResults[closeDate] ??= { pnl: 0, trades: 0, symbolPnl: {} };
        day.pnl += close.realized;
        // Contracts actually paired — a partly matched close must not claim
        // the units it never found a lot for.
        day.trades += close.closeQty - close.unmatchedQty;
        // Track symbol-level P&L for this date
        day.symbolPnl[symbol] = (day.symbolPnl[symbol] ?? 0) + close.realized;
      });

      // Leftover opens become open trades — one entry per remaining contract,
      // matching the shape consumers expect (openCount sums entries per day).
      for (const open of leftover) {
        for (let u = 0; u < open.qty; u++) {
          openTrades.push({ qty: 1, price: open.price, date: open.date, id: open.id, action: open.action, symbol });
        }
      }
    }

    return { dayResults, openTrades };
  }

  /**
   * Generate comprehensive trading data summary
   */
  static generateTradingDataSummary(
    transactions: TransactionData[],
    dateRange: DateRangeConfig
  ): TradingDataSummary {
    const filteredTrades = TradingDataService.filterTransactions(transactions, dateRange);
    const { dayResults, openTrades } = TradingDataService.processTradesWithFIFO(transactions, dateRange);
    const txByDate = TradingDataService.groupTransactionsByDate(filteredTrades);

    // One-pass indexes. The per-day loop below used to re-filter the entire
    // transactions array per symbol and re-count openTrades per date — with a
    // year of multi-account data that quadratic scan froze the main thread.
    const tradesBySymbolIndex = new Map<string, TransactionData[]>();
    for (const t of transactions) {
      if (!isPositionRow(t)) continue;
      const symbol = t.symbol ?? "";
      const list = tradesBySymbolIndex.get(symbol);
      if (list) list.push(t);
      else tradesBySymbolIndex.set(symbol, [t]);
    }
    const openCountByDate = new Map<string, number>();
    for (const trade of openTrades) {
      openCountByDate.set(trade.date, (openCountByDate.get(trade.date) ?? 0) + 1);
    }

    // Generate daily results with full data
    const dailyResults: Record<string, DailyTradingResult> = {};

    // Create entries for all days in range that have data
    // Only include days that fall within the specified dateRange
    Object.keys(dayResults).forEach(dateStr => {
      // Parse the date and check if it's within the range
      const dayDate = new Date(dateStr + "T00:00:00");
      if (dayDate < dateRange.startDate || dayDate > dateRange.endDate) {
        // Skip days outside the date range
        return;
      }

      const result = dayResults[dateStr];
      const trades = txByDate[dateStr] || [];

      // For modal details, we need ALL related trades for symbols that have P&L on this date
      // This includes opens from previous days that were closed on this date
      const allRelatedTrades: TransactionData[] = [...trades];
      const includedIds = new Set(trades.map(t => t.id));

      // Add ALL transactions (from any date) for symbols that have P&L on this
      // date, via the prebuilt index (re-filtering the whole dataset per day
      // per symbol was quadratic).
      Object.keys(result.symbolPnl || {}).forEach(symbol => {
        const allTransactionsForSymbol = tradesBySymbolIndex.get(symbol) ?? [];



        // Add any transactions that aren't already in the trades for this date
        allTransactionsForSymbol.forEach(transaction => {
          if (!includedIds.has(transaction.id)) {
            allRelatedTrades.push(transaction);
            includedIds.add(transaction.id);
          }
        });
      });

      const tradesBySymbol = TradingDataService.groupTradesBySymbol(allRelatedTrades);

      const openCount = openCountByDate.get(dateStr) ?? 0;


      // Override tradesBySymbol P&L with accurate FIFO results for multi-day positions
      Object.keys(result.symbolPnl || {}).forEach(symbol => {
        if (tradesBySymbol[symbol]) {
          // Symbol has trades on this day - update with accurate FIFO P&L
          tradesBySymbol[symbol].pnl = result.symbolPnl[symbol];

          // If symbol has P&L in result.symbolPnl, it means position was closed
          // Always set win/loss based on the P&L, regardless of isOpen flag
          tradesBySymbol[symbol].win = result.symbolPnl[symbol] > 0 ? 1 : 0;
          tradesBySymbol[symbol].loss = result.symbolPnl[symbol] < 0 ? 1 : 0;
          tradesBySymbol[symbol].isOpen = false; // Mark as closed since we have realized P&L
        } else {
          // Symbol has P&L on this date but no trades on this date
          // This happens when position was opened on previous days and closed today

          tradesBySymbol[symbol] = {
            pnl: result.symbolPnl[symbol],
            trades: [], // No trades on this specific day, but P&L was realized
            win: result.symbolPnl[symbol] > 0 ? 1 : 0,
            loss: result.symbolPnl[symbol] < 0 ? 1 : 0,
            isOpen: false
          };
        }
      });



      // Calculate wins/losses from corrected symbol-based results
      const symbolWins = Object.values(tradesBySymbol).reduce((sum, symbol) => sum + symbol.win, 0);
      const symbolLosses = Object.values(tradesBySymbol).reduce((sum, symbol) => sum + symbol.loss, 0);

      dailyResults[dateStr] = {
        date: dateStr,
        pnl: result.pnl,
        trades: result.trades,
        wins: symbolWins, // Use symbol-based wins instead of FIFO wins
        losses: symbolLosses, // Use symbol-based losses instead of FIFO losses
        openCount,
        transactions: trades, // Keep original trades for this date
        tradesBySymbol, // But use enhanced tradesBySymbol with all related trades
      };
    });

    // Calculate summary statistics
    const totalPnL = Object.values(dayResults).reduce((sum, day) => sum + day.pnl, 0);
    const totalTrades = Object.values(dayResults).reduce((sum, day) => sum + day.trades, 0);
    const totalWins = Object.values(dailyResults).reduce((sum, day) => sum + day.wins, 0);
    const totalLosses = Object.values(dailyResults).reduce((sum, day) => sum + day.losses, 0);

    const profitableDays = Object.values(dayResults).filter(day => day.pnl > 0).length;
    const unprofitableDays = Object.values(dayResults).filter(day => day.pnl < 0).length;

    // Win rate should be based on profitable vs unprofitable DAYS, not individual symbol trades
    // This aligns with what we display: "X profitable / Y unprofitable"
    const winRate = (profitableDays + unprofitableDays) > 0
      ? (profitableDays / (profitableDays + unprofitableDays)) * 100
      : 0;

    const tradingDays = Object.keys(dayResults).length;
    const avgPnLPerTrade = totalTrades > 0 ? totalPnL / totalTrades : 0;

    const pnlValues = Object.values(dayResults).map(day => day.pnl);
    const largestWin = pnlValues.length > 0 ? Math.max(...pnlValues) : 0;
    const largestLoss = pnlValues.length > 0 ? Math.min(...pnlValues) : 0;

    return {
      dailyResults,
      openTrades,
      totalPnL,
      totalTrades,
      totalWins,
      totalLosses,
      winRate,
      tradingDays,
      avgPnLPerTrade,
      largestWin,
      largestLoss,
      profitableDays,
      unprofitableDays,
    };
  }

  /**
   * Get today's actual trading data (not yesterday's)
   */
  static getTodayData(transactions: TransactionData[]): {
    todayTrades: number;
    todayPnL: number;
    todayTransactions: TransactionData[];
  } {
    const today = format(new Date(), 'yyyy-MM-dd');
    const todayTransactions = transactions.filter(
      t => t["transaction-date"]?.slice(0, 10) === today && isPositionRow(t)
    );

    const tradesBySymbol = TradingDataService.groupTradesBySymbol(todayTransactions);
    const todayPnL = Object.values(tradesBySymbol)
      .filter(obj => !obj.isOpen)
      .reduce((sum, obj) => sum + obj.pnl, 0);

    return {
      todayTrades: todayTransactions.length,
      todayPnL,
      todayTransactions,
    };
  }

  /**
   * Format number for display
   */
  static formatNumber(n: number): string {
    const abs = Math.abs(n);
    // One decimal place keeps thousands compact (e.g. 36.0k, not 36.03k) so the
    // value fits inside a calendar cell on mobile.
    if (abs >= 1000) return (n / 1000).toFixed(1) + "k";
    if (abs >= 100) return Math.round(n).toString();
    return n.toFixed(2).replace(/\.00$/, "");
  }
}
