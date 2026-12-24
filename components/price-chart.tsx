"use client";

import { useEffect, useRef, useState, memo } from "react";
import { cn } from "@/lib/utils";
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
  ColorType,
  createSeriesMarkers,
  TickMarkType,
  LineStyle,
  type UTCTimestamp,
  type SeriesMarker,
  type ISeriesApi,
  type IChartApi,
} from "lightweight-charts";
import { Settings } from "lucide-react";
import { useAbortableFetch } from "@/hooks/useAbortableFetch";
import { useLiveCandleTail } from "@/hooks/useLiveCandleTail";
import {
  type CandleStyle,
  CANDLE_THEME,
  readCandleStyle,
  CHART_STYLE_CHANGED_EVENT,
} from "@/lib/chart-style";
import {
  NYC_TZ,
  TRADING_DAYS_FOR_INTERVAL,
  calendarDaysFor,
  candlesRequestUrl,
  clampRangeToData,
  etSessionBounds,
  isRegularHours,
  windowEndMs,
} from "@/lib/chart-window";
import { cachedGetJson } from "@/lib/httpCache";

const EMA_PREF_KEY = "uikit.chart.emaVisibility";
const LEVEL_PREF_KEY = "uikit.chart.levelVisibility";
const VOLUME_PREF_KEY = "uikit.chart.showVolume.v2";

export interface ExecutionMarker {
  time: number; // epoch seconds
  // Which way the contract traded, not whether it opened or closed a position.
  // Closing a short is a buy; opening one is a sell.
  side: "buy" | "sell";
  label?: string;
}

interface PriceChartProps {
  ticker: string;
  executions?: ExecutionMarker[];
  // When provided (YYYY-MM-DD), the chart window ends at end-of-day on this
  // date instead of "now". Used by PositionsTable's date navigator.
  dateAnchor?: string;
  // ISO timestamp or epoch ms. When provided, a prominent marker is placed at
  // that moment and the chart zooms to a window around it.
  notificationTime?: string | number;
  // 'buy' | 'sell' — labels the notification marker. Defaults to "ALERT".
  notificationAction?: string;
  // Horizontal red dashed line drawn at this price. Used for stop-loss.
  stopPrice?: number;
}

interface LiveSeries {
  rth: ISeriesApi<"Candlestick">;
  ext: ISeriesApi<"Candlestick">;
  vol: ISeriesApi<"Histogram"> | null;
  volColor: (rth: boolean, up: boolean) => string;
  lastTime: number; // bucket start of the newest drawn bar, epoch s
}

function applyTailBars(live: LiveSeries, bars: CandlePoint[]): void {
  for (const c of bars) {
    if (c.time < live.lastTime) continue;
    const rth = isRegularHours(c.time);
    const time = c.time as UTCTimestamp;
    try {
      (rth ? live.rth : live.ext).update({ time, open: c.open, high: c.high, low: c.low, close: c.close });
      live.vol?.update({ time, value: c.volume, color: live.volColor(rth, c.close >= c.open) });
      live.lastTime = c.time;
    } catch {
      // Older than that series' newest point — nothing to patch.
    }
  }
}

// Backend sometimes emits ISO strings without a timezone marker; treat those
// as UTC (matches convertUTCtoEastern behavior in utils/date-utils.ts).
function parseBackendInstant(value: string | number | undefined): number {
  if (value === undefined) return NaN;
  if (typeof value === "number") return value;
  let s = value.includes("T") ? value : value.replace(" ", "T");
  const hasTz = /Z$/.test(s) || /[+-]\d{2}:?\d{2}$/.test(s);
  if (!hasTz) s = s.replace(/\.(\d{3})\d*/, ".$1") + "Z";
  return Date.parse(s);
}

interface CandlePoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

function computeEMA(closes: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length < period) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += closes[i];
  let ema = sum / period;
  out[period - 1] = ema;
  for (let i = period; i < closes.length; i++) {
    ema = closes[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

const EMA_SPECS: Array<{ length: number; color: string; swatch: string }> = [
  { length: 9, color: "rgba(34, 211, 238, 0.85)", swatch: "#22d3ee" },
  { length: 20, color: "rgba(234, 179, 8, 0.85)", swatch: "#eab308" },
  { length: 50, color: "rgba(192, 132, 252, 0.85)", swatch: "#c084fc" },
];

/** The moving average a chart shows until the person picks their own. */
const DEFAULT_EMA = 20;

type EmaVisibility = Record<number, boolean>;
const defaultEmaVisibility = (): EmaVisibility =>
  Object.fromEntries(EMA_SPECS.map((s) => [s.length, s.length === DEFAULT_EMA]));

interface DailyLevelsPayload {
  priorDay?: { open?: number | null; high?: number | null; low?: number | null; close?: number | null };
  afterHours?: { high?: number | null; low?: number | null };
  premarket?: { high?: number | null; low?: number | null };
  week?: { high?: number | null; low?: number | null };
}

// Gear-menu level toggles, grouped as the natural high/low pairs. All off by
// default — levels are opt-in clutter, and the preference persists once set.
const LEVEL_SPECS: Array<{
  key: string;
  label: string;
  color: string;
  extract: (lv: DailyLevelsPayload) => Array<{ price: number | null | undefined; title: string }>;
}> = [
  {
    key: "pdhl",
    label: "Prior day H/L",
    color: "#60a5fa",
    extract: (lv) => [
      { price: lv.priorDay?.high, title: "PDH" },
      { price: lv.priorDay?.low, title: "PDL" },
    ],
  },
  {
    key: "pdoc",
    label: "Prior day O/C",
    color: "#9aa4ad",
    extract: (lv) => [
      { price: lv.priorDay?.open, title: "PDO" },
      { price: lv.priorDay?.close, title: "PDC" },
    ],
  },
  {
    key: "pm",
    label: "Premarket H/L",
    color: "#eab308",
    extract: (lv) => [
      { price: lv.premarket?.high, title: "PMH" },
      { price: lv.premarket?.low, title: "PML" },
    ],
  },
  {
    key: "ah",
    label: "After-hours H/L",
    color: "#c084fc",
    extract: (lv) => [
      { price: lv.afterHours?.high, title: "AHH" },
      { price: lv.afterHours?.low, title: "AHL" },
    ],
  },
  {
    key: "week",
    label: "7-day H/L",
    color: "#14b8a6",
    extract: (lv) => [
      { price: lv.week?.high, title: "WKH" },
      { price: lv.week?.low, title: "WKL" },
    ],
  },
];

type LevelVisibility = Record<string, boolean>;
const defaultLevelVisibility = (): LevelVisibility =>
  Object.fromEntries(LEVEL_SPECS.map((s) => [s.key, false]));

const INTERVALS = ["2m", "3m", "5m", "10m", "15m"] as const;
type Interval = (typeof INTERVALS)[number];

const EDGE_PAD_BARS = 2;
function setPaddedTimeRange(chart: IChartApi, from: number, to: number): boolean {
  const ts = chart.timeScale();
  const fromIdx = ts.timeToIndex(from as UTCTimestamp, true);
  const toIdx = ts.timeToIndex(to as UTCTimestamp, true);
  if (fromIdx == null || toIdx == null) return false;
  ts.setVisibleLogicalRange({ from: fromIdx - EDGE_PAD_BARS, to: toIdx + EDGE_PAD_BARS });
  return true;
}
function setPaddedFullRange(chart: IChartApi, barCount: number) {
  chart
    .timeScale()
    .setVisibleLogicalRange({ from: -EDGE_PAD_BARS, to: barCount - 1 + EDGE_PAD_BARS });
}

export const PriceChart = memo(function PriceChart({
  ticker,
  executions,
  dateAnchor,
  notificationTime,
  notificationAction,
  stopPrice,
}: PriceChartProps) {
  const container = useRef<HTMLDivElement>(null);
  const executionsRef = useRef<ExecutionMarker[] | undefined>(executions);
  executionsRef.current = executions;
  const notificationTimeRef = useRef<string | number | undefined>(notificationTime);
  notificationTimeRef.current = notificationTime;
  const notificationActionRef = useRef<string | undefined>(notificationAction);
  notificationActionRef.current = notificationAction;
  const stopPriceRef = useRef<number | undefined>(stopPrice);
  stopPriceRef.current = stopPrice;
  const { abortableFetch } = useAbortableFetch();
  const [interval, setInterval] = useState<Interval>("10m");
  const [status, setStatus] = useState<"loading" | "ready" | "empty" | "queued" | "error">(
    "loading",
  );
  // Non-null when the symbol is on the capture watchlist but no bars have
  // landed yet (just added) — turns an empty result into "waiting for data"
  // instead of "no candles" or "failed to load". `since` is when it was added.
  const [queued, setQueued] = useState<{ since: string | null } | null>(null);
  const [stale, setStale] = useState(false);
  // True when bars loaded but none of them fall in the session the trade
  // happened in, so the chart is necessarily showing other tape. Without the
  // badge this reads as a price move rather than as the data hole it is.
  const [outsideTradeWindow, setOutsideTradeWindow] = useState(false);
  // Per-EMA visibility, toggled from the gear menu. Lazy-initialized from
  // localStorage — safe against hydration mismatches because nothing in the
  // initial DOM depends on it (the menu starts closed and the chart series
  // are only built in an effect).
  const [emaVisibility, setEmaVisibility] = useState<EmaVisibility>(() => {
    if (typeof window === "undefined") return defaultEmaVisibility();
    try {
      const saved = window.localStorage.getItem(EMA_PREF_KEY);
      if (saved !== null) {
        return { ...defaultEmaVisibility(), ...(JSON.parse(saved) as EmaVisibility) };
      }
    } catch {
      /* corrupted pref — fall through to defaults */
    }
    return defaultEmaVisibility();
  });
  // Reference-level lines (prior day H/L, premarket, …), same persistence
  // pattern as the EMA map. All default off.
  const [levelVisibility, setLevelVisibility] = useState<LevelVisibility>(() => {
    if (typeof window === "undefined") return defaultLevelVisibility();
    try {
      const saved = window.localStorage.getItem(LEVEL_PREF_KEY);
      if (saved !== null) {
        return { ...defaultLevelVisibility(), ...(JSON.parse(saved) as LevelVisibility) };
      }
    } catch {
      /* corrupted pref — fall through to defaults */
    }
    return defaultLevelVisibility();
  });
  // Volume histogram along the bottom of the chart. Opt-in — defaults OFF.
  const [showVolume, setShowVolume] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(VOLUME_PREF_KEY) === "1";
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);

  // Candle style (Color / Hollow) from the user's profile, cached in
  // localStorage. Re-read live when Settings → Trading changes it (same-tab
  // custom event; cross-tab native `storage` event) so the chart restyles in
  // place without a reload.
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

  const toggleVolume = (next: boolean) => {
    setShowVolume(next);
    try {
      window.localStorage.setItem(VOLUME_PREF_KEY, next ? "1" : "0");
    } catch {
      /* private-mode / quota — preference just won't persist */
    }
  };

  // Toggles merge over the freshest STORED prefs, not just this instance's
  // state — another instance (other tab, other page) may have written newer
  // values since this one mounted.
  const toggleLevel = (key: string, next: boolean) => {
    setLevelVisibility((prev) => {
      let base = prev;
      try {
        const saved = window.localStorage.getItem(LEVEL_PREF_KEY);
        if (saved !== null) base = { ...prev, ...(JSON.parse(saved) as LevelVisibility) };
      } catch {
        /* unreadable — fall back to in-memory state */
      }
      const merged = { ...base, [key]: next };
      try {
        window.localStorage.setItem(LEVEL_PREF_KEY, JSON.stringify(merged));
      } catch {
        /* private-mode / quota — preference just won't persist */
      }
      return merged;
    });
  };

  const toggleEma = (length: number, next: boolean) => {
    setEmaVisibility((prev) => {
      let base = prev;
      try {
        const saved = window.localStorage.getItem(EMA_PREF_KEY);
        if (saved !== null) base = { ...prev, ...(JSON.parse(saved) as EmaVisibility) };
      } catch {
        /* unreadable — fall back to in-memory state */
      }
      const merged = { ...base, [length]: next };
      try {
        window.localStorage.setItem(EMA_PREF_KEY, JSON.stringify(merged));
      } catch {
        /* private-mode / quota — preference just won't persist */
      }
      return merged;
    });
  };

  // Stable deps for the chart-rebuild effect — the maps' identities change on
  // every restore/merge even when values don't.
  const emaVisibilityKey = EMA_SPECS.map((s) => (emaVisibility[s.length] ? "1" : "0")).join("");
  const levelVisibilityKey = LEVEL_SPECS.map((s) => (levelVisibility[s.key] ? "1" : "0")).join("");

  // Close the gear menu on any outside click while it's open.
  useEffect(() => {
    if (!settingsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [settingsOpen]);

  const [candles, setCandles] = useState<CandlePoint[] | null>(null);
  const [levels, setLevels] = useState<DailyLevelsPayload | null>(null);
  // Bumped by the retry button to force a fresh fetch past the response cache.
  const [reloadKey, setReloadKey] = useState(0);
  const [upstreamDegraded, setUpstreamDegraded] = useState(false);

  useEffect(() => {
    if (!ticker) return;
    let cancelled = false;
    setStatus("loading");
    setCandles(null);
    setQueued(null);
    // One shared builder for the URL and one shared response cache, so the
    // trade replay opening on the same symbol/interval/day reuses this exact
    // request instead of issuing its own. A date-anchored window is settled
    // history and can be held far longer than a live one.
    const url = candlesRequestUrl({
      symbol: ticker,
      interval,
      dateAnchor,
    });
    (async () => {
      try {
        const data = await cachedGetJson<{
          candles?: CandlePoint[];
          stale?: boolean;
          queued?: boolean;
          queuedSince?: string | null;
          upstreamDegraded?: boolean;
        }>(url, {
          ttlMs: dateAnchor ? 600_000 : 30_000,
          // A retry has to re-ask the sources — the cached empty response is
          // exactly what the user is trying to get past.
          force: reloadKey > 0,
        });
        if (cancelled) return;
        setStale(Boolean(data.stale));
        // `queued` marks a symbol whose capture just started: keep the flag
        // so the empty result reads as "warming up" (see the status overlay).
        setQueued(data.queued ? { since: (data.queuedSince as string | null) ?? null } : null);
        setUpstreamDegraded(Boolean(data.upstreamDegraded));
        setCandles((data.candles ?? []) as CandlePoint[]);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error("[PriceChart] failed to load candles:", err);
        if (!cancelled) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ticker, interval, dateAnchor, reloadKey]);

  // Reference levels are computed relative to the chart window's end — "now"
  // on live charts, the anchor date on date-anchored ones (notification
  // detail, positions date navigator) via the endpoint's ?date param.
  // Fetched once per symbol+anchor while any level group is enabled —
  // toggling between groups reuses the cached payload. Failures (including
  // anchors older than the quote store's history) degrade to "no lines"
  // silently.
  const anyLevelsEnabled = LEVEL_SPECS.some((s) => levelVisibility[s.key]);
  useEffect(() => {
    if (!ticker || !anyLevelsEnabled) {
      setLevels(null);
      return;
    }
    let cancelled = false;
    const levelParams = new URLSearchParams({ symbol: ticker, volume: "none" });
    if (dateAnchor) levelParams.set("date", dateAnchor);
    abortableFetch(`/api/quotes/levels?${levelParams.toString()}`, { key: 'quote-levels' })
      .then((r) => (r.ok ? (r.json() as Promise<DailyLevelsPayload>) : null))
      .catch(() => null)
      .then((lv) => {
        if (!cancelled) setLevels(lv);
      });
    return () => {
      cancelled = true;
    };
  }, [ticker, dateAnchor, anyLevelsEnabled, abortableFetch]);

  // Last visible range, restored when the chart rebuilds over the SAME candle
  // data (overlay toggles, levels arriving) so pan/zoom survives; a fresh
  // fetch (new candles identity) falls through to the default zoom.
  const zoomRef = useRef<{ from: number; to: number } | null>(null);
  const zoomCandlesRef = useRef<CandlePoint[] | null>(null);
  // Executions are fetched asynchronously and can land after the chart is
  // already built. Keying on their content re-runs the effect so the markers
  // actually render, and the recorded zoom is tied to the key so a new
  // execution re-frames the window instead of restoring a range that predates
  // it (an exit on a later day would otherwise sit outside the view).
  const executionsKey = (executions ?? [])
    .map((e) => `${e.time}:${e.side}`)
    .join("|");
  const zoomExecKeyRef = useRef<string>(executionsKey);

  const liveRef = useRef<LiveSeries | null>(null);
  useLiveCandleTail({
    ticker,
    interval,
    enabled: status === "ready" && !dateAnchor,
    getSince: () => liveRef.current?.lastTime ?? null,
    onUpdate: ({ candles: bars, stale: tailStale }) => {
      const live = liveRef.current;
      if (!live || bars.length === 0) return;
      applyTailBars(live, bars);
      setStale(tailStale);
    },
  });

  // --- chart construction (synchronous, from cached data) ------------------
  useEffect(() => {
    if (!container.current || !candles) return;
    if (candles.length === 0) {
      setStatus(queued ? "queued" : "empty");
      return;
    }
    setStatus("ready");

    const timeTickFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: NYC_TZ,
      hour: "numeric",
      minute: "2-digit",
      hour12: false,
    });
    const dayTickFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: NYC_TZ,
      month: "short",
      day: "numeric",
    });
    const monthTickFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: NYC_TZ,
      month: "short",
    });
    const yearTickFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: NYC_TZ,
      year: "numeric",
    });
    const tooltipFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: NYC_TZ,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: false,
    });

    const chart = createChart(container.current, {
      // Transparent canvas — the surrounding panel supplies the surface tone
      // (bg-panel/bg-elevated per the design-system surface ladder).
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#9aa4ad",
        fontFamily: "'IBM Plex Mono', monospace",
      },
      grid: {
        vertLines: { color: "rgba(255, 255, 255, 0.04)" },
        horzLines: { color: "rgba(255, 255, 255, 0.04)" },
      },
      timeScale: {
        timeVisible: true,
        secondsVisible: false,
        borderVisible: false,
        tickMarkFormatter: (time: number, tickMarkType: TickMarkType) => {
          const d = new Date(time * 1000);
          switch (tickMarkType) {
            case TickMarkType.Year:
              return yearTickFmt.format(d);
            case TickMarkType.Month:
              return monthTickFmt.format(d);
            case TickMarkType.DayOfMonth:
              return dayTickFmt.format(d);
            default:
              return timeTickFmt.format(d);
          }
        },
      },
      localization: {
        timeFormatter: (time: number) => tooltipFmt.format(time * 1000),
      },
      rightPriceScale: { borderVisible: false },
      autoSize: true,
    });

    // Candle colors follow the user's saved style (Color / Hollow).
    const theme = CANDLE_THEME[candleStyle];

    // Regular trading hours (9:30–16:00 ET): full-strength up/down candles.
    const rthSeries = chart.addSeries(CandlestickSeries, theme.rth);
    rthSeries.setData(
      candles
        .filter((c) => isRegularHours(c.time))
        .map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
    );

    // Pre/after-market: dimmer so the eye anchors on RTH.
    const extSeries = chart.addSeries(CandlestickSeries, theme.ext);
    extSeries.setData(
      candles
        .filter((c) => !isRegularHours(c.time))
        .map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
    );

    // Volume histogram on its own overlay scale pinned to the bottom ~18%,
    // with the candle scale pulled up so they stack instead of overlap.
    let volSeries: ISeriesApi<"Histogram"> | null = null;
    if (showVolume) {
      volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "vol",
        lastValueVisible: false,
        priceLineVisible: false,
      });
      chart.priceScale("vol").applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      chart.priceScale("right").applyOptions({
        scaleMargins: { top: 0.08, bottom: 0.24 },
      });
      // Mirrors the candle scheme, with extended-hours bars dimmer still so
      // RTH volume dominates.
      volSeries.setData(
        candles.map((c) => {
          const rth = isRegularHours(c.time);
          const up = c.close >= c.open;
          return {
            time: c.time as UTCTimestamp,
            value: c.volume,
            color: theme.vol(rth, up),
          };
        }),
      );
    }

    const closes = candles.map((c) => c.close);
    for (const { length, color } of EMA_SPECS) {
      if (!emaVisibility[length]) continue;
      const values = computeEMA(closes, length);
      const series = chart.addSeries(LineSeries, {
        color,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        title: "",
      });
      const data = values
        .map((v, i) =>
          v == null ? null : { time: candles[i].time as UTCTimestamp, value: v },
        )
        .filter(
          (p): p is { time: UTCTimestamp; value: number } => p !== null,
        );
      series.setData(data);
    }

    // Collect markers: executions (buy/sell) and the notification alert
    // time if provided. All merged into a single setMarkers call so they
    // all render.
    const execs = executionsRef.current ?? [];
    const markers: SeriesMarker<UTCTimestamp>[] = execs.map((e) => ({
      time: e.time as UTCTimestamp,
      position: e.side === "buy" ? "belowBar" : "aboveBar",
      color: e.side === "buy" ? "#3ed78c" : "#fb7185",
      shape: e.side === "buy" ? "arrowUp" : "arrowDown",
      text: e.label,
    }));

    const notifMs = parseBackendInstant(notificationTimeRef.current);
    const notifSecs = Number.isFinite(notifMs) ? Math.floor(notifMs / 1000) : null;
    if (notifSecs !== null) {
      const action = (notificationActionRef.current ?? "").toLowerCase();
      const isBuy = action.includes("buy");
      const isSell = action.includes("sell");
      markers.push({
        time: notifSecs as UTCTimestamp,
        position: isSell ? "aboveBar" : "belowBar",
        color: isBuy ? "#3ed78c" : isSell ? "#fb7185" : "#eab308",
        shape: isSell ? "arrowDown" : isBuy ? "arrowUp" : "circle",
        text: isBuy ? "BUY" : isSell ? "SELL" : "ALERT",
        size: 2,
      });
    }

    if (markers.length > 0) {
      markers.sort((a, b) => (a.time as number) - (b.time as number));
      createSeriesMarkers(rthSeries, markers);
    }

    const stop = stopPriceRef.current;
    if (typeof stop === "number" && Number.isFinite(stop)) {
      rthSeries.createPriceLine({
        price: stop,
        color: "#fb7185",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "Stop",
      });
    }

    // Reference-level lines from the cached payload (fetched by its own
    // effect above).
    if (levels) {
      for (const spec of LEVEL_SPECS) {
        if (!levelVisibility[spec.key]) continue;
        for (const line of spec.extract(levels)) {
          if (typeof line.price !== "number" || !Number.isFinite(line.price)) continue;
          rthSeries.createPriceLine({
            price: line.price,
            color: spec.color,
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: line.title,
          });
        }
      }
    }

    // Zoom priority: restored range (same-data rebuild, e.g. overlay toggle) >
    // the trade's own session > fitContent.
    //
    // The frame is the regular-hours session containing the trade — one full
    // day with the trade inside it — not a keyhole around a single execution.
    // Every computed range goes through clampRangeToData, which returns null
    // rather than an inverted or non-overlapping pair: independently clamping
    // `from` up to the first bar and `to` down to the last produces from > to
    // whenever the bars sit outside the intended window, and lightweight-charts
    // given that pair renders a nonsense view (the reported "2 candles blown up
    // to fill the pane"). A null falls through to fitContent, which always
    // shows something real.
    const dataMin = candles[0].time;
    const dataMax = candles[candles.length - 1].time;
    // Every instant the trade touches: its executions plus the signal itself.
    // The session is anchored on the earliest and then widened to cover the
    // latest, so a marker can never sit off the edge of its own chart —
    // including an execution outside regular hours, or an exit that landed on a
    // later day than the entry.
    const tradeInstants = [
      ...execs.map((e) => e.time),
      ...(notifSecs !== null ? [notifSecs] : []),
    ].filter((t) => Number.isFinite(t));
    const session =
      tradeInstants.length > 0 ? etSessionBounds(Math.min(...tradeInstants)) : null;
    const target = session
      ? {
          from: Math.min(session.from, ...tradeInstants),
          to: Math.max(session.to, ...tradeInstants),
        }
      : null;
    const visible = target ? clampRangeToData(target, dataMin, dataMax) : null;

    if (
      zoomRef.current &&
      zoomCandlesRef.current === candles &&
      zoomExecKeyRef.current === executionsKey
    ) {
      chart.timeScale().setVisibleRange({
        from: zoomRef.current.from as UTCTimestamp,
        to: zoomRef.current.to as UTCTimestamp,
      });
    } else if (visible) {
      if (!setPaddedTimeRange(chart, visible.from, visible.to)) {
        chart.timeScale().setVisibleRange({
          from: visible.from as UTCTimestamp,
          to: visible.to as UTCTimestamp,
        });
      }
    } else {
      // fitContent with two bars of air on each side.
      setPaddedFullRange(chart, candles.length);
    }

    // Whether the bars we drew actually cover the trade. When they don't, the
    // chart is showing a different stretch of tape than the one the trade
    // happened in — a data hole, not a price move — and says so rather than
    // letting the reader take it at face value.
    setOutsideTradeWindow(target !== null && visible === null);

    liveRef.current = {
      rth: rthSeries,
      ext: extSeries,
      vol: volSeries,
      volColor: theme.vol,
      lastTime: candles[candles.length - 1].time,
    };

    return () => {
      liveRef.current = null;
      // Capture pan/zoom before teardown so a same-data rebuild restores it.
      const vr = chart.timeScale().getVisibleRange();
      if (vr) {
        zoomRef.current = { from: vr.from as number, to: vr.to as number };
        zoomCandlesRef.current = candles;
        zoomExecKeyRef.current = executionsKey;
      }
      chart.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the *Key strings stand in for the visibility maps and the executions array (identity churns on merge/refetch); the marker props themselves are read via refs
  }, [candles, queued, levels, notificationTime, notificationAction, stopPrice, emaVisibilityKey, levelVisibilityKey, executionsKey, showVolume, candleStyle]);

  const queuedWaitLabel = (() => {
    if (!queued?.since) return "";
    const addedMs = Date.parse(queued.since);
    if (!Number.isFinite(addedMs)) return "";
    const minutes = Math.floor((Date.now() - addedMs) / 60000);
    if (minutes < 1) return " (added just now)";
    if (minutes < 60) return ` (added ${minutes}m ago)`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return ` (added ${hours}h ago)`;
    return ` (added ${Math.floor(hours / 24)}d ago)`;
  })();

  const windowLabel = (() => {
    const endMs = windowEndMs(dateAnchor);
    const days = calendarDaysFor(TRADING_DAYS_FOR_INTERVAL[interval], endMs);
    const end = dateAnchor ? new Date(`${dateAnchor}T23:59:59`) : new Date();
    const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
    const fmt = (d: Date) =>
      d.toLocaleDateString("en-US", {
        timeZone: "America/New_York",
        month: "short",
        day: "numeric",
      });
    return `${fmt(start)} → ${fmt(end)}`;
  })();

  return (
    <div className="flex flex-col h-full w-full">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1.5 py-1.5 sm:px-2">
        <div className="flex items-center sm:gap-1">
          {INTERVALS.map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => setInterval(i)}
              className={cn(
                "px-1.5 py-1 text-[11px] font-semibold rounded-lg transition-colors max-sm:tap-target sm:px-2.5",
                interval === i
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {i}
            </button>
          ))}
        </div>
        {/* Overlay legend. The overlay series carry no `title` (it would be
            drawn on the price scale over the price labels), so this is where
            their names live. */}
        {EMA_SPECS.some(({ length }) => emaVisibility[length]) && (
          <div
            className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-1 font-mono text-meta text-muted-foreground"
            aria-label="Chart overlays"
          >
            {EMA_SPECS.filter(({ length }) => emaVisibility[length]).map(({ length, swatch }) => (
              <span key={length} className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: swatch }} />
                EMA {length}
              </span>
            ))}
          </div>
        )}
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <div ref={settingsRef} className="relative">
            <button
              type="button"
              onClick={() => setSettingsOpen((o) => !o)}
              title="Chart settings"
              aria-label="Chart settings"
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-lg transition-colors max-sm:tap-target",
                settingsOpen
                  ? "bg-chip text-foreground"
                  : "text-muted-foreground hover:bg-hover hover:text-foreground",
              )}
            >
              <Settings className="h-3 w-3" />
            </button>
            {settingsOpen && (
              <div className="absolute right-0 z-20 mt-1 w-44 space-y-1.5 rounded-xl bg-popover p-2.5 shadow-lg shadow-black/40">
                <label className="flex cursor-pointer items-center gap-2 text-meta font-mono text-muted-foreground hover:text-foreground">
                  <input
                    type="checkbox"
                    checked={showVolume}
                    onChange={(e) => toggleVolume(e.target.checked)}
                    className="accent-primary"
                  />
                  Volume
                </label>
                <div className="pt-1 text-meta font-mono uppercase tracking-wide text-card-sub">
                  EMAs
                </div>
                {EMA_SPECS.map(({ length, swatch }) => (
                  <label
                    key={length}
                    className="flex cursor-pointer items-center gap-2 text-meta font-mono text-muted-foreground hover:text-foreground"
                  >
                    <input
                      type="checkbox"
                      checked={emaVisibility[length] ?? false}
                      onChange={(e) => toggleEma(length, e.target.checked)}
                      className="accent-primary"
                    />
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: swatch }}
                    />
                    EMA {length}
                  </label>
                ))}
                <div className="pt-1 text-meta font-mono uppercase tracking-wide text-card-sub">
                  Levels
                </div>
                {LEVEL_SPECS.map(({ key, label, color }) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center gap-2 text-meta font-mono text-muted-foreground hover:text-foreground"
                  >
                    <input
                      type="checkbox"
                      checked={levelVisibility[key] ?? false}
                      onChange={(e) => toggleLevel(key, e.target.checked)}
                      className="accent-primary"
                    />
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    {label}
                  </label>
                ))}
              </div>
            )}
          </div>
          {stale && status === "ready" && (
            <span
              className="px-2 py-0.5 text-meta font-mono rounded-lg bg-[rgba(234,179,8,0.12)] text-accent-amber"
              title="These bars lag the sample clock."
            >
              delayed data
            </span>
          )}
          {/* The loaded bars miss the trade's session entirely. Say so — an
              unlabelled chart of the wrong stretch of tape is indistinguishable
              from a real price move, which is how a data hole once read as a
              20-point drop. */}
          {outsideTradeWindow && status === "ready" && (
            <span
              className="px-2 py-0.5 text-meta font-mono rounded-lg bg-[rgba(251,113,133,0.12)] text-destructive"
              title="No bars were returned for the session this trade happened in, so the chart is showing a different period. Prices here do not correspond to the trade."
            >
              outside trade window
            </span>
          )}
          <div className="hidden whitespace-nowrap text-meta font-mono text-card-sub sm:block">
            {windowLabel}
          </div>
        </div>
      </div>
      <div className="relative flex-1 w-full">
        <div ref={container} className="absolute inset-0" />
        {status !== "ready" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-xs text-muted-foreground font-mono">
            {status === "loading" && <span>Loading {interval} candles…</span>}
            {/* Two different empties. A failed upstream backfill says nothing
                about whether bars exist — claiming "no data from any source"
                there would report a provider outage as an absence of trading.
                Only the clean case earns that wording. Both are retryable. */}
            {status === "empty" && (
              <span>
                {upstreamDegraded ? (
                  <>
                    Couldn&apos;t reach the price-data provider for {ticker}
                    {dateAnchor ? ` on ${dateAnchor}` : ""} — this doesn&apos;t mean there
                    were no trades
                  </>
                ) : (
                  <>
                    No {interval} price data for {ticker}
                    {dateAnchor ? ` on ${dateAnchor}` : " in this window"} from any source
                  </>
                )}
              </span>
            )}
            {status === "queued" && (
              <span>
                {ticker} is queued for quote capture{queuedWaitLabel} — waiting for the
                first bars
              </span>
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
      </div>
    </div>
  );
});
