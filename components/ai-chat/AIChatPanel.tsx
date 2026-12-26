"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { cn } from "@/lib/utils";
import {
  useAIChat,
  type ChatAction,
  type SelectedChannel,
  type OrderPreviewWidgetData,
} from "@/contexts/AIChatContext";
import { MessageList } from "./MessageList";
import { Composer, detectSymbol } from "./Composer";
import { ActiveTickerBar } from "./ActiveTickerBar";
import { OrderConfirmModal } from "./OrderConfirmModal";
import { OrderModifyModal } from "./OrderModifyModal";
import { useOrderJobWatch } from "@/hooks/useOrderJobWatch";
import { X, Newspaper, Bell, Coins, HelpCircle } from "lucide-react";

type EnterAction = Extract<ChatAction, { kind: "enter_long" | "enter_short" }>;

interface AIChatPanelProps {
  embedded?: boolean;
  className?: string;
}

function buildGreeting(name: string): string {
  const nowET = new Date();
  const hour = parseInt(formatInTimeZone(nowET, "America/New_York", "H"), 10);
  if (hour >= 5 && hour < 12) return `Good morning, ${name}`;
  if (hour >= 12 && hour < 17) return `Good afternoon, ${name}`;
  if (hour >= 17 && hour < 22) return `Good evening, ${name}`;
  return `It's late-night, ${name}`;
}

const QUICK_ACTIONS: Array<{
  label: string;
  href: string;
  Icon: typeof Newspaper;
}> = [
  { label: "Latest news", href: "/research", Icon: Newspaper },
  { label: "Latest signals", href: "/flow", Icon: Bell },
  { label: "Portfolio", href: "/portfolio", Icon: Coins },
  { label: "Help", href: "/docs", Icon: HelpCircle },
];

export function AIChatPanel({ embedded, className }: AIChatPanelProps) {
  const {
    messages,
    isStreaming,
    error,
    selectedChannel,
    send,
    abort,
    dismissError,
    setSelectedChannel,
    appendChannelPicker,
  } = useAIChat();
  const [pendingOrder, setPendingOrder] = useState<EnterAction | null>(null);
  // Follows a placed order until it is done.
  const watchJob = useOrderJobWatch({});
  const [modifyPreview, setModifyPreview] =
    useState<OrderPreviewWidgetData | null>(null);
  // When the user picks a channel via the inline picker, we re-fire the
  // pending chip action automatically. The picker handler can't read the
  // freshly-set channel from context (state is stale in the same tick), so
  // we stash the in-flight chip on a ref and re-run after the channel is
  // committed via an effect.
  const reFireOnNextChannelRef = useRef<EnterAction | null>(null);

  const isEmpty = messages.length === 0;
  // Recompute the greeting on each mount; minute-precision drift is fine for a
  // greeting line.
  const greeting = useMemo(() => buildGreeting("trader"), []);

  const handleSend = useCallback(
    (text: string) => {
      const symbol = detectSymbol(text);
      void send(text, symbol ? { prefetchedSymbol: symbol } : undefined);
    },
    [send],
  );

  // Trade-action chips: clicking enter_long / enter_short opens the confirm
  // modal pre-loaded with the chip's notification payload. If no channel is
  // set for the session, we instead drop an inline channel picker into the
  // conversation and re-fire the original action once the user picks one.
  // Research chips (show_options / show_catalysts / show_analyst_estimates)
  // just send a natural-language prompt to the agent.
  const handleAction = useCallback(
    (action: ChatAction) => {
      if (action.kind === "show_options") {
        handleSend(`Show me ${action.symbol} options`);
        return;
      }
      if (action.kind === "show_catalysts") {
        handleSend(`What are the upcoming catalysts on $${action.symbol}?`);
        return;
      }
      if (action.kind === "show_analyst_estimates") {
        handleSend(`Get analyst estimates on $${action.symbol}`);
        return;
      }
      if (!selectedChannel) {
        reFireOnNextChannelRef.current = action;
        appendChannelPicker(action);
        return;
      }
      setPendingOrder(action);
    },
    [handleSend, selectedChannel, appendChannelPicker],
  );

  const handleChannelPick = useCallback(
    (channel: SelectedChannel, pendingAction: ChatAction) => {
      setSelectedChannel(channel);
      if (
        pendingAction.kind === "enter_long" ||
        pendingAction.kind === "enter_short"
      ) {
        reFireOnNextChannelRef.current = pendingAction;
      }
    },
    [setSelectedChannel],
  );

  // Re-fire the queued chip action once the channel is committed to context.
  useEffect(() => {
    if (!selectedChannel) return;
    const queued = reFireOnNextChannelRef.current;
    if (!queued) return;
    reFireOnNextChannelRef.current = null;
    setPendingOrder(queued);
  }, [selectedChannel]);

  return (
    <div
      className={cn(
        "flex h-full flex-col",
        embedded ? "bg-transparent" : "bg-background",
        className,
      )}
    >
      {isEmpty ? (
        <div className="flex flex-1 items-center justify-center px-6 py-8">
          <div className="w-full max-w-2xl space-y-6">
            <h1 className="text-center text-3xl font-semibold tracking-tight text-foreground/90 sm:text-4xl">
              {greeting}
            </h1>
            <Composer
              onSend={handleSend}
              onAbort={abort}
              isStreaming={isStreaming}
            />
            <div className="flex flex-wrap items-center justify-center gap-2">
              {QUICK_ACTIONS.map(({ label, href, Icon }) => (
                <Link
                  key={label}
                  href={href}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl bg-chip px-3.5 py-2",
                    "text-[11.5px] font-semibold text-muted-foreground hover:bg-hover hover:text-foreground transition-colors",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </Link>
              ))}
            </div>
            <p className="text-center text-micro text-card-sub">
              Scripted sample answers. No AI model is connected.
            </p>
          </div>
        </div>
      ) : (
        <>
          <ActiveTickerBar />
          <MessageList
            messages={messages}
            isStreaming={isStreaming}
            onFollowUp={handleSend}
            onAction={handleAction}
            selectedChannelCode={selectedChannel?.code ?? null}
            onChannelPick={handleChannelPick}
            onReviewAndPlace={(p) => setModifyPreview(p)}
          />
          <div className="mx-auto w-full max-w-3xl px-4 pb-4">
            <Composer
              onSend={handleSend}
              onAbort={abort}
              isStreaming={isStreaming}
            />
            <p className="mt-2 text-center text-micro text-card-sub">
              Scripted sample answers. No AI model is connected.
            </p>
          </div>
        </>
      )}

      <OrderConfirmModal
        open={pendingOrder !== null}
        action={pendingOrder}
        channel={selectedChannel}
        onClose={() => setPendingOrder(null)}
      />

      <OrderModifyModal
        open={modifyPreview !== null}
        onOpenChange={(open) => {
          if (!open) setModifyPreview(null);
        }}
        preview={modifyPreview}
        onPreviewUpdate={(p) => setModifyPreview(p)}
        onPlaced={({ job_id, notification_id }) => {
          if (job_id && notification_id !== undefined) {
            watchJob(job_id, notification_id, `${modifyPreview?.symbol ?? "Order"} order`);
          }
        }}
      />

      {error && (
        <div className="mx-4 mb-3 flex items-start justify-between gap-3 rounded-xl bg-[rgba(251,113,133,0.08)] px-4 py-2 text-xs text-destructive">
          <span className="line-clamp-2">{error}</span>
          <button
            type="button"
            onClick={dismissError}
            className="shrink-0 text-muted-foreground hover:text-foreground"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

    </div>
  );
}
