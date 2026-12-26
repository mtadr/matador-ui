"use client";

import { useEffect, useMemo, useRef } from "react";
import { MarkdownView } from "@/components/markdown-view";
import { cn } from "@/lib/utils";
import {
  splitFollowUps,
  type AIChatMessage,
  type ChatAction,
  type SelectedChannel,
  type OrderPreviewWidgetData,
  type WidgetBlock,
} from "@/contexts/AIChatContext";
import { Loader2 } from "lucide-react";
import { QuoteCard } from "./QuoteCard";
import { ActionChips, buildSymbolActions } from "./ActionChips";
import { ChannelPicker } from "@/components/channel-picker";
import { OrderPreviewCard } from "./OrderPreviewCard";
import { PeerReviewSidecar } from "./PeerReviewSidecar";
import { ClosePositionCard } from "./ClosePositionCard";
import { PriceChart } from "@/components/price-chart";
import { NotificationItem } from "@/components/signal-item";
import { OptionsChain } from "@/components/options-chain";
import type { Notification } from "@/types/notification";

interface MessageListProps {
  messages: AIChatMessage[];
  isStreaming: boolean;
  /** For a finished conversation: open on its first message, not its last. */
  startAtTop?: boolean;
  onFollowUp?: (text: string) => void;
  onAction?: (action: ChatAction) => void;
  selectedChannelCode?: string | null;
  onChannelPick?: (channel: SelectedChannel, pendingAction: ChatAction) => void;
  onReviewAndPlace?: (preview: OrderPreviewWidgetData) => void;
}

export function MessageList({
  messages,
  isStreaming,
  startAtTop,
  onFollowUp,
  onAction,
  selectedChannelCode,
  onChannelPick,
  onReviewAndPlace,
}: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (startAtTop) return;
    const list = endRef.current?.parentElement?.parentElement;
    list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [messages, isStreaming, startAtTop]);

  const lastAssistantId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i].id;
    }
    return null;
  }, [messages]);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
        {messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <div
                className={cn(
                  "max-w-[85%] rounded-2xl rounded-br-md px-4 py-2 text-[15px] leading-6 whitespace-pre-wrap",
                  "bg-chip text-foreground",
                )}
              >
                {m.content}
              </div>
            </div>
          ) : (
            <AssistantMessage
              key={m.id}
              message={m}
              isLast={m.id === lastAssistantId}
              onFollowUp={onFollowUp}
              onAction={onAction}
              selectedChannelCode={selectedChannelCode}
              onChannelPick={onChannelPick}
              onReviewAndPlace={onReviewAndPlace}
            />
          ),
        )}
        <div ref={endRef} />
      </div>
    </div>
  );
}

interface AssistantMessageProps {
  message: AIChatMessage;
  isLast: boolean;
  onFollowUp?: (text: string) => void;
  onAction?: (action: ChatAction) => void;
  selectedChannelCode?: string | null;
  onChannelPick?: (channel: SelectedChannel, pendingAction: ChatAction) => void;
  onReviewAndPlace?: (preview: OrderPreviewWidgetData) => void;
}

function AssistantMessage({
  message,
  isLast,
  onFollowUp,
  onAction,
  selectedChannelCode,
  onChannelPick,
  onReviewAndPlace,
}: AssistantMessageProps) {
  const display = useMemo(
    () =>
      message.status === "done"
        ? { content: message.content, followUps: message.followUps }
        : splitFollowUps(message.content),
    [message.content, message.status, message.followUps],
  );

  const followUps =
    isLast && message.status === "done" ? display.followUps : undefined;

  // Trade-action chips are derived deterministically from the quote widget
  // (price comes from the resolved get_quote result). Distinct from the
  // model-emitted follow-up chips below the narration.
  const actions = useMemo<ChatAction[] | null>(() => {
    const quote = message.widgets?.find(
      (w): w is Extract<WidgetBlock, { kind: "quote" }> => w.kind === "quote",
    );
    if (!quote || quote.loading || quote.error) return null;
    const price =
      quote.data?.mark ?? quote.data?.last ?? quote.data?.price ?? null;
    return buildSymbolActions(quote.symbol, price);
  }, [message.widgets]);

  return (
    <div className="flex flex-col items-start gap-3">
      {message.widgets && message.widgets.length > 0 && (
        <div className="w-full max-w-[640px] space-y-3">
          {message.widgets.map((w, i) => (
            <WidgetBlockView
              key={`${message.id}-w-${i}`}
              widget={w}
              selectedChannelCode={selectedChannelCode}
              onChannelPick={onChannelPick}
              onReviewAndPlace={onReviewAndPlace}
            />
          ))}
        </div>
      )}
      {actions && onAction && (
        <ActionChips actions={actions} onAction={onAction} />
      )}
      {(display.content || message.status !== "done") && (
        <div
          className={cn(
            "max-w-[95%] text-[15px] leading-7 text-foreground/90",
            message.status === "error" && "italic text-muted-foreground",
          )}
        >
          {display.content ? (
            <MarkdownView text={display.content} />
          ) : message.status === "streaming" ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary/70" />
          ) : message.status === "error" ? (
            "Failed to respond."
          ) : null}
        </div>
      )}
      {followUps && followUps.length > 0 && onFollowUp && (
        <div className="flex flex-wrap gap-2">
          {followUps.map((q, i) => (
            <button
              key={`${message.id}-fu-${i}`}
              type="button"
              onClick={() => onFollowUp(q)}
              className={cn(
                "rounded-xl bg-chip px-3.5 py-2",
                "text-[11.5px] font-semibold text-muted-foreground hover:bg-hover hover:text-foreground",
                "transition-colors text-left max-w-full truncate",
              )}
              title={q}
            >
              {q}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface WidgetBlockViewProps {
  widget: WidgetBlock;
  selectedChannelCode?: string | null;
  onChannelPick?: (channel: SelectedChannel, pendingAction: ChatAction) => void;
  onReviewAndPlace?: (preview: OrderPreviewWidgetData) => void;
}

function WidgetBlockView({
  widget,
  selectedChannelCode,
  onChannelPick,
  onReviewAndPlace,
}: WidgetBlockViewProps) {
  if (widget.kind === "quote") {
    return (
      <QuoteCard
        symbol={widget.symbol}
        data={widget.data}
        loading={widget.loading}
        error={widget.error}
      />
    );
  }
  if (widget.kind === "chart") {
    return (
      <div className="rounded-[18px] bg-elevated p-2">
        <div className="h-[280px] overflow-hidden rounded-xl">
          <PriceChart ticker={widget.symbol} />
        </div>
      </div>
    );
  }
  if (widget.kind === "options_chain") {
    if (widget.loading) {
      return (
        <div className="rounded-[18px] bg-elevated px-4 py-3 text-xs text-muted-foreground">
          Loading {widget.symbol} options chain…
        </div>
      );
    }
    if (widget.error || widget.options.length === 0) {
      return (
        <div className="rounded-[18px] bg-elevated px-4 py-3 text-xs text-muted-foreground">
          Options chain unavailable for {widget.symbol}.
        </div>
      );
    }
    return (
      <div className="rounded-[18px] bg-elevated overflow-hidden">
        <div className="px-4 pt-3 pb-1 text-meta font-bold uppercase tracking-[0.12em] text-muted-foreground">
          {widget.symbol} options
        </div>
        <div className="p-2">
          <OptionsChain
            options={widget.options}
            orderSymbols={widget.orderSymbol ? [widget.orderSymbol] : []}
            asOf={new Date()}
            onOptionSelect={() => {}}
          />
        </div>
      </div>
    );
  }
  if (widget.kind === "channel_picker") {
    return (
      <ChannelPicker
        variant="inline"
        selectedCode={selectedChannelCode ?? null}
        onSelect={(channel) => {
          onChannelPick?.(channel, widget.pendingAction);
        }}
        emptyHint="No channels available — create one in Automation → Channels before placing orders."
      />
    );
  }
  if (widget.kind === "order_preview") {
    return (
      <OrderPreviewCard
        preview={widget.preview}
        error={widget.error}
        onReviewAndPlace={onReviewAndPlace}
      />
    );
  }
  if (widget.kind === "peer_review") {
    return (
      <PeerReviewSidecar
        streaming={widget.streaming}
        cached={widget.cached}
        content={widget.content}
        verdict={widget.verdict}
        error={widget.error}
      />
    );
  }
  if (widget.kind === "close_preview") {
    return (
      <ClosePositionCard
        ticker={widget.ticker}
        positions={widget.positions}
        error={widget.error}
      />
    );
  }
  if (widget.kind === "last_notification") {
    if (widget.loading) {
      return (
        <div className="rounded-[18px] bg-elevated px-4 py-3 text-xs text-muted-foreground">
          Loading last {widget.symbol} signal…
        </div>
      );
    }
    if (!widget.notification) {
      return (
        <div className="rounded-[18px] bg-elevated px-4 py-3 text-xs text-muted-foreground">
          No recent {widget.symbol} signals.
        </div>
      );
    }
    return (
      <div className="rounded-[18px] bg-elevated overflow-hidden">
        <div className="px-4 pt-3 pb-1 text-meta font-bold uppercase tracking-[0.12em] text-muted-foreground">
          Last {widget.symbol} signal
        </div>
        <div>
          <NotificationItem
            notification={widget.notification as unknown as Notification}
            isSelected={false}
            onClick={() => {}}
          />
        </div>
      </div>
    );
  }
  return null;
}
