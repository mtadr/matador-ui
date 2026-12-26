"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { roundToTick } from "@/lib/priceTick";
import { toast } from "sonner";
import type { OrderPreviewWidgetData } from "@/contexts/AIChatContext";
import { useStreamQuote } from "@/hooks/useStreamQuote";
import { SpreadLegsSummary } from "@/components/spread-legs-summary";
import { bracketSign, previewLegsToSpreadLegs, spreadEconomics } from "@/lib/spreadPreview";

interface OrderModifyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: OrderPreviewWidgetData | null;
  /** Called with the latest preview after a successful re-quote. */
  onPreviewUpdate?: (preview: OrderPreviewWidgetData) => void;
  /**
   * Called once /place accepts the order. "Accepted" means queued: the
   * coordinator runs it next and can still fail — a caller that wants to
   * know follows `job_id` (the /trade ticket does).
   */
  onPlaced?: (result: { job_id?: string; notification_id?: number }) => void;
}

type PriceStrategy = "midpoint" | "bid" | "ask";

interface EditableFields {
  quantity: number;
  limit_price: number;
  price_strategy: PriceStrategy;
  take_profit_pct: number | null;
  stop_loss_pct: number | null;
  strike_price: number | null;
  expiration_date: string | null;
}

const PRICE_STRATEGIES: PriceStrategy[] = ["bid", "midpoint", "ask"];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function fmtPrice(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `$${n.toFixed(2)}`;
}

export function OrderModifyModal({
  open,
  onOpenChange,
  preview,
  onPreviewUpdate,
  onPlaced,
}: OrderModifyModalProps) {
  // Initialize editable fields from the preview every time it opens or the
  // preview prop changes. Live editing only mutates local state until submit.
  const initial = useMemo<EditableFields | null>(() => {
    if (!preview) return null;
    return {
      quantity: preview.quantity,
      limit_price: preview.entry.limit_price,
      price_strategy: (preview.entry.price_strategy as PriceStrategy) ?? "midpoint",
      take_profit_pct: preview.bracket.take_profit_pct ?? null,
      stop_loss_pct: preview.bracket.stop_loss_pct ?? null,
      strike_price: preview.contract?.strike ?? null,
      expiration_date: preview.contract?.expiration_date ?? null,
    };
  }, [preview]);

  const [fields, setFields] = useState<EditableFields | null>(initial);
  const [isReQuoting, setIsReQuoting] = useState(false);
  const [reQuoteError, setReQuoteError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [ladderStrikes, setLadderStrikes] = useState<number[]>([]);
  const [expirationOptions, setExpirationOptions] = useState<
    Array<{ date: string; dte: number }>
  >([]);
  // Live book for the contract while the modal is open — the preview's quote
  // is a snapshot from when it was priced. The limit is never moved by it;
  // clicking Bid / mid / Ask snaps the limit to the live value.
  // A spread has no single contract to stream: its book is the preview's combo quote.
  const spread = preview?.spread && preview.legs ? preview.spread : null;
  const liveQuote = useStreamQuote(open && preview && !spread ? (preview.contract?.occ_symbol ?? preview.symbol) : null);
  const selectedStrikeRef = useRef<HTMLButtonElement | null>(null);
  const selectedExpirationRef = useRef<HTMLButtonElement | null>(null);

  // Re-seed local state on prop changes (re-quote returned a new preview).
  useEffect(() => {
    setFields(initial);
    setReQuoteError(null);
  }, [initial]);

  // Scroll the currently-selected strike / expiration into view whenever
  // the ladder data refreshes — long expiration lists otherwise hide the
  // user's selection below the scroll viewport.
  useEffect(() => {
    selectedStrikeRef.current?.scrollIntoView({ block: "nearest" });
  }, [ladderStrikes, fields?.strike_price]);
  useEffect(() => {
    selectedExpirationRef.current?.scrollIntoView({ block: "nearest" });
  }, [expirationOptions, fields?.expiration_date]);

  // Fetch the expirations list for the symbol — drives the expiration ladder.
  useEffect(() => {
    if (!preview || preview.instrument !== "option" || preview.spread) return;
    const ctrl = new AbortController();
    fetch(`/api/options-expirations?symbol=${encodeURIComponent(preview.symbol)}`, {
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.expirations)) {
          setExpirationOptions(data.expirations);
        }
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [preview?.symbol, preview?.instrument, preview?.spread]);

  // Fetch the strike ladder (5 strikes around the current contract) for the
  // current expiration. Refetches when the underlying contract changes.
  useEffect(() => {
    if (!preview || preview.instrument !== "option" || !preview.contract) return;
    const target = preview.contract.strike;
    const dte = preview.contract.dte;
    const ctrl = new AbortController();
    const qs = new URLSearchParams({
      symbol: preview.symbol,
      target_price: String(target),
      expiration_days: String(dte),
      strike_count: "10",
    });
    fetch(`/api/options-chain?${qs.toString()}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.options) || !preview.contract) return;
        const matchType = preview.contract.option_type;
        const uniq = Array.from(
          new Set(
            data.options
              .filter((o: { option_type?: string }) => o.option_type === matchType)
              .map((o: { strike_price: number }) => o.strike_price),
          ),
        ) as number[];
        // Sort descending — calls/puts both read top-down higher → lower.
        setLadderStrikes(uniq.sort((a, b) => b - a));
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [
    preview?.symbol,
    preview?.instrument,
    preview?.contract?.strike,
    preview?.contract?.dte,
    preview?.contract?.option_type,
  ]);

  // Debounced re-quote when contract identity changes (strike / expiration).
  const reQuoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reQuote = useCallback(
    async (next: EditableFields) => {
      if (!preview) return;
      if (reQuoteTimer.current) clearTimeout(reQuoteTimer.current);
      reQuoteTimer.current = setTimeout(async () => {
        setIsReQuoting(true);
        setReQuoteError(null);
        try {
          const intent: Record<string, unknown> = {
            symbol: preview.symbol,
            side: preview.side,
            instrument: preview.instrument,
            quantity: next.quantity,
            price_strategy: next.price_strategy,
          };
          if (preview.contract) {
            intent.option_type = preview.contract.option_type;
            // Anchor the chain query to the contract's current expiration so
            // strike-only edits don't accidentally re-target a different
            // expiration (and yield different chain strikes).
            if (Number.isFinite(preview.contract.dte)) {
              intent.expiration_days = preview.contract.dte;
            }
          }
          if (next.strike_price != null) intent.strike_price = next.strike_price;
          if (next.expiration_date)
            intent.expiration_date = next.expiration_date;
          if (next.take_profit_pct != null)
            intent.take_profit_pct = next.take_profit_pct;
          if (next.stop_loss_pct != null)
            intent.stop_loss_pct = next.stop_loss_pct;

          const res = await fetch("/api/ai/orders/preview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              intent,
              channel_code: preview.channel.code,
            }),
          });
          const data = await res.json();
          if (!res.ok || data.success === false) {
            throw new Error(data.error || `Re-quote failed (${res.status})`);
          }
          onPreviewUpdate?.(data.preview);
        } catch (err: unknown) {
          setReQuoteError(err instanceof Error ? err.message : String(err));
        } finally {
          setIsReQuoting(false);
        }
      }, 300);
    },
    [preview, onPreviewUpdate],
  );

  const setField = useCallback(
    <K extends keyof EditableFields>(
      key: K,
      value: EditableFields[K],
      reQuoteFlag = false,
    ) => {
      setFields((prev) => {
        if (!prev) return prev;
        const next = { ...prev, [key]: value };
        if (reQuoteFlag) reQuote(next);
        return next;
      });
    },
    [reQuote],
  );

  // A spread's economics at the edited net; null when the net is outside (0, width).
  const spreadEcon = useMemo(() => {
    if (!fields || !preview?.legs || !spread) return null;
    return spreadEconomics(previewLegsToSpreadLegs(preview.legs), fields.limit_price, fields.quantity);
  }, [fields, preview, spread]);

  const clientCost = useMemo(() => {
    if (!fields || !preview) return 0;
    // A spread ties up its max loss, debit or credit.
    if (spread) return spreadEcon?.buyingPower ?? 0;
    const mult = preview.instrument === "option" ? 100 : 1;
    return round2(fields.quantity * mult * fields.limit_price);
  }, [fields, preview, spread, spreadEcon]);

  // Bracket direction: a debit spread gains as the net rises, a credit spread as it falls.
  const bracketDir = spread ? bracketSign(spread.net_effect) : preview?.side === "buy" ? 1 : -1;

  const tpPrice = useMemo(() => {
    if (!fields || fields.take_profit_pct == null || !preview) return null;
    const raw = fields.limit_price * (1 + (bracketDir * fields.take_profit_pct) / 100);
    return preview.instrument === "option"
      ? roundToTick(raw, preview.symbol)
      : round2(raw);
  }, [fields, preview, bracketDir]);

  const slPrice = useMemo(() => {
    if (!fields || fields.stop_loss_pct == null || !preview) return null;
    const raw = fields.limit_price * (1 - (bracketDir * fields.stop_loss_pct) / 100);
    return preview.instrument === "option"
      ? roundToTick(raw, preview.symbol)
      : round2(raw);
  }, [fields, preview, bracketDir]);

  const priceStep = useMemo(() => {
    if (!preview || !fields) return 0.01;
    if (preview.instrument !== "option") return 0.01;
    const sym = preview.symbol.toUpperCase();
    if (sym === "SPY" || sym === "QQQ") return 0.01;
    return fields.limit_price >= 3 ? 0.05 : 0.01;
  }, [preview, fields]);

  const submit = useCallback(async () => {
    if (!preview || !fields) return;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/ai/orders/place", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preview_id: preview.preview_id,
          overrides: {
            quantity: fields.quantity,
            limit_price: fields.limit_price,
            take_profit_price: tpPrice ?? undefined,
            stop_loss_price: slPrice ?? undefined,
            price_strategy: fields.price_strategy,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false || data.success === false) {
        const msg = data.error || data.message || `HTTP ${res.status}`;
        throw new Error(msg);
      }
      toast.success("Order queued", {
        description: "Watching the order until it fills.",
      });
      onPlaced?.({
        job_id: typeof data.job_id === "string" ? data.job_id : undefined,
        notification_id: typeof data.notification_id === "number" ? data.notification_id : undefined,
      });
      onOpenChange(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error("Order failed", { description: msg });
    } finally {
      setIsSubmitting(false);
    }
  }, [preview, fields, tpPrice, slPrice, onOpenChange, onPlaced]);

  if (!preview || !fields) return null;

  const isOption = preview.instrument === "option";
  const isLong = preview.side === "buy";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center justify-center rounded-lg px-2 py-0.5 text-xs font-semibold uppercase tracking-wider",
                isLong
                  ? "bg-[rgba(62,215,140,0.12)] text-primary"
                  : "bg-[rgba(251,113,133,0.12)] text-destructive",
              )}
            >
              {spread ? (isLong ? "Bull" : "Bear") : isLong ? "Long" : "Short"}
            </span>
            <span className="font-bold">{preview.symbol}</span>
            {isOption && preview.contract && (
              <span className="font-mono text-sm font-normal text-muted-foreground">
                {preview.contract.option_type === "call" ? "C" : "P"} $
                {preview.contract.strike} · {preview.contract.expiration_date}
              </span>
            )}
            {spread && preview.legs && (
              <span className="font-mono text-sm font-normal text-muted-foreground">
                {preview.legs.map((l) => l.strike).join("/")} {spread.label.replace(" spread", "")} · {spread.expiration_date}
              </span>
            )}
          </DialogTitle>
          <DialogDescription>
            {spread
              ? "Review the spread before placing it. The limit is the NET per share; both legs fill together as one order."
              : "Review and modify the order before placing it. Strike / expiration changes re-quote automatically."}
          </DialogDescription>
        </DialogHeader>

        {spread && preview.legs && (
          <SpreadLegsSummary
            legs={preview.legs}
            spread={spread}
            quantity={fields.quantity}
            netLimit={fields.limit_price}
          />
        )}

        {/* Qty + Limit price — big-numeric layout with ± steppers */}
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-6">
            <div className="space-y-1">
              <div className="text-micro uppercase tracking-[0.1em] text-card-sub">
                Quantity
              </div>
              <div className="flex items-end gap-1 rounded-xl bg-hover px-3 py-2 transition-colors focus-within:bg-chip">
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={fields.quantity}
                  onChange={(e) =>
                    setField(
                      "quantity",
                      Math.max(1, Math.floor(Number(e.target.value) || 1)),
                    )
                  }
                  className="w-full bg-transparent font-mono text-3xl outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <div className="flex flex-col">
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() =>
                      setField("quantity", Math.max(1, fields.quantity + 1))
                    }
                    className="px-1 text-muted-foreground hover:text-foreground"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() =>
                      setField("quantity", Math.max(1, fields.quantity - 1))
                    }
                    className="px-1 text-muted-foreground hover:text-foreground"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-micro uppercase tracking-[0.1em] text-card-sub">
                {spread ? "Net limit" : "Limit price"}
              </div>
              <div className="flex items-end gap-1 rounded-xl bg-hover px-3 py-2 transition-colors focus-within:bg-chip">
                <input
                  type="number"
                  min={0.01}
                  step={priceStep}
                  value={fields.limit_price}
                  onChange={(e) =>
                    setField("limit_price", round2(Number(e.target.value) || 0))
                  }
                  onBlur={(e) => {
                    const v = Number(e.target.value) || 0;
                    const snapped =
                      preview.instrument === "option"
                        ? roundToTick(v, preview.symbol)
                        : round2(v);
                    setField("limit_price", Math.max(0.01, snapped));
                  }}
                  className="w-full bg-transparent font-mono text-3xl outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <div className="flex flex-col">
                  <button
                    type="button"
                    aria-label="Increase limit price"
                    onClick={() => {
                      const next = fields.limit_price + priceStep;
                      const snapped =
                        preview.instrument === "option"
                          ? roundToTick(next, preview.symbol)
                          : round2(next);
                      setField("limit_price", Math.max(0.01, snapped));
                    }}
                    className="px-1 text-muted-foreground hover:text-foreground"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Decrease limit price"
                    onClick={() => {
                      const next = fields.limit_price - priceStep;
                      const snapped =
                        preview.instrument === "option"
                          ? roundToTick(next, preview.symbol)
                          : round2(next);
                      setField("limit_price", Math.max(0.01, snapped));
                    }}
                    className="px-1 text-muted-foreground hover:text-foreground"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div
            className="flex justify-center gap-4 text-xs"
            role="radiogroup"
            aria-label="Price strategy"
          >
            {PRICE_STRATEGIES.map((s, i) => {
              const raw =
                s === "bid"
                  ? (liveQuote?.bid ?? preview.quote.bid)
                  : s === "ask"
                    ? (liveQuote?.ask ?? preview.quote.ask)
                    : (liveQuote?.mark ?? preview.quote.mark);
              const snapped =
                Number.isFinite(raw) && raw > 0
                  ? preview.instrument === "option"
                    ? roundToTick(raw, preview.symbol)
                    : round2(raw)
                  : null;
              const label = s === "bid" ? "Bid" : s === "ask" ? "Ask" : null;
              return (
                <span key={s} className="flex items-center gap-4">
                  {i > 0 && <span className="text-muted-foreground/40">·</span>}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={fields.price_strategy === s}
                    onClick={() => {
                      setField("price_strategy", s);
                      if (snapped != null) setField("limit_price", snapped);
                    }}
                    className={cn(
                      "font-mono transition-colors",
                      fields.price_strategy === s
                        ? "text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label && <span className="mr-1 font-medium">{label}</span>}
                    {fmtPrice(snapped)}
                  </button>
                </span>
              );
            })}
          </div>
        </div>

        {/* TP / SL */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="tp" className="text-xs">
              Take profit %
            </Label>
            <Input
              id="tp"
              type="number"
              min={0}
              step={1}
              value={fields.take_profit_pct ?? ""}
              placeholder="off"
              onChange={(e) => {
                const raw = e.target.value;
                setField(
                  "take_profit_pct",
                  raw === "" ? null : Number(raw),
                );
              }}
              className="h-8"
            />
            <div className="text-meta text-primary/90 font-mono">
              → {fmtPrice(tpPrice)}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sl" className="text-xs">
              Stop loss %
            </Label>
            <Input
              id="sl"
              type="number"
              min={0}
              step={1}
              value={fields.stop_loss_pct ?? ""}
              placeholder="off"
              onChange={(e) => {
                const raw = e.target.value;
                setField(
                  "stop_loss_pct",
                  raw === "" ? null : Number(raw),
                );
              }}
              className="h-8"
            />
            <div className="text-meta text-destructive/90 font-mono">
              → {fmtPrice(slPrice)}
            </div>
          </div>
        </div>

        {/* Strike / Expiration ladders (option only) */}
        {isOption && preview.contract && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Strike</Label>
              <div className="flex flex-col gap-0.5 rounded-xl bg-hover p-1 h-[220px] overflow-y-auto">
                {(ladderStrikes.length > 0
                  ? ladderStrikes
                  : [preview.contract.strike]
                ).map((k) => {
                  const isSelected = fields.strike_price === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      ref={isSelected ? selectedStrikeRef : undefined}
                      onClick={() => setField("strike_price", k, true)}
                      className={cn(
                        "rounded px-2 py-1 text-left font-mono text-xs transition-colors",
                        isSelected
                          ? "bg-primary text-primary-foreground"
                          : "text-foreground/80 hover:bg-chip",
                      )}
                    >
                      ${k}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Expiration</Label>
              <div className="flex flex-col gap-0.5 rounded-xl bg-hover p-1 h-[220px] overflow-y-auto">
                {(expirationOptions.length > 0
                  ? expirationOptions
                  : [{ date: preview.contract.expiration_date, dte: preview.contract.dte }]
                ).map((e) => {
                  const isSelected = fields.expiration_date === e.date;
                  return (
                    <button
                      key={e.date}
                      type="button"
                      ref={isSelected ? selectedExpirationRef : undefined}
                      onClick={() => setField("expiration_date", e.date, true)}
                      className={cn(
                        "flex items-center justify-between rounded px-2 py-1 text-left text-xs transition-colors",
                        isSelected
                          ? "bg-primary text-primary-foreground"
                          : "text-foreground/80 hover:bg-chip",
                      )}
                    >
                      <span className="font-mono">{e.date}</span>
                      <span
                        className={cn(
                          "text-micro",
                          isSelected
                            ? "text-primary-foreground/80"
                            : "text-muted-foreground",
                        )}
                      >
                        {e.dte}d
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Re-quote indicators */}
        {(isReQuoting || reQuoteError) && (
          <div
            className={cn(
              "rounded-xl px-3 py-2 text-xs",
              reQuoteError
                ? "bg-[rgba(251,113,133,0.08)] text-destructive"
                : "bg-hover text-muted-foreground",
            )}
          >
            {isReQuoting ? (
              <span className="flex items-center gap-1.5">
                <Loader2 className="h-3 w-3 animate-spin" />
                Re-quoting…
              </span>
            ) : (
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="h-3 w-3" />
                {reQuoteError}
              </span>
            )}
          </div>
        )}

        {/* Total cost, with the stop and target in dollars. */}
        {fields && preview && (
          <div className={cn("space-y-1 rounded-xl px-3 py-2", "bg-hover")}>
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-muted-foreground">
                {spread ? "Buying power (max loss)" : preview.side === "buy" ? "Total cost" : "Total credit"}
              </span>
              <span className="font-mono text-lg font-semibold tabular-nums">{fmtPrice(clientCost)}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 font-mono text-meta text-muted-foreground">
              <span>
                {fields.quantity} × {preview.instrument === "option" ? "100 × " : ""}{fmtPrice(fields.limit_price)}
              </span>
              <span className="flex gap-x-3 tabular-nums">
                {slPrice != null && (
                  <span className="text-destructive">
                    −{fmtPrice(Math.abs(fields.limit_price - slPrice) * fields.quantity * (preview.instrument === "option" ? 100 : 1))} at stop {fmtPrice(slPrice)}
                  </span>
                )}
                {tpPrice != null && (
                  <span className="text-primary">
                    +{fmtPrice(Math.abs(tpPrice - fields.limit_price) * fields.quantity * (preview.instrument === "option" ? 100 : 1))} at TP {fmtPrice(tpPrice)}
                  </span>
                )}
              </span>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void submit()}
            disabled={isSubmitting || isReQuoting || (!!spread && !spreadEcon)}
            className={cn(
              "relative overflow-hidden",
              isLong
                  ? "bg-primary text-primary-foreground hover:bg-primary/85"
                  : "bg-destructive text-destructive-foreground hover:bg-destructive/85",
            )}
          >
            <span className="relative">
              {isSubmitting ? (
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Placing…
                </span>
              ) : (
                "Place order"
              )}
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
