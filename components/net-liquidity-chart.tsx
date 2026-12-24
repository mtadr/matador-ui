"use client";
import React, { useEffect, useRef } from "react";
import { createChart, ColorType, LineStyle, CandlestickSeries, Time } from "lightweight-charts";

type LiquidityData = {
  time: string;
  open: string;
  high: string;
  low: string;
  close: string;
  "total-open": string;
  "total-high": string;
  "total-low": string;
  "total-close": string;
  "pending-cash-open": string;
  "pending-cash-high": string;
  "pending-cash-low": string;
  "pending-cash-close": string;
};

interface NetLiquidityChartProps {
  data: LiquidityData[];
}

const NetLiquidityChart: React.FC<NetLiquidityChartProps> = ({ data }) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    // Fix: createChart returns a ChartApi, but in some builds you must use chart.addSeries not addLineSeries
    const chart = createChart(chartContainerRef.current, {
      width: chartContainerRef.current.offsetWidth,
      height: 400,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#9aa4ad",
        fontFamily: "'IBM Plex Mono', monospace",
      },
      grid: {
        vertLines: { color: "rgba(255, 255, 255, 0.04)" },
        horzLines: { color: "rgba(255, 255, 255, 0.04)" },
      },
      rightPriceScale: {
        borderVisible: false,
        textColor: "#9aa4ad",
      },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: "#5c666f", style: LineStyle.Dotted, width: 1 },
        horzLine: { color: "#5c666f", style: LineStyle.Dotted, width: 1 },
      },
    });

    // Design-system up/down candle colors (was library defaults).
    const liqSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#3ed78c",
      borderUpColor: "#3ed78c",
      wickUpColor: "#3ed78c",
      downColor: "#fb7185",
      borderDownColor: "#fb7185",
      wickDownColor: "#fb7185",
    });

const chartData = data
  .map(item => {
    const iso = item.time.replace(" ", "T").replace("+00", "Z");
    const time = Math.floor(new Date(iso).getTime() / 1000) as Time;
    return {
      time,
      open: parseFloat(item["open"]),
      high: parseFloat(item["high"]),
      low: parseFloat(item["low"]),
      close: parseFloat(item["close"]),
    };
  })
  .sort((a, b) => (a.time as number) - (b.time as number));

    liqSeries.setData(chartData);

    // Responsive resize
    const handleResize = () => {
      if (chartContainerRef.current) {
        chart.applyOptions({ width: chartContainerRef.current.offsetWidth });
      }
    };
    window.addEventListener("resize", handleResize);

    return () => {
      chart.remove();
      window.removeEventListener("resize", handleResize);
    };
  }, [data]);

  return (
    <div className="relative bg-panel rounded-[18px] p-2 overflow-hidden">
        <div
          ref={chartContainerRef}
          className="w-full"
          style={{ minHeight: 240 }}
        />
    </div>
  );
};

export default NetLiquidityChart;
