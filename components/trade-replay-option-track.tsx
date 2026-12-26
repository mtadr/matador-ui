"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AreaSeries,
  ColorType,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type LineData,
  type SeriesMarker,
  type Time,
  type WhitespaceData,
} from "lightweight-charts";
import { Loader2 } from "lucide-react";
import { cachedGetJson } from "@/lib/httpCache";
import { NYC_TZ } from "@/lib/chart-window";
import {
  hasUsableCoverage,
  publishOptionSeries,
  readOptionSeries,
  subscribeOptionSeries,
} from "@/lib/optionSeriesStore";
import { alignOptionSeriesToBars, type ReplayFill } from "@/lib/tradeReplay";
import { anchorTimeScale, bindAxisWidth, type ReplayAxisSync } from "@/lib/replayAxisSync";

/**
 * The option-price track of the replay player: mark line over a bid-ask band
 * for one contract, revealed left-to-right as the playhead advances, with the
 * player's own fills dotted on as they happen.
 *
 * Data is quote history from /api/option-price-history in symbol mode —
 * the same source as the static contract charts, fetched once per contract and
 * then sliced client-side so scrubbing never refetches.
 *
 * The series is resampled onto the underlying chart's candle grid rather than
 * drawn on its own time scale. Raw NBBO points are irregular (bursts around
 * fills, minutes of nothing between), so spacing them by index put a quote at
 * a different horizontal position than the candle it belonged to. Sharing the
 * grid — and the candle chart's visible range and axis width, through
 * lib/replayAxisSync — is what keeps the two panes in step.
 */

interface SeriesPoint {
  t: number;
  bid: number | null;
  ask: number | null;
  mark: number;
}

interface TrackProps {
  contract: string;
  fromMs: number;
  toMs: number;
  /** The underlying chart's bar starts, epoch seconds — the shared grid. */
  barTimes: number[];
  /** Bars printed so far; everything at or past this index stays whitespace. */
  shownCount: number;
  /** The candle chart's range and axis width, copied here verbatim. */
  axisSync: ReplayAxisSync;
  playheadMs: number;
  /** Fills for this contract only — dotted onto the mark line as they elapse. */
  fills: ReplayFill[];
  height?: number;
  /**
   * Reports the fetch state up so the player's readouts can say "pricing…"
   * instead of "no quote" while this contract's quotes are still in flight.
   */
  onStateChange?: (state: OptionTrackState) => void;
}

// Matches --color-elevated: the band is an ask-area fill masked by a bid-area
// fill in the panel's surface color (same trick as option-price-chart).
const SURFACE_COLOR = "#191a24";
const BAND_FILL = "rgba(154, 164, 173, 0.16)";
const BAND_EDGE = "rgba(154, 164, 173, 0.35)";
const MARK_COLOR = "#3ed78c";
// Carried prior-session close: muted, and no band, so the pre-open stretch
// never reads as quotes that actually printed.
const CARRIED_COLOR = "rgba(154, 164, 173, 0.5)";

/** Matches the per-trade charts' auto-refresh cadence. */
const OPTION_TTL_MS = 60_000;

export type OptionTrackState = "loading" | "empty" | "error" | "ready";

export function TradeReplayOptionTrack({
  contract,
  fromMs,
  toMs,
  barTimes,
  shownCount,
  axisSync,
  playheadMs,
  fills,
  height = 132,
  onStateChange,
}: TrackProps) {
  const container = useRef<HTMLDivElement>(null);
  const [fetching, setFetching] = useState(false);
  const [failed, setFailed] = useState(false);
  // Keyed by contract so switching tapes never paints one contract's pre-open
  // stretch at another's close.
  const [priorClose, setPriorClose] = useState<{ contract: string; mark: number } | null>(null);

  const chartRef = useRef<IChartApi | null>(null);
  const askRef = useRef<ISeriesApi<"Area"> | null>(null);
  const bidRef = useRef<ISeriesApi<"Area"> | null>(null);
  const markRef = useRef<ISeriesApi<"Line"> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const lastRevealRef = useRef(-1);
  const lastMarkerCountRef = useRef(-1);

  const fromSec = Math.floor(fromMs / 1000);
  const toSec = Math.floor(toMs / 1000);

  // Read whatever the page already has for this contract, and follow later
  // publishes. Every per-trade chart on the positions page pushes its points
  // into the same store, so pinning a contract the user already looked at
  // paints instantly — no request, no loading flash.
  const subscribe = useCallback(
    (onChange: () => void) => subscribeOptionSeries(contract, onChange),
    [contract],
  );
  const snapshot = useCallback(() => readOptionSeries(contract), [contract]);
  const stored = useSyncExternalStore(subscribe, snapshot, snapshot);

  const points = useMemo(
    () => stored.filter((p) => p.t >= fromSec && p.t <= toSec),
    [stored, fromSec, toSec],
  );

  // Only reach for the network when the store can't already answer. Position
  // mode contributes a few points per round-trip, which can span the session
  // while being far too sparse to draw — hence the density check, not just a
  // span check.
  //
  // The prior close rides along on this request; when the store short-circuits
  // it, the pre-open bars simply stay empty rather than earning a second
  // round-trip for a cosmetic backfill.
  useEffect(() => {
    if (!contract) return;
    if (hasUsableCoverage(contract, fromSec, toSec)) return;

    let cancelled = false;
    const url = `/api/option-price-history?${new URLSearchParams({
      symbol: contract,
      from: String(Math.floor(fromMs)),
      to: String(Math.floor(toMs)),
      priorClose: "1",
    })}`;

    void (async () => {
      // Set inside the async body — see the matching note in trade-replay.
      setFetching(true);
      setFailed(false);
      try {
        const body = await cachedGetJson<{
          points?: SeriesPoint[];
          priorClose?: { t: number; mark: number } | null;
          upstreamDegraded?: boolean;
        }>(url, { ttlMs: OPTION_TTL_MS });
        if (cancelled) return;
        setFailed(body.upstreamDegraded === true);
        const mark = body.priorClose?.mark;
        setPriorClose(
          typeof mark === "number" && mark > 0 ? { contract, mark } : null,
        );
        // Publish back so the page's own charts inherit the full-session
        // series too — the store is shared in both directions, and the
        // subscription above picks these points up.
        //
        // Keyed on the contract we asked for, not on the response's
        // `occSymbol`: this request named its contract, and trusting the
        // response's spelling would file the series under a different key than
        // the one this component subscribes with if the two ever disagree.
        publishOptionSeries(contract, body.points ?? []);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setFetching(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [contract, fromMs, toMs, fromSec, toSec]);

  // One sample per underlying bar, so this series and the candle series share
  // both a time domain and an index domain.
  const aligned = useMemo(
    () =>
      alignOptionSeriesToBars(
        points,
        barTimes,
        priorClose?.contract === contract ? priorClose.mark : null,
      ),
    [points, barTimes, priorClose, contract],
  );
  const hasQuotes = points.length > 0;
  const hasCarried = aligned.some((p) => p.carried);

  const state: OptionTrackState = hasQuotes
    ? "ready"
    : fetching
      ? "loading"
      : failed
        ? "error"
        : "empty";

  useEffect(() => {
    onStateChange?.(state);
  }, [state, onStateChange]);

  // Full-window price bounds, so revealing the series left-to-right doesn't
  // make the axis lurch on every new point.
  const bounds = useMemo(() => {
    if (!aligned.length) return null;
    let min = Infinity;
    let max = -Infinity;
    for (const p of aligned) {
      for (const v of [p.mark, p.bid, p.ask]) {
        if (typeof v === "number" && v > 0) {
          min = Math.min(min, v);
          max = Math.max(max, v);
        }
      }
    }
    for (const f of fills) {
      if (f.price > 0) {
        min = Math.min(min, f.price);
        max = Math.max(max, f.price);
      }
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
    const pad = Math.max(0.05, (max - min) * 0.12);
    return { minValue: min - pad, maxValue: max + pad };
  }, [aligned, fills]);

  // Read by the autoscale provider at draw time, so new bounds (a fill landing,
  // a positions refresh) re-scale the axis without rebuilding the chart — a
  // rebuild used to drop the shared range and show the whole day instead.
  const boundsRef = useRef(bounds);
  useEffect(() => {
    boundsRef.current = bounds;
  }, [bounds]);

  // Chart is built once per contract payload; the playhead effect below only
  // pushes data slices, so scrubbing never tears the canvas down.
  useEffect(() => {
    if (state !== "ready" || !container.current || !aligned.length) return;

    const axisFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: NYC_TZ, hour: "2-digit", minute: "2-digit", hour12: false,
    });
    const tooltipFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: NYC_TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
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
        tickMarkFormatter: (t: Time) => axisFmt.format(Number(t) * 1000),
      },
      localization: { timeFormatter: (t: Time) => tooltipFmt.format(Number(t) * 1000) },
      crosshair: {
        vertLine: { color: "#5c666f", style: LineStyle.Dotted, width: 1 },
        horzLine: { color: "#5c666f", style: LineStyle.Dotted, width: 1 },
      },
      handleScroll: false,
      handleScale: false,
    });

    const autoscale = () => {
      const b = boundsRef.current;
      return b ? { priceRange: { minValue: b.minValue, maxValue: b.maxValue } } : null;
    };

    askRef.current = chart.addSeries(AreaSeries, {
      lineColor: BAND_EDGE, lineWidth: 1,
      topColor: BAND_FILL, bottomColor: BAND_FILL,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
      autoscaleInfoProvider: autoscale,
    });
    bidRef.current = chart.addSeries(AreaSeries, {
      lineColor: BAND_EDGE, lineWidth: 1,
      topColor: SURFACE_COLOR, bottomColor: SURFACE_COLOR,
      priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
      autoscaleInfoProvider: autoscale,
    });
    markRef.current = chart.addSeries(LineSeries, {
      color: MARK_COLOR, lineWidth: 2, priceLineVisible: false,
      autoscaleInfoProvider: autoscale,
    });
    markersRef.current = createSeriesMarkers(markRef.current, []);
    // Fresh series — force the reveal effect to repopulate them.
    lastRevealRef.current = -1;
    lastMarkerCountRef.current = -1;

    chartRef.current = chart;

    // Same minutes and same plot width as the candle chart above, after the
    // quotes end too.
    anchorTimeScale(chart, LineSeries, aligned.map((p) => p.t));
    const axis = bindAxisWidth(chart, axisSync, "option");
    const offRange = axisSync.onRange((range) => chart.timeScale().setVisibleLogicalRange(range));

    return () => {
      offRange();
      axis.unbind();
      chartRef.current = null;
      askRef.current = null;
      bidRef.current = null;
      markRef.current = null;
      markersRef.current = null;
      chart.remove();
    };
  }, [state, aligned, axisSync]);

  // Reveal up to the playhead. Bars past it stay in the series as whitespace —
  // they hold the time axis open without drawing, so the chart never re-scales
  // as the playhead advances. Rewriting the series only when the revealed
  // count changes keeps a 300× run from thrashing three series on every
  // animation frame.
  useEffect(() => {
    if (state !== "ready" || !aligned.length || !markRef.current) return;

    if (shownCount !== lastRevealRef.current) {
      lastRevealRef.current = shownCount;
      const reveal = (value: (p: (typeof aligned)[number]) => number | null) =>
        aligned.map((p, i) => {
          const v = i < shownCount ? value(p) : null;
          return v === null || !Number.isFinite(v)
            ? ({ time: p.t as Time } as WhitespaceData<Time>)
            : ({
                time: p.t as Time,
                value: v,
                ...(p.carried ? { color: CARRIED_COLOR } : {}),
              } as LineData<Time>);
        });

      // The band is quoted data only: a carried close has no book behind it.
      askRef.current?.setData(reveal((p) => (p.bid !== null ? p.ask : null)));
      bidRef.current?.setData(reveal((p) => (p.ask !== null ? p.bid : null)));
      markRef.current.setData(reveal((p) => p.mark));
      // Fresh data resets the time scale; put it back on the shared range.
      if (axisSync.range) chartRef.current?.timeScale().setVisibleLogicalRange(axisSync.range);
    }

    if (shownCount === 0) {
      markersRef.current?.setMarkers([]);
      lastMarkerCountRef.current = 0;
      return;
    }
    // Fills snap to the bar they landed in, so an execution logged between
    // quotes still renders — and lands in the same column as its arrow on the
    // candle chart above.
    const lastIndex = shownCount - 1;
    const markers: SeriesMarker<Time>[] = fills
      .filter((f) => f.timeMs <= playheadMs)
      .map((f): SeriesMarker<Time> => {
        const sec = Math.floor(f.timeMs / 1000);
        let index = 0;
        while (index + 1 < aligned.length && aligned[index + 1].t <= sec) index++;
        return {
          time: aligned[Math.min(index, lastIndex)].t as Time,
          position: f.leg === "open" ? "belowBar" : "aboveBar",
          color: f.leg === "open" ? "#e8ecef" : "#22d3ee",
          shape: "circle",
          text: `${f.leg === "open" ? "in" : "out"} ${f.price.toFixed(2)}`,
        };
      })
      .sort((a, b) => Number(a.time) - Number(b.time));
    if (markers.length !== lastMarkerCountRef.current) {
      lastMarkerCountRef.current = markers.length;
      markersRef.current?.setMarkers(markers);
    }
  }, [state, aligned, shownCount, playheadMs, fills, axisSync]);

  const markNow = useMemo(() => {
    let last: (typeof aligned)[number] | null = null;
    for (let i = 0; i < Math.min(shownCount, aligned.length); i++) {
      const p = aligned[i];
      if (!p.carried && p.mark !== null && p.mark > 0) last = p;
    }
    return last;
  }, [aligned, shownCount]);

  return (
    <div className="rounded-2xl bg-elevated overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 pt-2 text-meta font-mono text-muted-foreground">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="inline-block w-3 h-0.5 bg-primary" aria-hidden="true" /> mark
          </span>
          <span className="flex items-center gap-1">
            <span
              className="inline-block w-2.5 h-2.5 rounded-[3px]"
              style={{ backgroundColor: BAND_FILL, border: `1px solid ${BAND_EDGE}` }}
              aria-hidden="true"
            />
            bid-ask band
          </span>
          {hasCarried && (
            <span className="flex items-center gap-1" title="Options don't quote premarket — this is the contract's previous close, carried across the pre-open bars">
              <span
                className="inline-block w-3 h-0.5"
                style={{ backgroundColor: CARRIED_COLOR }}
                aria-hidden="true"
              />
              prior close
            </span>
          )}
        </div>
        {/* A refresh over an already-drawn series never trips the overlay
            below — the chart stays readable, so the fetch says so here. */}
        {fetching && hasQuotes && (
          <span className="flex items-center gap-1 text-card-sub">
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            updating
          </span>
        )}
        {markNow && (
          <span className="text-foreground/80">
            mark {markNow.mark?.toFixed(2)}
            {markNow.bid !== null && markNow.ask !== null && (
              <span className="ml-2 opacity-70">
                {markNow.bid.toFixed(2)} × {markNow.ask.toFixed(2)}
              </span>
            )}
          </span>
        )}
      </div>
      <div className="relative" style={{ height }}>
        <div ref={container} className="absolute inset-0" />
        {state !== "ready" && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-meta font-mono text-muted-foreground">
            {state === "loading" && (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Loading contract prices…</span>
              </>
            )}
            {state === "empty" && "No option price history for this contract"}
            {state === "error" && "Option price history unavailable"}
          </div>
        )}
      </div>
    </div>
  );
}

export default TradeReplayOptionTrack;
