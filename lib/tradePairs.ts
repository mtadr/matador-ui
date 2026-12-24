import type { TransactionData } from '@/lib/tradingData';
import { classifyPositionEvent } from '@/lib/transactionLifecycle';

export type TradePair = {
  qty: number;
  openCost: number;
  closeCost?: number;
  openWhen: string;
  closeWhen?: string;
  /** Trade date ('YYYY-MM-DD', the calendar's day key) of the opening leg. */
  openDate: string;
  /** Trade date of the closing leg. */
  closeDate?: string;
  pnl?: number;
  /** P&L over the capital the trade risked: its open cost, or a spread's max loss. */
  pctGain?: number;
  isLong: boolean;
};

/**
 * FIFO-pair a symbol's trades into round-trips. A close of 10 against opens
 * of [1,1,8] becomes 3 round-trips with proportional cost allocation, not one
 * round-trip leaving 9 contracts mistakenly marked open. Unmatched opens
 * become open pairs (no closeCost). Used by the day-detail symbol cards for
 * both the collapsed header label ("2 round-trips · 1 open") and the
 * expanded round-trip rows.
 */
export function pairTradesFifo(trades: TransactionData[]): TradePair[] {
  const sorted = [...trades].sort((a, b) => {
    const ta = new Date(a["executed-at"] || a["transaction-date"] || 0).getTime();
    const tb = new Date(b["executed-at"] || b["transaction-date"] || 0).getTime();
    return ta - tb;
  });
  // `basis` is what the lot risked — its cost, or a spread's max loss.
  type Lot = { qty: number; cost: number; basis: number; when: string; date: string };
  const longOpens: Lot[] = [];
  const shortOpens: Lot[] = [];
  const pairs: TradePair[] = [];
  const toLot = (t: TransactionData): Lot => {
    const cost = Math.abs(parseFloat(t["net-value"] || "0"));
    const reserve = Math.abs(parseFloat(t["capital-reserve"] ?? ""));
    return {
      qty: parseFloat(t.quantity || "1"),
      cost,
      basis: Number.isFinite(reserve) ? reserve : cost,
      when: t["executed-at"] || t["transaction-date"] || "",
      date: t["transaction-date"]?.slice(0, 10) ?? "",
    };
  };
  const matchClose = (openQueue: Lot[], closeLot: Lot, isLong: boolean): Lot => {
    let remainingQty = closeLot.qty;
    let remainingCost = closeLot.cost;
    while (remainingQty > 0 && openQueue.length > 0) {
      const open = openQueue[0];
      const matchQty = Math.min(open.qty, remainingQty);
      const openPortionCost = open.qty > 0 ? (open.cost * matchQty) / open.qty : 0;
      const openPortionBasis = open.qty > 0 ? (open.basis * matchQty) / open.qty : 0;
      const closePortionCost = closeLot.qty > 0 ? (closeLot.cost * matchQty) / closeLot.qty : 0;
      const pnl = isLong ? closePortionCost - openPortionCost : openPortionCost - closePortionCost;
      pairs.push({
        qty: matchQty,
        openCost: openPortionCost,
        closeCost: closePortionCost,
        openWhen: open.when,
        closeWhen: closeLot.when,
        openDate: open.date,
        closeDate: closeLot.date,
        pnl,
        pctGain: openPortionBasis > 0 ? (pnl / openPortionBasis) * 100 : 0,
        isLong,
      });
      open.qty -= matchQty;
      open.cost -= openPortionCost;
      open.basis -= openPortionBasis;
      remainingQty -= matchQty;
      remainingCost -= closePortionCost;
      if (open.qty <= 1e-9) openQueue.shift();
    }
    return { qty: remainingQty, cost: remainingCost, basis: remainingCost, when: closeLot.when, date: closeLot.date };
  };
  // If the close exceeded all opens (reversing into a new position), the
  // remainder opens a new lot on the opposite side.
  const reverse = (rest: Lot, isLong: boolean) => {
    if (rest.qty > 0) (isLong ? shortOpens : longOpens).push(rest);
  };
  for (const t of sorted) {
    const lot = toLot(t);
    // Expirations and assignments arrive as `Receive Deliver` and an
    // Assignment row has no `action` at all — classify, don't read the action.
    const event = classifyPositionEvent(t);
    if (!event) continue;
    if (event.role === "open") {
      (event.side === "short" ? shortOpens : longOpens).push(lot);
    } else if (event.side === "either") {
      // Release (expiration/assignment/exercise): closes at zero against
      // whatever is open, direction taken from the lot it consumes. Any
      // remainder is dropped — the opening leg predates this day's data.
      matchClose(shortOpens, matchClose(longOpens, lot, true), false);
    } else {
      const isLong = event.side === "long";
      reverse(matchClose(isLong ? longOpens : shortOpens, lot, isLong), isLong);
    }
  }
  for (const o of longOpens) {
    if (o.qty > 1e-9) {
      pairs.push({ qty: o.qty, openCost: o.cost, openWhen: o.when, openDate: o.date, isLong: true });
    }
  }
  for (const o of shortOpens) {
    if (o.qty > 1e-9) {
      pairs.push({ qty: o.qty, openCost: o.cost, openWhen: o.when, openDate: o.date, isLong: false });
    }
  }
  return pairs;
}

/**
 * The round-trips that belong to a span of calendar days ('YYYY-MM-DD',
 * inclusive): those that closed inside it, plus ones opened inside it and
 * still open. The calendar hands each day a symbol's trades from the whole
 * loaded window (FIFO needs the earlier opens), so pairing them all and
 * keeping every pair would count lookback and out-of-range round-trips too.
 */
export function pairsInRange(trades: TransactionData[], startDate: string, endDate: string): TradePair[] {
  const inRange = (d: string | undefined) => d !== undefined && d >= startDate && d <= endDate;
  return pairTradesFifo(trades).filter((p) =>
    p.closeCost !== undefined ? inRange(p.closeDate) : inRange(p.openDate),
  );
}

/** A calendar day's round-trips — `pairsInRange` over one day. */
export function pairsForDay(trades: TransactionData[], date: string): TradePair[] {
  return pairsInRange(trades, date, date);
}
