"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { OrderTargetPicker } from "@/components/order-target-picker";
import type { OrderPreviewWidgetData } from "@/lib/kit/order-types";
import { parseOptionSymbol } from "@/utils/option-utils";
import { isAbortError, useAbortableFetch } from "@/hooks/useAbortableFetch";
import { useOrderJobWatch } from "@/hooks/useOrderJobWatch";
import { targetBody, useOrderTargets } from "@/hooks/useOrderTargets";
import { useWorkingOrderActions } from "@/hooks/useWorkingOrderActions";
import { RestingOrderActions } from "@/components/resting-order-actions";
import { roundToTick } from "@/lib/priceTick";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/**
 * Inline order ticket for the contract open on /trade.
 *
 *   [channel ▾] [Buy|Sell] [Qty] [Limit] [Stop] [Take profit] [Order]
 *
 * One strip, no dialogs. Reuses the composer's order path end to end: the
 * ticket asks POST /api/ai/orders/preview for a priced preview of the EXACT
 * contract (occ_symbol — any expiration, LEAPS included) and places it with
 * POST /api/ai/orders/place carrying the typed quantity, limit, stop and
 * take-profit as overrides — the same coordinator queue every signal uses.
 * Paper channels place on a second click (the button arms with the order
 * summary first); live channels open the hold-to-confirm modal.
 *
 * The channel decides the account, and the account's horizon decides the
 * rest: on a swing account the limit defaults to the ask (fills are far-touch,
 * regular hours only) and an empty Stop / Take profit means no bracket.
 *
 * Resting paper orders on this underlying in the chosen account are listed
 * under the strip with Cancel — a swing entry rests through the next session.
 */

type Side = "buy" | "sell";

const ARM_TIMEOUT_MS = 6_000;
const WORKING_REFRESH_MS = 15_000;

export interface TicketQuote {
  bid: number;
  ask: number;
  mark: number;
}

interface WorkingOrder {
  id: number;
  symbol: string;
  action: string;
  limit_price: string | number | null;
  price: string | number;
  quantity: number;
  discount_timeout_at: string | null;
  spread?: { label: string; net_effect: "debit" | "credit" };
}

interface QuoteOrderTicketProps {
  occSymbol: string;
  /** This contract's live quote; null until its first one. */
  quote: TicketQuote | null;
  /**
   * Target the page asks for (`account:<n>` from a drawer row or a deep
   * link, or the last pick); wins over the stored pick. See useOrderTargets.
   */
  preferredTarget?: string | null;
  /** A target picked in this ticket, for the page to keep. */
  onTargetPick?: (key: string) => void;
}

function parsePrice(raw: string): number | null {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function QuoteOrderTicket({ occSymbol, quote, preferredTarget = null, onTargetPick }: QuoteOrderTicketProps) {
  const [armed, setArmed] = useState(false);
  // The typed limit; null until the user edits it, in which case the live
  // quote seeds the field (ask on a swing account, midpoint otherwise).
  const [typedLimit, setTypedLimit] = useState<string | null>(null);
  const resetForTarget = useCallback(() => {
    setTypedLimit(null);
    setArmed(false);
  }, []);
  const { targets, target, pickerCode, pickChannel, loadError } = useOrderTargets(preferredTarget, resetForTarget, onTargetPick);
  const [side, setSide] = useState<Side>("buy");
  const [quantity, setQuantity] = useState("1");
  const [stop, setStop] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Resting orders, tagged with the account they were read for so a channel
  // switch never shows another account's orders.
  const [working, setWorking] = useState<{ account: string | null; orders: WorkingOrder[] }>({ account: null, orders: [] });
  const armTimer = useRef<number | null>(null);
  const { abortableFetch } = useAbortableFetch();

  const parsed = useMemo(() => parseOptionSymbol(occSymbol), [occSymbol]);
  const underlying = parsed?.main ?? null;
  const isSwing = target?.horizon === "swing";
  const isLive = target?.kind === "live";

  // Seed the limit from the live quote until the user edits it: the ask on a
  // swing account (far-touch fills), the midpoint otherwise. Derived, not
  // stored — the page remounts this ticket per contract and per drawer row
  // click, and hands it only this contract's quote.
  const seededLimit = useMemo(() => {
    if (!quote || !underlying) return "";
    const seed = isSwing ? quote.ask : (quote.bid + quote.ask) / 2;
    return seed > 0 ? roundToTick(seed, underlying).toFixed(2) : "";
  }, [quote, isSwing, underlying]);
  const limit = typedLimit ?? seededLimit;

  // Resting paper orders on this underlying in the chosen account.
  const workingAccount = target?.kind === "paper" ? target.accountNumber : null;
  const loadWorking = useCallback(async () => {
    if (!workingAccount || !underlying) return;
    try {
      const res = await abortableFetch(`/api/paper-accounts/${workingAccount}/working-orders`, {
        credentials: "include",
        key: "ticket-working",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) return;
      setWorking({
        account: workingAccount,
        orders: (json.orders as WorkingOrder[]).filter((o) => o.symbol.split(" ")[0] === underlying),
      });
    } catch (err) {
      if (!isAbortError(err)) {
        // Resting orders are informational here; Portfolio lists them all.
      }
    }
  }, [abortableFetch, workingAccount, underlying]);
  const orderActions = useWorkingOrderActions(loadWorking);
  const restingOrders = working.account === workingAccount ? working.orders : [];

  useEffect(() => {
    loadWorking();
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      loadWorking();
    }, WORKING_REFRESH_MS);
    return () => clearInterval(timer);
  }, [loadWorking]);

  const disarm = useCallback(() => {
    setArmed(false);
    if (armTimer.current != null) {
      window.clearTimeout(armTimer.current);
      armTimer.current = null;
    }
  }, []);

  // A placed order is only queued; the hook follows the job and opens the
  // audit panel here on failure (see hooks/useOrderJobWatch).
  const watchJob = useOrderJobWatch({
    onCompleted: () => loadWorking(),
  });

  const qty = Math.max(0, Math.trunc(Number(quantity) || 0));
  const limitPx = parsePrice(limit);
  const stopPx = parsePrice(stop);
  const tpPx = parsePrice(takeProfit);
  const estCost = limitPx && qty > 0 ? limitPx * qty * 100 : null;
  // What the bracket means in dollars, so the confirmation reads as money
  // rather than as four prices. Signs follow bracketProblem's rules: a long's
  // stop sits below the limit and its TP above; a short's the other way.
  const longSign = side === "buy" ? 1 : -1;
  const riskAtStop = limitPx && stopPx && qty > 0 ? longSign * (limitPx - stopPx) * qty * 100 : null;
  const gainAtTp = limitPx && tpPx && qty > 0 ? longSign * (tpPx - limitPx) * qty * 100 : null;

  const bracketProblem = useMemo(() => {
    if (!limitPx) return null;
    const long = side === "buy";
    if (stopPx && (long ? stopPx >= limitPx : stopPx <= limitPx)) return "Stop must be on the loss side of the limit";
    if (tpPx && (long ? tpPx <= limitPx : tpPx >= limitPx)) return "Take profit must be on the profit side of the limit";
    return null;
  }, [limitPx, stopPx, tpPx, side]);

  const canOrder = !!parsed && !!target && qty > 0 && !!limitPx && !bracketProblem && !busy;

  const submit = useCallback(async () => {
    if (!parsed || !target || !limitPx || qty <= 0) return;
    setBusy(true);
    setError(null);
    try {
      const previewRes = await fetch("/api/ai/orders/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          intent: {
            symbol: parsed.main,
            side,
            instrument: "option",
            option_type: parsed.typeCode === "C" ? "call" : "put",
            occ_symbol: occSymbol,
            quantity: qty,
            price_strategy: isSwing ? "ask" : "midpoint",
            ...(stopPx ? { stop_loss_price: stopPx } : {}),
            ...(tpPx ? { take_profit_price: tpPx } : {}),
          },
          ...targetBody(target),
        }),
      });
      const previewJson = await previewRes.json().catch(() => ({}));
      if (!previewRes.ok || previewJson.success === false) {
        throw new Error(previewJson.error || `Preview failed (${previewRes.status})`);
      }
      const preview = previewJson.preview as OrderPreviewWidgetData;

      const placeRes = await fetch("/api/ai/orders/place", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          preview_id: preview.preview_id,
          overrides: {
            quantity: qty,
            limit_price: limitPx,
            stop_loss_price: stopPx ?? undefined,
            take_profit_price: tpPx ?? undefined,
            price_strategy: isSwing ? "ask" : "midpoint",
            mode: "paper",
          },
        }),
      });
      const placeJson = await placeRes.json().catch(() => ({}));
      if (!placeRes.ok || placeJson.ok === false || placeJson.success === false) {
        throw new Error(placeJson.error || placeJson.message || `Order failed (${placeRes.status})`);
      }
      const label = `${side === "buy" ? "Buy" : "Sell"} ${qty} × ${parsed.main} ${Number(parsed.strike)}${parsed.typeCode} @ $${limitPx.toFixed(2)}`;
      toast.success(`${label} queued`, {
        description: isSwing
          ? "Resting until the ask touches your limit during market hours (through the next session close)."
          : "Watching the order until it fills.",
      });
      window.setTimeout(loadWorking, 1500);
      if (typeof placeJson.job_id === "string" && typeof placeJson.notification_id === "number") {
        watchJob(placeJson.job_id, placeJson.notification_id, label);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      disarm();
    }
  }, [parsed, target, limitPx, qty, side, occSymbol, isSwing, stopPx, tpPx, loadWorking, disarm, watchJob]);

  const onOrderClick = () => {
    if (!canOrder) return;
    if (!armed) {
      setArmed(true);
      armTimer.current = window.setTimeout(() => setArmed(false), ARM_TIMEOUT_MS);
      return;
    }
    void submit();
  };

  if (!parsed) return null;

  const field = (label: string, value: string, onChange: (v: string) => void, placeholder: string, extra?: string) => (
    <label className="flex min-w-[88px] flex-1 flex-col gap-0.5 sm:flex-none sm:w-[104px]">
      <span className="text-micro uppercase tracking-[0.08em] text-muted-foreground/80">{label}</span>
      <Input
        type="number"
        inputMode="decimal"
        step="0.01"
        min={0}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          disarm();
        }}
        className={cn("h-9 font-mono text-sm", extra)}
      />
    </label>
  );

  const summary = `${side === "buy" ? "Buy" : "Sell"} ${qty || "—"} × ${parsed.main} ${Number(parsed.strike)}${parsed.typeCode} @ ${limitPx ? `$${limitPx.toFixed(2)}` : "—"}`;

  return (
    <div className="shrink-0 rounded-xl bg-elevated px-3 py-2.5" aria-label="Order ticket">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-[200px] max-w-[320px] flex-col gap-0.5">
          <span className="text-micro uppercase tracking-[0.08em] text-muted-foreground/80">Trade in</span>
          <OrderTargetPicker
            accountNumber={target?.accountNumber ?? null}
            label={target?.label ?? (targets.length === 0 ? "No accounts" : "Pick an account")}
            selectedCode={pickerCode}
            onSelect={pickChannel}
          />
        </div>

        <div className="flex flex-col gap-0.5">
          <span className="text-micro uppercase tracking-[0.08em] text-muted-foreground/80">Side</span>
          <div className="flex h-9 gap-1 rounded-lg bg-background p-1" role="group" aria-label="Order side">
            {(["buy", "sell"] as Side[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSide(s);
                  disarm();
                }}
                className={cn(
                  "rounded-md px-3 text-xs font-semibold transition-colors",
                  side === s
                    ? s === "buy" ? "bg-primary text-primary-foreground" : "bg-destructive text-white"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {s === "buy" ? "Buy" : "Sell"}
              </button>
            ))}
          </div>
        </div>

        <label className="flex w-[72px] flex-col gap-0.5">
          <span className="text-micro uppercase tracking-[0.08em] text-muted-foreground/80">Qty</span>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={500}
            step={1}
            value={quantity}
            onChange={(e) => {
              setQuantity(e.target.value);
              disarm();
            }}
            className="h-9 font-mono text-sm"
          />
        </label>

        {field("Limit", limit, setTypedLimit, seededLimit || "—")}
        {field("Stop", stop, setStop, "none")}
        {field("Take profit", takeProfit, setTakeProfit, "none")}

        <Button
          onClick={onOrderClick}
          disabled={!canOrder}
          className={cn("h-9 min-w-[96px]", armed && "ring-2 ring-primary/60")}
          variant={side === "buy" ? "default" : "destructive"}
        >
          {busy ? (
            <>
              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
              Placing…
            </>
          ) : armed ? (
            estCost !== null ? `Confirm $${estCost.toFixed(2)}` : "Confirm"
          ) : (
            "Order"
          )}
        </Button>
      </div>

      {armed && !busy && target && estCost !== null && limitPx && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg px-3 py-2",
            isLive ? "bg-[rgba(62,215,140,0.10)]" : "bg-hover",
          )}
        >
          <span className="text-xs font-medium">{summary}</span>
          <span className="font-mono text-base font-semibold tabular-nums">
            {side === "buy" ? "Cost" : "Credit"} ${estCost.toFixed(2)}
          </span>
          <span className="font-mono text-meta text-muted-foreground">
            {qty} × 100 × ${limitPx.toFixed(2)}
          </span>
          {riskAtStop !== null && stopPx && (
            <span className="font-mono text-xs text-destructive tabular-nums">
              −${riskAtStop.toFixed(2)} at stop {stopPx.toFixed(2)}
            </span>
          )}
          {gainAtTp !== null && tpPx && (
            <span className="font-mono text-xs text-primary tabular-nums">
              +${gainAtTp.toFixed(2)} at TP {tpPx.toFixed(2)}
            </span>
          )}
          <span className="text-[11px] text-muted-foreground">
            {target.nickname ?? target.accountNumber} · {isLive ? "LIVE — real money" : "paper"}
            {" · click again to place"}
          </span>
        </div>
      )}

      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-meta text-muted-foreground">
        {target && (
          <span className="flex items-center gap-1.5">
            <span className="font-mono">{target.accountNumber}</span>
            {target.nickname && <span>{target.nickname}</span>}
            <Badge variant={isLive ? "default" : "blue"} className="text-micro tracking-[0.06em] px-1.5 py-0">
              {isLive ? "LIVE" : "PAPER"}
            </Badge>
            {isSwing && (
              <Badge variant="purple" className="text-micro tracking-[0.06em] px-1.5 py-0" title="Rides overnight — no bracket unless you set one; fills on the ask during market hours">
                SWING
              </Badge>
            )}
          </span>
        )}
        {estCost !== null && !armed && <span>est. ${estCost.toFixed(2)}</span>}
        {quote && (
          <span>
            bid {quote.bid.toFixed(2)} · ask {quote.ask.toFixed(2)}
          </span>
        )}
        {isSwing && <span>fills at the ask or better, regular hours; empty stop/TP = no bracket</span>}
        {!isSwing && target && !stopPx && !tpPx && <span>empty stop/TP = no bracket</span>}
        {bracketProblem && <span className="text-destructive">{bracketProblem}</span>}
        {(error ?? loadError) && <span className="text-destructive">{error ?? loadError}</span>}
      </div>

      {restingOrders.length > 0 && (
        <div className="mt-2 space-y-1" aria-label="Resting orders">
          <div className="flex items-center gap-1.5 text-micro uppercase tracking-[0.08em] text-muted-foreground/80">
            <Clock className="h-3 w-3" />
            Resting orders · {underlying} · {workingAccount}
          </div>
          {restingOrders.map((order) => {
            const p = parseOptionSymbol(order.symbol);
            const px = Number(order.limit_price ?? order.price) || 0;
            return (
              <div key={order.id} className="flex items-center justify-between gap-2 rounded-lg bg-background px-2.5 py-1.5 font-mono text-meta">
                <span className="flex flex-wrap items-center gap-x-2">
                  <span className="text-foreground">
                    {order.spread ? order.spread.label : p ? `${p.main} ${Number(p.strike)}${p.typeCode} ${p.expiration}` : order.symbol}
                  </span>
                  <span className="text-muted-foreground">{order.spread ? `spread · ${order.spread.net_effect}` : order.action}</span>
                  <span>{order.quantity}x @ {order.spread ? "net " : ""}${px.toFixed(2)}</span>
                  {order.discount_timeout_at && (
                    <span className="text-muted-foreground">
                      until {new Date(order.discount_timeout_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    </span>
                  )}
                </span>
                {workingAccount && (
                  <RestingOrderActions order={order} accountNumber={workingAccount} actions={orderActions} variant="compact" />
                )}
              </div>
            );
          })}
        </div>
      )}

    </div>
  );
}
