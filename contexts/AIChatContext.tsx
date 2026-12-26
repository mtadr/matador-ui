"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { VerticalName } from "@/lib/spreadMath";
import type { PreviewSpread, PreviewSpreadLeg } from "@/lib/spreadPreview";

const SELECTED_CHANNEL_STORAGE_KEY = "uikit.chat.channel";

export type AIChatRole = "user" | "assistant";

export interface QuoteWidgetData {
  symbol?: string;
  bid?: number | null;
  ask?: number | null;
  last?: number | null;
  mark?: number | null;
  price?: number | null;
}

export interface WidgetOption {
  id: number;
  symbol: string;
  option_type: string;
  strike_price: number;
  bid_price: number;
  ask_price: number;
  volume?: number;
  open_interest?: number;
  streamer_symbol: string;
}

export interface SelectedChannel {
  code: string;
  name: string;
  account_number: string | null;
}

export interface OrderPreviewWidgetData {
  preview_id: string;
  idempotency_key: string;
  symbol: string;
  instrument: "stock" | "option";
  contract?: {
    occ_symbol: string;
    streamer_symbol: string;
    strike: number;
    expiration_date: string;
    option_type: "call" | "put";
    dte: number;
  };
  side: "buy" | "sell";
  quantity: number;
  quote: { bid: number; ask: number; mark: number; quoted_at: string };
  entry: { price_strategy: string; limit_price: number };
  bracket: {
    take_profit_pct?: number;
    take_profit_price?: number;
    stop_loss_pct?: number;
    stop_loss_price?: number;
  };
  channel: {
    code: string;
    name: string;
    account_number: string;
    mode: "live" | "paper";
  };
  est_total_cost: number;
  warnings: string[];
  /** Vertical spreads only — `quote` is then the combo book and the limit a net. */
  structure?: VerticalName;
  legs?: PreviewSpreadLeg[];
  spread?: PreviewSpread;
}

export type WidgetBlock =
  | {
      kind: "quote";
      symbol: string;
      data: QuoteWidgetData | null;
      loading?: boolean;
      error?: string;
    }
  | {
      kind: "chart";
      symbol: string;
    }
  | {
      kind: "options_chain";
      symbol: string;
      options: WidgetOption[];
      orderSymbol: string | null;
      loading?: boolean;
      error?: string;
    }
  | {
      kind: "last_notification";
      symbol: string;
      notification: Record<string, unknown> | null;
      loading?: boolean;
      error?: string;
    }
  | {
      kind: "channel_picker";
      // The chip that triggered this picker. After the user selects a channel,
      // the consumer re-fires this action so the order flow picks up where it
      // left off without the user having to click the chip a second time.
      pendingAction: ChatAction;
    }
  | {
      kind: "order_preview";
      preview: OrderPreviewWidgetData | null;
      error?: string;
    }
  | {
      kind: "peer_review";
      preview_id: string;
      streaming: boolean;
      cached?: boolean;
      content: string;
      verdict?: PeerReviewVerdictData;
      error?: string;
    }
  | {
      kind: "close_preview";
      ticker: string;
      positions: ClosePositionEntry[];
      error?: string;
    };

export interface ClosePositionEntry {
  account_number: string;
  symbol: string;
  quantity: number;
  market_position: string | null;
  is_live: boolean | null;
}

export interface PeerReviewVerdictRating {
  rating: string;
  rationale: string;
}

export interface PeerReviewVerdictData {
  bias?: PeerReviewVerdictRating;
  setup?: PeerReviewVerdictRating;
  risk?: PeerReviewVerdictRating;
  signal?: PeerReviewVerdictRating;
  summary: string;
  raw?: string;
}

export interface PreloadedNotificationPayload {
  ticker: string;
  action: "buy" | "sell";
  price: string;
  volume: number;
  market_position: "long" | "short";
  timenow: string;
  interval: number;
  comment: string;
  liveorder: boolean;
}

export type ChatAction =
  | {
      kind: "enter_long" | "enter_short";
      symbol: string;
      label: string;
      notification: PreloadedNotificationPayload;
    }
  | { kind: "show_options"; symbol: string; label: string }
  | { kind: "show_catalysts"; symbol: string; label: string }
  | { kind: "show_analyst_estimates"; symbol: string; label: string };

export interface AIChatMessage {
  id: string;
  role: AIChatRole;
  content: string;
  accountNumber: string | null;
  createdAt: number;
  status?: "streaming" | "done" | "error" | "aborted";
  followUps?: string[];
  widgets?: WidgetBlock[];
}

const FOLLOWUPS_RE = /\n*<followups>\s*(\[[\s\S]*?\])\s*<\/followups>\s*$/;

/**
 * Splits Claude's raw assistant content into displayable text + follow-up
 * suggestions. The model is instructed to emit a `<followups>[...]</followups>`
 * trailer at the end of its message; we strip it from the displayed body and
 * surface the parsed array as chip candidates.
 *
 * Tolerant during streaming: when only the opening tag has streamed in, we
 * hide everything from that point onward so the user doesn't see the half-
 * formed trailer flicker before the closing tag arrives.
 */
export function splitFollowUps(raw: string): {
  content: string;
  followUps?: string[];
} {
  const match = raw.match(FOLLOWUPS_RE);
  if (match) {
    try {
      const parsed = JSON.parse(match[1]);
      if (Array.isArray(parsed) && parsed.every((x) => typeof x === "string")) {
        return {
          content: raw.replace(FOLLOWUPS_RE, "").trimEnd(),
          followUps: parsed
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 4),
        };
      }
    } catch {
      // fall through and return raw
    }
  }
  // No completed trailer — strip any half-streamed trailer so the partial JSON
  // doesn't flash into the bubble.
  const idx = raw.lastIndexOf("<followups>");
  if (idx >= 0 && !raw.slice(idx).includes("</followups>")) {
    return { content: raw.slice(0, idx).trimEnd() };
  }
  return { content: raw };
}

export interface AIChatSendOpts {
  prefetchedSymbol?: string;
}

export interface PlaceOrderResult {
  ok: boolean;
  message: string;
}

interface AIChatContextValue {
  messages: AIChatMessage[];
  isStreaming: boolean;
  error: string | null;
  accountStamp: string | null;
  selectedChannel: SelectedChannel | null;
  send: (text: string, opts?: AIChatSendOpts) => Promise<void>;
  abort: () => void;
  newChat: () => void;
  dismissError: () => void;
  setSelectedChannel: (channel: SelectedChannel | null) => void;
  appendChannelPicker: (pendingAction: ChatAction) => void;
  placeOrder: (
    action: Extract<ChatAction, { kind: "enter_long" | "enter_short" }>,
    channel: SelectedChannel,
  ) => Promise<PlaceOrderResult>;
}

const AIChatStore = createContext<AIChatContextValue | null>(null);

function makeId(): string {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

interface SSEEvent {
  event: string;
  data: unknown;
}

function parseSSEBuffer(buffer: string): { events: SSEEvent[]; rest: string } {
  const events: SSEEvent[] = [];
  const frames = buffer.split("\n\n");
  const rest = frames.pop() ?? "";
  for (const frame of frames) {
    if (!frame.trim() || frame.startsWith(":")) continue;
    let event = "message";
    const dataLines: string[] = [];
    for (const line of frame.split("\n")) {
      if (line.startsWith("event: ")) event = line.slice(7).trim();
      else if (line.startsWith("data: ")) dataLines.push(line.slice(6));
    }
    if (dataLines.length === 0) continue;
    try {
      events.push({ event, data: JSON.parse(dataLines.join("\n")) });
    } catch {
      // malformed frame — skip
    }
  }
  return { events, rest };
}

function friendlyError(payload: {
  code?: string;
  status?: number;
  message?: string;
}): string {
  if (payload.status === 404) {
    return "The chat did not answer. Try again.";
  }
  if (payload.code === "rate_limited") {
    return "Rate limited — try again shortly.";
  }
  if (payload.message) {
    // Trim raw provider JSON down to its first line for readability.
    const firstLine = payload.message.split("\n")[0].slice(0, 240);
    return firstLine;
  }
  return "Something went wrong.";
}

/**
 * Open the peer-review SSE for a freshly-rendered order_preview widget.
 * Streams the verdict into the in-flight assistant message's peer_review
 * widget. Errors / cancellations flip the widget into a final non-streaming
 * state so the UI clears its spinner.
 *
 * Module-scope helper rather than a method so the AIChatContext's render
 * surface stays small; the SetStateAction signature reads cleanly because
 * widgets always replace, never append, the peer_review slot.
 */
function openPeerReviewStream(
  previewId: string,
  assistantMsgId: string,
  setMessages: React.Dispatch<React.SetStateAction<AIChatMessage[]>>,
  abortSignal: AbortSignal,
): void {
  const updatePeer = (
    next: Partial<Extract<WidgetBlock, { kind: "peer_review" }>>,
  ) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== assistantMsgId || !m.widgets) return m;
        return {
          ...m,
          widgets: m.widgets.map((w) =>
            w.kind === "peer_review" && w.preview_id === previewId
              ? { ...w, ...next }
              : w,
          ),
        };
      }),
    );
  };

  void (async () => {
    try {
      const res = await fetch(
        `/api/ai/orders/preview/${encodeURIComponent(previewId)}/peer-review`,
        { signal: abortSignal },
      );
      if (!res.ok || !res.body) {
        const bodyText = await res.text().catch(() => res.statusText);
        updatePeer({ streaming: false, error: bodyText || `HTTP ${res.status}` });
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { events, rest } = parseSSEBuffer(buffer);
        buffer = rest;
        for (const ev of events) {
          if (ev.event === "start") {
            const d = ev.data as { cached?: boolean };
            updatePeer({ cached: !!d.cached });
          } else if (ev.event === "delta") {
            const d = ev.data as { type?: string; text?: string };
            if (d.type === "text" && typeof d.text === "string") {
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== assistantMsgId || !m.widgets) return m;
                  return {
                    ...m,
                    widgets: m.widgets.map((w) =>
                      w.kind === "peer_review" && w.preview_id === previewId
                        ? { ...w, content: w.content + d.text }
                        : w,
                    ),
                  };
                }),
              );
            }
          } else if (ev.event === "verdict") {
            const d = ev.data as { verdict?: PeerReviewVerdictData };
            if (d.verdict) updatePeer({ verdict: d.verdict });
          } else if (ev.event === "error") {
            const d = ev.data as { message?: string; code?: string };
            updatePeer({
              streaming: false,
              error: d.message || d.code || "Peer review failed",
            });
          } else if (ev.event === "done") {
            updatePeer({ streaming: false });
          }
        }
      }
      // If the stream ended without a 'done' event, still clear streaming.
      updatePeer({ streaming: false });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        updatePeer({ streaming: false });
      } else {
        updatePeer({
          streaming: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  })();
}

export function AIChatProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<AIChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountStamp, setAccountStamp] = useState<string | null>(null);
  // Session-scoped channel selector, persisted to localStorage so the user's
  // chosen channel survives reloads. Used by V2 trade-action chips and V3
  // chat-driven orders to bind mode (live/paper) + account_number.
  const [selectedChannel, setSelectedChannelState] =
    useState<SelectedChannel | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const stored = window.localStorage.getItem(SELECTED_CHANNEL_STORAGE_KEY);
      if (!stored) return;
      const parsed = JSON.parse(stored) as SelectedChannel;
      if (
        parsed &&
        typeof parsed.code === "string" &&
        typeof parsed.name === "string"
      ) {
        setSelectedChannelState(parsed);
      }
    } catch {
      // localStorage access can throw in private mode; non-fatal.
    }
  }, []);

  const setSelectedChannel = useCallback(
    (channel: SelectedChannel | null) => {
      setSelectedChannelState(channel);
      if (typeof window === "undefined") return;
      try {
        if (channel) {
          window.localStorage.setItem(
            SELECTED_CHANNEL_STORAGE_KEY,
            JSON.stringify(channel),
          );
        } else {
          window.localStorage.removeItem(SELECTED_CHANNEL_STORAGE_KEY);
        }
      } catch {
        // non-fatal
      }
    },
    [],
  );

  const newChat = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setMessages([]);
    setError(null);
    setAccountStamp(null);
    setIsStreaming(false);
  }, []);

  const appendChannelPicker = useCallback((pendingAction: ChatAction) => {
    const msg: AIChatMessage = {
      id: makeId(),
      role: "assistant",
      content: "",
      accountNumber: null,
      createdAt: Date.now(),
      status: "done",
      widgets: [{ kind: "channel_picker", pendingAction }],
    };
    setMessages((prev) => [...prev, msg]);
  }, []);

  const placeOrder = useCallback(
    async (
      action: Extract<ChatAction, { kind: "enter_long" | "enter_short" }>,
      channel: SelectedChannel,
    ): Promise<PlaceOrderResult> => {
      const side = action.kind === "enter_long" ? "LONG" : "SHORT";
      const payload = {
        ...action.notification,
        comment: `Chat: ${action.symbol} ${side}`,
      };
      try {
        const res = await fetch("/api/ai/enter-position", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channel_code: channel.code, notification: payload }),
        });
        const json = (await res.json().catch(() => null)) as
          | { message?: string; error?: string }
          | null;
        if (!res.ok) {
          return {
            ok: false,
            message: json?.error || json?.message || `Order failed (${res.status})`,
          };
        }
        return {
          ok: true,
          message: json?.message || "Order submitted",
        };
      } catch (err: unknown) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : "Network error",
        };
      }
    },
    [],
  );

  const abort = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const dismissError = useCallback(() => setError(null), []);

  const send = useCallback(
    async (text: string, opts?: AIChatSendOpts) => {
      if (!text.trim()) return;

      const userMsg: AIChatMessage = {
        id: makeId(),
        role: "user",
        content: text,
        accountNumber: accountStamp,
        createdAt: Date.now(),
        status: "done",
      };

      // Symbol fast-path: when the user typed `$NVDA`, pre-render widgets on
      // the assistant message immediately and kick off parallel fetches. Claude
      // narrates one short sentence below the widgets.
      const initialWidgets: WidgetBlock[] | undefined = opts?.prefetchedSymbol
        ? [
            {
              kind: "quote",
              symbol: opts.prefetchedSymbol,
              data: null,
              loading: true,
            },
            { kind: "chart", symbol: opts.prefetchedSymbol },
            {
              kind: "options_chain",
              symbol: opts.prefetchedSymbol,
              options: [],
              orderSymbol: null,
              loading: true,
            },
            {
              kind: "last_notification",
              symbol: opts.prefetchedSymbol,
              notification: null,
              loading: true,
            },
          ]
        : undefined;

      const assistantMsg: AIChatMessage = {
        id: makeId(),
        role: "assistant",
        content: "",
        accountNumber: accountStamp,
        createdAt: Date.now(),
        status: "streaming",
        widgets: initialWidgets,
      };

      const historyForApi = [
        ...messages
          .filter((m) => m.content.trim().length > 0)
          .map((m) => ({ role: m.role, content: m.content })),
        { role: userMsg.role, content: userMsg.content },
      ];

      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setError(null);
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current?.abort();
      abortRef.current = controller;

      // Helper: replace a widget on the in-flight assistant message.
      const replaceWidget = (next: WidgetBlock) => {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== assistantMsg.id || !m.widgets) return m;
            return {
              ...m,
              widgets: m.widgets.map((w) =>
                w.kind === next.kind && (w as { symbol?: string }).symbol === (next as { symbol?: string }).symbol
                  ? next
                  : w,
              ),
            };
          }),
        );
      };

      // Fire prefetches in parallel with the Claude POST below.
      if (opts?.prefetchedSymbol) {
        const sym = opts.prefetchedSymbol;
        const symEnc = encodeURIComponent(sym);

        void fetch(`/api/price?symbol=${symEnc}`, { signal: controller.signal })
          .then(async (r) => {
            if (!r.ok) throw new Error(`${r.status}`);
            return (await r.json()) as QuoteWidgetData;
          })
          .then((data) => {
            replaceWidget({ kind: "quote", symbol: sym, data, loading: false });
          })
          .catch((err: unknown) => {
            if (err instanceof DOMException && err.name === "AbortError") return;
            replaceWidget({
              kind: "quote",
              symbol: sym,
              data: null,
              loading: false,
              error: "unavailable",
            });
          });

        void fetch(
          `/api/notifications?searchQuery=${symEnc}&limit=1`,
          { signal: controller.signal },
        )
          .then(async (r) => {
            if (!r.ok) throw new Error(`${r.status}`);
            const json = (await r.json()) as
              | { notifications?: Record<string, unknown>[] }
              | Record<string, unknown>[];
            const list = Array.isArray(json) ? json : json?.notifications ?? [];
            const first = (list[0] ?? null) as Record<string, unknown> | null;
            // Only accept matches whose ticker is exactly the symbol — searchQuery
            // is a generic full-text search so it can return cross-ticker hits.
            const ticker =
              first && typeof first.ticker === "string"
                ? (first.ticker as string).toUpperCase()
                : null;
            const matched = ticker === sym ? first : null;
            replaceWidget({
              kind: "last_notification",
              symbol: sym,
              notification: matched,
              loading: false,
            });
            // If the matching notification has an option symbol, propagate it
            // to the options_chain widget so the strike highlights.
            const optionSymbol =
              matched && typeof matched.option_symbol === "string"
                ? (matched.option_symbol as string)
                : null;
            if (optionSymbol) {
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== assistantMsg.id || !m.widgets) return m;
                  return {
                    ...m,
                    widgets: m.widgets.map((w) =>
                      w.kind === "options_chain" && w.symbol === sym
                        ? { ...w, orderSymbol: optionSymbol }
                        : w,
                    ),
                  };
                }),
              );
            }
          })
          .catch((err: unknown) => {
            if (err instanceof DOMException && err.name === "AbortError") return;
            replaceWidget({
              kind: "last_notification",
              symbol: sym,
              notification: null,
              loading: false,
              error: "unavailable",
            });
          });

        void fetch(`/api/options-chain?symbol=${symEnc}`, {
          signal: controller.signal,
        })
          .then(async (r) => {
            if (!r.ok) throw new Error(`${r.status}`);
            return (await r.json()) as {
              options: Array<{
                symbol: string;
                option_type: string;
                strike_price: number;
                bid?: number;
                ask?: number;
                volume?: number;
                open_interest?: number;
                streamer_symbol?: string;
              }>;
            };
          })
          .then((json) => {
            const mapped: WidgetOption[] = json.options.map((o, i) => ({
              id: i + 1,
              symbol: o.symbol,
              option_type: o.option_type,
              strike_price: o.strike_price,
              bid_price: o.bid ?? 0,
              ask_price: o.ask ?? 0,
              volume: o.volume,
              open_interest: o.open_interest,
              streamer_symbol: o.streamer_symbol ?? o.symbol,
            }));
            replaceWidget({
              kind: "options_chain",
              symbol: sym,
              options: mapped,
              // orderSymbol may have been set by the notification fetch above;
              // preserve whatever the current widget already has rather than
              // clobber to null.
              orderSymbol: null,
              loading: false,
            });
            // Re-apply orderSymbol if the notification widget has one.
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantMsg.id || !m.widgets) return m;
                const notif = m.widgets.find(
                  (w): w is Extract<WidgetBlock, { kind: "last_notification" }> =>
                    w.kind === "last_notification",
                );
                const optionSymbol =
                  notif?.notification &&
                  typeof notif.notification.option_symbol === "string"
                    ? (notif.notification.option_symbol as string)
                    : null;
                if (!optionSymbol) return m;
                return {
                  ...m,
                  widgets: m.widgets.map((w) =>
                    w.kind === "options_chain" && w.symbol === sym
                      ? { ...w, orderSymbol: optionSymbol }
                      : w,
                  ),
                };
              }),
            );
          })
          .catch((err: unknown) => {
            if (err instanceof DOMException && err.name === "AbortError") return;
            replaceWidget({
              kind: "options_chain",
              symbol: sym,
              options: [],
              orderSymbol: null,
              loading: false,
              error: "unavailable",
            });
          });
      }

      const appendDelta = (text: string) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsg.id ? { ...m, content: m.content + text } : m,
          ),
        );
      };
      const finalizeAssistant = (status: AIChatMessage["status"]) => {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== assistantMsg.id) return m;
            // On successful completion, parse out the follow-up trailer so
            // chips can render and the display content drops the raw tag.
            if (status === "done") {
              const { content, followUps } = splitFollowUps(m.content);
              return { ...m, status, content, followUps };
            }
            return { ...m, status };
          }),
        );
      };

      try {
        const res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: historyForApi,
            ...(opts?.prefetchedSymbol && {
              prefetchedSymbol: opts.prefetchedSymbol,
            }),
            ...(selectedChannel?.code && { channelCode: selectedChannel.code }),
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          let bodyText = "";
          try {
            bodyText = await res.text();
          } catch {
            bodyText = res.statusText;
          }
          throw new Error(
            friendlyError({ status: res.status, message: bodyText }),
          );
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const { events, rest } = parseSSEBuffer(buffer);
          buffer = rest;
          for (const ev of events) {
            if (ev.event === "start") {
              const startData = ev.data as { accountNumber?: string } | null;
              if (
                startData?.accountNumber &&
                typeof startData.accountNumber === "string"
              ) {
                setAccountStamp((prev) => prev ?? startData.accountNumber!);
              }
            } else if (ev.event === "delta") {
              const d = ev.data as {
                type?: string;
                text?: string;
                name?: string;
                payload?: unknown;
                tool_use_id?: string;
              };
              if (d.type === "text" && typeof d.text === "string") {
                appendDelta(d.text);
              } else if (
                d.type === "tool_result" &&
                d.name === "close_position"
              ) {
                const payload = (d.payload ?? {}) as {
                  status?: string;
                  ticker?: string;
                  positions?: ClosePositionEntry[];
                  error?: string;
                  message?: string;
                };
                if (payload.status === "pending_confirm") {
                  const closeWidget: WidgetBlock = {
                    kind: "close_preview",
                    ticker: payload.ticker ?? "",
                    positions: payload.positions ?? [],
                  };
                  setMessages((prev) =>
                    prev.map((m) => {
                      if (m.id !== assistantMsg.id) return m;
                      return {
                        ...m,
                        widgets: [...(m.widgets ?? []), closeWidget],
                      };
                    }),
                  );
                } else if (payload.error) {
                  const closeWidget: WidgetBlock = {
                    kind: "close_preview",
                    ticker: payload.ticker ?? "",
                    positions: [],
                    error: payload.message || payload.error,
                  };
                  setMessages((prev) =>
                    prev.map((m) => {
                      if (m.id !== assistantMsg.id) return m;
                      return {
                        ...m,
                        widgets: [...(m.widgets ?? []), closeWidget],
                      };
                    }),
                  );
                }
              } else if (
                d.type === "tool_result" &&
                d.name === "place_order_preview"
              ) {
                const payload = (d.payload ?? {}) as {
                  ok?: boolean;
                  preview?: OrderPreviewWidgetData;
                  error?: string;
                  message?: string;
                };
                const previewWidget: WidgetBlock =
                  payload.ok && payload.preview
                    ? { kind: "order_preview", preview: payload.preview }
                    : {
                        kind: "order_preview",
                        preview: null,
                        error: payload.message || payload.error || "Preview failed",
                      };
                const extraWidgets: WidgetBlock[] = [previewWidget];
                if (payload.ok && payload.preview) {
                  // Fire-and-forget peer review SSE; the widget seeds empty
                  // and the openPeerReviewStream helper streams chunks into
                  // it as they arrive.
                  const peerReviewWidget: WidgetBlock = {
                    kind: "peer_review",
                    preview_id: payload.preview.preview_id,
                    streaming: true,
                    content: "",
                  };
                  extraWidgets.push(peerReviewWidget);
                  openPeerReviewStream(
                    payload.preview.preview_id,
                    assistantMsg.id,
                    setMessages,
                    controller.signal,
                  );
                }
                setMessages((prev) =>
                  prev.map((m) => {
                    if (m.id !== assistantMsg.id) return m;
                    return {
                      ...m,
                      widgets: [...(m.widgets ?? []), ...extraWidgets],
                    };
                  }),
                );
              }
            } else if (ev.event === "error") {
              const errData = ev.data as {
                code?: string;
                status?: number;
                message?: string;
              };
              throw new Error(friendlyError(errData));
            } else if (ev.event === "done") {
              finalizeAssistant("done");
            }
            // 'start', 'heartbeat' ignored
          }
        }
        finalizeAssistant("done");
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") {
          finalizeAssistant("aborted");
        } else {
          const msg = err instanceof Error ? err.message : String(err);
          setError(msg);
          finalizeAssistant("error");
        }
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        setIsStreaming(false);
      }
    },
    [accountStamp, messages, selectedChannel],
  );

  const value = useMemo<AIChatContextValue>(
    () => ({
      messages,
      isStreaming,
      error,
      accountStamp,
      selectedChannel,
      send,
      abort,
      newChat,
      dismissError,
      setSelectedChannel,
      appendChannelPicker,
      placeOrder,
    }),
    [
      messages,
      isStreaming,
      error,
      accountStamp,
      selectedChannel,
      send,
      abort,
      newChat,
      dismissError,
      setSelectedChannel,
      appendChannelPicker,
      placeOrder,
    ],
  );

  return <AIChatStore.Provider value={value}>{children}</AIChatStore.Provider>;
}

export function useAIChat(): AIChatContextValue {
  const ctx = useContext(AIChatStore);
  if (!ctx) {
    throw new Error("useAIChat must be used inside <AIChatProvider>");
  }
  return ctx;
}

const SYMBOL_FAST_PATH_RE = /^\$([A-Z]{1,6})$/;

/**
 * Resolves the most-recently-referenced ticker across the conversation, used
 * by the active-ticker bar. Walks messages newest → oldest:
 *   1. assistant message with a widget that carries a symbol → that symbol
 *   2. user message that's a bare $TICKER → that ticker
 * First match wins. Returns null when no symbol has been mentioned yet.
 */
export function useActiveSymbol(): string | null {
  const { messages } = useAIChat();
  return useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.widgets) {
        for (const w of m.widgets) {
          const sym = (w as { symbol?: unknown }).symbol;
          if (typeof sym === "string" && sym) return sym;
        }
      }
      if (m.role === "user") {
        const match = m.content.trim().toUpperCase().match(SYMBOL_FAST_PATH_RE);
        if (match) return match[1];
      }
    }
    return null;
  }, [messages]);
}
