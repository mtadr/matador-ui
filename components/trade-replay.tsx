"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LogicalRange,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { Loader2, Pause, Play, RotateCcw, SkipBack, SkipForward, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cachedGetJson } from "@/lib/httpCache";
import {
  type CandleStyle,
  CANDLE_THEME,
  CHART_STYLE_CHANGED_EVENT,
  extendedHoursCandleColors,
  readCandleStyle,
} from "@/lib/chart-style";
import { NYC_TZ, candlesRequestUrl, isRegularHours } from "@/lib/chart-window";
import { parseOptionSymbol } from "@/utils/option-utils";
import { formatSignedDollars } from "@/utils/format-utils";
import {
  activeContractAt,
  buildReplayFills,
  contractsOf,
  equityCurve,
  groupFillsIntoMarkers,
  markAt,
  openLotsAt,
  replayTimeline,
  runningDrawdown,
  runningMaxGain,
  selectSessionCandles,
  snapshotAt,
  unrealizedAt,
  type ReplayMarker,
  type ReplayPositionLike,
} from "@/lib/tradeReplay";
import { readOptionSeries, subscribeOptionSeries } from "@/lib/optionSeriesStore";
import {
  DEFAULT_REPLAY_INTERVAL,
  REPLAY_INTERVALS,
  formatReplayAt,
  type ReplayInterval,
  type ReplayView,
} from "@/lib/replayPermalink";
import { bindAxisWidth, createReplayAxisSync } from "@/lib/replayAxisSync";
import TradeReplayOptionTrack, {
  type OptionTrackState,
} from "@/components/trade-replay-option-track";

/**
 * Trade replay: the day's executions played back over the underlying's
 * candles. Fills are collapsed to one marker per bar per action code, so a
 * session with 142 fills reads as a handful of arrows moving through time
 * instead of a wall of overlapping labels.
 *
 * Candles come from /api/candles (same source as the static chart); the option
 * price track is opt-in and fetches per contract.
 */

interface CandlePoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface TradeReplayProps {
  /** Underlying, e.g. "QQQ". */
  symbol: string;
  /** Session being replayed, YYYY-MM-DD (local, as the table's date navigator). */
  date: string;
  positions: ReplayPositionLike[];
  /** Set when the tape is narrowed to one contract — shown beside the symbol. */
  contractLabel?: string;
  /**
   * Chip next to the fill counts — "replay" by default. A hypothetical tape
   * (the research backtest) brands itself here so simulated fills can never
   * be mistaken for real ones.
   */
  badgeLabel?: string;
  badgeTone?: "primary" | "amber";
  /** Bar interval to open on (a permalink's `iv`); 2m otherwise. */
  initialInterval?: Interval;
  /** ET minute of the day to park the playhead at (a permalink's `at`). */
  initialAtMinutes?: number;
  /** Reports the interval and parked minute while paused, for the permalink. */
  onViewChange?: (view: ReplayView) => void;
  onClose: () => void;
  /** Drawn inside a page instead of over it. */
  embedded?: boolean;
}

const INTERVALS = REPLAY_INTERVALS;
type Interval = ReplayInterval;
const INTERVAL_SECS: Record<Interval, number> = { "1m": 60, "2m": 120, "3m": 180, "5m": 300, "10m": 600 };

/** Market seconds advanced per wall-clock second. */
const SPEEDS = [30, 60, 120, 300] as const;

/** A replayed session is history — hold it long enough to reopen for free. */
const CANDLES_TTL_MS = 10 * 60_000;

/** How long a marker stays lit before fading out, in bars. */
const MARKER_TRAIL_BARS = 20;
/** Bars kept in frame ahead of / behind the playhead when following. */
const FOLLOW_BARS = 60;

const clockFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: NYC_TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
});
const hhmmFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: NYC_TZ, hour: "2-digit", minute: "2-digit", hour12: false,
});

/** Minutes after ET midnight of an instant. */
function etMinutesOf(ms: number): number {
  const parts = hhmmFmt.formatToParts(ms);
  const num = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return (num("hour") % 24) * 60 + num("minute");
}

/** Waits this long after the playhead settles before rewriting the URL. */
const VIEW_REPORT_DELAY_MS = 400;

/** "681C 07/30"-style label; falls back to the raw symbol for non-options. */
function contractLabel(symbol: string): string {
  const parsed = parseOptionSymbol(symbol);
  if (!parsed) return symbol;
  const mmdd = new Intl.DateTimeFormat("en-US", {
    timeZone: NYC_TZ, month: "2-digit", day: "2-digit",
  }).format(parsed.expirationDate);
  return `${String(Number(parsed.strike))}${parsed.typeCode} ${mmdd}`;
}

export function TradeReplay({
  symbol,
  date,
  positions,
  contractLabel: scopeLabel,
  badgeLabel,
  badgeTone,
  initialInterval,
  initialAtMinutes,
  onViewChange,
  onClose,
  embedded = false,
}: TradeReplayProps) {
  const [interval, setIntervalChoice] = useState<Interval>(initialInterval ?? DEFAULT_REPLAY_INTERVAL);
  // Where to park once the tape is known: a permalink's minute, then — after
  // an interval switch — the minute the member was on, so it keeps its place.
  const [atSeed, setAtSeed] = useState<number | null>(initialAtMinutes ?? null);
  const [candles, setCandles] = useState<CandlePoint[] | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "empty" | "error">("loading");
  // Why an empty chart is empty: 'degraded' = the upstream backfill failed, so
  // we never learned whether bars exist; 'no-data' = every source genuinely had
  // nothing; 'off-session' = bars came back, but none in this session.
  const [emptyReason, setEmptyReason] = useState<"degraded" | "no-data" | "off-session">(
    "no-data",
  );
  // Bumped by the retry button to force a fresh fetch past the response cache.
  const [reloadKey, setReloadKey] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(60);
  const [playheadMs, setPlayheadMs] = useState(0);
  const [showOptions, setShowOptions] = useState(true);
  const [showEma, setShowEma] = useState(true);
  const [keepMarkers, setKeepMarkers] = useState(false);
  const [follow, setFollow] = useState(true);
  const [pinnedContract, setPinnedContract] = useState<string | null>(null);
  // Same preference the notification-detail chart reads, and it restyles live.
  const [candleStyle, setCandleStyle] = useState<CandleStyle>(() => readCandleStyle());
  useEffect(() => {
    const sync = () => setCandleStyle(readCandleStyle());
    window.addEventListener(CHART_STYLE_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHART_STYLE_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const fills = useMemo(() => buildReplayFills(positions), [positions]);
  const markers = useMemo(
    () => groupFillsIntoMarkers(fills, INTERVAL_SECS[interval]),
    [fills, interval],
  );
  const contracts = useMemo(() => contractsOf(fills), [fills]);

  // --- candles ------------------------------------------------------------
  // Shared request builder + response cache: the page's own chart asks for the
  // same URL at the same interval, so opening the replay usually costs no
  // request at all.
  const candlesUrl = useMemo(
    () => candlesRequestUrl({ symbol, interval, dateAnchor: date }),
    [symbol, interval, date],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Clearing inside the async body (rather than the effect's synchronous
      // top) keeps the "one setState cascade per effect" rule happy; it still
      // runs before the request, so a stale session never shows through.
      setStatus("loading");
      setCandles(null);
      try {
        const body = await cachedGetJson<{
          candles?: CandlePoint[];
          upstreamDegraded?: boolean;
        }>(candlesUrl, {
          ttlMs: CANDLES_TTL_MS,
          // A retry must actually re-ask the sources; the cached empty array is
          // precisely what we're trying to get past.
          force: reloadKey > 0,
        });
        if (cancelled) return;
        const returned = (body.candles ?? []) as CandlePoint[];
        // The endpoint returns whole calendar days back from the anchor; keep
        // only the ET session being replayed.
        const session = selectSessionCandles(returned, date);
        setCandles(session);
        // "Empty" has three very different causes and they need different
        // words. The upstream backfill failing means we never found out whether
        // bars exist; no bars at all means every source genuinely came back empty; bars that all fall outside the
        // session mean the symbol has coverage but not for this day. Reporting
        // all three as "no candles" reads as "nothing happened that day", which
        // is false — the replay is showing fills for it.
        // Degraded outranks off-session: bars from older sessions plus a
        // failed top-up says nothing about whether this day has data, so
        // claiming "none of it covers this session" would state as confirmed
        // exactly what the outage prevented us from finding out.
        setEmptyReason(
          body.upstreamDegraded
            ? "degraded"
            : returned.length > 0
              ? "off-session"
              : "no-data",
        );
        setStatus(session.length > 0 ? "ready" : "empty");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [candlesUrl, date, reloadKey]);

  const timeline = useMemo(
    () => replayTimeline(candles ?? [], fills, INTERVAL_SECS[interval] * 1000, date),
    [candles, fills, interval, date],
  );

  // Park the playhead only when the tape itself moves. Keying this on the
  // `timeline` object would re-park on every parent re-render — the positions
  // prop is a fresh array each time the table refreshes, which churns the memo
  // identity all the way down and would yank the playhead back mid-playback.
  const openAt = timeline?.openAt ?? null;
  const firstBarTime = candles?.[0]?.time ?? null;
  const parkTarget = useMemo(() => {
    if (!timeline || openAt === null) return null;
    if (atSeed === null || firstBarTime === null) return openAt;
    // Same-day offset from the first bar: DST never shifts inside a session.
    const firstMs = firstBarTime * 1000;
    const atMs = firstMs + (atSeed - etMinutesOf(firstMs)) * 60_000;
    return Math.min(timeline.end, Math.max(timeline.start, atMs));
  }, [timeline, openAt, atSeed, firstBarTime]);
  const [parkedAt, setParkedAt] = useState<number | null>(null);
  if (parkTarget !== null && parkTarget !== parkedAt) {
    // React's "adjust state during render" pattern — cheaper than an effect,
    // which would paint one frame at the stale playhead first.
    setParkedAt(parkTarget);
    setPlayheadMs(parkTarget);
  }

  // --- chart --------------------------------------------------------------
  const container = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const emaRef = useRef<ISeriesApi<"Line"> | null>(null);
  const markerApiRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const lastRevealRef = useRef(-1);
  const lastMarkerSigRef = useRef("");
  // The candle chart leads; the option track copies its range and axis width
  // (lib/replayAxisSync), so the two panes always show the same minutes.
  const [axisSync] = useState(createReplayAxisSync);

  // Full-session bounds keep the price axis still while bars are revealed —
  // otherwise every new candle rescales the whole chart under the playhead.
  const priceBounds = useMemo(() => {
    if (!candles?.length) return null;
    const lows = candles.map((c) => c.low);
    const highs = candles.map((c) => c.high);
    const min = Math.min(...lows);
    const max = Math.max(...highs);
    const pad = Math.max(0.05, (max - min) * 0.08);
    return { minValue: min - pad, maxValue: max + pad };
  }, [candles]);

  const ema15 = useMemo(() => {
    if (!candles?.length) return [];
    const k = 2 / 16;
    let e = candles[0].close;
    return candles.map((c) => {
      e = c.close * k + e * (1 - k);
      return { time: c.time as UTCTimestamp, value: e };
    });
  }, [candles]);
  // The candle grid and how much of it has printed, hoisted out of the reveal
  // effect because the option track draws on the same grid. Both panes size
  // their series to `barTimes` and share one visible range, so a bar and its
  // option quote always sit in the same column — the underlying's premarket
  // bars included, which is where the two used to drift apart.
  const barTimes = useMemo(() => candles?.map((c) => c.time) ?? [], [candles]);
  const shownCount = useMemo(() => {
    const cutoff = Math.floor(playheadMs / 1000);
    let count = 0;
    while (count < barTimes.length && barTimes[count] <= cutoff) count++;
    return count;
  }, [barTimes, playheadMs]);
  // Follow by bar index, not by timestamp: a logical range is bounded by the
  // series itself, so it can't be asked for a window the data doesn't cover.
  const visibleRange = useMemo(
    () =>
      follow
        ? { from: shownCount - FOLLOW_BARS, to: shownCount + 2 }
        : { from: 0, to: barTimes.length },
    [follow, shownCount, barTimes.length],
  );

  // A boolean, not the timeline itself: the timeline's identity churns with
  // every positions refresh, and rebuilding the chart on it would flash.
  const hasTimeline = timeline !== null;

  useEffect(() => {
    if (status !== "ready" || !container.current || !candles?.length || !hasTimeline) return;

    const timeFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: NYC_TZ, hour: "numeric", minute: "2-digit", hour12: false,
    });

    const chart = createChart(container.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#9aa4ad",
        fontFamily: "'IBM Plex Mono', monospace",
      },
      grid: {
        vertLines: { color: "rgba(255, 255, 255, 0.04)" },
        horzLines: { color: "rgba(255, 255, 255, 0.04)" },
      },
      rightPriceScale: { borderVisible: false },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (t: Time) => timeFmt.format(Number(t) * 1000),
      },
      localization: { timeFormatter: (t: Time) => clockFmt.format(Number(t) * 1000) },
    });
    chartRef.current = chart;

    const autoscale = priceBounds
      ? () => ({ priceRange: { minValue: priceBounds.minValue, maxValue: priceBounds.maxValue } })
      : undefined;

    // Regular-hours colors are the series defaults; extended-hours bars carry
    // per-item overrides in the reveal effect below. One series (rather than
    // the price chart's RTH/ext split) keeps every bar in a single index
    // domain, which is what the markers and the shared visible range ride on.
    candleRef.current = chart.addSeries(CandlestickSeries, {
      ...CANDLE_THEME[candleStyle].rth,
      autoscaleInfoProvider: autoscale,
    });
    emaRef.current = chart.addSeries(LineSeries, {
      color: "#22d3ee", lineWidth: 1, priceLineVisible: false, lastValueVisible: false,
      autoscaleInfoProvider: autoscale,
    });
    volumeRef.current = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" }, priceScaleId: "vol",
      lastValueVisible: false, priceLineVisible: false,
    });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
    chart.priceScale("right").applyOptions({ scaleMargins: { top: 0.1, bottom: 0.22 } });
    markerApiRef.current = createSeriesMarkers(candleRef.current, []);
    // Fresh series — force the reveal effect to repopulate them.
    lastRevealRef.current = -1;
    lastMarkerSigRef.current = "";

    // Every range this chart shows — following, scrubbed, or panned and
    // zoomed by hand — is the option track's range too.
    const axis = bindAxisWidth(chart, axisSync, "price");
    const publishRange = (range: LogicalRange | null) => {
      if (range) axisSync.publishRange({ from: range.from, to: range.to });
      axis.report();
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(publishRange);

    return () => {
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(publishRange);
      axis.unbind();
      candleRef.current = null;
      volumeRef.current = null;
      emaRef.current = null;
      markerApiRef.current = null;
      chartRef.current = null;
      chart.remove();
    };
  }, [status, candles, hasTimeline, priceBounds, candleStyle, axisSync]);

  // Reveal candles + markers up to the playhead. Bars past it stay in the
  // series as whitespace: they hold the time axis open without drawing, so the
  // session's full width is established once and the chart doesn't rescale
  // under the playhead on every frame.
  // setData is only called when the revealed bar count or the visible marker
  // set actually changes — at 120× the playhead moves many times per bar, and
  // rewriting every series on each frame would starve the loop.
  useEffect(() => {
    if (!candleRef.current || !candles?.length || !timeline) return;
    const theme = CANDLE_THEME[candleStyle];

    if (shownCount !== lastRevealRef.current) {
      lastRevealRef.current = shownCount;
      candleRef.current.setData(
        candles.map((c, i) => {
          if (i >= shownCount) return { time: c.time as UTCTimestamp };
          const bar = {
            time: c.time as UTCTimestamp,
            open: c.open, high: c.high, low: c.low, close: c.close,
          };
          // Pre/after-market dims to the same treatment the notification
          // chart uses, so the eye anchors on the 09:30–16:00 session.
          return isRegularHours(c.time)
            ? bar
            : { ...bar, ...extendedHoursCandleColors(candleStyle, c.close >= c.open) };
        }),
      );
      emaRef.current?.setData(ema15.map((p, i) => (i < shownCount ? p : { time: p.time })));
      volumeRef.current?.setData(
        candles.map((c, i) =>
          i < shownCount
            ? {
                time: c.time as UTCTimestamp,
                value: c.volume,
                color: theme.vol(isRegularHours(c.time), c.close >= c.open),
              }
            : { time: c.time as UTCTimestamp },
        ),
      );
    }

    // A marker appears once every fill behind it has printed (its `timeMs`),
    // so it never claims quantity that hasn't traded yet — and it agrees with
    // the stat tiles, which count individual fills. Older markers then fade
    // rather than pile up: the point of the replay is that the chart never
    // carries the whole day at once.
    const trailMs = MARKER_TRAIL_BARS * timeline.barMs;
    const visible = markers.filter(
      (m) => m.timeMs <= playheadMs && (keepMarkers || playheadMs - m.timeMs <= trailMs),
    );
    const sig = `${visible.length}|${visible[0]?.bucketMs ?? 0}|${visible[visible.length - 1]?.bucketMs ?? 0}`;
    if (sig !== lastMarkerSigRef.current) {
      lastMarkerSigRef.current = sig;
      markerApiRef.current?.setMarkers(
        visible.map((m): SeriesMarker<Time> => ({
          time: Math.floor(m.bucketMs / 1000) as Time,
          position: m.isBuy ? "belowBar" : "aboveBar",
          color: m.isBuy ? "#3ed78c" : "#fb7185",
          shape: m.isBuy ? "arrowUp" : "arrowDown",
          text: `${m.code} ${m.qty} @ ${m.avgPrice.toFixed(2)}${m.orders > 1 ? ` ×${m.orders}` : ""}`,
        })),
      );
    }

    chartRef.current?.timeScale().setVisibleLogicalRange(visibleRange);
  }, [playheadMs, candles, markers, ema15, timeline, keepMarkers, shownCount, visibleRange, candleStyle]);

  // Indicator toggles flip visibility on the live series. Keyed on `status` and
  // `candles` too, so a chart rebuilt by a reload or interval switch inherits them.
  useEffect(() => {
    emaRef.current?.applyOptions({ visible: showEma });
  }, [showEma, status, candles, candleStyle, timeline]);

  // The permalink follows the player while it rests (paused, stepped, scrubbed,
  // ended): its interval, and the minute it is parked on unless that is the
  // default lead-in. Debounced, so dragging the scrubber is one URL write.
  const onViewChangeRef = useRef(onViewChange);
  useEffect(() => {
    onViewChangeRef.current = onViewChange;
  }, [onViewChange]);
  useEffect(() => {
    if (playing || !timeline || !onViewChangeRef.current) return;
    const at = playheadMs === timeline.openAt ? null : formatReplayAt(etMinutesOf(playheadMs));
    const timer = window.setTimeout(() => onViewChangeRef.current?.({ interval, at }), VIEW_REPORT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [playing, playheadMs, interval, timeline]);

  // --- transport ----------------------------------------------------------
  // Speed and timeline are read through refs so the loop's only dependency is
  // `playing`. Listing them as deps would restart the loop — and reset its
  // frame clock — whenever either changed identity, which starves playback to
  // a crawl instead of merely re-pacing it.
  const speedRef = useRef(speed);
  const timelineRef = useRef(timeline);
  useEffect(() => {
    speedRef.current = speed;
    timelineRef.current = timeline;
  }, [speed, timeline]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (ts: number) => {
      const tl = timelineRef.current;
      if (!tl) return;
      const dt = (ts - last) / 1000;
      last = ts;
      setPlayheadMs((prev) => {
        const next = prev + dt * speedRef.current * 1000;
        if (next >= tl.end) {
          setPlaying(false);
          return tl.end;
        }
        return next;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const atEnd = timeline !== null && playheadMs >= timeline.end;

  // Play never rewinds. Reaching the end leaves the tape parked there — the
  // final book is what you were watching for — and going round again is an
  // explicit act: the transport swaps to a restart control.
  const togglePlay = useCallback(() => {
    if (!timeline || atEnd) return;
    setPlaying((was) => !was);
  }, [timeline, atEnd]);

  // Restarts at `openAt`, not the session's first bar — rewinding to a
  // pre-market hour of nothing is not a useful place to be.
  const restart = useCallback(() => {
    if (!timeline) return;
    setPlayheadMs(timeline.openAt);
    setPlaying(true);
  }, [timeline]);

  const stepToMarker = useCallback(
    (direction: -1 | 1) => {
      if (!timeline) return;
      setPlaying(false);
      const times = markers.map((m) => m.bucketMs);
      const next =
        direction === 1
          ? times.find((t) => t > playheadMs + 1)
          : [...times].reverse().find((t) => t < playheadMs - 1);
      setPlayheadMs(next ?? (direction === 1 ? timeline.end : timeline.openAt));
    },
    [markers, playheadMs, timeline],
  );

  // Escape closes; space plays; arrows step between fills. Captured and
  // stopped so an overlay underneath (the calendar day view) doesn't close on
  // the same keypress.
  useEffect(() => {
    if (embedded) return;
    const onKey = (e: KeyboardEvent) => {
      // An open dropdown keeps its own keys: Escape closes the list, not the player.
      if (e.target instanceof Element && e.target.closest('[role="listbox"]')) return;
      if (e.key === "Escape") { e.stopPropagation(); return onClose(); }
      if (e.key === " ") { e.preventDefault(); return togglePlay(); }
      if (e.key === "ArrowRight") { e.preventDefault(); return stepToMarker(1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); return stepToMarker(-1); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [embedded, onClose, togglePlay, stepToMarker]);

  // --- derived readouts ---------------------------------------------------
  const snapshot = useMemo(() => snapshotAt(fills, playheadMs), [fills, playheadMs]);
  const autoContract = useMemo(() => activeContractAt(fills, playheadMs), [fills, playheadMs]);
  const shownContract = pinnedContract ?? autoContract ?? contracts[0] ?? null;
  const contractFills = useMemo(
    () => fills.filter((f) => f.contract === shownContract),
    [fills, shownContract],
  );
  // Same reveal clock as the chart markers (last fill in the bucket), so the
  // feed and the arrows never disagree about what has printed.
  const recent = useMemo(
    () =>
      markers
        .filter((m) => m.timeMs <= playheadMs)
        // By fill time, not bucket: two codes in one bar print in a real order,
        // and the feed reads newest-first.
        .sort((a, b) => b.timeMs - a.timeMs)
        .slice(0, 5),
    [markers, playheadMs],
  );
  const progress = timeline
    ? Math.min(1, Math.max(0, (playheadMs - timeline.start) / (timeline.end - timeline.start)))
    : 0;

  // --- mark-to-market -----------------------------------------------------
  // Open lots valued at the option's own mark at the playhead, so the readout
  // answers "what was this worth right then", not "what did it settle at".
  // Quotes come from the shared option-series store the track below fills, so
  // this costs no extra request; a contract the store can't price is reported
  // as unpriced rather than valued at cost.
  const [seriesVersion, setSeriesVersion] = useState(0);
  useEffect(() => {
    const bump = () => setSeriesVersion((v) => v + 1);
    const unsubscribes = contracts.map((c) => subscribeOptionSeries(c, bump));
    return () => unsubscribes.forEach((off) => off());
  }, [contracts]);

  // The track owns the request, so it reports back what it's doing. The report
  // is stamped with the contract it describes: the previous contract's "ready"
  // says nothing about the new one, and reading it as settled would print
  // "no quote" over a fetch in flight.
  const [optionState, setOptionState] = useState<{
    contract: string | null;
    state: OptionTrackState;
  }>({ contract: null, state: "loading" });
  const handleOptionState = useCallback(
    (state: OptionTrackState) => setOptionState({ contract: shownContract, state }),
    [shownContract],
  );
  const optionsPending =
    showOptions &&
    shownContract !== null &&
    shownContract !== symbol &&
    (optionState.contract !== shownContract || optionState.state === "loading");

  const openLots = useMemo(() => openLotsAt(fills, playheadMs), [fills, playheadMs]);
  const unrealized = useMemo(
    () =>
      unrealizedAt(openLots, (contract) => markAt(readOptionSeries(contract), playheadMs)),
    // seriesVersion is the store's change signal — readOptionSeries is not
    // reactive on its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [openLots, playheadMs, seriesVersion],
  );

  // Drawdown needs the whole path, not the current point: the worst moment of
  // a round-trip usually sits between two fills. Built once per session and
  // indexed by the playhead's bar, so playback reads it in constant time.
  const curve = useMemo(
    () =>
      equityCurve(fills, barTimes, (contract, atMs) =>
        markAt(readOptionSeries(contract), atMs),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fills, barTimes, seriesVersion],
  );
  const drawdowns = useMemo(() => runningDrawdown(curve), [curve]);
  // Its mirror: the most the open book was ever up — what was on the table.
  const maxGains = useMemo(() => runningMaxGain(curve), [curve]);
  const drawdown = shownCount > 0 ? drawdowns[shownCount - 1] : undefined;
  const maxGain = shownCount > 0 ? maxGains[shownCount - 1] : undefined;

  return (
    <div className={embedded ? "flex flex-col rounded-[14px] bg-background h-[760px] lg:h-[680px]" : "fixed inset-0 z-50 flex flex-col bg-background/95 backdrop-blur-sm"}>
      {/* The date and the close button keep the first line; the chart's
          controls drop to a line of their own until there is room for both. */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 2xl:flex-nowrap">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1.5 2xl:flex-none">
          <h2 className="text-lg font-bold tracking-tight truncate">{symbol}</h2>
          {scopeLabel && (
            <span className="truncate text-sm font-mono text-muted-foreground">{scopeLabel}</span>
          )}
          <span className="rounded-full bg-chip px-2 py-px text-micro font-mono text-muted-foreground">
            {fills.length} fill{fills.length === 1 ? "" : "s"} · {markers.length} group
            {markers.length === 1 ? "" : "s"}
          </span>
          <span
            className={cn(
              "rounded-full px-2 py-px text-micro font-mono",
              badgeTone === "amber"
                ? "bg-[rgba(234,179,8,0.12)] text-accent-amber"
                : "bg-[rgba(62,215,140,0.12)] text-primary",
            )}
          >
            {badgeLabel ?? "replay"}
          </span>
        </div>
        <div className="order-last flex w-full flex-wrap items-center gap-1 2xl:order-none 2xl:w-auto">
            <PlayerSelect
              label="Bar minutes"
              value={interval}
              options={INTERVALS.map((i) => ({ value: i, label: i }))}
              onChange={(next) => {
                // Keep the member's place across the re-bucketed tape.
                setAtSeed(timeline && playheadMs !== timeline.openAt ? etMinutesOf(playheadMs) : null);
                setIntervalChoice(next);
              }}
            />
            {shownContract !== symbol && (
              <ToggleChip on={showOptions} onClick={() => setShowOptions((v) => !v)}>
                Option prices
              </ToggleChip>
            )}
            <ToggleChip on={showEma} onClick={() => setShowEma((v) => !v)}>
              EMA 15
            </ToggleChip>
            <ToggleChip on={keepMarkers} onClick={() => setKeepMarkers((v) => !v)}>
              Keep past markers
            </ToggleChip>
            <ToggleChip on={follow} onClick={() => setFollow((v) => !v)}>
              Follow playhead
            </ToggleChip>
        </div>
        <div className="flex shrink-0 items-center gap-2 2xl:ml-auto">
          <span className="whitespace-nowrap text-meta font-mono text-muted-foreground">{date}</span>
          <button
            type="button"
            hidden={embedded}
            onClick={onClose}
            aria-label="Close replay"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground [&[hidden]]:hidden hover:bg-hover hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* The player fits the screen: the price chart takes whatever height the
          other parts leave. On a desktop the readouts sit beside the charts in
          a fixed-width rail; below that they are a compact block underneath.
          Only a very short window (a phone on its side) scrolls. */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 lg:overflow-hidden">
        <div className="flex h-full flex-col gap-2 lg:min-h-0 lg:flex-row">
          <div className="flex flex-1 flex-col gap-2 lg:min-h-0">
            <div className="relative min-h-[180px] flex-1 overflow-hidden rounded-2xl bg-elevated lg:min-h-0">
              <div ref={container} className="absolute inset-0" />
              {status !== "ready" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-xs font-mono text-muted-foreground">
                  {status === "loading" && <span>Loading {interval} candles…</span>}
                  {status === "empty" && (
                    <>
                      <span>
                        {emptyReason === "off-session"
                          ? `Price data for ${symbol} is available, but none of it covers the ${date} session`
                          : emptyReason === "degraded"
                            ? `Couldn't reach the price-data provider for ${symbol} — this doesn't mean there were no trades`
                            : `No price data for ${symbol} from any source`}
                      </span>
                      <span className="text-card-sub">
                        {/* The fills are real whether or not the chart has bars —
                            say so, or an empty chart reads as "nothing traded". */}
                        The trade below is unaffected; only the price series is missing.
                      </span>
                    </>
                  )}
                  {status === "error" && <span>Failed to load candles</span>}
                  {(status === "empty" || status === "error") && (
                    <button
                      type="button"
                      onClick={() => setReloadKey((k) => k + 1)}
                      className="mt-1 rounded-lg bg-hover px-3 py-1 text-[11px] font-semibold text-foreground hover:bg-chip"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}
              {status === "ready" && (
                <div className="pointer-events-none absolute left-3 top-2 text-meta font-mono text-muted-foreground">
                  <span className="text-foreground">{clockFmt.format(playheadMs)}</span> ET
                </div>
              )}
            </div>

            {showOptions && shownContract && shownContract !== symbol && timeline && (
              <div className="space-y-1.5 shrink-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {contracts.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPinnedContract(pinnedContract === c ? null : c)}
                      className={cn(
                        "rounded-lg px-2 py-0.5 text-meta font-mono transition-colors",
                        c === shownContract
                          ? "bg-[rgba(34,211,238,0.12)] text-accent-cyan"
                          : "bg-chip text-muted-foreground hover:text-foreground",
                      )}
                      title={pinnedContract === c ? "Unpin — follow the latest fill" : c}
                    >
                      {contractLabel(c)}
                    </button>
                  ))}
                  {pinnedContract === null && (
                    <span className="text-meta font-mono text-card-sub">
                      following latest fill
                    </span>
                  )}
                </div>
                <TradeReplayOptionTrack
                  contract={shownContract}
                  fromMs={timeline.start}
                  toMs={timeline.end}
                  barTimes={barTimes}
                  shownCount={shownCount}
                  axisSync={axisSync}
                  playheadMs={playheadMs}
                  fills={contractFills}
                  onStateChange={handleOptionState}
                />
              </div>
            )}

            <div className="flex shrink-0 items-center gap-2 rounded-2xl bg-elevated px-3 py-2">
              <button
                type="button"
                onClick={() => stepToMarker(-1)}
                aria-label="Previous fill"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-chip text-muted-foreground hover:text-foreground transition-colors"
              >
                <SkipBack className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={atEnd ? restart : togglePlay}
                aria-label={atEnd ? "Replay from start" : playing ? "Pause" : "Play"}
                title={atEnd ? "Replay from start" : undefined}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-background"
              >
                {atEnd ? (
                  <RotateCcw className="h-4 w-4" />
                ) : playing ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => stepToMarker(1)}
                aria-label="Next fill"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-chip text-muted-foreground hover:text-foreground transition-colors"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
              <input
                type="range"
                min={0}
                max={1000}
                step={1}
                value={Math.round(progress * 1000)}
                aria-label="Scrub replay"
                onChange={(e) => {
                  if (!timeline) return;
                  setPlaying(false);
                  const ratio = Number(e.target.value) / 1000;
                  setPlayheadMs(timeline.start + ratio * (timeline.end - timeline.start));
                }}
                className="min-w-0 flex-1 accent-primary"
              />
              <span className="hidden w-12 text-right text-xs font-mono text-foreground sm:inline">
                {hhmmFmt.format(playheadMs)}
              </span>
              <PlayerSelect
                label="Playback speed"
                value={String(speed)}
                options={SPEEDS.map((s) => ({ value: String(s), label: `${s}×` }))}
                onChange={(next) => setSpeed(Number(next))}
              />
            </div>
          </div>

          <aside className="flex shrink-0 flex-col gap-2 lg:w-[340px] lg:min-h-0 lg:overflow-y-auto">
            <div className="grid shrink-0 grid-cols-4 gap-1.5 md:grid-cols-7 lg:grid-cols-2 lg:gap-2">
              <Stat label="Realized" className="col-span-2 md:col-span-1" value={formatSignedDollars(snapshot.realized, 2)} accent={snapshot.realized} />
              <Stat
                label="Unrealized" className="col-span-2 md:col-span-1"
                // Nothing open is genuinely flat; something open with no quote
                // is unknown, and saying "$0.00" for it would be a lie.
                value={
                  openLots.length === 0
                    ? formatSignedDollars(0, 2)
                    : unrealized.priced === 0
                      ? "—"
                      : formatSignedDollars(unrealized.value, 2)
                }
                accent={openLots.length > 0 && unrealized.priced === 0 ? undefined : unrealized.value}
                // "Pricing…" while the quotes are in flight — an empty tile
                // during a fetch reads as "we looked and found nothing".
                pending={openLots.length > 0 && unrealized.priced === 0 && optionsPending}
                note={
                  unrealized.unpriced > 0 && unrealized.priced > 0
                    ? `${unrealized.unpriced} unpriced`
                    : openLots.length > 0 && unrealized.priced === 0
                      ? optionsPending
                        ? "pricing…"
                        : "no quote yet"
                      : undefined
                }
              />
              <Stat
                label="Max unrealized gain" shortLabel="Max gain" className="col-span-2 md:col-span-1"
                value={formatSignedDollars(maxGain?.gain ?? 0, 2)}
                accent={maxGain && maxGain.gain > 0 ? 1 : 0}
                // Bars with an unquoted lot can only understate the peak.
                note={maxGain && !maxGain.complete ? "at least" : undefined}
              />
              <Stat
                label="Max drawdown" shortLabel="Drawdown" className="col-span-2 md:col-span-1"
                // A magnitude, shown signed: the worst it got, not a level.
                value={
                  drawdown === undefined
                    ? formatSignedDollars(0, 2)
                    : drawdown.drawdown === 0
                      ? formatSignedDollars(0, 2)
                      : `-$${drawdown.drawdown.toFixed(2)}`
                }
                accent={drawdown && drawdown.drawdown > 0 ? -1 : 0}
                // Bars with an unquoted lot can only understate the trough.
                note={drawdown && !drawdown.complete ? "at least" : undefined}
              />
              <Stat label="Open" value={String(snapshot.openQty)} />
              <Stat label="Fills" value={String(snapshot.fills)} />
              <Stat
                label="Exposure"
                value={`$${Math.round(snapshot.exposure).toLocaleString()}`}
                className="col-span-2 md:col-span-1 lg:col-span-2"
              />
            </div>

            <div className="h-20 overflow-y-auto rounded-2xl bg-elevated px-3 py-2 lg:h-auto lg:min-h-0 lg:flex-1 lg:py-2.5">
              <div className="mb-1 text-meta font-mono text-muted-foreground lg:mb-2">
                Fills at this moment
              </div>
              <div className="space-y-1">
                {recent.length === 0 && (
                  <div className="text-meta font-mono text-card-sub">
                    No fills yet — press play
                  </div>
                )}
                {recent.map((m, i) => (
                  <MarkerRow key={`${m.bucketMs}-${m.code}`} marker={m} dim={i > 0} />
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function ToggleChip({
  on, onClick, children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "whitespace-nowrap rounded-full px-2 py-px text-micro font-mono transition-colors",
        on
          ? "bg-[rgba(34,211,238,0.12)] text-accent-cyan"
          : "bg-chip text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/** A small dropdown in the player's own chip style. */
function PlayerSelect<T extends string>({
  label, value, options, onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as T)}>
      <SelectTrigger
        aria-label={label}
        title={label}
        className="h-8 w-auto shrink-0 gap-1 rounded-lg bg-chip px-2.5 py-0 font-mono text-xs"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="min-w-24">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="font-mono text-xs">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Stat({
  label, shortLabel, value, accent, note, pending, className,
}: {
  label: string;
  /** Used where the tiles are narrow, below the desktop width. */
  shortLabel?: string;
  value: string;
  accent?: number;
  /** Small qualifier under the value — why it's partial, or missing. */
  note?: string;
  /** The value isn't missing, it hasn't arrived — shows a spinner instead. */
  pending?: boolean;
  className?: string;
}) {
  return (
    // One line on a phone, label over value from `md`. The note joins the label
    // there, so a tile never grows and the chart above keeps its height.
    <div
      className={cn(
        "flex min-w-0 items-center justify-between gap-1.5 rounded-xl bg-elevated px-2.5 py-1 md:block md:py-1.5 lg:px-3 lg:py-2",
        className,
      )}
    >
      <div className="truncate text-[11px] text-muted-foreground" title={label}>
        <span className="lg:hidden">{shortLabel ?? label}</span>
        <span className="hidden lg:inline">{label}</span>
        {note && <span className="text-card-sub lg:hidden"> · {note}</span>}
      </div>
      <div
        className={cn(
          "flex h-6 shrink-0 items-center font-mono text-xs font-semibold md:text-sm lg:text-base",
          accent === undefined
            ? "text-foreground"
            : accent > 0
              ? "text-primary"
              : accent < 0
                ? "text-destructive"
                : "text-muted-foreground",
        )}
      >
        {pending ? (
          <Loader2
            className="h-3.5 w-3.5 animate-spin text-muted-foreground"
            aria-label="Loading"
          />
        ) : (
          value
        )}
      </div>
      {note && (
        <div className="hidden text-meta font-mono text-card-sub lg:block">{note}</div>
      )}
    </div>
  );
}

function MarkerRow({ marker, dim }: { marker: ReplayMarker; dim: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 text-meta font-mono text-muted-foreground",
        dim && "opacity-60",
      )}
    >
      <span className="w-11 shrink-0 text-foreground">{hhmmFmt.format(marker.timeMs)}</span>
      <span
        className={cn(
          "rounded-md px-1.5 py-0.5 shrink-0",
          marker.isBuy
            ? "bg-[rgba(62,215,140,0.12)] text-primary"
            : "bg-[rgba(251,113,133,0.12)] text-destructive",
        )}
      >
        {marker.code}
      </span>
      <span className="shrink-0 text-foreground">{marker.qty}×</span>
      {/* The rail is narrow — a price is one token, never two lines. */}
      <span className="shrink-0 whitespace-nowrap">@ ${marker.avgPrice.toFixed(2)}</span>
      <span className="truncate">{marker.contracts.map(contractLabel).join(", ")}</span>
      <span className="ml-auto shrink-0">
        {marker.orders} order{marker.orders === 1 ? "" : "s"}
      </span>
    </div>
  );
}

export default TradeReplay;
