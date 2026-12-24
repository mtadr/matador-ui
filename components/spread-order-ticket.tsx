"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SpreadLegsSummary } from "@/components/spread-legs-summary";
import { OrderTargetPicker } from "@/components/order-target-picker";
import { useOrderJobWatch } from "@/hooks/useOrderJobWatch";
import { targetBody, useOrderTargets } from "@/hooks/useOrderTargets";
import { useSpreadLegQuotes } from "@/hooks/useSpreadLegQuotes";
import { useSpreadTicketSubmit } from "@/hooks/useSpreadTicketSubmit";
import { VERTICAL_LABELS, type VerticalName } from "@/lib/spreadMath";
import { VERTICAL_NAMES, spreadTitle } from "@/lib/spreadPreview";
import {
  applySpreadWidth,
  seedNetLimit,
  setSpreadStructure,
  spreadTicketProblem,
  spreadWidth,
  ticketLegs,
  ticketNet,
  ticketPreviewShapes,
  widthChoices,
  type SpreadTicketState,
  type TicketLegPick,
} from "@/lib/spreadTicket";
import { cn } from "@/lib/utils";

const ARM_TIMEOUT_MS = 6_000;

interface SpreadOrderTicketProps {
  symbol: string;
  state: SpreadTicketState;
  onStateChange: (next: SpreadTicketState) => void;
  /** The ladder's listed strikes of the structure's option type, for the width chips. */
  listed: TicketLegPick[];
  dte: number | null;
  /** Target the page asks for, as on the single-leg ticket (useOrderTargets). */
  preferredTarget?: string | null;
  /** A target picked in this ticket, for the page to keep. */
  onTargetPick?: (key: string) => void;
  onFilled?: () => void;
  onExit: () => void;
}

const structureShort = (name: VerticalName) => VERTICAL_LABELS[name].replace(/ spread$/, "");

export function SpreadOrderTicket({
  symbol, state, onStateChange, listed, dte, preferredTarget = null, onTargetPick, onFilled, onExit,
}: SpreadOrderTicketProps) {
  const [quantity, setQuantity] = useState("1");
  const [typedLimit, setTypedLimit] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const armTimer = useRef<number | null>(null);

  const disarm = useCallback(() => {
    setArmed(false);
    if (armTimer.current != null) {
      window.clearTimeout(armTimer.current);
      armTimer.current = null;
    }
  }, []);
  const resetForTarget = useCallback(() => {
    setTypedLimit(null);
    disarm();
  }, [disarm]);
  const { targets, target, pickerCode, pickChannel, loadError } = useOrderTargets(preferredTarget, resetForTarget, onTargetPick);
  const isLive = target?.kind === "live";
  const isSwing = target?.horizon === "swing";

  const legs = useMemo(() => ticketLegs(state), [state]);
  const pair = legs ? legs.map((l) => `${l.side} ${l.occSymbol}`).join(" / ") : "";
  const [limitPair, setLimitPair] = useState(pair);
  if (limitPair !== pair) {
    setLimitPair(pair);
    setTypedLimit(null);
    setArmed(false);
  }
  const legOccs = useMemo(() => (legs ? legs.map((l) => l.occSymbol) : []), [legs]);
  const legQuotes = useSpreadLegQuotes(legOccs);
  const net = useMemo(() => (legs ? ticketNet(legs, legQuotes.quotes) : null), [legs, legQuotes.quotes]);
  const width = spreadWidth(state);

  const seeded = net ? seedNetLimit(net, symbol, isSwing).toFixed(2) : "";
  const limitText = typedLimit ?? seeded;
  const limit = Number(limitText) > 0 ? Number(limitText) : null;
  const qty = Math.trunc(Number(quantity) || 0);
  const problem = spreadTicketProblem(state, legQuotes.quotes, qty, limit);
  const shapes = useMemo(
    () => (limit !== null ? ticketPreviewShapes(state, legQuotes.quotes, qty, limit, dte ?? 0) : null),
    [state, legQuotes.quotes, qty, limit, dte],
  );
  const widths = useMemo(() => widthChoices(state, listed), [state, listed]);

  const update = (next: SpreadTicketState) => {
    onStateChange(next);
    // New legs mean a new net: drop a typed limit priced for the old pair.
    setTypedLimit(null);
    disarm();
  };

  const { submit, busy, error } = useSpreadTicketSubmit();
  const watchJob = useOrderJobWatch({ onCompleted: () => onFilled?.() });
  const title = legs ? spreadTitle(symbol, state.name, legs) : null;
  const canOrder = !problem && !!target && !busy;

  const place = async () => {
    if (!target || limit === null || !title) return;
    const result = await submit({
      symbol, state, quantity: qty, swing: isSwing, target: targetBody(target), limit,
    });
    disarm();
    if (!result) return;
    const label = `${title} ×${qty} @ $${limit.toFixed(2)} net`;
    toast.success(`${label} queued`, { description: "Watching the order until it fills." });
    if (result.jobId && result.notificationId !== null) watchJob(result.jobId, result.notificationId, label);
  };

  const onOrderClick = () => {
    if (!canOrder) return;
    if (!armed) {
      setArmed(true);
      armTimer.current = window.setTimeout(() => setArmed(false), ARM_TIMEOUT_MS);
      return;
    }
    void place();
  };

  const chip = (active: boolean) => cn(
    "rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors",
    active ? "bg-[rgba(62,215,140,0.14)] text-primary" : "bg-chip text-muted-foreground hover:text-foreground",
  );

  const bp = shapes?.spread.buying_power;

  return (
    <div className="shrink-0 space-y-2 rounded-xl bg-elevated px-3 py-2.5" aria-label="Spread order ticket">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-micro uppercase tracking-[0.08em] text-muted-foreground/80">Spread</span>
        {VERTICAL_NAMES.map((name) => (
          <button key={name} type="button" className={chip(state.name === name)} aria-pressed={state.name === name}
            onClick={() => update(setSpreadStructure(state, name))}>
            {structureShort(name)}
          </button>
        ))}
        <button
          type="button"
          onClick={onExit}
          aria-label="Back to single-leg orders"
          title="Single leg"
          className="ml-auto rounded-md p-1 text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {state.anchor && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-micro uppercase tracking-[0.08em] text-muted-foreground/80">Width</span>
          {widths.length === 0 && <span className="text-[11px] text-muted-foreground">page the ladder for more strikes</span>}
          {widths.map((w) => (
            <button key={w} type="button" className={cn(chip(width === w), "font-mono")} aria-pressed={width === w}
              onClick={() => update(applySpreadWidth(state, w, listed))}>
              {w}
            </button>
          ))}
          <span className="ml-1 font-mono text-meta text-muted-foreground">
            {state.anchor.strike}{state.other ? ` / ${state.other.strike}` : " / pick a second strike"}
            {state.expiration ? ` · ${state.expiration}` : ""}
          </span>
        </div>
      )}

      {shapes ? (
        <SpreadLegsSummary legs={shapes.legs} spread={shapes.spread} quantity={Math.max(1, qty)} netLimit={limit as number} />
      ) : (
        <p className="rounded-xl bg-hover px-3 py-2 text-[11px] text-muted-foreground" role="status">
          {legs && legQuotes.loading ? "Quoting both legs…" : problem ?? "Pick strikes on the ladder"}
        </p>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-[200px] max-w-[320px] flex-1 flex-col gap-0.5 sm:flex-none">
          <span className="text-micro uppercase tracking-[0.08em] text-muted-foreground/80">Trade in</span>
          <OrderTargetPicker
            accountNumber={target?.accountNumber ?? null}
            label={target?.label ?? (targets.length === 0 ? "No accounts" : "Pick an account")}
            selectedCode={pickerCode}
            onSelect={pickChannel}
          />
        </div>
        <label className="flex w-[72px] flex-col gap-0.5">
          <span className="text-micro uppercase tracking-[0.08em] text-muted-foreground/80">Qty</span>
          <Input type="number" inputMode="numeric" min={1} max={500} step={1} value={quantity}
            onChange={(e) => { setQuantity(e.target.value); disarm(); }}
            className="h-9 font-mono text-sm" aria-label="Number of spreads" />
        </label>
        <label className="flex min-w-[88px] flex-1 flex-col gap-0.5 sm:w-[104px] sm:flex-none">
          <span className="text-micro uppercase tracking-[0.08em] text-muted-foreground/80">Net limit</span>
          <Input type="number" inputMode="decimal" step="0.01" min={0} value={limitText} placeholder={seeded || "—"}
            onChange={(e) => { setTypedLimit(e.target.value); disarm(); }}
            className="h-9 font-mono text-sm" aria-label="Net limit per spread" />
        </label>
        <Button onClick={onOrderClick} disabled={!canOrder} className={cn("h-9 min-w-[96px]", armed && "ring-2 ring-primary/60")}>
          {busy ? (<><Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />Placing…</>)
            : armed ? (bp !== undefined && Number.isFinite(bp) ? `Confirm · BP $${bp.toFixed(0)}` : "Confirm")
            : "Order spread"}
        </Button>
      </div>

      {armed && !busy && target && title && limit !== null && (
        <div role="status" aria-live="polite"
          className={cn("flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg px-3 py-2", isLive ? "bg-[rgba(62,215,140,0.10)]" : "bg-hover")}>
          <span className="text-xs font-medium">{title} ×{qty} @ ${limit.toFixed(2)} net</span>
          <span className="text-[11px] text-muted-foreground">
            {target.nickname ?? target.accountNumber} · {"paper · click again to place"}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-meta text-muted-foreground">
        {target && (
          <span className="flex items-center gap-1.5">
            <span>{target.accountNumber}</span>
            {target.nickname && <span>{target.nickname}</span>}
            <Badge variant={isLive ? "default" : "blue"} className="px-1.5 py-0 text-micro tracking-[0.06em]">{isLive ? "LIVE" : "PAPER"}</Badge>
            {isSwing && <Badge variant="purple" className="px-1.5 py-0 text-micro tracking-[0.06em]">SWING</Badge>}
          </span>
        )}
        {net && <span>combo {net.bid.toFixed(2)} / {net.ask.toFixed(2)}</span>}
        {bp !== undefined && Number.isFinite(bp) && (
          <span title="Buying power the spread ties up — its max loss, debit or credit">
            buying power <span className="text-foreground">${bp.toFixed(2)}</span> (= max loss)
          </span>
        )}
        {legQuotes.delayed && <span className="text-accent-blue">a leg quote is 15-min delayed</span>}
        <span>one combo order, both legs or neither · close it from the positions strip</span>
        {(error ?? loadError ?? legQuotes.error) && <span className="text-destructive">{error ?? loadError ?? legQuotes.error}</span>}
      </div>

    </div>
  );
}
