"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, ChevronsDownUp, ChevronsUpDown, Crosshair, Layers } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { isAbortError, useAbortableFetch } from "@/hooks/useAbortableFetch";

interface LadderQuote {
  occSymbol: string;
  bid: number | null;
  ask: number | null;
  mark: number | null;
  delta: number | null;
  openInterest: number | null;
  volume: number | null;
}

interface LadderRow {
  strike: number;
  call: LadderQuote | null;
  put: LadderQuote | null;
}

interface LadderResponse {
  symbol: string;
  underlyingPrice: number | null;
  expiration: string;
  dte: number;
  delayed: boolean;
  expirations: Array<{ date: string; dte: number }>;
  rows: LadderRow[];
  hasLower: boolean;
  hasHigher: boolean;
}

export interface SelectedContract {
  occSymbol: string;
  underlying: string;
  strike: number;
  type: "call" | "put";
  expiration: string;
}

interface OptionLadderProps {
  symbol: string;
  /** OCC symbol of the contract currently open, for highlighting. */
  selectedOcc?: string | null;
  onSelect: (contract: SelectedContract) => void;
  strikes?: number;
  /** Folds the strike table away, leaving the expiration bar as the handle.
   *  The page collapses the ladder once a contract is open so the contract's
   *  chart sits right under the underlying's without a screen of strikes
   *  between them. */
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  /** Reports the underlying's live price from each poll, so the page header
   *  can stream it without issuing a second quote request. */
  onUnderlyingPrice?: (price: number | null) => void;
  spreadLegs?: Array<{ occSymbol: string; side: "long" | "short" | "picked" }>;
  /** Renders the Spread toggle in the expiration bar. */
  spreadMode?: { active: boolean; onToggle: () => void };
  /** Reports each poll's series and listed contracts, for the spread ticket's width chips. */
  onLadder?: (info: LadderInfo) => void;
}

export interface LadderInfo {
  symbol: string;
  expiration: string;
  dte: number;
  rows: Array<{ strike: number; call: string | null; put: string | null }>;
}

const POLL_MS = 5_000;

const money = (v: number | null) => (v !== null && v > 0 ? v.toFixed(2) : "—");

// Column alignment for the two-column bid/ask grid on each side of the strike.
// From `sm` up the bid sits at the outer edge of its cell and the ask at the
// inner one, so each side reads as its own book rather than both numbers
// crowding the strike axis with dead space outside them. Inside each cell the
// value is right-set in a fixed-width box, which keeps decimal points lined up
// down the column even though the column itself is flush left.
//
// On a phone there is no dead space to spend: a 192px strike column left each
// side ~40px for two 56px boxes, and bid and ask painted over each other
// ("67.00" under "70.30" read as 677.0030). Below `sm` the boxes have no floor
// and each number right-aligns inside its own equal grid track — decimals
// still line up, and two tracks can never overlap.
//
// Headers reuse these so the labels can never drift away from the values they
// sit over.
const LADDER_NUM_CELL = "min-w-0 text-right sm:min-w-[3.5rem]";
const LADDER_BID_CELL = `${LADDER_NUM_CELL} sm:justify-self-start`;
const LADDER_ASK_CELL = `${LADDER_NUM_CELL} sm:justify-self-end`;
// Bid/ask pair inside one side; the header rows mirror the cells' gap so the
// labels sit over the numbers at every width.
const LADDER_SIDE_GRID = "grid flex-1 grid-cols-2 gap-1.5 sm:gap-2";
// The strike axis: wide enough for a five-figure strike on a phone, roomier
// once the sides have space to give.
const LADDER_STRIKE_COL = "w-20 shrink-0 text-center sm:w-48";

/** "7D" / "0DTE" — the trader-facing shorthand for time remaining. */
function dteLabel(dte: number): string {
  return dte <= 0 ? "0DTE" : `${dte}D`;
}

/** Expiration chips shown inline; everything further out (monthlies, LEAPS)
 *  lives in the "More" select so a 2-year contract is one pick away. */
const INLINE_EXPIRATION_COUNT = 8;

export function OptionLadder({
  symbol,
  selectedOcc,
  onSelect,
  strikes = 9,
  collapsed = false,
  onToggleCollapse,
  onUnderlyingPrice,
  spreadLegs,
  spreadMode,
  onLadder,
}: OptionLadderProps) {
  const [data, setData] = useState<LadderResponse | null>(null);
  const [expiration, setExpiration] = useState<string | null>(null);
  // Whole-strike shift from the at-the-money window; the up/down controls page
  // it by a full screen of rows.
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const { abortableFetch } = useAbortableFetch();

  // A new symbol is a new ladder: drop the old one before this render commits
  // rather than in an effect, so SPOT's strikes never paint under an NVDA
  // header for a frame — or for good, when NVDA's load fails. The expiration
  // and page offset go too; a series picked on one chain means nothing on
  // another. (React's "adjust state on prop change" pattern: the extra render
  // is free and no request goes out for the stale symbol.)
  const [loadedSymbol, setLoadedSymbol] = useState(symbol);
  if (loadedSymbol !== symbol) {
    setLoadedSymbol(symbol);
    setData(null);
    setError(null);
    setIsLoading(true);
    setExpiration(null);
    setOffset(0);
  }

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ symbol, strikes: String(strikes) });
      if (expiration) params.set("expiration", expiration);
      if (offset !== 0) params.set("offset", String(offset));
      const res = await abortableFetch(`/api/option-ladder?${params}`, { key: "option-ladder" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Keep the last good ladder for THIS symbol on a transient poll
        // failure; one fetched for another symbol is dropped, never shown in
        // its place. The status is part of the fallback text so a reply with
        // no JSON body (a gateway page) is still diagnosable from the screen.
        setData((prev) => (prev?.symbol === symbol ? prev : null));
        setError(body.error || `Failed to load option ladder (HTTP ${res.status})`);
        setIsLoading(false);
        return;
      }
      const next = body as LadderResponse;
      if (next.symbol !== symbol) return;
      setData(next);
      onUnderlyingPrice?.(next.underlyingPrice ?? null);
      onLadder?.({
        symbol: next.symbol,
        expiration: next.expiration,
        dte: next.dte,
        rows: next.rows.map((r) => ({ strike: r.strike, call: r.call?.occSymbol ?? null, put: r.put?.occSymbol ?? null })),
      });
      setError(null);
      setIsLoading(false);
    } catch (err) {
      // A superseded request (symbol switch, next poll) says nothing about
      // loading state — the request that replaced it owns that now.
      if (isAbortError(err)) return;
      setData((prev) => (prev?.symbol === symbol ? prev : null));
      setError((err as Error).message);
      setIsLoading(false);
    }
  }, [symbol, strikes, expiration, offset, abortableFetch, onUnderlyingPrice, onLadder]);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  // An offset measured against one series means nothing in another.
  useEffect(() => {
    setOffset(0);
  }, [expiration]);

  // The row nearest the underlying price anchors the ATM highlight.
  const atmStrike = useMemo(() => {
    if (!data?.rows.length || !data.underlyingPrice) return null;
    let best = data.rows[0].strike;
    let delta = Infinity;
    for (const row of data.rows) {
      const d = Math.abs(row.strike - data.underlyingPrice);
      if (d < delta) {
        delta = d;
        best = row.strike;
      }
    }
    return best;
  }, [data]);

  if (isLoading && !data) {
    return (
      <div className="space-y-1.5 rounded-2xl bg-elevated p-4" role="status" aria-label="Loading option ladder">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full bg-hover/60" />
        ))}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl bg-elevated p-6 text-center text-sm text-muted-foreground">
        {error ?? "No option ladder available."}
      </div>
    );
  }

  // Page by a full screen of rows less one, so the strike you were reading
  // stays on screen as an anchor instead of the view jumping blind.
  const pageStep = Math.max(1, data.rows.length - 1);

  const selectContract = (row: LadderRow, type: "call" | "put") => {
    const side = type === "call" ? row.call : row.put;
    if (!side) return;
    onSelect({
      occSymbol: side.occSymbol,
      underlying: data.symbol,
      strike: row.strike,
      type,
      expiration: data.expiration,
    });
  };

  const sideCell = (row: LadderRow, type: "call" | "put") => {
    const side = type === "call" ? row.call : row.put;
    const isSelected = !!side && side.occSymbol === selectedOcc;
    const spreadSide = side ? spreadLegs?.find((l) => l.occSymbol === side.occSymbol)?.side : undefined;
    const tone = type === "call" ? "text-primary" : "text-destructive";
    return (
      <button
        type="button"
        disabled={!side}
        onClick={() => selectContract(row, type)}
        aria-label={
          side
            ? `${data.symbol} ${row.strike} ${type}, bid ${money(side.bid)}, ask ${money(side.ask)}`
            : `No ${type} at ${row.strike}`
        }
        aria-pressed={isSelected || !!spreadSide}
        title={
          side
            ? [
                side.delta !== null ? `Δ ${side.delta.toFixed(2)}` : null,
                side.openInterest !== null ? `OI ${side.openInterest.toLocaleString()}` : null,
                side.volume !== null ? `Vol ${side.volume.toLocaleString()}` : null,
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        className={cn(
          LADDER_SIDE_GRID,
          "rounded-xl px-1.5 py-2 font-mono text-sm tabular-nums transition-colors sm:px-3",
          side ? "cursor-pointer hover:bg-hover" : "cursor-default opacity-40",
          isSelected && "bg-[rgba(96,165,250,0.12)] ring-1 ring-accent-blue/40",
          spreadSide === "long" && "bg-[rgba(62,215,140,0.12)] ring-1 ring-primary/50",
          spreadSide === "short" && "bg-[rgba(251,113,133,0.12)] ring-1 ring-destructive/50",
          spreadSide === "picked" && "bg-[rgba(96,165,250,0.12)] ring-1 ring-accent-blue/40",
        )}
      >
        <span className={cn(LADDER_BID_CELL, tone, !side && "text-muted-foreground")}>
          {money(side?.bid ?? null)}
        </span>
        <span className={cn(LADDER_ASK_CELL, tone, !side && "text-muted-foreground")}>
          {money(side?.ask ?? null)}
        </span>
      </button>
    );
  };

  return (
    <div className="rounded-2xl bg-elevated p-3">
      {/* Expiration selector — the ladder is meaningless without knowing which
          series it belongs to, so keep it adjacent, not in a distant toolbar. */}
      {/* Collapsed, the whole bar is the handle — clicking anywhere on it (a
          chip, an arrow, the empty space) opens the ladder back up. Kept as a
          plain div rather than role="button" because it contains real buttons;
          the chevron stays the labelled, keyboard-reachable control. */}
      <div
        className={cn(
          "flex flex-wrap items-center gap-1.5",
          !collapsed && "mb-3",
          collapsed && onToggleCollapse && "cursor-pointer",
        )}
        onClick={collapsed && onToggleCollapse ? () => onToggleCollapse() : undefined}
      >
        {onToggleCollapse && (
          <button
            type="button"
            onClick={(e) => {
              // Without this the container handler would fire too and undo it.
              e.stopPropagation();
              onToggleCollapse();
            }}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand the strike ladder" : "Collapse the strike ladder"}
            title={collapsed ? "Expand strikes" : "Collapse strikes"}
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
          >
            {collapsed ? <ChevronsUpDown className="h-4 w-4" /> : <ChevronsDownUp className="h-4 w-4" />}
          </button>
        )}
        {data.expirations.slice(0, INLINE_EXPIRATION_COUNT).map((exp) => (
          <button
            key={exp.date}
            type="button"
            onClick={() => setExpiration(exp.date)}
            className={cn(
              "rounded-lg px-2.5 py-1 font-mono text-meta transition-colors",
              exp.date === data.expiration
                ? "bg-[rgba(62,215,140,0.14)] text-primary"
                : "bg-chip text-muted-foreground hover:text-foreground",
            )}
            title={exp.date}
          >
            {dteLabel(exp.dte)}
          </button>
        ))}
        {data.expirations.length > INLINE_EXPIRATION_COUNT && (() => {
          const further = data.expirations.slice(INLINE_EXPIRATION_COUNT);
          const selectedFurther = further.some((exp) => exp.date === data.expiration);
          return (
            <Select value={selectedFurther ? data.expiration : ""} onValueChange={setExpiration}>
              <SelectTrigger
                aria-label="Further expirations"
                title="Monthlies and LEAPS further out"
                onClick={(e) => e.stopPropagation()}
                className={cn(
                  "h-auto w-auto gap-1 rounded-lg px-2.5 py-1 font-mono text-meta transition-colors",
                  selectedFurther
                    ? "bg-[rgba(62,215,140,0.14)] text-primary"
                    : "bg-chip text-muted-foreground hover:text-foreground",
                )}
              >
                <SelectValue placeholder="More…" />
              </SelectTrigger>
              <SelectContent align="start" onClick={(e) => e.stopPropagation()}>
                {further.map((exp) => (
                  <SelectItem key={exp.date} value={exp.date} className="font-mono text-xs">
                    {exp.date} · {dteLabel(exp.dte)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        })()}
        <span className="ml-auto flex items-center gap-2 font-mono text-meta text-muted-foreground">
          {data.delayed && <span className="text-accent-blue">15-min delayed</span>}
          {spreadMode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                spreadMode.onToggle();
              }}
              aria-pressed={spreadMode.active}
              title={spreadMode.active ? "Back to single-leg orders" : "Pick a vertical spread: two strikes, or a strike and a width"}
              className={cn(
                "flex items-center gap-1 rounded-lg px-2 py-1 font-sans text-[11px] font-medium transition-colors",
                spreadMode.active
                  ? "bg-[rgba(62,215,140,0.14)] text-primary"
                  : "bg-chip text-muted-foreground hover:text-foreground",
              )}
            >
              <Layers className="h-3 w-3" />
              Spread
            </button>
          )}
          {data.underlyingPrice !== null && (
            <span>
              {data.symbol} <span className="text-foreground">${data.underlyingPrice.toFixed(2)}</span>
            </span>
          )}
          {/* Page the strike window. Up walks toward higher strikes; the
              re-centre control only appears once you've wandered off the money. */}
          <span className="ml-1 flex items-center gap-1">
            {offset !== 0 && (
              <button
                type="button"
                onClick={() => setOffset(0)}
                aria-label="Re-centre on at-the-money strikes"
                title="Back to at-the-money"
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
              >
                <Crosshair className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              disabled={!data.hasHigher}
              onClick={() => setOffset((o) => o + pageStep)}
              aria-label="Show higher strikes"
              title="Higher strikes"
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-hover hover:text-foreground disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <ChevronUp className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={!data.hasLower}
              onClick={() => setOffset((o) => o - pageStep)}
              aria-label="Show lower strikes"
              title="Lower strikes"
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-hover hover:text-foreground disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </span>
        </span>
      </div>

      {!collapsed && (
        <>
      <div className="flex items-end px-1.5 pb-1 text-micro uppercase tracking-[0.08em] text-muted-foreground/80 sm:px-3">
        <div className={LADDER_SIDE_GRID}>
          <span className={LADDER_BID_CELL}>Bid</span>
          <span className={LADDER_ASK_CELL}>Ask</span>
        </div>
        <div className={LADDER_STRIKE_COL}>Strike</div>
        <div className={LADDER_SIDE_GRID}>
          <span className={LADDER_BID_CELL}>Bid</span>
          <span className={LADDER_ASK_CELL}>Ask</span>
        </div>
      </div>

      {/* Side labels sit centered over their own columns, and the expiry sits
          under the strike column — the ladder reads as two books either side
          of the strike axis. */}
      <div className="flex items-center px-1.5 pb-2 text-micro uppercase tracking-[0.08em] sm:px-3">
        <div className="flex-1 text-center font-semibold text-primary">Calls</div>
        <div className={cn(LADDER_STRIKE_COL, "font-mono normal-case tracking-normal text-muted-foreground")}>
          {dteLabel(data.dte)}
        </div>
        <div className="flex-1 text-center font-semibold text-destructive">Puts</div>
      </div>

      <div className="space-y-0.5">
        {data.rows.map((row) => {
          const isAtm = row.strike === atmStrike;
          return (
            <div
              key={row.strike}
              className={cn(
                "flex items-center rounded-xl",
                isAtm && "bg-hover/60 ring-1 ring-white/5",
              )}
            >
              {sideCell(row, "call")}
              <div
                className={cn(
                  LADDER_STRIKE_COL,
                  "font-mono text-sm font-bold",
                  isAtm ? "text-foreground" : "text-foreground/90",
                )}
              >
                {row.strike.toFixed(2)}
              </div>
              {sideCell(row, "put")}
            </div>
          );
        })}
      </div>
        </>
      )}

      {error && <p className="mt-2 px-3 text-xs text-destructive">{error}</p>}
    </div>
  );
}

export default OptionLadder;
