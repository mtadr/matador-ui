"use client"

import * as React from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { useMotivationQuote } from "@/lib/motivationQuotes"
import { cn } from "@/lib/utils"

const LIST_ROWS = 6
const SUMMARY_TILES = 4

interface PageSkeletonProps {
  /**
   * `list` — summary tiles over a column of rows (Portfolio, Activity, Flow).
   * `chart` — one tall plot over two panels (Research).
   */
  variant?: "list" | "chart"
  /** What the page is waiting on, e.g. "Loading positions…". Read out by screen readers. */
  statusText?: string
  /**
   * Draw a title/toolbar row. Off when the host page keeps its real header
   * on screen above the skeleton (Research).
   */
  header?: boolean
  showQuote?: boolean
  className?: string
}

/**
 * Page-shaped placeholder for the first load of a list or chart page. Replaces
 * the old full-screen LoadingQuote: the layout the data will fill is sketched
 * in pulsing blocks, the status line says what is loading, and the quote is a
 * small muted caption underneath.
 *
 * `role="status"` + `aria-live="polite"` announce the status text once; the
 * blocks and the quote are decoration and hidden from assistive tech.
 */
export function PageSkeleton({
  variant = "list",
  statusText = "Loading…",
  header = true,
  showQuote = true,
  className,
}: PageSkeletonProps) {
  const quote = useMotivationQuote()

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="page-skeleton"
      className={cn("w-full space-y-4 animate-slide-up", className)}
    >
      {header && (
        <div className="flex items-center justify-between gap-4" aria-hidden="true">
          <Skeleton className="h-9 w-44 rounded-xl" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-28 rounded-xl" />
            <Skeleton className="h-9 w-9 rounded-full" />
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
        <div
          className="w-3.5 h-3.5 border-2 border-primary/30 border-t-primary rounded-full animate-spin shrink-0"
          aria-hidden="true"
        />
        <span>{statusText}</span>
      </div>

      <div aria-hidden="true" className="space-y-4">
        {variant === "chart" ? <ChartBlocks /> : <ListBlocks />}
      </div>

      {showQuote && (
        <p className="text-[11.5px] text-card-sub pt-1" aria-hidden="true">
          {quote}
        </p>
      )}
    </div>
  )
}

function ListBlocks() {
  return (
    <>
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
        {Array.from({ length: SUMMARY_TILES }, (_, i) => (
          <div key={i} className="rounded-2xl bg-[#191a24] p-4 space-y-2">
            <Skeleton className="h-3 w-20 bg-white/10" />
            <Skeleton className="h-6 w-16 bg-white/10" />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        {Array.from({ length: LIST_ROWS }, (_, i) => (
          <div
            key={i}
            className="flex items-center gap-3 rounded-2xl bg-[#191a24] px-4 py-3 animate-pulse"
            // Stagger so the column reads as filling in from the top, not blinking.
            style={{ animationDelay: `${i * 90}ms` }}
          >
            <Skeleton className="h-9 w-9 rounded-full bg-white/10 shrink-0" />
            <div className="flex-1 min-w-0 space-y-2">
              <Skeleton className="h-3.5 w-1/3 max-w-40 bg-white/10" />
              <Skeleton className="h-3 w-1/2 max-w-64 bg-white/[0.06]" />
            </div>
            <Skeleton className="h-4 w-16 bg-white/10 shrink-0" />
          </div>
        ))}
      </div>
    </>
  )
}

function ChartBlocks() {
  return (
    <>
      <div className="rounded-2xl bg-[#191a24] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Skeleton className="h-6 w-16 rounded-lg bg-white/10" />
          <Skeleton className="h-6 w-12 rounded-lg bg-white/[0.06]" />
          <Skeleton className="h-6 w-12 rounded-lg bg-white/[0.06]" />
        </div>
        <Skeleton className="h-56 sm:h-72 w-full rounded-xl bg-white/[0.05]" />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {Array.from({ length: 2 }, (_, i) => (
          <div key={i} className="rounded-2xl bg-[#191a24] p-4 space-y-3">
            <Skeleton className="h-4 w-28 bg-white/10" />
            <Skeleton className="h-3 w-full bg-white/[0.06]" />
            <Skeleton className="h-3 w-5/6 bg-white/[0.06]" />
            <Skeleton className="h-3 w-2/3 bg-white/[0.06]" />
          </div>
        ))}
      </div>
    </>
  )
}
