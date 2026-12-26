"use client";

import { useState } from "react";
import { ArrowDownToLine, Check, Loader2, X, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAIChat, type ClosePositionEntry } from "@/contexts/AIChatContext";

interface ClosePositionCardProps {
  ticker: string;
  positions: ClosePositionEntry[];
  error?: string;
}

type CardState =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "submitted"; notificationId: number | null }
  | { kind: "cancelled" }
  | { kind: "error"; message: string };

export function ClosePositionCard({
  ticker,
  positions,
  error,
}: ClosePositionCardProps) {
  const { selectedChannel } = useAIChat();
  const [state, setState] = useState<CardState>({ kind: "idle" });

  const totalQty = positions.reduce((sum, p) => sum + Math.abs(p.quantity), 0);
  const liveCount = positions.filter((p) => p.is_live === true).length;
  const paperCount = positions.filter((p) => p.is_live === false).length;

  const onConfirm = async () => {
    if (!selectedChannel?.code) {
      setState({
        kind: "error",
        message: "No channel selected. Pick one via the # button below.",
      });
      return;
    }
    setState({ kind: "submitting" });
    try {
      const res = await fetch("/api/ai/close-position", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel_code: selectedChannel.code, symbol: ticker }),
      });
      const json = (await res.json().catch(() => null)) as
        | { notification_id?: number | null; error?: string; message?: string }
        | null;
      if (!res.ok) {
        throw new Error(
          json?.error || json?.message || `Close failed (${res.status})`,
        );
      }
      setState({
        kind: "submitted",
        notificationId: json?.notification_id ?? null,
      });
    } catch (err: unknown) {
      setState({
        kind: "error",
        message: err instanceof Error ? err.message : "Close failed",
      });
    }
  };

  const onCancel = () => setState({ kind: "cancelled" });

  if (error) {
    return (
      <div className="rounded-[18px] bg-[rgba(251,113,133,0.08)] px-4 py-3 text-xs text-destructive">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[420px] overflow-hidden rounded-[18px] bg-elevated">
      <div className="flex items-center justify-between px-4 pb-1 pt-3">
        <div className="flex items-center gap-2">
          <ArrowDownToLine className="h-3.5 w-3.5 text-destructive" />
          <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-destructive">
            Close {ticker}
          </span>
        </div>
        <span className="text-meta font-mono text-muted-foreground">
          {positions.length} position{positions.length === 1 ? "" : "s"}
          {totalQty > 0 && <> · {totalQty} qty</>}
        </span>
      </div>

      <ul>
        {positions.map((p, i) => (
          <li
            key={`${p.account_number}-${p.symbol}-${i}`}
            className="flex items-center justify-between gap-3 px-4 py-2 text-xs"
          >
            <div className="min-w-0 flex-1 truncate">
              <span className="font-semibold text-foreground">{p.symbol}</span>
              <span className="font-mono text-muted-foreground"> · {p.account_number}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {p.market_position && (
                <span
                  className={cn(
                    "rounded-md px-1.5 py-0.5 text-micro font-semibold uppercase",
                    p.market_position === "long"
                      ? "bg-[rgba(62,215,140,0.12)] text-primary"
                      : p.market_position === "short"
                        ? "bg-[rgba(251,113,133,0.12)] text-destructive"
                        : "bg-chip text-muted-foreground",
                  )}
                >
                  {p.market_position}
                </span>
              )}
              <span
                className={cn(
                  "rounded-md px-1.5 py-0.5 text-micro font-semibold uppercase",
                  p.is_live
                    ? "bg-[rgba(62,215,140,0.12)] text-primary"
                    : "bg-[rgba(96,165,250,0.12)] text-accent-blue",
                )}
              >
                {p.is_live ? "live" : "paper"}
              </span>
              <span className="font-mono text-foreground">
                {Math.abs(p.quantity)}
              </span>
            </div>
          </li>
        ))}
      </ul>

      <div className="px-4 pb-3 pt-1">
        {state.kind === "idle" && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">
              Market close · all strategies
              {liveCount > 0 && paperCount > 0 && (
                <> · mixed live/paper</>
              )}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className={cn(
                  "inline-flex items-center gap-1 rounded-[10px] bg-chip px-3 py-1.5",
                  "text-[11px] font-semibold text-foreground hover:bg-hover",
                )}
              >
                <X className="h-3 w-3" /> Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className={cn(
                  "inline-flex items-center gap-1 rounded-[10px] px-3 py-1.5",
                  "text-[11px] font-bold",
                  "bg-[rgba(251,113,133,0.12)] text-destructive hover:bg-[rgba(251,113,133,0.18)]",
                )}
              >
                <Check className="h-3 w-3" /> Confirm close
              </button>
            </div>
          </div>
        )}

        {state.kind === "submitting" && (
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Submitting exit signal…
          </div>
        )}

        {state.kind === "submitted" && (
          <div className="flex items-center gap-2 text-[11px] text-primary">
            <Check className="h-3 w-3" />
            Exit signal queued
            {state.notificationId != null && (
              <span className="font-mono text-muted-foreground">
                · #{state.notificationId}
              </span>
            )}
          </div>
        )}

        {state.kind === "cancelled" && (
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <X className="h-3 w-3" /> Cancelled
          </div>
        )}

        {state.kind === "error" && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-destructive">
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span className="truncate">{state.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setState({ kind: "idle" })}
              className="shrink-0 rounded-[10px] bg-chip px-2.5 py-1 font-semibold text-foreground hover:bg-hover"
            >
              Retry
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
