/**
 * Chart-window math shared by the price chart and the trade replay player:
 * ET session classification, and how far back a window must reach to cover a
 * number of *trading* days.
 *
 * Counting trading days (not calendar days) matters: a 2-calendar-day window
 * ending on a Sunday reaches back only into the weekend and renders almost
 * nothing.
 */

export const NYC_TZ = "America/New_York";

const etWeekdayFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: NYC_TZ,
  weekday: "short",
});

const etDateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: NYC_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// NYC-time classifier: true for weekday 9:30–16:00 ET (regular trading hours).
const rthPartsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: NYC_TZ,
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: false,
});

// Same formatter shape as rthPartsFmt, but keyed to a calendar day rather than
// a weekday — used to place an instant inside a specific ET session.
const etDayTimeFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: NYC_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/**
 * Extended-session bounds, minutes past ET midnight: 04:00 premarket open
 * through 20:00 post-market close.
 *
 * The wider window is deliberate. Clamping to regular hours would drop
 * premarket and after-hours bars, which orphans any execution marker outside
 * 09:30–16:00 — markers ride the candle series, so a marker whose bar is
 * missing gets snapped to the wrong one or dropped entirely.
 */
export const ET_SESSION_START_MIN = 4 * 60;
export const ET_SESSION_END_MIN = 20 * 60;

export function isEtWeekend(epochMs: number): boolean {
  const wd = etWeekdayFmt.format(new Date(epochMs));
  return wd === "Sat" || wd === "Sun";
}

/**
 * True when `epochMs` falls inside the ET extended session of `dateKey`
 * (YYYY-MM-DD, ET).
 *
 * Stricter than a bare calendar-day match, and the difference matters: the
 * quote store carries overnight prints just after ET midnight (the tail of the
 * previous evening's session). Those share the new day's calendar date but
 * belong to the day before's tape — anchoring a replay on them parks the
 * playhead at 00:00 with nine hours of dead time ahead of it.
 */
export function isInEtSession(epochMs: number, dateKey: string): boolean {
  const parts = etDayTimeFmt.formatToParts(new Date(epochMs));
  const at = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  if (`${at("year")}-${at("month")}-${at("day")}` !== dateKey) return false;
  const minutes = Number(at("hour")) * 60 + Number(at("minute"));
  if (!Number.isFinite(minutes)) return false;
  return minutes >= ET_SESSION_START_MIN && minutes < ET_SESSION_END_MIN;
}

/**
 * Intersect a desired visible range with the range the data actually covers.
 *
 * Returns null when the two don't overlap — which is exactly the case the chart
 * used to get wrong. Clamping each edge on its own (`from` up to the first bar,
 * `to` down to the last) silently yields from > to when the bars sit entirely
 * outside the window, and setVisibleRange draws garbage from an inverted pair
 * instead of rejecting it. A null tells the caller to fall back to fitContent
 * and to flag the mismatch, rather than presenting the wrong stretch of tape as
 * though it were the trade.
 */
export function clampRangeToData(
  range: { from: number; to: number },
  dataMin: number,
  dataMax: number,
): { from: number; to: number } | null {
  const from = Math.max(range.from, dataMin);
  const to = Math.min(range.to, dataMax);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) return null;
  return { from, to };
}

/** YYYY-MM-DD for the ET calendar day containing `epochMs`. */
export function etDateKey(epochMs: number): string {
  return etDateFmt.format(new Date(epochMs));
}

/** Regular trading hours in minutes past ET midnight: 09:30 through 16:00. */
export const RTH_START_MIN = 9 * 60 + 30;
export const RTH_END_MIN = 16 * 60;

export function isRegularHours(epochSeconds: number): boolean {
  const parts = rthPartsFmt.formatToParts(new Date(epochSeconds * 1000));
  const weekday = parts.find((p) => p.type === "weekday")?.value;
  if (weekday === "Sat" || weekday === "Sun") return false;
  const m = etMinutesPastMidnight(parts);
  if (m === null) return false;
  return m >= RTH_START_MIN && m < RTH_END_MIN;
}

function etMinutesPastMidnight(
  parts: Intl.DateTimeFormatPart[],
): number | null {
  // Intl renders ET midnight as hour "24" under hour12:false, which would put
  // the instant a day ahead if taken literally.
  const hour = Number(parts.find((p) => p.type === "hour")?.value) % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  return hour * 60 + minute;
}

/**
 * Epoch-second bounds of the regular-hours session (09:30–16:00 ET) on the ET
 * calendar day containing `epochSeconds`.
 *
 * This is the natural frame for a chart of a single trade: one full session,
 * with the trade inside it. Derived by shifting the anchor by its own offset
 * from 09:30 rather than by constructing a local date, so it needs no
 * DST-offset table — ET's transitions land at 02:00, outside the session, so
 * the arithmetic never crosses one.
 *
 * Returns null when the anchor's wall-clock time can't be read.
 */
export function etSessionBounds(
  epochSeconds: number,
): { from: number; to: number } | null {
  if (!Number.isFinite(epochSeconds)) return null;
  const parts = rthPartsFmt.formatToParts(new Date(epochSeconds * 1000));
  const minutes = etMinutesPastMidnight(parts);
  if (minutes === null) return null;
  // Truncate to the minute first so the bounds land exactly on 09:30:00 /
  // 16:00:00 rather than inheriting the anchor's seconds.
  const anchorMinute = Math.floor(epochSeconds / 60) * 60;
  const sessionOpen = anchorMinute - (minutes - RTH_START_MIN) * 60;
  return { from: sessionOpen, to: sessionOpen + (RTH_END_MIN - RTH_START_MIN) * 60 };
}

/**
 * Calendar days back from `endMs` needed to cover `tradingDays` full ET
 * weekday sessions. Walks back a day at a time skipping Sat/Sun, then adds
 * one extra day: the walk lands mid-day on the deepest weekday, and without
 * the pad that day's RTH session (which starts earlier in the day) would sit
 * outside the window. Market holidays aren't modeled (no calendar
 * client-side) — worst case the window is one session short, versus entirely
 * empty with naive calendar-day windows. Capped at the /api/candles 30-day
 * clamp.
 */
export function calendarDaysFor(tradingDays: number, endMs: number): number {
  let counted = 0;
  for (let k = 1; k <= 30; k++) {
    if (!isEtWeekend(endMs - k * 24 * 60 * 60 * 1000)) counted++;
    if (counted >= tradingDays) return Math.min(k + 1, 30);
  }
  return 30;
}

/** Window end in epoch ms: end-of-day for an anchored chart (mirroring the
 *  /api/candles endDate treatment — UTC midnight of the next day), else now. */
export function windowEndMs(dateAnchor?: string): number {
  if (dateAnchor) {
    const [y, m, d] = dateAnchor.split("-").map(Number);
    if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) {
      return Date.UTC(y, m - 1, d + 1);
    }
  }
  return Date.now();
}

export const CHART_INTERVALS = ["2m", "3m", "5m", "10m", "15m"] as const;
export type ChartInterval = (typeof CHART_INTERVALS)[number];

// History depth per interval, in TRADING days. Finer intervals keep tighter
// windows so bar counts stay reasonable and the backfill settles fast.
export const TRADING_DAYS_FOR_INTERVAL: Record<ChartInterval, number> = {
  "2m": 2,
  "3m": 2,
  "5m": 2,
  "10m": 4,
  "15m": 8,
};

export interface CandlesRequest {
  symbol: string;
  interval: string;
  /** YYYY-MM-DD ET anchor; omit for a window ending now. */
  dateAnchor?: string;
  source?: "internal";
}

/**
 * The canonical /api/candles URL.
 *
 * Every caller goes through this so identical inputs produce a byte-identical
 * string — which is what lets the response cache actually hit across
 * components instead of each one inventing its own `days` math and missing.
 */
export function candlesRequestUrl(req: CandlesRequest): string {
  const tradingDays = TRADING_DAYS_FOR_INTERVAL[req.interval as ChartInterval] ?? 2;
  const days = calendarDaysFor(tradingDays, windowEndMs(req.dateAnchor));
  // Fixed append order — URLSearchParams preserves insertion order, and the
  // cache key is the raw string.
  const params = new URLSearchParams({
    symbol: req.symbol,
    interval: req.interval,
    days: String(days),
  });
  if (req.dateAnchor) params.set("endDate", req.dateAnchor);
  if (req.source === "internal") params.set("source", "internal");
  return `/api/candles?${params.toString()}`;
}
