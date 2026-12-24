export type CandleStyle = "color" | "monochrome";

export const CHART_STYLE_STORAGE_KEY = "chartCandleStyle";
/** Same-tab broadcast so a mounted <PriceChart> restyles without a reload. */
export const CHART_STYLE_CHANGED_EVENT = "chart-candle-style-changed";
export const DEFAULT_CANDLE_STYLE: CandleStyle = "color";

export function isCandleStyle(value: unknown): value is CandleStyle {
  return value === "color" || value === "monochrome";
}

// Candle color schemes, keyed by the user's saved style. "color" is the
// design-system green/red; "monochrome" reproduces the prior white candlesticks
// with outline-only (transparent-body) down bars. Each style also colors the
// volume histogram to match.
//
// `rth` is regular trading hours (09:30–16:00 ET) at full strength; `ext` is
// the dimmer pre/after-market treatment. Both the notification-detail price
// chart and the trade replay draw from this table so extended-hours bars read
// the same everywhere.
export interface CandlestickColors {
  upColor: string;
  borderUpColor: string;
  wickUpColor: string;
  downColor: string;
  borderDownColor: string;
  wickDownColor: string;
}

export const CANDLE_THEME: Record<
  CandleStyle,
  { rth: CandlestickColors; ext: CandlestickColors; vol: (rth: boolean, up: boolean) => string }
> = {
  color: {
    rth: {
      upColor: "#3ed78c",
      borderUpColor: "#3ed78c",
      wickUpColor: "#3ed78c",
      downColor: "#fb7185",
      borderDownColor: "#fb7185",
      wickDownColor: "#fb7185",
    },
    ext: {
      upColor: "rgba(62, 215, 140, 0.35)",
      borderUpColor: "rgba(62, 215, 140, 0.35)",
      wickUpColor: "rgba(62, 215, 140, 0.35)",
      downColor: "rgba(251, 113, 133, 0.35)",
      borderDownColor: "rgba(251, 113, 133, 0.35)",
      wickDownColor: "rgba(251, 113, 133, 0.35)",
    },
    vol: (rth, up) =>
      rth
        ? up
          ? "rgba(62, 215, 140, 0.45)"
          : "rgba(251, 113, 133, 0.45)"
        : up
          ? "rgba(62, 215, 140, 0.18)"
          : "rgba(251, 113, 133, 0.18)",
  },
  monochrome: {
    rth: {
      upColor: "#ffffff",
      borderUpColor: "#ffffff",
      wickUpColor: "#ffffff",
      downColor: "rgba(0,0,0,0)",
      borderDownColor: "#ffffff",
      wickDownColor: "#ffffff",
    },
    ext: {
      upColor: "#6b7280",
      borderUpColor: "#6b7280",
      wickUpColor: "#6b7280",
      downColor: "rgba(0,0,0,0)",
      borderDownColor: "#6b7280",
      wickDownColor: "#6b7280",
    },
    vol: (rth, up) =>
      rth
        ? up
          ? "rgba(255, 255, 255, 0.45)"
          : "rgba(255, 255, 255, 0.16)"
        : up
          ? "rgba(107, 114, 128, 0.45)"
          : "rgba(107, 114, 128, 0.16)",
  },
};

/**
 * Per-bar color overrides that dim a single candle to the extended-hours
 * treatment, for charts that draw one series instead of splitting RTH and
 * extended into two. Keys match `CandlestickData`'s per-item override fields.
 */
export function extendedHoursCandleColors(
  style: CandleStyle,
  up: boolean,
): { color: string; borderColor: string; wickColor: string } {
  const ext = CANDLE_THEME[style].ext;
  return {
    color: up ? ext.upColor : ext.downColor,
    borderColor: up ? ext.borderUpColor : ext.borderDownColor,
    wickColor: up ? ext.wickUpColor : ext.wickDownColor,
  };
}

export function readCandleStyle(): CandleStyle {
  if (typeof window === "undefined") return DEFAULT_CANDLE_STYLE;
  try {
    const raw = window.localStorage.getItem(CHART_STYLE_STORAGE_KEY);
    return isCandleStyle(raw) ? raw : DEFAULT_CANDLE_STYLE;
  } catch {
    return DEFAULT_CANDLE_STYLE;
  }
}

/**
 * Persist the style to localStorage and notify listeners: open charts in THIS
 * tab via the custom event, and other tabs via the native `storage` event
 * (which the browser fires automatically on the localStorage write).
 */
export function writeCandleStyle(style: CandleStyle): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHART_STYLE_STORAGE_KEY, style);
  } catch {
  }
  window.dispatchEvent(new CustomEvent(CHART_STYLE_CHANGED_EVENT, { detail: style }));
}
