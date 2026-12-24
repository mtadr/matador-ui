export type CapitalTxn = {
  id?: number | string;
  action?: string;
  symbol?: string;
  quantity?: string;
  'net-value'?: string;
  'transaction-date'?: string;
  'executed-at'?: string;
  'transaction-type'?: string;
  'transaction-sub-type'?: string;
  'account-number'?: string;
  'instrument-type'?: string;
  /** Capital the open ties up when that is not its net-value: a paper
   *  spread rung's max loss (transactionsService folds the legs into one row). */
  'capital-reserve'?: string;
  mode?: 'live' | 'paper';
};

export type DayCapital = {
  /** Deployed at 00:00 ET — capital carried in from prior days. */
  carryIn: number;
  /** Maximum deployed at any instant during the day. */
  peak: number;
  /** When the peak occurred; null means the carry-in was never exceeded. */
  peakAtMs: number | null;
  /** Distinct positions live at the peak (one per contract symbol). */
  peakPositions: number;
  /** Option contracts live at the peak. */
  peakContracts: number;
  /** Equity shares live at the peak — counted apart from contracts so the UI
   *  never labels 1,000 shares as 1,000 contracts. */
  peakShares: number;
  /** Deployed after the day's last event. */
  carryOut: number;
  /** An opening leg is missing from the loaded window, so `peak` is a floor. */
  isLowerBound: boolean;
  /** Credit received on short legs live at the peak (they read low — see LIMITATIONS). */
  shortOpenNotional: number;
};

export type CapitalTimeline = {
  byDate: Record<string, DayCapital>;
  windowStart: string;
  windowEnd: string;
  skippedRows: number;
};

type Side = 'long' | 'short' | 'either';
type Kind = 'open' | 'close' | 'release';

type CapEvent = {
  id: string;
  key: string;
  kind: Kind;
  side: Side;
  qty: number;
  notional: number;
  date: string;
  atMs: number;
  expiry: string | null;
  isShort: boolean;
  isOption: boolean;
};

type Lot = { qty: number; reserve: number; isShort: boolean; isOption: boolean; expiry: string | null };

/** Half a cent — below this, a difference is float noise, not money. */
const EPS = 1e-6;
const PEAK_EPS = 0.005;

const cents = (n: number) => Math.round(n * 100) / 100;

/** OCC contract expiry as a lexicographically comparable 'YYYY-MM-DD'.
 *  Mirrors `parseOptionSymbol`'s root-plus-space handling, but returns a
 *  string rather than a Date — that Date is pinned to a fixed -05:00 offset,
 *  which lands at 01:00 ET for the seven months of the year under EDT and
 *  would misjudge day boundaries. Equities return null and are never swept. */
const OCC = /^[A-Z]+\s+(\d{2})(\d{2})(\d{2})[CP]\d{8}$/;
function occExpiry(symbol: string): string | null {
  const m = OCC.exec(symbol);
  return m ? `20${m[1]}-${m[2]}-${m[3]}` : null;
}

function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Classify a row into a capital event.
 *
 * Sub-type is read BEFORE action, and that order is load-bearing rather than
 * stylistic: an Expiration row carries `action: 'Sell to Close'` (so an
 * action-first reader gets it right by luck) while an Assignment row carries
 * no `action` at all (so an action-first reader silently strands its reserve
 * forever). Substring matching, not an exact whitelist, so
 * `Cash Settled Expiration` and future variants land without a code change.
 */
function classify(t: CapitalTxn): { kind: Kind; side: Side } | null {
  const type = t['transaction-type'] ?? '';
  const action = (t.action ?? '').toLowerCase();
  if (type === 'Trade') {
    if (action.includes('buy to open')) return { kind: 'open', side: 'long' };
    if (action.includes('sell to open')) return { kind: 'open', side: 'short' };
    if (action.includes('sell to close')) return { kind: 'close', side: 'long' };
    if (action.includes('buy to close')) return { kind: 'close', side: 'short' };
    return null;
  }
  if (type !== 'Receive Deliver') return null;
  const sub = (t['transaction-sub-type'] ?? '').toLowerCase();
  if (/expir|assign|exerc|settle|removal/.test(sub)) return { kind: 'release', side: 'either' };
  const both = `${sub} ${action}`;
  if (both.includes('to open')) {
    return { kind: 'open', side: both.includes('sell') ? 'short' : 'long' };
  }
  if (both.includes('to close')) {
    return { kind: 'close', side: both.includes('buy') ? 'short' : 'long' };
  }
  return null;
}

function toEvent(t: CapitalTxn): CapEvent | null {
  const c = classify(t);
  const symbol = t.symbol;
  const date = (t['transaction-date'] ?? '').slice(0, 10);
  if (!c || !symbol || !date) return null;
  const qty = Math.abs(Number(t.quantity ?? 0));
  const atMs = t['executed-at'] ? Date.parse(t['executed-at']) : Date.parse(`${date}T00:00:00-05:00`);
  if (!Number.isFinite(qty) || qty <= EPS || !Number.isFinite(atMs)) return null;
  const reserve = c.kind === 'open' ? parseFloat(t['capital-reserve'] ?? '') : NaN;
  const raw = Number.isFinite(reserve) ? Math.abs(reserve) : Math.abs(parseFloat(t['net-value'] ?? '0'));
  const expiry = occExpiry(symbol);
  return {
    id: String(t.id ?? ''),
    key: `${t.mode ?? 'live'}|${t['account-number'] ?? ''}|${symbol}`,
    kind: c.kind,
    side: c.side,
    qty,
    // A release row carries net-value "0.0" with effect "None" — never read a
    // price off it. The reserve comes from the lot it consumes.
    notional: c.kind === 'release' || !Number.isFinite(raw) ? 0 : cents(raw),
    date,
    atMs,
    expiry,
    isShort: c.side === 'short',
    isOption: expiry !== null || (t['instrument-type'] ?? '').includes('Option'),
  };
}

/**
 * Paper close legs are stamped from `position.updated_at` rather than a fill
 * time, so a close can sort ahead of its own open and fabricate an orphan.
 * Nudge such a close to just after that day's first open for its key.
 *
 * Scoped to the SAME transaction-date, and deliberately so. Clamping against
 * the key's first open across all dates drags a genuine orphan close — one
 * whose open predates the fetched window — forward onto a later re-entry into
 * the same contract. There it consumes the re-entry's lot, erasing that
 * position from the peak entirely and silencing the isLowerBound flag that
 * exists to report exactly this gap.
 *
 * The +1ms matters too: it puts the open in an earlier batch, so the open is
 * sampled at its high-water mark before this close releases it.
 */
function clampCloseTimes(events: CapEvent[]): void {
  const firstOpen = new Map<string, number>();
  for (const e of events) {
    if (e.kind !== 'open') continue;
    const k = `${e.key}|${e.date}`;
    const prev = firstOpen.get(k);
    if (prev === undefined || e.atMs < prev) firstOpen.set(k, e.atMs);
  }
  for (const e of events) {
    if (e.kind === 'open') continue;
    const open = firstOpen.get(`${e.key}|${e.date}`);
    if (open !== undefined && e.atMs < open) e.atMs = open + 1;
  }
}

function sortEvents(events: CapEvent[]): void {
  events.sort(
    (a, b) =>
      a.atMs - b.atMs ||
      // Opens before closes within a batch, so a same-instant close finds its
      // own lot instead of raising a spurious orphan.
      (a.kind === b.kind ? 0 : a.kind === 'open' ? -1 : 1) ||
      a.id.localeCompare(b.id),
  );
}

/** Mutable walk state, kept in one object so the helpers below stay short. */
type Walk = {
  longQ: Map<string, Lot[]>;
  shortQ: Map<string, Lot[]>;
  swept: Map<string, number>;
  live: Map<string, number>;
  deployed: number;
  contracts: number;
  shares: number;
  shortNotional: number;
  tainted: boolean;
};

function newWalk(): Walk {
  return {
    longQ: new Map(),
    shortQ: new Map(),
    swept: new Map(),
    live: new Map(),
    deployed: 0,
    contracts: 0,
    shares: 0,
    shortNotional: 0,
    tainted: false,
  };
}

/** Options are counted in contracts, everything else in shares. */
function addQty(w: Walk, lot: { isOption: boolean }, qty: number): void {
  if (lot.isOption) w.contracts += qty;
  else w.shares += qty;
}

function queueFor(w: Walk, side: Side, key: string): Lot[] {
  const map = side === 'short' ? w.shortQ : w.longQ;
  let q = map.get(key);
  if (!q) {
    q = [];
    map.set(key, q);
  }
  return q;
}

function dropLot(w: Walk, key: string, lot: Lot): void {
  w.deployed -= lot.reserve;
  if (lot.isShort) w.shortNotional -= lot.reserve;
  lot.reserve = 0;
  const n = (w.live.get(key) ?? 1) - 1;
  if (n <= 0) w.live.delete(key);
  else w.live.set(key, n);
}

function applyOpen(w: Walk, e: CapEvent): void {
  queueFor(w, e.side, e.key).push({
    qty: e.qty,
    reserve: e.notional,
    isShort: e.isShort,
    isOption: e.isOption,
    expiry: e.expiry,
  });
  w.deployed += e.notional;
  addQty(w, e, e.qty);
  if (e.isShort) w.shortNotional += e.notional;
  w.live.set(e.key, (w.live.get(e.key) ?? 0) + 1);
}

/** Drain `qty` from one queue, releasing reserve proportionally. Returns the
 *  quantity that found no lot to consume. */
function drain(w: Walk, key: string, q: Lot[], qty: number): number {
  let remaining = qty;
  while (remaining > EPS && q.length > 0) {
    const lot = q[0];
    const matched = Math.min(lot.qty, remaining);
    const freed = lot.qty > 0 ? lot.reserve * (matched / lot.qty) : 0;
    lot.qty -= matched;
    lot.reserve -= freed;
    w.deployed -= freed;
    if (lot.isShort) w.shortNotional -= freed;
    addQty(w, lot, -matched);
    remaining -= matched;
    if (lot.qty <= EPS) {
      dropLot(w, key, lot);
      q.shift();
    }
  }
  return remaining;
}

function applyClose(w: Walk, e: CapEvent): void {
  let remaining =
    e.side === 'either'
      ? drain(w, e.key, queueFor(w, 'short', e.key), drain(w, e.key, queueFor(w, 'long', e.key), e.qty))
      : drain(w, e.key, queueFor(w, e.side, e.key), e.qty);

  // Quantity the expiry sweep already released: its reserve came back at the
  // rollover, so a late Receive Deliver row for the same contract must not be
  // read as evidence of a missing open.
  const swept = w.swept.get(e.key) ?? 0;
  if (remaining > EPS && swept > 0) {
    const absorbed = Math.min(remaining, swept);
    w.swept.set(e.key, swept - absorbed);
    remaining -= absorbed;
  }

  // A close with no lot behind it means the open predates the loaded window.
  // Flag it and subtract nothing — inventing a reserve from an exit price
  // would be a guess, and going negative would poison every later sample.
  if (remaining > EPS) w.tainted = true;
  if (w.deployed < 0) w.deployed = 0;
}

function sweepExpired(w: Walk, dayEntering: string): void {
  for (const map of [w.longQ, w.shortQ]) {
    for (const [key, q] of map) {
      for (let i = q.length - 1; i >= 0; i--) {
        const lot = q[i];
        // An option expiring on D is still deployed during D.
        if (!lot.expiry || lot.expiry >= dayEntering) continue;
        addQty(w, lot, -lot.qty);
        w.swept.set(key, (w.swept.get(key) ?? 0) + lot.qty);
        dropLot(w, key, lot);
        q.splice(i, 1);
      }
    }
  }
}

function boundary(w: Walk): DayCapital {
  const at = cents(w.deployed);
  return {
    carryIn: at,
    peak: at,
    peakAtMs: null,
    peakPositions: w.live.size,
    peakContracts: w.contracts,
    peakShares: w.shares,
    carryOut: at,
    isLowerBound: w.tainted,
    shortOpenNotional: cents(w.shortNotional),
  };
}

function sample(day: DayCapital, w: Walk, atMs: number): void {
  const at = cents(w.deployed);
  if (at > day.peak + PEAK_EPS) {
    day.peak = at;
    day.peakAtMs = atMs;
    day.peakPositions = w.live.size;
    day.peakContracts = w.contracts;
    day.peakShares = w.shares;
    day.shortOpenNotional = cents(w.shortNotional);
  }
  day.carryOut = at;
  day.isLowerBound = w.tainted;
}

/**
 * Replay the whole transaction set once and report peak deployed capital for
 * every ET date in [windowStart, windowEnd] — including weekends, holidays
 * and days with no activity at all, so capital parked over a weekend reads as
 * held rather than as zero.
 */
export function buildCapitalTimeline(
  transactions: CapitalTxn[],
  windowStart: string,
  windowEnd: string,
): CapitalTimeline {
  const byDate: Record<string, DayCapital> = {};
  const events: CapEvent[] = [];
  const seen = new Set<string>();
  let skipped = 0;

  for (const t of transactions) {
    const e = toEvent(t);
    if (!e) {
      // Only rows that looked like trades count as skipped; money movements
      // and other non-position rows are simply not our business.
      if (t['transaction-type'] === 'Trade' || t['transaction-type'] === 'Receive Deliver') skipped++;
      continue;
    }
    if (e.id && seen.has(e.id)) continue;
    if (e.id) seen.add(e.id);
    events.push(e);
  }

  clampCloseTimes(events);
  sortEvents(events);

  const w = newWalk();
  let i = 0;
  // Anything dated before the window still shapes the opening balance.
  for (; i < events.length && events[i].date < windowStart; i++) applyEvent(w, events[i]);

  let cursor = windowStart;
  sweepExpired(w, cursor);
  byDate[cursor] = boundary(w);

  const advanceTo = (target: string) => {
    const limit = target < windowEnd ? target : windowEnd;
    while (cursor < limit) {
      cursor = nextDay(cursor);
      sweepExpired(w, cursor);
      byDate[cursor] = boundary(w);
    }
  };

  while (i < events.length) {
    const atMs = events[i].atMs;
    const date = events[i].date;
    advanceTo(date);
    // Apply every event sharing this instant, THEN sample once: a roll (close
    // ten, open ten at the same timestamp) must read flat, not as a 2x spike.
    while (i < events.length && events[i].atMs === atMs) applyEvent(w, events[i++]);
    const day = byDate[date];
    if (day) sample(day, w, atMs);
  }
  advanceTo(windowEnd);

  return { byDate, windowStart, windowEnd, skippedRows: skipped };
}

function applyEvent(w: Walk, e: CapEvent): void {
  if (e.kind === 'open') applyOpen(w, e);
  else applyClose(w, e);
}

export function capitalForDay(timeline: CapitalTimeline, date: string): DayCapital | null {
  return timeline.byDate[date] ?? null;
}

/**
 * P&L as a percent of the most capital tied up at once — the return on what
 * the day actually needed, not on total opened volume (100 round-trips through
 * one $5k slot is $5k at risk, not $500k). Null when nothing was deployed.
 */
export function returnOnPeakCapital(pnl: number, capital: DayCapital | null | undefined): number | null {
  if (!capital || capital.peak <= 0) return null;
  return (pnl / capital.peak) * 100;
}

/** Range roll-up: the largest single-day peak, not a sum. Returns null when
 *  the range reaches outside the replayed window — a peak measured over a
 *  partial range would understate without saying so. */
export function peakCapitalOverRange(
  timeline: CapitalTimeline,
  startDate: string,
  endDate: string,
): DayCapital | null {
  if (startDate < timeline.windowStart || endDate > timeline.windowEnd) return null;
  let best: DayCapital | null = null;
  // The flag is OR-ed across the whole range, not taken from the winning day.
  // An incomplete Tuesday makes the range's answer a floor even when the peak
  // landed on a fully-reconstructed Thursday.
  let tainted = false;
  for (let d = startDate; d <= endDate; d = nextDay(d)) {
    const day = timeline.byDate[d];
    if (!day) continue;
    tainted = tainted || day.isLowerBound;
    if (!best || day.peak > best.peak) best = day;
  }
  // A copy, so callers can never mutate a byDate entry.
  return best ? { ...best, isLowerBound: tainted } : null;
}

