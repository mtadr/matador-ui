export interface EconomicEvent {
  date: string;
  country: string;
  event: string;
  currency: string;
  previous: number | null;
  estimate: number | null;
  actual: number | null;
  change: number | null;
  impact: "None" | "Low" | "Medium" | "High";
  changePercentage: number;
  showHistorical: boolean;
}

export interface EconomicCalendarDay {
  date: string;
  data: EconomicEvent[];
  count: number;
  isCached: boolean;
}

export interface EconomicCalendarResponse {
  data: EconomicCalendarDay[];
}

export type ImpactLevel = "None" | "Low" | "Medium" | "High";

export const IMPACT_COLORS = {
  None: "text-gray-400",
  Low: "text-yellow-400",
  Medium: "text-orange-400",
  High: "text-red-400"
} as const;

export const IMPACT_BG_COLORS = {
  None: "bg-gray-500/20",
  Low: "bg-yellow-500/20",
  Medium: "bg-orange-500/20",
  High: "bg-red-500/20"
} as const;
