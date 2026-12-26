"use client";

import { cn } from "@/lib/utils";
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  ListPlus,
  TrendingUp,
} from "lucide-react";
import type { ChatAction } from "@/contexts/AIChatContext";

interface ActionChipsProps {
  actions: ChatAction[];
  onAction: (action: ChatAction) => void;
}

export function ActionChips({ actions, onAction }: ActionChipsProps) {
  if (actions.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((action, i) => (
        <button
          key={`${action.kind}-${action.symbol}-${i}`}
          type="button"
          onClick={() => onAction(action)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-xl bg-chip px-3.5 py-2",
            "text-[11.5px] font-semibold text-muted-foreground hover:bg-hover hover:text-foreground",
            "transition-colors",
          )}
          title={action.label}
        >
          <ChipIcon kind={action.kind} />
          {action.label}
        </button>
      ))}
    </div>
  );
}

function ChipIcon({ kind }: { kind: ChatAction["kind"] }) {
  if (kind === "enter_long") {
    return <ArrowUpRight className="h-3.5 w-3.5 text-primary" />;
  }
  if (kind === "enter_short") {
    return <ArrowDownRight className="h-3.5 w-3.5 text-destructive" />;
  }
  if (kind === "show_catalysts") {
    return <CalendarClock className="h-3.5 w-3.5" />;
  }
  if (kind === "show_analyst_estimates") {
    return <TrendingUp className="h-3.5 w-3.5" />;
  }
  return <ListPlus className="h-3.5 w-3.5" />;
}

/**
 * Deterministic chip computation from a resolved quote. Returns null when no
 * usable price is available — the chips need a real number to seed the
 * pre-loaded notification payload.
 */
export function buildSymbolActions(
  symbol: string,
  price: number | null | undefined,
): ChatAction[] | null {
  if (price == null || !Number.isFinite(price)) return null;
  const priceStr = price.toFixed(2);
  const timenow = new Date().toISOString();
  return [
    {
      kind: "enter_long",
      symbol,
      label: `Enter ${symbol} LONG`,
      notification: {
        ticker: symbol,
        action: "buy",
        price: priceStr,
        volume: 1,
        market_position: "long",
        timenow,
        interval: 10,
        comment: `chat: $${symbol}`,
        liveorder: false,
      },
    },
    {
      kind: "enter_short",
      symbol,
      label: `Enter ${symbol} SHORT`,
      notification: {
        ticker: symbol,
        action: "sell",
        price: priceStr,
        volume: 1,
        market_position: "short",
        timenow,
        interval: 10,
        comment: `chat: $${symbol}`,
        liveorder: false,
      },
    },
    {
      kind: "show_options",
      symbol,
      label: `${symbol} options`,
    },
    {
      kind: "show_catalysts",
      symbol,
      label: `Catalysts on ${symbol}`,
    },
    {
      kind: "show_analyst_estimates",
      symbol,
      label: `Analyst estimates on ${symbol}`,
    },
  ];
}
