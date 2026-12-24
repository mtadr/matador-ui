"use client";

import { useEffect, useRef, useState } from "react";
import type { useWorkingOrderActions } from "@/hooks/useWorkingOrderActions";
import { cn } from "@/lib/utils";

const ARM_TIMEOUT_MS = 4_000;

export interface RestingOrderLike {
  id: number;
  action: string;
  quantity: number;
  limit_price: string | number | null;
  price: string | number;
  /** A resting combo open: the whole spread is one order at a net limit. */
  spread?: { label: string; net_effect: "debit" | "credit" };
}

interface Props {
  order: RestingOrderLike;
  accountNumber: string;
  actions: ReturnType<typeof useWorkingOrderActions>;
  /** `compact` = the /trade ticket's mono row; `default` = Portfolio's holdings card. */
  variant?: "compact" | "default";
}

/**
 * Market / Modify / Cancel for one resting paper order, shared by the /trade
 * ticket and Portfolio → Paper holdings. A resting spread is one order: its
 * limit is the net, Market fills it at the natural. Market fills now at the touch and
 * asks for a second click (it trades at whatever the book shows); Modify
 * edits the limit — and an open's size — inline.
 */
export function RestingOrderActions({ order, accountNumber, actions, variant = "default" }: Props) {
  const [editing, setEditing] = useState(false);
  const [armed, setArmed] = useState(false);
  const armTimer = useRef<number | null>(null);
  const busy = actions.busy[order.id];
  const limit = Number(order.limit_price ?? order.price) || 0;
  const isOpen = order.action.toLowerCase().includes("open");

  useEffect(() => () => {
    if (armTimer.current) window.clearTimeout(armTimer.current);
  }, []);

  const button = cn(
    "rounded-md px-1.5 py-0.5 transition-colors hover:bg-hover disabled:opacity-50",
    variant === "default" ? "h-7 px-2 text-xs" : "text-[11px]",
  );

  const onMarket = () => {
    if (!armed) {
      setArmed(true);
      armTimer.current = window.setTimeout(() => setArmed(false), ARM_TIMEOUT_MS);
      return;
    }
    if (armTimer.current) window.clearTimeout(armTimer.current);
    setArmed(false);
    void actions.fillAtMarket(accountNumber, order.id);
  };

  if (editing) {
    return (
      <ModifyForm
        initialLimit={limit}
        initialQty={order.quantity}
        canResize={isOpen}
        busy={busy === "modify"}
        compact={variant === "compact"}
        onCancel={() => setEditing(false)}
        onSave={async (changes) => {
          if (await actions.modify(accountNumber, order.id, changes)) setEditing(false);
        }}
      />
    );
  }

  return (
    <span className="flex shrink-0 items-center gap-0.5">
      <button
        type="button"
        disabled={busy != null}
        onClick={onMarket}
        className={cn(button, armed ? "bg-amber-500/15 text-amber-500" : "text-muted-foreground hover:text-foreground")}
        title={order.spread
          ? `Fill the spread now at the natural — the combo's ${order.spread.net_effect === "debit" ? "ask (debit)" : "bid (credit)"}`
          : "Fill now at the touch — a buy at the ask, a sell at the bid"}
      >
        {busy === "market" ? "Filling…" : armed ? "Fill now?" : "Market"}
      </button>
      <button
        type="button"
        disabled={busy != null}
        onClick={() => setEditing(true)}
        className={cn(button, "text-muted-foreground hover:text-foreground")}
      >
        Modify
      </button>
      <button
        type="button"
        disabled={busy != null}
        onClick={() => void actions.cancel(accountNumber, order.id)}
        className={cn(button, "text-muted-foreground hover:text-destructive")}
      >
        {busy === "cancel" ? "Cancelling…" : "Cancel"}
      </button>
    </span>
  );
}

interface ModifyFormProps {
  initialLimit: number;
  initialQty: number;
  canResize: boolean;
  busy: boolean;
  compact: boolean;
  onCancel: () => void;
  onSave: (changes: { limit_price?: number; quantity?: number }) => void;
}

function ModifyForm({ initialLimit, initialQty, canResize, busy, compact, onCancel, onSave }: ModifyFormProps) {
  const [limit, setLimit] = useState(initialLimit.toFixed(2));
  const [qty, setQty] = useState(String(initialQty));
  const limitNum = Number(limit);
  const qtyNum = Number(qty);
  const valid = limitNum > 0 && Number.isInteger(qtyNum) && qtyNum > 0;
  const changed = limitNum !== initialLimit || qtyNum !== initialQty;
  const input = cn(
    "rounded-md bg-background px-1.5 py-0.5 font-mono tabular-nums outline-none ring-1 ring-border focus:ring-primary",
    compact ? "text-[11px]" : "text-xs",
  );

  const save = () => {
    if (!valid || !changed) return;
    onSave({
      ...(limitNum !== initialLimit ? { limit_price: limitNum } : {}),
      ...(canResize && qtyNum !== initialQty ? { quantity: qtyNum } : {}),
    });
  };

  return (
    <form
      className="flex shrink-0 items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {canResize && (
        <input
          aria-label="Quantity"
          inputMode="numeric"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          className={cn(input, "w-10")}
        />
      )}
      <span className="text-muted-foreground">@</span>
      <input
        aria-label="Limit price"
        inputMode="decimal"
        value={limit}
        onChange={(e) => setLimit(e.target.value)}
        className={cn(input, "w-16")}
        autoFocus
      />
      <button
        type="submit"
        disabled={busy || !valid || !changed}
        className="rounded-md px-1.5 py-0.5 text-primary transition-colors hover:bg-hover disabled:opacity-50"
      >
        {busy ? "Saving…" : "Save"}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onCancel}
        className="rounded-md px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-hover"
      >
        Back
      </button>
    </form>
  );
}
