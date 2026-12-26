"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ArrowDownRight, ArrowUpRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  useAIChat,
  type ChatAction,
  type SelectedChannel,
} from "@/contexts/AIChatContext";

type EnterAction = Extract<
  ChatAction,
  { kind: "enter_long" | "enter_short" }
>;

interface OrderConfirmModalProps {
  open: boolean;
  action: EnterAction | null;
  channel: SelectedChannel | null;
  onClose: () => void;
}

export function OrderConfirmModal({
  open,
  action,
  channel,
  onClose,
}: OrderConfirmModalProps) {
  const { placeOrder } = useAIChat();
  const [submitting, setSubmitting] = useState(false);

  const side = action?.kind === "enter_long" ? "LONG" : "SHORT";
  const isLong = action?.kind === "enter_long";
  const Icon = isLong ? ArrowUpRight : ArrowDownRight;

  const handleConfirm = async () => {
    if (!action || !channel) return;
    setSubmitting(true);
    const result = await placeOrder(action, channel);
    setSubmitting(false);
    if (result.ok) {
      toast.success(`${action.symbol} ${side} order submitted`, {
        description: `via ${channel.name}`,
      });
      onClose();
    } else {
      toast.error("Order failed", { description: result.message });
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && !submitting) onClose();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Icon
              className={cn(
                "h-5 w-5",
                isLong ? "text-primary" : "text-destructive",
              )}
              strokeWidth={2.4}
            />
            Confirm {side} order
          </DialogTitle>
          <DialogDescription>
            Buys one at-the-money {isLong ? "call" : "put"} in the channel&apos;s paper account.
          </DialogDescription>
        </DialogHeader>

        {action && channel && (
          <div className="space-y-3 rounded-2xl bg-hover p-4 text-sm">
            <Row label="Symbol" value={<span className="font-bold">{action.symbol}</span>} />
            <Row
              label="Side"
              value={
                <span
                  className={cn(
                    "font-semibold",
                    isLong ? "text-primary" : "text-destructive",
                  )}
                >
                  {side}
                </span>
              }
            />
            <Row
              label="Price"
              value={<span className="font-mono">${action.notification.price}</span>}
            />
            <Row label="Channel" value={channel.name} />
            <Row
              label="Account"
              value={
                <span className="font-mono">{channel.account_number || "—"}</span>
              }
            />
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleConfirm}
            disabled={submitting || !action || !channel}
            className={cn(
              isLong
                ? "bg-primary text-primary-foreground hover:bg-primary/85"
                : "bg-destructive text-destructive-foreground hover:bg-destructive/85",
            )}
          >
            {submitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Submitting…
              </>
            ) : (
              `Place ${side} order`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Row({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-meta font-semibold uppercase tracking-[0.1em] text-muted-foreground">
        {label}
      </span>
      <span className="text-foreground">{value}</span>
    </div>
  );
}
