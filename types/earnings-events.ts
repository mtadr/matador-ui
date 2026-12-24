export interface EarningsEvent {
  symbol: string;
  /** Report day, YYYY-MM-DD (ET). */
  date: string;
  /**
   * As the provider sends it: "bmo" / "amc" / "dmh", a clock time such as
   * "16:30:00", "--" for unknown, or null. `earningsSession` in
   * lib/kit/events.ts turns it into BMO / AMC / DMH.
   */
  time: string | null;
  eps: number | null;
  epsEstimated: number | null;
  revenue: number | null;
  revenueEstimated: number | null;
  updatedFromDate: string;
  fiscalDateEnding: string;
  marketCap: number | null;
  name?: string;
  /**
   * Set by `/api/earnings-calendar` only: true for the names the widget shows
   * by default — mega/large caps at or above `KEY_MARKET_CAP`, plus any name
   * in `focus`.
   */
  key?: boolean;
  /** Why a name below the key cap is still key: the member holds it, or today's research watchlist ranks it. */
  focus?: EarningsFocus;
}

export type EarningsFocus = 'held' | 'research';

export interface EarningsCalendarDay {
  date: string;
  data: EarningsEvent[];
  count: number;
  isCached: boolean;
}

export interface EarningsCalendarResponse {
  data: EarningsCalendarDay[];
}

/** Before the open, after the close, during market hours. */
export type EarningsSession = 'BMO' | 'AMC' | 'DMH';

export const MARKET_CAP_THRESHOLD = 10000000000; // 10B

/** The earnings widget's default "Key" view: names at or above this cap. */
export const KEY_MARKET_CAP = 50000000000; // 50B
