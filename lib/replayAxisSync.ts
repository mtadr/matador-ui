/**
 * Keeps the Trade Replay's stacked charts on one timeline (the underlying's
 * candles above, the option track below). Both draw on the same bar grid, so
 * lining them up takes three things:
 *
 * - the same visible logical range: the candle chart publishes every range it
 *   shows (follow mode, a scrub, a pan or zoom by hand) and the track copies
 *   it, rather than each pane setting its own range and drifting the moment
 *   one rebuilds or the member drags one of them;
 * - the same plot width: each pane's right price axis is as wide as its
 *   labels ("636.00" against "6.66"), which shifts every column sideways.
 *   Both report their axis width and both widen to the larger one;
 * - a value on every bar: a chart refuses to scroll past its last bar that has
 *   one, and option quotes end at 16:00 (`anchorTimeScale`).
 *
 * Plain callbacks, no React state: the range changes on every animation frame
 * while the tape plays, and routing that through renders would starve it.
 */

import type { IChartApi, LineSeries, UTCTimestamp } from "lightweight-charts";

export interface AxisRange {
  from: number;
  to: number;
}

type Listener<T> = (value: T) => void;

export interface ReplayAxisSync {
  /** The last range the leading chart showed, or null before it drew. */
  readonly range: AxisRange | null;
  publishRange(range: AxisRange): void;
  onRange(listener: Listener<AxisRange>): () => void;
  /** Widest price axis reported so far, in px (0 before any report). */
  readonly axisWidth: number;
  reportAxisWidth(id: string, px: number): void;
  onAxisWidth(listener: Listener<number>): () => void;
}

export function createReplayAxisSync(): ReplayAxisSync {
  let range: AxisRange | null = null;
  let axisWidth = 0;
  const widths = new Map<string, number>();
  const rangeListeners = new Set<Listener<AxisRange>>();
  const widthListeners = new Set<Listener<number>>();

  const subscribe = <T>(set: Set<Listener<T>>, listener: Listener<T>) => {
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  };

  return {
    get range() {
      return range;
    },
    publishRange(next) {
      if (range && range.from === next.from && range.to === next.to) return;
      range = { from: next.from, to: next.to };
      rangeListeners.forEach((l) => l(range as AxisRange));
    },
    onRange: (listener) => subscribe(rangeListeners, listener),
    get axisWidth() {
      return axisWidth;
    },
    reportAxisWidth(id, px) {
      if (!Number.isFinite(px) || px <= 0) return;
      widths.set(id, px);
      const widest = Math.max(...widths.values());
      // Only ever grows: a pane already padded to the widest reports that
      // width back, and shrinking on it would make the two axes chase.
      if (widest <= axisWidth) return;
      axisWidth = widest;
      widthListeners.forEach((l) => l(axisWidth));
    },
    onAxisWidth: (listener) => subscribe(widthListeners, listener),
  };
}

/**
 * Lets a chart follow the shared range to any bar of the session. The library
 * keeps at least two bars with a value in view and does not count whitespace,
 * so a series that ends early (option quotes, at the close) pins its chart
 * there while the other one moves on. A hidden series with a value on every bar
 * lifts that limit. It has its own price scale, so it never moves the prices.
 *
 * The caller passes `LineSeries` in: the library is ESM-only, and this file
 * stays loadable by the unit tests.
 */
export function anchorTimeScale(
  chart: IChartApi,
  lineSeries: typeof LineSeries,
  barTimes: readonly number[],
): void {
  chart
    .addSeries(lineSeries, {
      visible: false, priceScaleId: "", priceLineVisible: false,
      lastValueVisible: false, crosshairMarkerVisible: false,
    })
    .setData(barTimes.map((t) => ({ time: t as UTCTimestamp, value: 0 })));
}

/**
 * Ties a chart's right price axis to the shared width: it reports its own
 * width whenever its plot resizes (which is what an axis widening does) and
 * pads itself to the widest one reported. Returns the report function, for
 * callers that know the labels just changed, and the unbind.
 */
export function bindAxisWidth(
  chart: IChartApi,
  sync: ReplayAxisSync,
  id: string,
): { report: () => void; unbind: () => void } {
  const scale = chart.priceScale("right");
  const apply = (px: number) => scale.applyOptions({ minimumWidth: px });
  const report = () => sync.reportAxisWidth(id, scale.width());
  if (sync.axisWidth > 0) apply(sync.axisWidth);
  const off = sync.onAxisWidth(apply);
  chart.timeScale().subscribeSizeChange(report);
  return {
    report,
    unbind: () => {
      off();
      chart.timeScale().unsubscribeSizeChange(report);
    },
  };
}
