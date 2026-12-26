"use client";

import { useCallback, useContext, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ArrowUp, Hash, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAIChat } from "@/contexts/AIChatContext";
import { AppContext } from "@/contexts/context";
import { generateAccountColor } from "@/utils/account-utils";
import { ChannelPicker } from "@/components/channel-picker";

interface ComposerProps {
  onSend: (text: string) => void;
  onAbort?: () => void;
  isStreaming: boolean;
  disabled?: boolean;
  placeholder?: string;
}

const SYMBOL_RE = /^\$([A-Z]{1,6})$/;

export function detectSymbol(text: string): string | null {
  const trimmed = text.trim().toUpperCase();
  const match = trimmed.match(SYMBOL_RE);
  return match ? match[1] : null;
}

export function Composer({
  onSend,
  onAbort,
  isStreaming,
  disabled,
  placeholder = "Try $NVDA, or 'show my positions'",
}: ComposerProps) {
  const [text, setText] = useState("");
  const [channelPopoverOpen, setChannelPopoverOpen] = useState(false);
  const { selectedChannel, setSelectedChannel } = useAIChat();
  const context = useContext(AppContext);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const selectedAccountColor = useMemo(() => {
    if (!selectedChannel?.account_number) return null;
    const idx = context.accountNumbers.indexOf(selectedChannel.account_number);
    return generateAccountColor(selectedChannel.account_number, idx >= 0 ? idx : 0);
  }, [selectedChannel, context.accountNumbers]);

  const submit = useCallback(() => {
    const value = text.trim();
    if (!value || disabled) return;
    onSend(value);
    setText("");
    if (taRef.current) {
      taRef.current.style.height = "auto";
      taRef.current.focus();
    }
  }, [text, disabled, onSend]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        submit();
      }
    },
    [submit],
  );

  const showStop = isStreaming && onAbort;
  const canSend = !!text.trim() && !disabled;

  return (
    <div
      className={cn(
        "rounded-2xl bg-elevated px-4 pt-3 pb-2",
        "transition-colors focus-within:bg-hover",
        disabled && "opacity-60",
      )}
    >
      <textarea
        ref={taRef}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          // Auto-grow up to 6 rows.
          const el = e.currentTarget;
          el.style.height = "auto";
          el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
        }}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        rows={1}
        disabled={disabled}
        className={cn(
          "w-full resize-none border-0 bg-transparent px-1 py-1 text-[15px] leading-6 text-foreground",
          "placeholder:text-muted-foreground/60",
          "outline-none ring-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0",
          "disabled:cursor-not-allowed",
        )}
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Popover open={channelPopoverOpen} onOpenChange={setChannelPopoverOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title={
                  selectedChannel
                    ? `Channel: ${selectedChannel.name} — click to switch`
                    : "Select a channel for orders"
                }
                aria-label="Select channel"
                className={cn(
                  "relative h-8 w-8 rounded-full text-muted-foreground hover:text-foreground",
                  selectedChannel && "text-foreground",
                )}
              >
                <Hash className="h-4 w-4" />
                {selectedChannel && (
                  <span
                    className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: selectedAccountColor ?? "rgb(34, 197, 94)",
                    }}
                    aria-hidden="true"
                  />
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="start"
              sideOffset={8}
              className="w-72 p-2"
            >
              <div className="px-2 pt-1 pb-2 text-meta font-bold uppercase tracking-[0.12em] text-muted-foreground">
                Order channel
              </div>
              <ChannelPicker
                selectedCode={selectedChannel?.code ?? null}
                onSelect={(channel) => {
                  setSelectedChannel(channel);
                  setChannelPopoverOpen(false);
                }}
              />
              {selectedChannel && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedChannel(null);
                    setChannelPopoverOpen(false);
                  }}
                  className="mt-1 w-full rounded-lg px-3 py-1.5 text-left text-[11px] text-muted-foreground hover:bg-hover hover:text-foreground"
                >
                  Clear selection
                </button>
              )}
            </PopoverContent>
          </Popover>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          {showStop ? (
            <Button
              type="button"
              size="icon"
              variant="secondary"
              onClick={onAbort}
              className="h-8 w-8 rounded-full"
              aria-label="Stop"
            >
              <Square className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button
              type="button"
              size="icon"
              onClick={submit}
              disabled={!canSend}
              className={cn(
                "h-8 w-8 rounded-full transition-opacity",
                "bg-[rgba(62,215,140,0.12)] text-primary hover:bg-[rgba(62,215,140,0.2)]",
                !canSend && "opacity-40",
              )}
              aria-label="Send"
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
