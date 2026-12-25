"use client"

import * as React from "react"
import type { Notification } from "@/types/notification"
import {convertUTCtoEastern} from "@/utils/date-utils";
import { Skeleton } from "@/components/ui/skeleton"
import { ArrowUpRight, ArrowDownRight, Hand } from "lucide-react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { formatBarInterval } from "@/utils/format-utils"

interface NotificationItemProps {
  notification: Notification
  isSelected: boolean
  onClick: () => void
}

function CommentMarquee({ comment, active }: { comment: string; active: boolean }) {
  const containerRef = React.useRef<HTMLDivElement>(null)
  const textRef = React.useRef<HTMLSpanElement>(null)
  const [overflowing, setOverflowing] = React.useState(false)

  React.useEffect(() => {
    const container = containerRef.current
    const text = textRef.current
    if (!container || !text) return
    // Bounding width rather than scrollWidth: the span is a plain inline at
    // rest (so the parent's ellipsis applies to its text), and inline
    // elements report a scrollWidth of 0.
    const measure = () =>
      setOverflowing(text.getBoundingClientRect().width > container.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => observer.disconnect()
  }, [comment])

  const scrolling = overflowing && active

  return (
    <div ref={containerRef} className="flex-1 min-w-0 overflow-hidden self-center">
      <div
        className={`whitespace-nowrap text-micro font-normal text-muted-foreground ${
          scrolling ? "w-max comment-marquee motion-reduce:animate-none" : "truncate"
        }`}
        style={scrolling ? { "--marquee-duration": `${Math.max(8, comment.length * 0.25)}s` } as React.CSSProperties : undefined}
      >
        <span ref={textRef} className={scrolling ? "inline-block pr-10" : undefined}>{comment}</span>
        {scrolling && (
          <span aria-hidden className="inline-block pr-10">{comment}</span>
        )}
      </div>
    </div>
  )
}

export function NotificationItem({ notification, isSelected, onClick }: NotificationItemProps) {
  // Hooks sit above the skeleton early-return so they run on every render.
  const [hintOpen, setHintOpen] = React.useState(false)
  // Hover/focus drives the comment marquee: the row's comment scrolls only
  // while the reader is on it (or has it selected), and sits truncated
  // otherwise.
  const [engaged, setEngaged] = React.useState(false)

  if (!notification?.ticker) {
    return (
      <div className="flex items-center space-x-4">
        <Skeleton className="h-12 w-12 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-[250px]" />
          <Skeleton className="h-4 w-[200px]" />
        </div>
      </div>
    )
  }
  const isBuy =  notification?.action === "buy"
  const isSkipped = notification?.skip === true
  const isMarketClose = (notification.comment ?? "").toLowerCase().includes("market close")

  const stratLower = notification.strategy_name?.toLowerCase() ?? ""
  const posLower = (notification.market_position ?? "").toLowerCase()
  const side: "Long" | "Short" | null =
    stratLower.endsWith("long") ? "Long"
    : stratLower.endsWith("short") ? "Short"
    : posLower === "long" ? "Long"
    : posLower === "short" ? "Short"
    : null
  const event: "Entry" | "Exit" | null =
    notification.event === "entry" ? "Entry"
    : notification.event === "exit" ? "Exit"
    : null
  // Market-close synthesized notifications get their own label — the
  // strategy/event-derived "Long Exit" / "Short Entry" pair would be misleading
  // since these closes are time-driven, not signal-driven.
  const sideEventLabel = isMarketClose
    ? "Market Close"
    : [side, event].filter(Boolean).join(" ")
  const channelName = notification.channel_name || notification.channel || "Main"
  const barInterval = formatBarInterval(notification.interval)

  // Icon + color for the side/event combo. Tooltip surfaces the full label
  // since the icon alone isn't self-explanatory.
  let SideEventIcon: typeof ArrowUpRight | null = null
  let sideEventIconClass = ""
  if (isMarketClose) {
    SideEventIcon = Hand
    sideEventIconClass = "text-accent-purple"
  } else if (side === "Long" && event === "Entry") {
    SideEventIcon = ArrowUpRight
    sideEventIconClass = "text-accent-blue"
  } else if (side === "Short" && event === "Entry") {
    SideEventIcon = ArrowDownRight
    sideEventIconClass = "text-accent-blue"
  } else if (side === "Short" && event === "Exit") {
    SideEventIcon = ArrowUpRight
    sideEventIconClass = "text-accent-purple"
  } else if (side === "Long" && event === "Exit") {
    SideEventIcon = ArrowDownRight
    sideEventIconClass = "text-accent-purple"
  }

  return (
    // `relative` anchors the row's sr-only label. Without it that absolutely
    // positioned span escapes the rail's scroller and stretches the document,
    // putting a second, page-level scrollbar on Flow.
    <button
      className={`relative w-full text-left rounded-2xl py-3 px-3.5 transition-colors hover:bg-hover ${
        isSelected ? "bg-hover" : ""
      } ${isSkipped ? "opacity-40" : ""}`}
      onClick={onClick}
      onMouseEnter={() => setEngaged(true)}
      onMouseLeave={() => setEngaged(false)}
      onFocus={() => setEngaged(true)}
      onBlur={() => setEngaged(false)}
    >
      <div className="flex items-baseline gap-2">
        <span className="text-[15px] font-bold tracking-tight">{notification.ticker}</span>
        {isSkipped && (
          <span className="px-1.5 py-0.5 rounded-md text-micro font-semibold tracking-[0.06em] bg-[#1b1c25] text-muted-foreground">
            SKIPPED
          </span>
        )}
        {(notification.comment ?? "").trim() && (
          <CommentMarquee comment={notification.comment!.trim()} active={isSelected || engaged} />
        )}
        <span className="ml-auto font-mono text-meta text-muted-foreground shrink-0">
          {convertUTCtoEastern(notification.created_at, "hh:mm a", false)}
        </span>
      </div>
      <div className="flex items-center mt-2">
        <span
          className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold tracking-[0.05em] mr-2 ${
            isBuy
              ? "bg-[rgba(62,215,140,0.12)] text-primary"
              : "bg-[rgba(251,113,133,0.12)] text-destructive"
          }`}
        >
            {notification.action.toUpperCase()}
          </span>
        {SideEventIcon && (
          <TooltipProvider delayDuration={150}>
            <Tooltip open={hintOpen} onOpenChange={setHintOpen}>
              <TooltipTrigger asChild>
                <span
                  aria-hidden="true"
                  onClick={(e) => {
                    e.stopPropagation()
                    setHintOpen((v) => !v)
                  }}
                  onMouseEnter={() => setHintOpen(true)}
                  onMouseLeave={() => setHintOpen(false)}
                  className="inline-flex mr-2"
                >
                  <SideEventIcon className={`h-4 w-4 ${sideEventIconClass}`} />
                </span>
              </TooltipTrigger>
              <TooltipContent side="top">{sideEventLabel}</TooltipContent>
            </Tooltip>
            {/* The glyph is decoration for sighted readers (the tooltip names it
                on hover); this gives the row's accessible name the same words,
                so a screen reader hears "Long Entry" instead of nothing. */}
            <span className="sr-only">{sideEventLabel}</span>
          </TooltipProvider>
        )}
        <div className="flex items-center mr-3">
          <span className="mr-2 font-mono text-meta font-medium text-muted-foreground">
            {notification.qty || 1}x
          </span>
          <span className="font-mono text-sm font-medium">${Number(notification.price).toFixed(2)}</span>
        </div>
        <div className="flex items-center gap-1.5 ml-auto min-w-0">
          {barInterval && (
            <span
              title="The strategy's bar interval"
              className="inline-flex items-center rounded-md bg-[rgba(192,132,252,0.10)] px-1.5 py-0.5 text-micro font-semibold text-accent-purple shrink-0"
            >
              {barInterval}
            </span>
          )}
          <span
            title={channelName}
            className="min-w-0 truncate rounded-md bg-[rgba(244,114,182,0.10)] px-1.5 py-0.5 text-micro font-semibold text-[#f472b6]"
          >
            <span aria-hidden="true">{channelName}</span>
            <span className="sr-only">Channel {channelName}</span>
          </span>
        </div>
      </div>
    </button>
  )
}
