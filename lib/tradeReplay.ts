/**
 * Trade replay domain logic: turn a day's position rows into a time-ordered
 * fill tape, collapse that tape into one marker per candle bar per action, and
 * report what the book looked like at any playhead moment.
 *
 * Kept out of the player component so the grouping and P&L math stay testable
 * and the component stays presentational.
 */

import {
  type ActionCode,
  closeActionCode,
  directionSign,
  isBuyAction,
  isShortPosition,
  openActionCode,
} from "@/lib/positionDirection";
import { etDateKey, isInEtSession } from "@/lib/chart-window";
import type { TradePair } from "@/lib/tradePairs";

export interface ReplayPositionLike {
  id: number;
  symbol: string;
  quantity: number;
  multiplier: number;
  "average-open-price": string | number;
  "close-price": string | number;
  "cost-effect"?: string | null;
  action?: string | null;
  "execution-date"?: string | Date | null;
  "created-at"?: string | null;
  "updated-at"?: string | null;
  "open-date"?: string | null;
  "close-date"?: string | null;
}

/** One leg of one position — the open, or the close. */
export interface ReplayFill {
  timeMs: number;
  code: ActionCode;
  /** Whether this leg put the position on or took it off. */
  leg: "open" | "close";
  qty: number;
  /** Execution price per contract. */
  price: number;
  contract: string;
  multiplier: number;
  /** Cost basis per contract — equals `price` on an open leg. */
  openPrice: number;
  /** Realized P&L booked at this instant. Zero on open legs. */
  realized: number;
}

/** Fills sharing a candle bar and an action code, collapsed into one marker. */
export interface ReplayMarker {
  /** Bar start, epoch ms — where the marker sits on the chart. */
  bucketMs: number;
  /** Latest fill time in the bucket — what the feed shows. */
  timeMs: number;
  code: ActionCode;
  leg: "open" | "close";
  /** True when the contracts changed hands buy-side (BTO or BTC). */
  isBuy: boolean;
  qty: number;
  /** Quantity-weighted average execution price. */
  avgPrice: number;
  /** How many separate fills merged into this marker. */
  orders: number;
  /** Distinct contracts involved, in first-seen order. */
  contracts: string[];
  realized: number;
}

/** Book state at a playhead moment. */
export interface ReplaySnapshot {
  /** Realized P&L from every close leg up to and including the playhead. */
  realized: number;
  /** Contracts still on, net of closes. */
  openQty: number;
  /** Cost basis still at risk, in dollars. */
  exposure: number;
  /** Fill legs elapsed. */
  fills: number;
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const parseMs = (v: unknown): number => {
  if (v == null || v === "") return NaN;
  return v instanceof Date ? v.getTime() : Date.parse(String(v));
};

/**
 * A position is closed when it has a close timestamp and either a non-zero
 * close price or a synthetic id. Synthetic round-trips (id <= 0) are closed by
 * definition — including expired-worthless ones whose close price is $0, which
 * a bare `> 0` test would replay as still open.
 */
function closeLegOf(position: ReplayPositionLike): { ms: number; price: number } | null {
  const closePx = num(position["close-price"]);
  if (closePx <= 0 && position.id > 0) return null;
  const ms = parseMs(position["close-date"] ?? position["updated-at"]);
  if (!Number.isFinite(ms)) return null;
  return { ms, price: closePx };
}

/**
 * Expand position rows into a time-ordered fill tape.
 *
 * Direction comes from `isShortPosition` (cost-effect first), never from the
 * `action` column alone — an untagged short carries the 'Buy to Open' default
 * and would replay as a long, inverting both its arrow and its P&L sign.
 */
export function buildReplayFills(positions: ReplayPositionLike[]): ReplayFill[] {
  const fills: ReplayFill[] = [];

  for (const position of positions) {
    const short = isShortPosition(position);
    const qty = Math.abs(num(position.quantity));
    if (qty === 0) continue;
    const multiplier = num(position.multiplier) || 1;
    const openPrice = num(position["average-open-price"]);

    // Closed round-trips (synthesized) put the real open in
    // `open-date`/`created-at`; `execution-date` is the close moment. Real
    // rows only have `execution-date` as the open. Fall through in priority
    // order so both shapes replay correctly.
    const openMs = parseMs(
      position["open-date"] ?? position["created-at"] ?? position["execution-date"],
    );
    if (Number.isFinite(openMs)) {
      fills.push({
        timeMs: openMs,
        code: openActionCode(short),
        leg: "open",
        qty,
        price: openPrice,
        contract: position.symbol,
        multiplier,
        openPrice,
        realized: 0,
      });
    }

    const close = closeLegOf(position);
    if (close) {
      fills.push({
        timeMs: close.ms,
        code: closeActionCode(short),
        leg: "close",
        qty,
        price: close.price,
        contract: position.symbol,
        multiplier,
        openPrice,
        realized:
          qty * (close.price - openPrice) * multiplier * directionSign(short),
      });
    }
  }

  return fills.sort((a, b) => a.timeMs - b.timeMs);
}

/**
 * A FIFO round-trip (the calendar day view's trade card) as a replay row.
 * `id` must be <= 0: synthetic rows count as closed even at a $0 close (an
 * expired-worthless contract). An unclosed pair has no close date, so it
 * replays as still open.
 */
export function replayRowFromPair(
  symbol: string,
  pair: TradePair,
  multiplier: number,
  id: number,
): ReplayPositionLike {
  const perContract = (cost: number) => (pair.qty > 0 ? cost / pair.qty / multiplier : 0);
  return {
    id,
    symbol,
    quantity: pair.qty,
    multiplier,
    "average-open-price": perContract(pair.openCost),
    "close-price": perContract(pair.closeCost ?? 0),
    "cost-effect": pair.isLong ? "Debit" : "Credit",
    "open-date": pair.openWhen || null,
    "close-date": pair.closeCost !== undefined ? pair.closeWhen ?? null : null,
  };
}

/**
 * Collapse the tape into one marker per (bar, action code). Keying on the code
 * rather than buy/sell keeps a long open and a short open in the same bar
 * distinguishable — they'd otherwise average into one nonsense price.
 *
 * `bucketSecs` is the candle interval: a busy minute that fired fourteen
 * separate BTOs becomes a single `BTO 27 @ 1.52` arrow.
 */
export function groupFillsIntoMarkers(
  fills: ReplayFill[],
  bucketSecs: number,
): ReplayMarker[] {
  const bucketMs = Math.max(1, bucketSecs) * 1000;
  const byBucket = new Map<string, ReplayMarker>();
  // Running qty × price per bucket, kept alongside so `avgPrice` stays a true
  // quantity-weighted mean as fills accumulate.
  const notional = new Map<string, number>();

  for (const fill of fills) {
    const bucket = Math.floor(fill.timeMs / bucketMs) * bucketMs;
    const key = `${bucket}|${fill.code}`;
    const existing = byBucket.get(key);
    if (!existing) {
      byBucket.set(key, {
        bucketMs: bucket,
        timeMs: fill.timeMs,
        code: fill.code,
        leg: fill.leg,
        isBuy: isBuyAction(fill.code),
        qty: fill.qty,
        avgPrice: fill.price,
        orders: 1,
        contracts: [fill.contract],
        realized: fill.realized,
      });
      notional.set(key, fill.qty * fill.price);
      continue;
    }
    const total = (notional.get(key) ?? 0) + fill.qty * fill.price;
    notional.set(key, total);
    existing.qty += fill.qty;
    existing.avgPrice = existing.qty > 0 ? total / existing.qty : 0;
    existing.orders += 1;
    existing.realized += fill.realized;
    existing.timeMs = Math.max(existing.timeMs, fill.timeMs);
    if (!existing.contracts.includes(fill.contract)) {
      existing.contracts.push(fill.contract);
    }
  }

  return Array.from(byBucket.values()).sort(
    (a, b) => a.bucketMs - b.bucketMs || (a.isBuy === b.isBuy ? 0 : a.isBuy ? -1 : 1),
  );
}

/**
 * What the book looked like at `atMs`. Exposure is cost basis still at risk:
 * opens add their execution price, closes release the basis they were opened
 * at (not their exit price), so a winning close doesn't leave phantom risk.
 */
export function snapshotAt(fills: ReplayFill[], atMs: number): ReplaySnapshot {
  const snapshot: ReplaySnapshot = { realized: 0, openQty: 0, exposure: 0, fills: 0 };

  for (const fill of fills) {
    if (fill.timeMs > atMs) break;
    snapshot.fills += 1;
    const basis = fill.qty * fill.openPrice * fill.multiplier;
    if (fill.leg === "open") {
      snapshot.openQty += fill.qty;
      snapshot.exposure += basis;
    } else {
      snapshot.openQty -= fill.qty;
      snapshot.exposure -= basis;
      snapshot.realized += fill.realized;
    }
  }

  snapshot.openQty = Math.max(0, snapshot.openQty);
  snapshot.exposure = Math.max(0, snapshot.exposure);
  return snapshot;
}

/** What is still on at the playhead, netted per contract. */
export interface OpenLot {
  contract: string;
  qty: number;
  /** Quantity-weighted cost basis per contract. */
  avgOpenPrice: number;
  multiplier: number;
  /** +1 long, -1 short — which way the mark has to move to make money. */
  sign: 1 | -1;
}

/**
 * The open book at `atMs`, per contract.
 *
 * Closes release the basis they were opened at (`openPrice`), not their exit
 * price, so the remaining lot keeps its true average cost — the same rule
 * `snapshotAt` uses for exposure. Direction comes from the leg's action code:
 * a short opens STO and closes BTC, and marking one as a long would flip the
 * sign of its unrealized P&L.
 */
export function openLotsAt(fills: ReplayFill[], atMs: number): OpenLot[] {
  const byContract = new Map<
    string,
    { qty: number; notional: number; multiplier: number; sign: 1 | -1 }
  >();

  for (const fill of fills) {
    if (fill.timeMs > atMs) break;
    const sign: 1 | -1 = fill.code === "STO" || fill.code === "BTC" ? -1 : 1;
    const entry = byContract.get(fill.contract) ?? {
      qty: 0,
      notional: 0,
      multiplier: fill.multiplier,
      sign,
    };
    const delta = fill.leg === "open" ? fill.qty : -fill.qty;
    entry.qty += delta;
    entry.notional += delta * fill.openPrice;
    entry.multiplier = fill.multiplier;
    if (fill.leg === "open") entry.sign = sign;
    byContract.set(fill.contract, entry);
  }

  const lots: OpenLot[] = [];
  for (const [contract, entry] of byContract) {
    if (entry.qty <= 0) continue;
    lots.push({
      contract,
      qty: entry.qty,
      avgOpenPrice: entry.notional / entry.qty,
      multiplier: entry.multiplier,
      sign: entry.sign,
    });
  }
  return lots;
}

/** Mark-to-market of the open lots, and how much of it we could actually price. */
export interface ReplayUnrealized {
  /** P&L of the lots that had a mark, in dollars. */
  value: number;
  /** Lots priced against a live mark. */
  priced: number;
  /** Lots the replay has no quote for at this moment. */
  unpriced: number;
}

/**
 * Unrealized P&L at the playhead. `markOf` returns the contract's mark at that
 * moment, or null when the option series doesn't reach back this far.
 *
 * Unpriced lots are reported rather than silently valued at cost: a position
 * with no quote is unknown, not flat, and the readout says which it is.
 */
export function unrealizedAt(
  lots: readonly OpenLot[],
  markOf: (contract: string) => number | null,
): ReplayUnrealized {
  let value = 0;
  let priced = 0;
  let unpriced = 0;

  for (const lot of lots) {
    const mark = markOf(lot.contract);
    if (mark === null || !Number.isFinite(mark)) {
      unpriced += 1;
      continue;
    }
    priced += 1;
    value += lot.qty * (mark - lot.avgOpenPrice) * lot.multiplier * lot.sign;
  }

  return { value, priced, unpriced };
}

/** One point of the replay's running P&L, sampled on a candle bar. */
export interface EquityPoint {
  /** Bar start, epoch ms. */
  tMs: number;
  /** Realized so far plus the open book marked to that moment. */
  pl: number;
  /** The open book alone, marked to that moment (0 when flat). */
  unrealized?: number;
  /** False when a lot open at that bar had no quote — the point understates. */
  complete: boolean;
}

/**
 * The session's P&L curve, one sample per candle bar.
 *
 * Sampled on the bar grid rather than on fills alone because drawdown lives
 * between the fills: a position that ran $900 against you and came back flat
 * has a realized curve that never moves. Marking the open book at every bar is
 * what makes that visible.
 *
 * Built once for the whole session and indexed by the playhead's bar, so
 * scrubbing and playback don't re-walk the tape on every frame.
 */
export function equityCurve(
  fills: ReplayFill[],
  barTimesSec: readonly number[],
  markOf: (contract: string, atMs: number) => number | null,
): EquityPoint[] {
  return barTimesSec.map((tSec) => {
    const tMs = tSec * 1000;
    const { realized } = snapshotAt(fills, tMs);
    const open = unrealizedAt(openLotsAt(fills, tMs), (contract) => markOf(contract, tMs));
    return {
      tMs,
      pl: realized + open.value,
      unrealized: open.value,
      complete: open.unpriced === 0,
    };
  });
}

export interface DrawdownPoint {
  /** Worst peak-to-trough decline up to and including this bar, as a positive
   *  number of dollars. Zero when the curve has only gone up. */
  drawdown: number;
  /** False once any bar up to here was missing a quote — the figure is a floor. */
  complete: boolean;
}

/**
 * Running max drawdown of the curve.
 *
 * The high-water mark starts at zero, not at the curve's first value: before
 * the first trade the book is flat, and a position that only ever lost money
 * has drawn down by its whole loss, not by nothing.
 */
export function runningDrawdown(curve: readonly EquityPoint[]): DrawdownPoint[] {
  const out: DrawdownPoint[] = [];
  let peak = 0;
  let worst = 0;
  let complete = true;
  for (const point of curve) {
    peak = Math.max(peak, point.pl);
    worst = Math.max(worst, peak - point.pl);
    complete = complete && point.complete;
    out.push({ drawdown: worst, complete });
  }
  return out;
}

export interface MaxGainPoint {
  /** Best the open book was ever up, marked to market, up to and including
   *  this bar — dollars, never below zero. The mirror of drawdown: how much
   *  was on the table, not how much was kept. */
  gain: number;
  /** False once any bar up to here was missing a quote — the figure is a floor. */
  complete: boolean;
}

/**
 * Running max unrealized gain (max favorable excursion) of the curve: the
 * peak of the open book's mark-to-market. Realized P&L is left out on
 * purpose — banking a winner is not "unrealized", and a flat book adds
 * nothing.
 */
export function runningMaxGain(curve: readonly EquityPoint[]): MaxGainPoint[] {
  const out: MaxGainPoint[] = [];
  let best = 0;
  let complete = true;
  for (const point of curve) {
    best = Math.max(best, point.unrealized ?? 0);
    complete = complete && point.complete;
    out.push({ gain: best, complete });
  }
  return out;
}

/**
 * Last quoted mark at or before `atMs`, or null when the series starts later.
 *
 * Binary search, not a scan: this runs once per open contract on every
 * animation frame while the tape plays, against a full session of quotes.
 */
export function markAt(
  points: readonly { t: number; mark: number }[],
  atMs: number,
): number | null {
  const cutoff = Math.floor(atMs / 1000);
  let lo = 0;
  let hi = points.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= cutoff) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  // Walk back over any zero/blank marks — a quote row without a price is not
  // a price of zero.
  for (let i = idx; i >= 0; i--) {
    if (points[i].mark > 0) return points[i].mark;
  }
  return null;
}

/**
 * Bars belonging to the ET extended session of `dateKey`, in order.
 *
 * A bare calendar-day match is not enough. The quote store carries overnight
 * prints just after ET midnight — the tail of the previous evening's session,
 * which shares the new day's date but not its tape. Left in, they become the
 * session's first bars, and everything anchored on `candles[0]` (the replay
 * timeline, the price axis, the follow window) starts nine hours early on
 * three stray ticks.
 */
export function selectSessionCandles<T extends { time: number }>(
  candles: T[],
  dateKey: string,
): T[] {
  return candles
    .filter((c) => isInEtSession(c.time * 1000, dateKey))
    .sort((a, b) => a.time - b.time);
}

export interface ReplayTimeline {
  /** First session bar, epoch ms. */
  start: number;
  /** Last session bar plus one bar, epoch ms. */
  end: number;
  barMs: number;
  /** Where the playhead sits when the player opens. */
  openAt: number;
}

/** Playhead lead-in before the first fill, so the open shows context. */
const DEFAULT_LEAD_IN_MS = 10 * 60_000;

/**
 * Timeline for one session's replay.
 *
 * Widened by fills that landed outside the bars, but only by fills on
 * `dateKey`: a synthetic round-trip carries its real `open-date` from a prior
 * session, and letting one of those widen the tape drags the start back a
 * whole day. Off-day fills stay on the tape — `snapshotAt` must still count
 * them, the position genuinely was already on — they just don't move the
 * bounds.
 *
 * `openAt` parks the playhead a lead-in before the day's first fill, so the
 * player never opens on an empty chart with the action hours away.
 */
export function replayTimeline(
  session: { time: number }[],
  fills: ReplayFill[],
  barMs: number,
  dateKey: string,
  leadInMs: number = DEFAULT_LEAD_IN_MS,
): ReplayTimeline | null {
  if (session.length === 0) return null;

  let start = session[0].time * 1000;
  let end = session[session.length - 1].time * 1000 + barMs;

  let firstFill: number | null = null;
  for (const fill of fills) {
    if (etDateKey(fill.timeMs) !== dateKey) continue;
    start = Math.min(start, fill.timeMs);
    end = Math.max(end, fill.timeMs + barMs);
    firstFill = firstFill === null ? fill.timeMs : Math.min(firstFill, fill.timeMs);
  }

  const openAt =
    firstFill === null ? start : Math.min(Math.max(firstFill - leadInMs, start), end);

  return { start, end, barMs, openAt };
}

/** The contract most recently traded at or before `atMs`, if any. */
export function activeContractAt(fills: ReplayFill[], atMs: number): string | null {
  let contract: string | null = null;
  for (const fill of fills) {
    if (fill.timeMs > atMs) break;
    contract = fill.contract;
  }
  return contract;
}

/** Distinct contracts on the tape, ordered by first fill. */
export function contractsOf(fills: ReplayFill[]): string[] {
  const seen: string[] = [];
  for (const fill of fills) {
    if (!seen.includes(fill.contract)) seen.push(fill.contract);
  }
  return seen;
}

/** One option-track sample, sitting on exactly one underlying candle. */
export interface AlignedOptionPoint {
  /** Bar start, epoch seconds — identical to the candle grid's. */
  t: number;
  bid: number | null;
  ask: number | null;
  /** Null renders as whitespace: the bar exists, the contract had no price. */
  mark: number | null;
  /**
   * True when `mark` is the prior session's close carried into a bar that
   * predates the contract's first quote of the day. Drawn dimmer than live
   * quotes — it holds the axis open across the pre-open bars, it is not a
   * price anyone could have traded at.
   */
  carried: boolean;
}

interface RawOptionPoint {
  /** Epoch seconds. */
  t: number;
  bid: number | null;
  ask: number | null;
  mark: number;
}

/**
 * Resample an option's NBBO series onto the underlying's candle grid.
 *
 * This is what makes the replay's two panes agree. The raw series is
 * irregular — bursts of quotes around fills, minutes of nothing between — so
 * drawing it on its own time scale spaces points by index and puts 11:48 in a
 * different column than the candle chart does. One sample per bar, keyed to
 * the bar's own timestamp, gives both series the same domain AND the same
 * logical indices, so a single visible range drives both.
 *
 * Each bar takes the last quote that printed before the next bar opens, which
 * is the same "last price in the bar" rule the candles themselves use. Gaps
 * inside the quoted range carry the previous quote forward (a mark line is
 * flat while nothing trades); bars past the final quote stay whitespace rather
 * than dragging a flat line out to the post-market close.
 *
 * `priorCloseMark` fills the bars before the first quote — options don't quote
 * premarket while the underlying's candles run from 04:00, and that gap is
 * exactly the misalignment being fixed. Omit it and those bars stay empty.
 */
export function alignOptionSeriesToBars(
  points: readonly RawOptionPoint[],
  barTimes: readonly number[],
  priorCloseMark: number | null = null,
): AlignedOptionPoint[] {
  const lastQuoteT = points.length > 0 ? points[points.length - 1].t : null;
  const aligned: AlignedOptionPoint[] = [];
  let cursor = 0;
  let carriedForward: RawOptionPoint | null = null;

  for (let i = 0; i < barTimes.length; i++) {
    const t = barTimes[i];
    // Infinity on the final bar: the caller has already clipped the series to
    // the session, so whatever is left belongs to that bar.
    const barEnd = i + 1 < barTimes.length ? barTimes[i + 1] : Infinity;
    while (cursor < points.length && points[cursor].t < barEnd) {
      carriedForward = points[cursor];
      cursor++;
    }

    if (carriedForward === null) {
      aligned.push(
        priorCloseMark !== null && priorCloseMark > 0
          ? { t, bid: null, ask: null, mark: priorCloseMark, carried: true }
          : { t, bid: null, ask: null, mark: null, carried: false },
      );
      continue;
    }
    if (lastQuoteT !== null && t > lastQuoteT) {
      aligned.push({ t, bid: null, ask: null, mark: null, carried: false });
      continue;
    }
    aligned.push({
      t,
      bid: carriedForward.bid,
      ask: carriedForward.ask,
      mark: carriedForward.mark > 0 ? carriedForward.mark : null,
      carried: false,
    });
  }

  return aligned;
}
