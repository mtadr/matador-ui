import type { ReplayPositionLike } from "@/lib/tradeReplay";
import type { OptionSeriesPoint } from "@/lib/optionSeriesStore";

export interface WatchlistEntry {
    rank: number;
    ticker: string;
    company: string;
    catalyst_type: string;
    summary: string;
    alpha_score: number;
    bias: string;
    options_signal?: string;
    short_interest_pct?: number;
    relative_volume?: number;
    iv_rank?: number;
    key_points?: string[];
    risk_note?: string;
    implied_move_pct?: number;
    earnings_date?: string;
    earnings_session?: string;
    liquidity?: string;
    suggested_structure?: string;
}

export interface RiskFlag {
    risk: string;
    details: string;
    severity?: string;
}

export interface MarketLevels {
    support?: string;
    resistance?: string;
    vix?: string;
}

export interface WatchlistBriefing {
    geopolitical_headlines?: string[];
    upcoming_events?: string[];
    hot_themes?: string[];
    sector_rotation?: string;
    earnings_tonight_risk?: string[];
    risk_flags?: RiskFlag[];
    market_levels?: MarketLevels;
}

export interface DailyWatchlistRow {
    id: number;
    run_date: string;
    market_context: string | null;
    session_id: string | null;
    entries: WatchlistEntry[];
    briefing: WatchlistBriefing | null;
    created_at: string;
}

export interface WatchlistVersion {
    id: number;
    created_at: string;
}

/** Client mirror of the /api/research/backtest response (see the service). */
export interface ResearchBacktestPayload {
    ticker: string;
    date: string;
    structureLabel: string;
    expiration: string;
    expirationAdjusted: boolean;
    netEffect: string;
    quotedNet: number | null;
    netEntry: number;
    netClose: number;
    pnl: number;
    pnlPct: number | null;
    positions: ReplayPositionLike[];
    series: Record<string, OptionSeriesPoint[]>;
}

export type Severity = "high" | "medium" | "low";
export type BiasTone = "bull" | "bear" | "neutral";

export const ACTIVE_NARRATION_CLASS = "bg-[rgba(234,179,8,0.07)]";
// Research cards run tighter on phones so content gets the screen width;
// desktop keeps the stock Card padding.
export const CARD_HEAD = "px-4 pt-4 sm:px-6 sm:pt-6";
export const CARD_BODY = "px-4 pb-4 sm:px-6 sm:pb-6";

export const MC_ID = "market-context";
export const GEO_ID = "briefing-geo";
export const EVENTS_ID = "briefing-events";
export const THEMES_ID = "briefing-themes";
export const RISK_ID = "briefing-risk";
export const entryId = (e: WatchlistEntry) => `entry-${e.rank}-${e.ticker}`;
