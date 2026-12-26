/**
 * A made-up market. Every price here comes from random curves, not from any
 * exchange or data company. The same moment always gives the same price, so
 * charts, quotes and fills agree with each other.
 */
import { COMPANIES_BY_WEEKDAY, strikeStepFor } from '@/lib/kit/companies';
import { DAY, MINUTE, addDays, daysBetween, etTime, inSession, marketTime, isTradingDay, lastSessionMoment, todayKey, weekday } from '@/lib/kit/clock';
import { hash01, seedOf, smoothNoise } from '@/lib/kit/random';
import { roundToTick, tickFor } from '@/lib/priceTick';

interface Listing {
  /** The price the made-up curve moves around. */
  level: number;
  /** Yearly volatility: 0.15 is calm, 0.6 is wild. */
  vol: number;
  strikeStep: number;
}

export const LISTINGS: Record<string, Listing> = {
  ...Object.fromEntries(COMPANIES_BY_WEEKDAY.flat().map(({ symbol, level, vol }) => [symbol, { level, vol, strikeStep: strikeStepFor(level) }])),
  // The symbols in the scripted trades.
  SPY: { level: 600, vol: 0.15, strikeStep: 1 },
  QQQ: { level: 520, vol: 0.2, strikeStep: 1 },
  AAPL: { level: 240, vol: 0.26, strikeStep: 2.5 },
  MSFT: { level: 430, vol: 0.24, strikeStep: 5 },
  NVDA: { level: 150, vol: 0.48, strikeStep: 2.5 },
  AMD: { level: 140, vol: 0.5, strikeStep: 2.5 },
  TSLA: { level: 330, vol: 0.6, strikeStep: 5 },
  META: { level: 580, vol: 0.34, strikeStep: 5 },
};

const invented = new Map<string, Listing>();

/** A symbol's listing. One that is not in the list gets made-up numbers, the same ones every time. */
export function listingOf(symbol: string): Listing | null {
  if (Object.hasOwn(LISTINGS, symbol)) return LISTINGS[symbol];
  if (!/^[A-Z]{1,6}$/.test(symbol)) return null;
  let known = invented.get(symbol);
  if (!known) {
    const seed = seedOf(symbol);
    const level = Math.round(30 + 270 * hash01(seed, 1));
    known = { level, vol: 0.2 + 0.3 * hash01(seed, 2), strikeStep: strikeStepFor(level) };
    invented.set(symbol, known);
  }
  return known;
}

export type OptionKind = 'call' | 'put';

/** Curve lengths from 40 days down to 20 seconds, each half the one before. */
const CURVES = Array.from({ length: 18 }, (_, i) => (40 * DAY) / 2 ** i);
const FAST_CURVES = CURVES.filter((p) => p <= 45 * MINUTE);

function curveSum(symbol: string, ms: number, curves: number[]): number {
  const { vol } = listingOf(symbol)!;
  const daily = vol / Math.sqrt(252);
  const seed = seedOf(symbol);
  return curves.reduce((sum, period, i) => sum + daily * 0.62 * Math.sqrt(period / DAY) * smoothNoise(seed + i + curves.length * 7919, ms / period), 0);
}

/** The stock's price at a moment. Outside the session it keeps moving gently around the last price. */
export function stockPrice(symbol: string, ms: number): number {
  const anchor = lastSessionMoment(ms);
  const drift = curveSum(symbol, marketTime(anchor), CURVES) + (anchor === ms ? 0 : curveSum(symbol, ms, FAST_CURVES));
  return Math.round(listingOf(symbol)!.level * Math.exp(drift) * 100) / 100;
}

function normalCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

export interface Contract {
  symbol: string;
  underlying: string;
  expiration: string;
  kind: OptionKind;
  strike: number;
}

/** The 21-character option symbol the screens use, e.g. "SPY   270115C00600000". */
export function contractSymbol(c: Omit<Contract, 'symbol'>): string {
  const date = c.expiration.slice(2).replaceAll('-', '');
  return `${c.underlying.padEnd(6)}${date}${c.kind === 'call' ? 'C' : 'P'}${String(Math.round(c.strike * 1000)).padStart(8, '0')}`;
}

export function parseContract(raw: string): Contract | null {
  const m = /^([A-Z]{1,6})\s*(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/.exec(raw.trim());
  if (!m || !listingOf(m[1])) return null;
  const parts = {
    underlying: m[1],
    expiration: `20${m[2]}-${m[3]}-${m[4]}`,
    kind: (m[5] === 'C' ? 'call' : 'put') as OptionKind,
    strike: Number(m[6]) / 1000,
  };
  return { ...parts, symbol: contractSymbol(parts) };
}

/** Textbook option value (Black-Scholes, no interest) and its delta. */
function fairValue(c: Contract, ms: number): { value: number; delta: number } {
  const stock = stockPrice(c.underlying, ms);
  const sign = c.kind === 'call' ? 1 : -1;
  const years = (etTime(c.expiration, '16:00') - ms) / (365 * DAY);
  if (years <= 0) return { value: Math.max(0, sign * (stock - c.strike)), delta: 0 };
  const away = Math.log(c.strike / stock);
  const vol = listingOf(c.underlying)!.vol * (1.05 - 0.6 * away + 2 * away * away);
  const spread = vol * Math.sqrt(years);
  const d1 = (-away + (spread * spread) / 2) / spread;
  const value = sign * (stock * normalCdf(sign * d1) - c.strike * normalCdf(sign * (d1 - spread)));
  return { value: Math.max(0, value), delta: c.kind === 'call' ? normalCdf(d1) : normalCdf(d1) - 1 };
}

export interface OptionQuote {
  bid: number;
  ask: number;
  mark: number;
  delta: number;
}

export function optionQuote(c: Contract, ms: number): OptionQuote {
  const { value, delta } = fairValue(c, ms);
  const mid = Math.max(value, 0.02);
  const half = Math.max(tickFor(mid, c.underlying), mid * 0.012) / 2;
  const bid = Math.max(0.01, roundToTick(mid - half, c.underlying));
  const ask = Math.max(bid + tickFor(mid, c.underlying), roundToTick(mid + half, c.underlying));
  const cents = (n: number) => Math.round(n * 100) / 100;
  return { bid: cents(bid), ask: cents(ask), mark: cents((bid + ask) / 2), delta: Math.round(delta * 1000) / 1000 };
}

/** Fridays for eight weeks, then the third Friday of later months. Never today: the kit opens no same-day contracts. */
export function expirations(now = Date.now()): Array<{ date: string; dte: number }> {
  const today = todayKey(now);
  let list = expirationsByDay.get(today);
  if (!list) expirationsByDay.set(today, (list = expirationsFrom(today)));
  return list;
}

const expirationsByDay = new Map<string, Array<{ date: string; dte: number }>>();

function expirationsFrom(today: string): Array<{ date: string; dte: number }> {
  const out: Array<{ date: string; dte: number }> = [];
  for (let n = 1; n <= 200; n++) {
    const friday = addDays(today, n);
    if (weekday(friday) !== 5) continue;
    const dayOfMonth = Number(friday.slice(8));
    if (n > 56 && (dayOfMonth < 15 || dayOfMonth > 21)) continue;
    const date = isTradingDay(friday) ? friday : addDays(friday, -1);
    const dte = daysBetween(today, date);
    if (dte >= 1) out.push({ date, dte });
  }
  return out;
}

export function nearestStrike(symbol: string, price: number): number {
  const { strikeStep } = listingOf(symbol)!;
  return Math.round(price / strikeStep) * strikeStep;
}

function ladderSide(underlying: string, expiration: string, strike: number, kind: OptionKind, now: number) {
  const symbol = contractSymbol({ underlying, expiration, strike, kind });
  const q = optionQuote({ symbol, underlying, expiration, strike, kind }, now);
  const busy = 1 - Math.min(0.95, Math.abs(Math.abs(q.delta) - 0.4) * 1.6);
  const roll = hash01(seedOf(symbol), 1);
  return {
    occSymbol: symbol, bid: q.bid, ask: q.ask, mark: q.mark, delta: q.delta,
    openInterest: Math.round(200 + 9000 * busy * roll),
    volume: Math.round(40 + 5000 * busy * hash01(seedOf(symbol), 2)),
  };
}

export function optionLadder(symbol: string, opts: { strikes: number; expiration?: string | null; offset: number }, now = Date.now()) {
  const dates = expirations(now);
  const picked = dates.find((e) => e.date === opts.expiration) ?? dates.find((e) => e.dte >= 4) ?? dates[0];
  const price = stockPrice(symbol, now);
  const { strikeStep } = listingOf(symbol)!;
  const reach = Math.floor(opts.strikes / 2);
  const center = nearestStrike(symbol, price) + opts.offset * strikeStep;
  const limit = nearestStrike(symbol, price * 0.3);
  const rows = Array.from({ length: opts.strikes }, (_, i) => center + (i - reach) * strikeStep)
    .filter((strike) => Math.abs(strike - price) <= limit)
    .map((strike) => ({
      strike,
      call: ladderSide(symbol, picked.date, strike, 'call', now),
      put: ladderSide(symbol, picked.date, strike, 'put', now),
    }));
  return {
    symbol, underlyingPrice: price, expiration: picked.date, dte: picked.dte, delayed: false, expirations: dates, rows,
    hasLower: rows.length > 0 && price - rows[0].strike < limit - strikeStep,
    hasHigher: rows.length > 0 && rows[rows.length - 1].strike - price < limit - strikeStep,
  };
}

export interface Bar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

function barAt(symbol: string, start: number, size: number, now: number): Bar {
  const end = Math.min(start + size, now);
  const inside = [0.17, 0.33, 0.5, 0.67, 0.83].map((f) => stockPrice(symbol, start + (end - start) * f));
  const open = stockPrice(symbol, start);
  // The newest bar ends at the price on screen, so the chart and the quote agree.
  const last = lastSessionMoment(now);
  const close = stockPrice(symbol, last < start + size ? now : end - 1);
  const all = [open, close, ...inside];
  const minutes = (start - etTime(todayKey(start), '09:30')) / MINUTE;
  const regular = minutes >= 0 && minutes < 390;
  const shape = regular ? 1 + 1.6 * ((minutes - 195) / 195) ** 2 : 0.08;
  const volume = Math.round((size / MINUTE) * 42_000 * shape * (0.5 + hash01(seedOf(symbol), Math.floor(start / MINUTE))));
  return { time: start / 1000, open, high: Math.max(...all), low: Math.min(...all), close, volume };
}

export function candles(symbol: string, minutes: number, fromMs: number, now = Date.now()): Bar[] {
  const size = minutes * MINUTE;
  const bars: Bar[] = [];
  for (let t = Math.floor(fromMs / size) * size; t <= now; t += size) if (inSession(t)) bars.push(barAt(symbol, t, size, now));
  return bars;
}

function rangeOf(symbol: string, from: number, to: number): { open: number; high: number; low: number; close: number } | null {
  if (to <= from) return null;
  const prices = Array.from({ length: 81 }, (_, i) => stockPrice(symbol, from + ((to - from) * i) / 80));
  return { open: prices[0], high: Math.max(...prices), low: Math.min(...prices), close: prices[80] };
}

/** Prior-day, overnight and week highs and lows for the chart's level lines. */
export function priceLevels(symbol: string, now = Date.now()) {
  const day = todayKey(lastSessionMoment(now));
  let prior = addDays(day, -1);
  while (!isTradingDay(prior)) prior = addDays(prior, -1);
  let monday = day;
  while (weekday(monday) !== 1) monday = addDays(monday, -1);
  const end = Math.min(now, etTime(day, '16:00'));
  return {
    priorDay: rangeOf(symbol, etTime(prior, '09:30'), etTime(prior, '16:00') - 1),
    afterHours: rangeOf(symbol, etTime(prior, '16:00'), etTime(prior, '20:00') - 1),
    premarket: rangeOf(symbol, etTime(day, '04:00'), Math.min(now, etTime(day, '09:30') - 1)),
    week: rangeOf(symbol, etTime(monday, '09:30'), end),
  };
}

/** One quote a minute, for a price chart. `quoteAt` prices one contract or a whole spread. */
export function optionHistory(quoteAt: (ms: number) => { bid: number; ask: number }, fromMs: number, toMs: number) {
  const points: Array<{ t: number; bid: number; ask: number; mark: number }> = [];
  const step = Math.max(1, Math.ceil((toMs - fromMs) / MINUTE / 1500)) * MINUTE;
  for (let t = Math.floor(fromMs / step) * step; t <= toMs; t += step) {
    const minutes = (t - etTime(todayKey(t), '09:30')) / MINUTE;
    if (minutes < 0 || minutes >= 390 || !isTradingDay(todayKey(t))) continue;
    const { bid, ask } = quoteAt(t);
    points.push({ t: t / 1000, bid, ask, mark: Math.round((bid + ask) * 50) / 100 });
  }
  return points;
}
