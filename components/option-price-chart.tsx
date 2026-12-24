"use client";

import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import {
  createChart,
  createSeriesMarkers,
  ColorType,
  LineStyle,
  LineSeries,
  AreaSeries,
  Time,
  type SeriesMarker,
} from "lightweight-charts";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { HttpError, cachedGetJson } from "@/lib/httpCache";
import { isRegularHours } from "@/lib/chart-window";
import {
  hasUsableCoverage,
  publishOptionSeries,
  readOptionSeries,
} from "@/lib/optionSeriesStore";

interface SeriesPoint {
  t: number;
  bid: number | null;
  ask: number | null;
  mark: number;
}

interface ExecutionPoint {
  price: number;
  t: number;
}

/** One executed leg, for charts that draw a whole contract's day rather than a
 *  single round-trip. */
export interface ExecutionMarker {
  /** Epoch seconds. */
  t: number;
  price: number;
  leg: "open" | "close";
}

/** Past this many fills the price tags overlap into an unreadable smear, so
 *  markers drop to bare dots. */
const MAX_LABELLED_MARKERS = 8;

interface HistoryResponse {
  occSymbol: string;
  source: string;
  points: SeriesPoint[];
  entry: ExecutionPoint | null;
  exit: ExecutionPoint | null;
  isOpen: boolean;
}

export interface OptionPriceChartProps {
  /** Position mode when > 0. */
  positionId?: number;
  /** Symbol mode — any option form (OCC, compact, streamer). */
  symbol?: string;
  fromMs?: number;
  toMs?: number;
  entryPrice?: number | null;
  exitPrice?: number | null;
  entryTimeMs?: number | null;
  exitTimeMs?: number | null;
  /** Every fill on the charted window, for a contract-and-day chart. Supersedes
   *  the single entry/exit pair — a contract traded 40 times gets 40 markers
   *  instead of one round-trip's in/out. */
  executions?: ExecutionMarker[];
  stopPrice?: number | null;
  takeProfitPrice?: number | null;
  limitPrice?: number | null;
  isOpen: boolean;
  height?: number;
  /** Compact sparklines hide on fetch errors (data absence); detail views show a message. */
  hideOnError?: boolean;
  /** Legend + entry/exit readout row. Defaults on for full-size charts only. */
  showLegend?: boolean;
  /** Rendered inside the chart's own card, above the plot — lets a caller put
   *  the contract title and its live quote in the chart header instead of a
   *  separate card above it. */
  header?: React.ReactNode;
  /** Fill the parent's height instead of standing at `height`. For panes that
   *  must fit a viewport without scrolling. */
  fill?: boolean;
}

type FetchState = "loading" | "empty" | "error" | "success";

const AUTO_REFRESH_MS = 60_000;
// Matches --color-elevated: the band is drawn as an ask-area fill with a
// bid-area mask in the panel's surface color.
const SURFACE_COLOR = "#191a24";
const BAND_FILL = "rgba(154, 164, 173, 0.16)";
const BAND_EDGE = "rgba(154, 164, 173, 0.35)";
/** A closed contract with no quotes has nothing to draw — a one-line strip,
 *  not a full-height empty plot. */
const EMPTY_FINAL_HEIGHT = 56;

/**
 * Why a closed contract's chart is empty. The quote history covers regular
 * hours only, so fills that all sit outside them (SPX's overnight session)
 * can never chart — say so, rather than imply the data is on its way.
 */
function emptyFinalMessage(marks: ExecutionMarker[]): string {
  if (marks.length > 0 && marks.every((m) => !isRegularHours(m.t))) {
    return "Traded outside regular hours — no quotes to chart.";
  }
  return "No quotes recorded for this window.";
}

const OptionPriceChart: React.FC<OptionPriceChartProps> = ({
  positionId,
  symbol,
  fromMs,
  toMs,
  entryPrice = null,
  exitPrice = null,
  entryTimeMs = null,
  exitTimeMs = null,
  executions,
  stopPrice = null,
  takeProfitPrice = null,
  limitPrice = null,
  isOpen,
  height = 140,
  hideOnError = true,
  showLegend,
  header,
  fill = false,
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [state, setState] = useState<FetchState>("loading");
  // Distinguishes "this contract has no data" from "the price source isn't
  // configured" — the same blank chart otherwise reads as missing history.
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const requestUrl = useMemo(() => {
    if (positionId && positionId > 0) {
      return `/api/option-price-history?positionId=${positionId}`;
    }
    if (symbol) {
      const params = new URLSearchParams({ symbol });
      if (fromMs) params.set("from", String(Math.floor(fromMs)));
      if (toMs) params.set("to", String(Math.floor(toMs)));
      return `/api/option-price-history?${params.toString()}`;
    }
    return null;
  }, [positionId, symbol, fromMs, toMs]);

  // Requests go through the shared cache: the mobile and desktop subtrees both
  // mount this chart for the same row, and the replay's option track wants the
  // same contract — one network call now serves all of them.
  //
  // `force` is for the open-position poll, which must reach the network; it
  // still joins an in-flight request rather than stampeding alongside it.
  const fetchHistory = useCallback(
    async (force = false) => {
      if (!requestUrl) return;

      // Symbol mode over an explicit window: the page may already hold this
      // contract's session series — the replay's option track fetches a whole
      // day, and every chart publishes what it decodes. Reuse that instead of
      // issuing a narrower request for data we have. `force` (the open-position
      // poll) always reaches the network.
      const windowed = !(positionId && positionId > 0) && symbol && fromMs && toMs;
      if (!force && windowed) {
        const fromSec = Math.floor(fromMs / 1000);
        const toSec = Math.floor(toMs / 1000);
        if (hasUsableCoverage(symbol, fromSec, toSec)) {
          const clipped = readOptionSeries(symbol).filter(
            (p) => p.t >= fromSec && p.t <= toSec,
          );
          if (clipped.length > 0) {
            setData({
              occSymbol: symbol,
              source: "shared-series",
              points: [...clipped],
              entry: null,
              exit: null,
              isOpen,
            });
            setState("success");
            return;
          }
        }
      }

      try {
        const body = await cachedGetJson<HistoryResponse>(requestUrl, {
          ttlMs: AUTO_REFRESH_MS,
          force,
        });
        setData(body);
        setState((body.points?.length ?? 0) > 0 ? "success" : "empty");
        // Share the decoded series with every other chart of this contract.
        // The replay's track asks by symbol over a whole session, so it can
        // never hit the same URL as a positionId query — it reads this instead.
        publishOptionSeries(body.occSymbol || symbol || "", body.points ?? []);
      } catch (err) {
        setErrorMessage(
          err instanceof HttpError && err.status === 503
            ? "Option price history is not available."
            : null,
        );
        setData((prev) => {
          if (!prev) setState("error");
          return prev;
        });
      }
    },
    [requestUrl, symbol, positionId, fromMs, toMs, isOpen],
  );

  useEffect(() => {
    fetchHistory();
    if (!isOpen) return;
    const interval = setInterval(() => fetchHistory(true), AUTO_REFRESH_MS);
    return () => clearInterval(interval);
  }, [fetchHistory, isOpen]);

  const entry: ExecutionPoint | null =
    data?.entry ??
    (entryPrice && entryPrice > 0 && entryTimeMs
      ? { price: entryPrice, t: Math.floor(entryTimeMs / 1000) }
      : null);
  const exit: ExecutionPoint | null =
    data?.exit ??
    (exitPrice != null && exitTimeMs
      ? { price: exitPrice, t: Math.floor(exitTimeMs / 1000) }
      : null);

  // Every fill to draw. A caller charting a contract's whole day passes the
  // full list; everyone else gets the single round-trip's in/out pair. Keyed by
  // value because the list is rebuilt on each parent render — an identity dep
  // would tear the chart down and rebuild it every time.
  const marks: ExecutionMarker[] =
    executions && executions.length > 0
      ? [...executions].sort((a, b) => a.t - b.t)
      : [
          ...(entry ? [{ t: entry.t, price: entry.price, leg: "open" as const }] : []),
          ...(exit ? [{ t: exit.t, price: exit.price, leg: "close" as const }] : []),
        ];
  const marksKey = marks.map((m) => `${m.t}:${m.price}:${m.leg}`).join(",");

  useEffect(() => {
    if (state !== "success" || !chartContainerRef.current || !data) return;

    const container = chartContainerRef.current;

    // ET axis/tooltip formatting — matches price-timeline.tsx (the app renders
    // all trade times in market time).
    const ET_TZ = "America/New_York";
    const axisTimeFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: ET_TZ, hour: "2-digit", minute: "2-digit", hour12: false,
    });
    const tooltipTimeFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: ET_TZ, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
    });

    const chart = createChart(container, {
      width: container.offsetWidth,
      height: fill ? container.offsetHeight || height : Math.max(height, container.offsetHeight),
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#9aa4ad",
        fontFamily: "'IBM Plex Mono', monospace",
      },
      grid: {
        vertLines: { color: "rgba(255, 255, 255, 0.04)" },
        horzLines: { color: "rgba(255, 255, 255, 0.04)" },
      },
      rightPriceScale: { borderVisible: false, textColor: "#9aa4ad" },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (t: Time) => axisTimeFmt.format(Number(t) * 1000),
      },
      localization: {
        timeFormatter: (t: Time) => tooltipTimeFmt.format(Number(t) * 1000),
      },
      crosshair: {
        vertLine: { color: "#5c666f", style: LineStyle.Dotted, width: 1 },
        horzLine: { color: "#5c666f", style: LineStyle.Dotted, width: 1 },
      },
      handleScroll: {
        mouseWheel: false,
        pressedMouseMove: false,
        horzTouchDrag: false,
        vertTouchDrag: false,
      },
      handleScale: {
        mouseWheel: false,
        pinch: false,
        axisPressedMouseMove: false,
        axisDoubleClickReset: false,
      },
    });

    const points = [...data.points].sort((a, b) => a.t - b.t);

    // Bid-ask band: an area filled from the ask line down, masked below the
    // bid line with the panel surface color. Both series are decorative —
    // no last-value labels, no crosshair markers.
    const bandPoints = points.filter((p) => p.bid !== null && p.ask !== null);
    if (bandPoints.length >= 2) {
      const askArea = chart.addSeries(AreaSeries, {
        lineColor: BAND_EDGE,
        lineWidth: 1,
        topColor: BAND_FILL,
        bottomColor: BAND_FILL,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      const bidMask = chart.addSeries(AreaSeries, {
        lineColor: BAND_EDGE,
        lineWidth: 1,
        topColor: SURFACE_COLOR,
        bottomColor: SURFACE_COLOR,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      askArea.setData(bandPoints.map((p) => ({ time: p.t as Time, value: p.ask as number })));
      bidMask.setData(bandPoints.map((p) => ({ time: p.t as Time, value: p.bid as number })));
    }

    const markLine = chart.addSeries(LineSeries, {
      color: "#3ed78c",
      lineWidth: 2,
    });
    markLine.setData(
      points.filter((p) => p.mark > 0).map((p) => ({ time: p.t as Time, value: p.mark })),
    );

    const isMobile = container.offsetWidth < 640;

    // Executed markers, clamped into the series' time domain so a fill logged
    // seconds before the first quote still renders.
    if (points.length > 0 && marks.length > 0) {
      const firstT = points[0].t;
      const lastT = points[points.length - 1].t;
      const clamp = (t: number) => (Math.min(Math.max(t, firstT), lastT)) as Time;
      const labelled = marks.length <= MAX_LABELLED_MARKERS;
      const markers: SeriesMarker<Time>[] = marks.map((m) => ({
        time: clamp(m.t),
        position: m.leg === "open" ? "belowBar" : "aboveBar",
        color: m.leg === "open" ? "#e8ecef" : "#22d3ee",
        shape: "circle",
        text: labelled ? `${m.leg === "open" ? "in" : "out"} ${m.price.toFixed(2)}` : "",
      }));
      createSeriesMarkers(markLine, markers);
    }

    // A single round-trip gets its entry drawn as a price line. A whole day of
    // fills does not — forty horizontal lines is not a reference, it's a grid.
    if (!executions?.length && entry && entry.price > 0) {
      markLine.createPriceLine({
        price: entry.price,
        color: "#e8ecef",
        lineWidth: 1,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: isMobile ? `E $${entry.price.toFixed(2)}` : `Entry $${entry.price.toFixed(2)}`,
      });
    }
    if (stopPrice !== null && stopPrice > 0) {
      markLine.createPriceLine({
        price: stopPrice,
        color: "#fb7185",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: isMobile ? `S $${stopPrice.toFixed(2)}` : `Stop $${stopPrice.toFixed(2)}`,
      });
    }
    if (takeProfitPrice !== null && takeProfitPrice > 0) {
      markLine.createPriceLine({
        price: takeProfitPrice,
        color: "#3ed78c",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: isMobile ? `TP $${takeProfitPrice.toFixed(2)}` : `Take Profit $${takeProfitPrice.toFixed(2)}`,
      });
    }

    if (limitPrice !== null && limitPrice > 0) {
      markLine.createPriceLine({
        price: limitPrice,
        color: "#f5b942",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: isMobile ? `L $${limitPrice.toFixed(2)}` : `Limit $${limitPrice.toFixed(2)}`,
      });
    }

    chart.timeScale().fitContent();

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0];
      if (rect) {
        chart.applyOptions({
          width: rect.contentRect.width,
          // Height too when filling — the pane's height changes as the ladder
          // collapses, and a fixed-height canvas would clip or leave a gap.
          ...(fill && rect.contentRect.height > 0 ? { height: rect.contentRect.height } : {}),
        });
        // Re-fit after width changes: charts mounted mid-animation (Radix
        // dialog zoom-in) otherwise keep their tiny initial bar spacing and
        // render squeezed against the right edge. These charts are
        // non-interactive, so refitting never fights user pan/zoom.
        chart.timeScale().fitContent();
      }
    });
    resizeObserver.observe(container);

    return () => {
      chart.remove();
      resizeObserver.disconnect();
    };
    // `marks` is covered by marksKey, which compares by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, data, marksKey, stopPrice, takeProfitPrice, limitPrice, height, fill]);

  // Misconfigured (neither positionId nor symbol) renders as the error state
  // without ever fetching.
  const effectiveState: FetchState = requestUrl ? state : "error";

  const legendVisible = showLegend ?? height >= 200;

  const badgeChip = (
    <div
      className={cn(
        "flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-bold tracking-wide rounded-lg",
        isOpen ? "bg-[rgba(62,215,140,0.12)] text-primary" : "bg-chip text-muted-foreground",
      )}
      role="status"
      title={data ? `data: ${data.source}` : undefined}
      aria-label={isOpen ? "Position is live — auto-refreshing" : "Position is closed — final data"}
    >
      {isOpen ? (
        <>
          <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" aria-hidden="true" />
          <span>Live</span>
        </>
      ) : (
        <span>Final</span>
      )}
    </div>
  );

  // With a header present the top-right corner belongs to the header's own
  // controls, so the live/final chip drops down onto the legend row instead of
  // floating over them.
  const badge = header ? null : (
    <div className="absolute top-2 right-2 z-10">{badgeChip}</div>
  );

  const legend = legendVisible && (
    <div className="flex items-center justify-between gap-2 px-3 pt-2 text-meta font-mono text-muted-foreground">
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1">
          <span className="inline-block w-3 h-0.5 bg-primary" aria-hidden="true" /> mark
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: BAND_FILL, border: `1px solid ${BAND_EDGE}` }} aria-hidden="true" /> bid-ask band
        </span>
        {marks.length > 0 && (
          <span className="flex items-center gap-1">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-foreground" aria-hidden="true" />
            {executions?.length ? `${marks.length} fills` : "in/out"}
          </span>
        )}
      </div>
      {header && <div className="ml-auto">{badgeChip}</div>}
      {entry && (
        <div className="pr-16 text-foreground/80">
          in {entry.price.toFixed(2)}
          {exit
            ? ` → out ${exit.price.toFixed(2)}`
            : data && data.points.length > 0
              ? ` · mark ${data.points[data.points.length - 1].mark.toFixed(2)}`
              : ""}
        </div>
      )}
    </div>
  );

  // One shell for every state so the header (contract title + live quote)
  // stays put while the series loads or fails underneath it.
  const shell = (children: React.ReactNode, minHeight = height) => (
    <div
      className={cn(
        "relative flex flex-col rounded-[18px] overflow-hidden bg-elevated",
        fill && "h-full",
      )}
      style={fill ? undefined : { minHeight }}
      aria-label="Option price chart"
    >
      {badge}
      {header}
      {children}
    </div>
  );

  if (effectiveState === "loading") {
    return shell(
      <Skeleton className="w-full flex-1 rounded-[18px] bg-hover/60" style={{ minHeight: fill ? 0 : height }} />,
    );
  }

  // Only an open position's window is still filling. A closed one's answer is
  // final — the store caches "no quotes here" — so a pulsing "collecting"
  // reads as a load that never finishes.
  if (effectiveState === "empty" && isOpen) {
    return shell(
      <div className="flex flex-1 items-center justify-center" style={{ minHeight: fill ? 0 : height }}>
        <p className="text-muted-foreground text-sm animate-pulse" role="status">Collecting price data...</p>
      </div>,
    );
  }

  if (effectiveState === "empty") {
    const minHeight = header ? height : EMPTY_FINAL_HEIGHT;
    return shell(
      // Side padding clears the Final chip pinned top-right.
      <div className="flex flex-1 items-center justify-center px-16 text-center" style={{ minHeight: fill ? 0 : minHeight }}>
        <p className="text-muted-foreground text-sm" role="status">{emptyFinalMessage(marks)}</p>
      </div>,
      minHeight,
    );
  }

  if (effectiveState === "error") {
    // Compact sparklines: a fetch error usually means data absence (e.g. an
    // old trade with no coverage) — hide rather than alarm. Detail views
    // (hideOnError=false) get an explicit message.
    if (hideOnError) return null;
    return shell(
      <div className="flex flex-1 items-center justify-center" style={{ minHeight: fill ? 0 : height }}>
        <p className="text-muted-foreground text-sm" role="status">
          {errorMessage ?? "No price history available for this contract."}
        </p>
      </div>,
    );
  }

  return shell(
    <>
      {legend}
      <div
        ref={chartContainerRef}
        className={cn("w-full", fill && "min-h-0 flex-1")}
        style={fill ? undefined : { minHeight: height }}
      />
    </>,
  );
};

export default OptionPriceChart;
