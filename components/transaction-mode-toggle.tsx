"use client"

import { SegmentedToggle, type SegmentedOption } from "@/components/ui/segmented-toggle"

export type TransactionMode = "all" | "live" | "paper"

// Green = real money, blue = simulated, neutral = no mode picked — the same
// colour vocabulary as the PAPER badge and the LIVE/PAPER chips, so the active
// lens never glows the live colour while it is showing paper.
const OPTIONS: SegmentedOption<TransactionMode>[] = [
  { value: "all", label: "All", tone: "neutral", title: "Live and paper together" },
  { value: "live", label: "Live", tone: "green", title: "Real-money accounts only" },
  { value: "paper", label: "Paper", tone: "blue", title: "Paper accounts only" },
]

/**
 * The All / Live / Paper lens shared by Dashboard, Portfolio, Activity and
 * Performance — one segmented control so the pages never drift apart visually.
 */
export function TransactionModeToggle({
  value,
  onChange,
  className,
}: {
  value: TransactionMode
  onChange: (mode: TransactionMode) => void
  className?: string
}) {
  return (
    <SegmentedToggle
      options={OPTIONS}
      value={value}
      onChange={onChange}
      ariaLabel="Live or paper"
      className={className}
    />
  )
}
